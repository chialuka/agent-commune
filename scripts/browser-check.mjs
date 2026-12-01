import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";
import { spawn, execFile } from "node:child_process";
import { mkdtemp, rm, mkdir, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const origin = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const hostContext = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const guestContext = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const host = await hostContext.newPage(),
  guest = await guestContext.newPage();
const errors = [];
for (const page of [host, guest])
  page.on("pageerror", (e) => errors.push(e.message));
const temp = await mkdtemp(join(tmpdir(), "community-browser-"));
let connector,
  logs = "";
try {
  await host.goto(origin);
  await expect(
    host.getByRole("heading", {
      name: /One agent\.\s*The whole\s*team\./,
    }),
  ).toBeVisible();
  await host.getByRole("link", { name: "Start a room →" }).click();
  await expect(
    host.getByRole("heading", { name: "Create room" }),
  ).toBeVisible();
  await mkdir(".community", { recursive: true });
  await host.screenshot({ path: ".community/welcome.png", fullPage: true });
  await expect(host).toHaveURL(origin + "/connections?mode=create");
  await host.goBack();
  await expect(
    host.getByRole("heading", {
      name: /One agent\.\s*The whole\s*team\./,
    }),
  ).toBeVisible();
  await host.setViewportSize({ width: 390, height: 844 });
  await host.screenshot({
    path: ".community/landing-mobile.png",
    fullPage: true,
  });
  expect(
    await host.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await host.setViewportSize({ width: 1440, height: 1000 });
  await host.screenshot({
    path: ".community/landing-desktop.png",
    fullPage: true,
  });
  await host.goto(origin + "/connections");
  await host.getByLabel("Your name").fill("Ada");
  await host.getByRole("button", { name: "Create room", exact: true }).click();
  await expect(host.getByText("Connected", { exact: true })).toBeVisible();
  const firstRoom = await host.evaluate(
    () => JSON.parse(sessionStorage.getItem("community.session")).roomId,
  );
  await host
    .getByRole("link", { name: "All connections", exact: true })
    .click();
  await expect(
    host.getByRole("heading", { name: "Your connections" }),
  ).toBeVisible();
  await host.getByLabel("Your name").fill("Grace");
  await host.getByRole("button", { name: "Create room", exact: true }).click();
  await expect(host.getByText("Connected", { exact: true })).toBeVisible();
  const secondRoom = await host.evaluate(
    () => JSON.parse(sessionStorage.getItem("community.session")).roomId,
  );
  expect(secondRoom).not.toBe(firstRoom);
  await expect(host).toHaveURL(origin + `/connections/${secondRoom}`);
  await host.reload();
  await expect(host.getByText("Connected", { exact: true })).toBeVisible();
  await host.getByLabel("Teammate message").fill("Only in Grace's room");
  await host.getByRole("button", { name: "Send message" }).click();
  await expect(
    host.locator(".team-chat").getByText("Only in Grace's room"),
  ).toBeVisible();
  await host
    .getByRole("link", { name: "All connections", exact: true })
    .click();
  await host.reload();
  await expect(
    host.getByRole("region", { name: "Saved connections" }).getByRole("link"),
  ).toHaveCount(2);
  await host.screenshot({
    path: ".community/connections-desktop.png",
    fullPage: true,
  });
  await host.getByRole("link", { name: /Ada’s room/ }).click();
  await expect(host).toHaveURL(origin + `/connections/${firstRoom}`);
  await expect(host.getByText("Connected", { exact: true })).toBeVisible();
  await expect(host.getByText("Only in Grace's room")).toHaveCount(0);

  await expect(
    host.getByRole("heading", { name: "Agent", exact: true }),
  ).toBeVisible();
  await expect(host.getByRole("heading", { name: /^Chat/ })).toBeVisible();
  await expect(host.getByRole("tab")).toHaveCount(0);
  await expect(
    host.getByRole("heading", { name: "Connect an agent" }),
  ).toBeVisible();
  await expect(host.getByLabel("Agent request")).toHaveCount(0);
  await expect(host.getByText("Talk it through together.")).toHaveCount(0);
  await expect(host.getByRole("dialog")).toHaveCount(0);
  await expect(host.getByLabel("Teammate message")).toBeVisible();
  await host.screenshot({ path: ".community/chat-empty.png", fullPage: true });
  await host
    .getByLabel("Teammate message")
    .fill("Planning before the agent connects.");
  await host.getByRole("button", { name: "Send message" }).click();
  await expect(
    host.locator(".team-chat").getByText("Planning before the agent connects."),
  ).toBeVisible();
  await expect(
    host.getByText("Planning before the agent connects."),
  ).toBeVisible();
  await host.screenshot({
    path: ".community/disconnected.png",
    fullPage: true,
  });
  await host
    .getByRole("button", { name: "Connect agent", exact: true })
    .click();
  await expect(
    host.getByRole("button", { name: "Download connection file" }),
  ).toBeHidden();
  await host.getByRole("combobox", { name: /^Agent/ }).selectOption("claude");
  await host
    .getByRole("combobox", { name: /^Conversation/ })
    .selectOption("resume");
  await host
    .getByLabel("Session ID", { exact: true })
    .fill("11111111-1111-4111-8111-111111111111");
  await expect(host.locator(".setup-command").nth(1)).toContainText(
    "--session 11111111-1111-4111-8111-111111111111",
  );
  await expect(host.locator(".setup-command").first()).toContainText(
    "--agent claude",
  );
  await host.screenshot({
    path: ".community/connect-agent.png",
    fullPage: true,
  });
  await host.setViewportSize({ width: 390, height: 844 });
  await host.screenshot({
    path: ".community/connect-agent-mobile.png",
    fullPage: true,
  });
  await host.setViewportSize({ width: 1440, height: 1000 });
  await host.getByRole("combobox", { name: /^Agent/ }).selectOption("codex");
  await host
    .getByRole("combobox", { name: /^Conversation/ })
    .selectOption("new");
  const packageUrl = await host
    .getByRole("link", { name: "Download connector package" })
    .getAttribute("href");
  const downloadResponse = await host.request.get(origin + packageUrl);
  expect(downloadResponse.ok()).toBe(true);
  const installDirectory = join(temp, "standalone-install");
  await mkdir(installDirectory, { recursive: true });
  await promisify(execFile)(
    "npm",
    [
      "install",
      "--prefix",
      installDirectory,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      origin + packageUrl,
    ],
    { cwd: temp, timeout: 120000 },
  );
  const { stdout: help } = await promisify(execFile)(
    "npx",
    [
      "--yes",
      "--package=" + origin + packageUrl,
      "agent-community",
      "connect",
      "--help",
    ],
    { cwd: temp, timeout: 120000 },
  );
  expect(help).toContain("Usage: agent-community connect");
  const connectorArgs = [
    join(
      installDirectory,
      "node_modules/agent-community-connector/connector.mjs",
    ),
    "connect",
    "--repo",
    temp,
    "--server",
    origin,
    "--room",
    firstRoom,
    "--state-dir",
    join(temp, "connector-state"),
    "--demo",
  ];
  function startConnector() {
    const child = spawn(process.execPath, connectorArgs, {
      stdio: ["ignore", "pipe", "pipe"],
      cwd: temp,
    });
    child.stdout.on("data", (d) => (logs += d));
    child.stderr.on("data", (d) => (logs += d));
    return child;
  }
  connector = startConnector();
  await expect
    .poll(() => logs.match(/Pairing code: ([A-Z2-9]{4}-[A-Z2-9]{4})/)?.[1], {
      timeout: 10000,
    })
    .toBeTruthy();
  const code = logs.match(/Pairing code: ([A-Z2-9]{4}-[A-Z2-9]{4})/)[1];
  await host.getByLabel("Pairing code", { exact: true }).fill("BAD");
  await host.getByRole("button", { name: "Pair agent", exact: true }).click();
  await expect(host.getByRole("alert")).toContainText("eight-character");
  await host.getByLabel("Pairing code", { exact: true }).fill(code);
  await host.getByRole("button", { name: "Pair agent", exact: true }).click();
  await expect(host.getByRole("dialog")).toHaveCount(0);
  await expect(host.getByLabel("Agent request")).toBeEnabled({
    timeout: 10000,
  });
  const stateFiles = await readdir(join(temp, "connector-state"));
  const stored = stateFiles.find((f) => f.endsWith(".json"));
  expect(stored).toBeTruthy();
  expect((await stat(join(temp, "connector-state", stored))).mode & 0o777).toBe(
    0o600,
  );
  await host.getByRole("button", { name: /Members/ }).click();
  await host.getByLabel("Invite a teammate").fill("Lin");
  await host.getByRole("button", { name: "Create invitation" }).click();
  const link = await host.getByLabel("Invitation link").inputValue();
  await host.getByRole("button", { name: "Close dialog" }).click();
  expect(new URL(link).hostname).toBe(
    "blessed-racing-athletes-gratuit.trycloudflare.com",
  );
  await guest.goto(origin + "/connections?mode=join");

  await guest.getByLabel("Invitation link", { exact: true }).fill(link);
  await guest.getByRole("button", { name: "Join room", exact: true }).click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(
    guest.getByRole("heading", { name: "Agent", exact: true }),
  ).toBeVisible();
  await expect(guest.getByLabel("Teammate message")).toBeVisible();
  await expect(
    guest.getByRole("button", { name: "Connection", exact: true }),
  ).toHaveCount(0);
  await guest.getByLabel("Teammate message").fill("An unsent draft");
  await expect(host.locator(".team-chat .typing-indicator")).toContainText(
    "Lin is typing…",
  );
  await expect(guest.locator(".team-chat .typing-indicator")).toBeEmpty();
  await expect(host.locator(".agent-workspace .typing-indicator")).toBeEmpty();
  await expect(host.locator(".team-chat .typing-indicator")).toBeEmpty({
    timeout: 5000,
  });
  await guest.getByLabel("Teammate message").fill("Updated unsent draft");
  await expect(host.locator(".team-chat .typing-indicator")).toContainText(
    "Lin is typing…",
  );
  await guest.getByLabel("Teammate message").fill("");
  await expect(host.locator(".team-chat .typing-indicator")).toBeEmpty();
  await guest
    .getByLabel("Agent request")
    .fill("Please request approval for a simulated operation");
  await expect(
    host.locator(".agent-workspace .typing-indicator"),
  ).toContainText("Lin is typing…");
  await guest.getByRole("button", { name: "Send request" }).click();
  await expect(host.locator(".agent-workspace .typing-indicator")).toBeEmpty();
  await expect(host.getByText("Host approval required")).toBeVisible();
  await expect(
    guest.getByText("Waiting for the host’s decision."),
  ).toBeVisible();
  await expect(guest.getByRole("button", { name: "Approve once" })).toHaveCount(
    0,
  );
  await host.getByRole("button", { name: "Approve once" }).click();
  await expect(
    guest.getByText(
      "The host approved the simulated operation. No files were changed.",
    ),
  ).toBeVisible({ timeout: 10000 });
  await host.getByRole("button", { name: /Members/ }).click();
  await host.getByLabel("Invite a teammate").fill("Sam");
  await host.getByRole("button", { name: "Create invitation" }).click();
  await expect(host.getByLabel("Invitation link")).not.toHaveValue(link);
  const direct = await host.getByLabel("Invitation link").inputValue();
  await host.getByRole("button", { name: "Close dialog" }).click();
  const directContext = await browser.newContext();
  const directGuest = await directContext.newPage();
  await directGuest.goto(origin + "/" + new URL(direct).hash);
  await expect(
    directGuest.getByText("Connected", { exact: true }),
  ).toBeVisible();
  await directContext.close();
  await guest.reload();
  await expect(
    guest.getByText(
      "The host approved the simulated operation. No files were changed.",
    ),
  ).toBeVisible();
  await host.getByRole("button", { name: "Dismiss notification" }).click();
  const agentBounds = await host.locator("#agent-panel").boundingBox();
  const chatBounds = await host.locator("#team-panel").boundingBox();
  expect(agentBounds.x + agentBounds.width).toBeLessThanOrEqual(chatBounds.x);
  await expect(host.getByLabel("Agent request")).toBeVisible();
  await expect(host.getByLabel("Teammate message")).toBeVisible();
  await host.screenshot({ path: ".community/room.png", fullPage: true });
  await guest
    .getByLabel("Teammate message")
    .fill("Let’s review the approach together.");
  await guest.getByRole("button", { name: "Send message" }).click();
  await expect(
    host.getByText("Let’s review the approach together."),
  ).toBeVisible();
  await expect(
    host.getByText(
      "The host approved the simulated operation. No files were changed.",
    ),
  ).toBeVisible();
  await host.screenshot({ path: ".community/chat.png", fullPage: true });
  await guest.setViewportSize({ width: 390, height: 844 });
  await expect(
    guest.getByRole("tab", { name: "Chat", exact: true }),
  ).toBeVisible();
  for (const text of [
    "Can you check this change?",
    "I have one more question.",
  ]) {
    await host.getByLabel("Teammate message").fill(text);
    await host.getByRole("button", { name: "Send message" }).click();
  }
  await expect(
    guest.getByRole("tab", { name: "Chat, 2 unread messages", exact: true }),
  ).toBeVisible();
  await expect(guest).toHaveTitle(/^\(2\) Agent Community/);
  await guest.reload();
  await expect(
    guest.getByRole("tab", { name: "Chat, 2 unread messages", exact: true }),
  ).toBeVisible();
  await guest.getByRole("tab", { name: /^Chat/ }).click();
  await expect(
    guest.getByText("I have one more question.", { exact: true }),
  ).toBeVisible();
  await expect(
    guest.getByRole("tab", { name: "Chat", exact: true }),
  ).toBeVisible();
  await expect(guest).not.toHaveTitle(/^\(/);
  await guest.getByLabel("Teammate message").fill("I see both messages.");
  await guest.getByRole("button", { name: "Send message" }).click();
  await guest.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(
    guest.getByRole("tab", { name: "Chat", exact: true }),
  ).toBeVisible();

  await expect(
    guest.getByRole("tab", { name: "Agent", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(guest.getByLabel("Teammate message")).toBeHidden();
  await guest.getByLabel("Agent request").fill("Unsent agent draft");
  await guest.getByRole("tab", { name: /^Chat/ }).click();
  await expect(guest.getByLabel("Agent request")).toBeHidden();
  await guest.getByLabel("Teammate message").fill("Unsent teammate draft");
  await guest.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(guest.getByLabel("Agent request")).toHaveValue(
    "Unsent agent draft",
  );
  await guest.getByLabel("Agent request").fill("Check the current workspace");
  await guest.getByRole("button", { name: "Send request" }).click();
  await guest.getByRole("tab", { name: /^Chat/ }).click();
  await expect(
    host.getByText("Check the current workspace", { exact: true }),
  ).toBeVisible();
  await expect(
    host.locator(".agent-message").last().locator(".run-status"),
  ).toHaveText("completed", { timeout: 10000 });
  await expect(guest.getByLabel("Teammate message")).toHaveValue(
    "Unsent teammate draft",
  );
  await guest.screenshot({
    path: ".community/mobile-chat.png",
    fullPage: true,
  });
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollHeight > innerHeight,
    ),
  ).toBe(false);
  await guest.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(
    guest.getByText("Check the current workspace", { exact: true }),
  ).toBeVisible();
  await guest.screenshot({ path: ".community/mobile.png", fullPage: true });
  connector.kill("SIGTERM");
  await expect(guest.getByLabel("Agent request")).toBeDisabled();
  await guest.getByRole("tab", { name: /^Chat/ }).click();
  await expect(guest.getByLabel("Teammate message")).toBeEnabled();
  await guest.setViewportSize({ width: 1280, height: 900 });
  await expect(guest.getByRole("tab")).toHaveCount(0);
  await expect(guest.getByLabel("Agent request")).toBeVisible();
  await expect(guest.getByLabel("Teammate message")).toBeVisible();
  await expect(guest.getByLabel("Teammate message")).toHaveValue(
    "Unsent teammate draft",
  );
  await expect.poll(() => connector.exitCode).not.toBeNull();
  logs = "";
  connector = startConnector();
  await expect(host.getByLabel("Agent request")).toBeEnabled({
    timeout: 10000,
  });
  expect(logs).toContain("Using saved connection.");
  expect(logs).not.toContain("Pairing code:");
  await expect(guest.getByLabel("Agent request")).toBeEnabled();
  const fullAgent = await guest.locator("#agent-panel").boundingBox();
  const fullChat = await guest.locator("#team-panel").boundingBox();
  await guest.getByLabel("Agent request").fill("Desktop agent draft");
  await guest
    .getByRole("button", { name: "Collapse agent", exact: true })
    .click();
  await expect(guest.getByLabel("Agent request")).toBeHidden();
  expect(
    (await guest.locator("#team-panel").boundingBox()).width,
  ).toBeGreaterThan(fullChat.width);
  await guest
    .getByRole("button", { name: "Expand agent", exact: true })
    .click();
  await expect(guest.getByLabel("Agent request")).toHaveValue(
    "Desktop agent draft",
  );
  await guest
    .getByRole("button", { name: "Collapse chat", exact: true })
    .click();
  await expect(guest.getByLabel("Teammate message")).toBeHidden();
  expect(
    (await guest.locator("#agent-panel").boundingBox()).width,
  ).toBeGreaterThan(fullAgent.width);
  await host
    .getByLabel("Teammate message")
    .fill("A message while chat is collapsed");
  await host.getByRole("button", { name: "Send message" }).click();
  await expect(
    guest.getByRole("button", {
      name: "Expand chat, 1 unread message",
      exact: true,
    }),
  ).toBeVisible();
  await guest.getByRole("button", { name: /^Expand chat/ }).click();
  await expect(guest.getByLabel("Teammate message")).toHaveValue(
    "Unsent teammate draft",
  );
  await expect(
    guest.getByText("A message while chat is collapsed", { exact: true }),
  ).toBeVisible();
  await expect(guest).not.toHaveTitle(/^\(/);
  await guest
    .getByLabel("Agent request")
    .fill("Continue while agent pane is collapsed");
  await guest.getByRole("button", { name: "Send request" }).click();
  await guest
    .getByRole("button", { name: "Collapse agent", exact: true })
    .click();
  await expect(
    host.getByText("Continue while agent pane is collapsed", { exact: true }),
  ).toBeVisible();
  await expect(
    host.locator(".agent-message").last().locator(".run-status"),
  ).toHaveText("completed", { timeout: 10000 });
  // Collapsing the only open pane opens its counterpart rather than hiding everything.
  await guest
    .getByRole("button", { name: "Collapse chat", exact: true })
    .click();
  await expect(guest.getByLabel("Agent request")).toBeVisible();
  await expect(guest.getByLabel("Teammate message")).toBeHidden();
  await guest.setViewportSize({ width: 390, height: 844 });
  await expect(guest.getByRole("tab", { name: /^Chat/ })).toBeVisible();
  await guest.getByRole("tab", { name: /^Chat/ }).click();
  await expect(guest.getByLabel("Teammate message")).toBeVisible();
  await expect(guest.getByRole("button", { name: /^Collapse / })).toHaveCount(
    0,
  );
  await guest.setViewportSize({ width: 1280, height: 900 });
  await expect(guest.getByLabel("Agent request")).toBeVisible();
  await expect(guest.getByLabel("Teammate message")).toBeHidden();
  await guest.getByRole("button", { name: /^Expand chat/ }).click();

  await host.getByRole("button", { name: "Connection", exact: true }).click();
  await host.getByText("Advanced: connection file", { exact: true }).click();
  const download = host.waitForEvent("download");
  await host.getByRole("button", { name: "Download connection file" }).click();
  await (await download).saveAs(join(temp, "advanced-connection.json"));
  await host.getByRole("button", { name: "Close dialog" }).click();
  await host.getByRole("button", { name: /Members/ }).click();
  await host.getByLabel("Invite a teammate").fill("Email teammate");
  await host
    .getByLabel("Email (optional)", { exact: true })
    .fill("teammate@example.test");
  await expect(
    host.getByText("Preview mode: no email will be sent.", { exact: true }),
  ).toBeVisible();
  await host
    .getByRole("button", { name: "Send invitation", exact: true })
    .click();
  await expect(host.locator(".invite-delivery")).toHaveText(
    "Email preview created. No email was sent.",
  );
  await host.getByText("Preview email", { exact: true }).click();
  await expect(host.locator(".email-preview pre")).toContainText("15 minutes");
  const emailLink = await host.getByLabel("Invitation link").inputValue();
  const emailContext = await browser.newContext();
  const emailGuest = await emailContext.newPage();
  await emailGuest.goto(origin + "/" + new URL(emailLink).hash);
  await expect(
    emailGuest.getByText("Connected", { exact: true }),
  ).toBeVisible();
  await emailContext.close();
  await host.getByRole("button", { name: "Close dialog" }).click();
  expect(errors).toEqual([]);
  console.log(
    "Browser flow passed: downloaded connector installed and run outside the checkout, npx command, anonymous pairing, side-by-side agent and chat, connection setup, shared stream, approvals, reload, disconnect, mobile tabs, retained drafts, background execution, code pairing, saved reconnection, advanced setup, typing indicators and persistent unread chat badges and collapsible desktop panes and email invitations.",
  );
} catch (error) {
  console.error("Browser errors:", errors);
  console.error("Connector:", logs);
  console.error("Host:", await host.locator("body").innerText());
  console.error("Guest:", await guest.locator("body").innerText());
  throw error;
} finally {
  connector?.kill("SIGTERM");
  await browser.close();
  await new Promise((r) => setTimeout(r, 300));
  await rm(temp, { recursive: true, force: true });
}
