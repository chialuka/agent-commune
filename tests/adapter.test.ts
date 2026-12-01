import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CodexAgent } from "../src/connector/agent";
import type { AgentEvent } from "../src/shared/protocol";
test("Codex adapter routes a pending approval to the exact RPC and streams completion", async () => {
  const dir = mkdtempSync(join(tmpdir(), "community-adapter-"));
  const executable = join(dir, "codex");
  writeFileSync(
    executable,
    `#!/bin/sh\nexec '${process.execPath}' '${resolve("tests/fake-codex.mjs")}'\n`,
    { mode: 0o700 },
  );
  const events: AgentEvent[] = [];
  const agent = new CodexAgent(dir, (_id, e) => events.push(e), executable);
  try {
    await agent.initialize();
    await agent.run(crypto.randomUUID(), "Say hello", "Guest");
    const deadline = Date.now() + 3000;
    while (!events.some((e) => e.kind === "approval") && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 10));
    const approval = events.find((e) => e.kind === "approval");
    assert.ok(approval?.kind === "approval");
    agent.approve(approval.approvalId, "decline");
    while (!events.some((e) => e.kind === "done") && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 10));
    assert.ok(
      events.some((e) => e.kind === "delta" && e.text === "Decision: decline"),
    );
    assert.ok(
      events.some((e) => e.kind === "done" && e.status === "completed"),
    );
    assert.throws(
      () => agent.approve(approval.approvalId, "accept"),
      /expired/,
    );
  } finally {
    agent.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Codex startup failure rejects initialization without an unhandled error", async () => {
  const agent = new CodexAgent(
    process.cwd(),
    () => {},
    "/definitely-missing/agent-community-codex",
  );
  try {
    await assert.rejects(agent.initialize(), /ENOENT/);
  } finally {
    agent.close();
  }
});

import { ClaudeAgent } from "../src/connector/claude";
import type { query } from "@anthropic-ai/claude-agent-sdk";
test("Codex lists repository sessions and resumes the selected ID", async () => {
  const dir = mkdtempSync(join(tmpdir(), "community-resume-"));
  const executable = join(dir, "codex");
  writeFileSync(
    executable,
    `#!/bin/sh\nexec '${process.execPath}' '${resolve("tests/fake-codex.mjs")}'\n`,
    { mode: 0o700 },
  );
  const agent = new CodexAgent(dir, () => {}, executable);
  try {
    const sessions = await agent.listSessions();
    assert.equal(sessions.length, 1);
    await agent.initialize(sessions[0].id);
    assert.equal(agent.sessionId, sessions[0].id);
  } finally {
    agent.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("Claude resumes the selected session, streams once and routes host permissions", async () => {
  const events: AgentEvent[] = [];
  const session = "11111111-1111-4111-8111-111111111111";
  let options: Parameters<typeof query>[0]["options"];
  const fake = ((params: Parameters<typeof query>[0]) => {
    options = params.options;
    return Object.assign(
      (async function* () {
        const permission = options!.canUseTool!(
          "Bash",
          { command: "echo hello" },
          {
            signal: new AbortController().signal,
            toolUseID: "tool-1",
          } as never,
        );
        await Promise.resolve();
        const approval = events.find((e) => e.kind === "approval");
        assert.ok(approval?.kind === "approval");
        agent.approve(approval.approvalId, "decline");
        assert.equal((await permission)?.behavior, "deny");
        yield {
          type: "stream_event",
          session_id: session,
          event: {
            type: "content_block_delta",
            delta: { type: "text_delta", text: "Hello" },
          },
        };
        yield {
          type: "assistant",
          session_id: session,
          message: { content: [{ type: "text", text: "Hello" }] },
        };
        yield { type: "result", session_id: session, is_error: false };
      })(),
      { interrupt: async () => {}, close: () => {} },
    );
  }) as unknown as typeof query;
  const agent = new ClaudeAgent(
    "/tmp",
    (_id, e) => events.push(e),
    "/fake/claude",
    fake,
  );
  await agent.initialize(session);
  await agent.run(crypto.randomUUID(), "Hello", "Guest");
  assert.equal(options?.resume, session);
  assert.equal(options?.permissionMode, "default");
  assert.equal(events.filter((e) => e.kind === "delta").length, 1);
  assert.ok(events.some((e) => e.kind === "done" && e.status === "completed"));
  agent.close();
});
