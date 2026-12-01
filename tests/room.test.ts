import { test, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import {
  developmentTunnelOrigin,
  developmentTunnelHost,
} from "../src/shared/dev-hosts";
const origin = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5173";
const clients: Peer[] = [];
after(() => clients.forEach((p) => p.ws.close()));
class Peer {
  ws: WebSocket;
  messages: Record<string, any>[] = [];
  constructor(room: string, token: string, headers?: Record<string, string>) {
    this.ws = new WebSocket(
      `${origin.replace("http", "ws")}/api/rooms/${room}/socket`,
      { headers },
    );
    this.ws.on("open", () => this.send({ type: "auth", token }));
    this.ws.on("message", (d) => this.messages.push(JSON.parse(String(d))));
    clients.push(this);
  }
  send(value: unknown) {
    this.ws.send(JSON.stringify(value));
  }
  async wait(predicate: (m: Record<string, any>) => boolean, timeout = 6000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const i = this.messages.findIndex(predicate);
      if (i !== -1) return this.messages.splice(i, 1)[0];
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error(
      `Timed out; received ${JSON.stringify(this.messages).slice(0, 1000)}`,
    );
  }
  async ready() {
    await this.wait((m) => m.type === "welcome");
    await this.wait((m) => m.type === "snapshot");
    return this;
  }
}
async function create() {
  const response = await fetch(`${origin}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Host" }),
  });
  assert.equal(response.status, 201);
  const room = (await response.json()) as any;
  const host = await new Peer(room.roomId, room.hostToken).ready();
  return { room, host };
}
async function guest(room: any, host: Peer) {
  host.send({ type: "invite", name: "Guest" });
  const invite = await host.wait((m) => m.type === "invite");
  const response = await fetch(`${origin}/api/rooms/${room.roomId}/join`, {
    method: "POST",
    body: JSON.stringify({ token: invite.token }),
  });
  assert.equal(response.status, 200);
  const credentials = (await response.json()) as any;
  return {
    peer: await new Peer(room.roomId, credentials.guestToken).ready(),
    token: credentials.guestToken,
    invite: invite.token,
  };
}
const ask = (text: string) => ({
  type: "message",
  id: crypto.randomUUID(),
  mode: "ask",
  text,
});
test("shared queue, host-only approvals, deduplication and snapshot recovery", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  const connector = await new Peer(room.roomId, room.connectorToken).ready();
  connector.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await connector.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  const request = ask("Build the endpoint");
  g.peer.send(request);
  const run = await connector.wait((m) => m.type === "run");
  assert.equal(run.author, "Guest");
  g.peer.send(request);
  host.send(ask("Review the endpoint"));
  await host.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.runs.length === 2 &&
      m.view.runs[1].status === "queued",
  );
  const approvalId = crypto.randomUUID();
  const approvalEvent = {
    type: "event",
    id: crypto.randomUUID(),
    runId: run.runId,
    event: { kind: "approval", approvalId, text: "Execute a command?" },
  };
  connector.send(approvalEvent);
  await connector.wait((m) => m.type === "ack");
  g.peer.send({ type: "approval", approvalId, decision: "accept" });
  await g.peer.wait(
    (m) => m.type === "error" && m.message.includes("Only the host"),
  );
  host.send({ type: "approval", approvalId, decision: "accept" });
  await connector.wait(
    (m) => m.type === "approval" && m.approvalId === approvalId,
  );
  const event = {
    type: "event",
    id: crypto.randomUUID(),
    runId: run.runId,
    event: { kind: "delta", text: "Hello teammate" },
  };
  connector.send(event);
  await connector.wait((m) => m.type === "ack" && m.id === event.id);
  connector.send(event);
  await connector.wait((m) => m.type === "ack" && m.id === event.id);
  const recovered = await new Peer(room.roomId, g.token).ready();
  recovered.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Still here",
  });
  const snapshot = await recovered.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.messages.some((x: any) => x.text === "Still here"),
  );
  assert.equal(snapshot.view.runs[0].output, "Hello teammate");
  assert.equal(
    snapshot.view.messages.filter((x: any) => x.id === request.id).length,
    1,
  );
  assert.equal(JSON.stringify(snapshot).includes("tokenHash"), false);
  connector.send({
    type: "event",
    id: crypto.randomUUID(),
    runId: run.runId,
    event: { kind: "done", status: "completed" },
  });
  const next = await connector.wait(
    (m) => m.type === "run" && m.runId !== run.runId,
  );
  assert.equal(next.text, "Review the endpoint");
  const reuse = await fetch(`${origin}/api/rooms/${room.roomId}/join`, {
    method: "POST",
    body: JSON.stringify({ token: g.invite }),
  });
  assert.equal(reuse.status, 403);
});
test("disconnect blocks dispatch; a replacement cannot blindly replay uncertain work", async () => {
  const { room, host } = await create();
  const connector = await new Peer(room.roomId, room.connectorToken).ready();
  connector.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await connector.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  host.send(ask("First"));
  const run = await connector.wait((m) => m.type === "run");
  host.send(ask("Second"));
  connector.ws.close();
  await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[0]?.status === "unknown",
  );
  const replacement = await new Peer(room.roomId, room.connectorToken).ready();
  replacement.send({ type: "ready", activeRunId: null, adapter: "demo" });
  const uncertain = await replacement.wait(
    (m) => m.type === "snapshot" && m.view.connectorOnline,
  );
  assert.equal(uncertain.view.runs[0].status, "unknown");
  assert.equal(uncertain.view.runs[1].status, "queued");
  host.send({ type: "resolve", runId: run.runId });
  await host.wait(
    (m) => m.type === "error" && m.message.includes("Stop the connector"),
  );
  replacement.ws.close();
  await host.wait(
    (m) =>
      m.type === "snapshot" &&
      !m.view.connectorOnline &&
      m.view.runs.length === 2,
  );
  host.send({ type: "resolve", runId: run.runId });
  await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[0]?.status === "failed",
  );
});
test("revoked guests cannot reconnect, and cross-origin creation is rejected", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  g.peer.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Hello",
  });
  const snapshot = await host.wait(
    (m) => m.type === "snapshot" && m.view.messages.length === 1,
  );
  const id = snapshot.view.participants.find((p: any) => p.role === "guest").id;
  host.send({ type: "revoke", participantId: id });
  await new Promise<void>((resolve) => g.peer.ws.on("close", () => resolve()));
  const retry = new Peer(room.roomId, g.token);
  const code = await new Promise<number>((resolve) =>
    retry.ws.on("close", (c) => resolve(c)),
  );
  assert.equal(code, 1008);
  const bad = await fetch(`${origin}/api/rooms`, {
    method: "POST",
    headers: { Origin: "https://evil.example" },
    body: '{"name":"Bad"}',
  });
  assert.equal(bad.status, 403);
});

test("only one connector attaches, queued requests can be canceled, and room output stays bounded", async () => {
  const { room, host } = await create();
  const connector = await new Peer(room.roomId, room.connectorToken).ready();
  connector.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await connector.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  const duplicate = new Peer(room.roomId, room.connectorToken);
  const code = await new Promise<number>((resolve) =>
    duplicate.ws.on("close", resolve),
  );
  assert.equal(code, 1008);
  host.send(ask("First"));
  const run = await connector.wait((m) => m.type === "run");
  host.send(ask("Second"));
  const queued = await host.wait(
    (m) => m.type === "snapshot" && m.view.runs.length === 2,
  );
  host.send({ type: "cancel", runId: queued.view.runs[1].id });
  await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[1]?.status === "interrupted",
  );
  for (let i = 0; i < 4; i++) {
    const id = crypto.randomUUID();
    connector.send({
      type: "event",
      id,
      runId: run.runId,
      event: { kind: "activity", text: "x".repeat(16000) },
    });
    await connector.wait((m) => m.type === "ack" && m.id === id);
  }
  // Repeated large outputs must not exceed the materialized snapshot budget.
  for (let i = 0; i < 4; i++) {
    const id = crypto.randomUUID();
    connector.send({
      type: "event",
      id,
      runId: run.runId,
      event: { kind: "diff", text: String(i).repeat(100000) },
    });
    await connector.wait((m) => m.type === "ack" && m.id === id);
  }
  // Activity records accumulate while the latest diff is replaced.
  for (let i = 0; i < 10; i++) {
    const id = crypto.randomUUID();
    connector.send({
      type: "event",
      id,
      runId: run.runId,
      event: { kind: "activity", text: "x".repeat(16000) },
    });
    await connector.wait((m) => m.type === "ack" && m.id === id);
  }
  const truncated = await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[0]?.truncated,
  );
  assert.ok(JSON.stringify(truncated.view).length < 245000);
  connector.send({
    type: "event",
    id: crypto.randomUUID(),
    runId: run.runId,
    event: { kind: "done", status: "completed" },
  });
  await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[0]?.status === "completed",
  );
});

test("teammates can chat offline but agent requests require a connected agent", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  g.peer.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Plan before connecting",
  });
  await host.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.messages.some((x: any) => x.text === "Plan before connecting"),
  );
  g.peer.send(ask("Do not queue without an agent"));
  await g.peer.wait(
    (m) =>
      m.type === "error" &&
      m.message === "Connect an agent before sending requests.",
  );
  host.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Still chatting",
  });
  const snapshot = await host.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.messages.some((x: any) => x.text === "Still chatting"),
  );
  assert.equal(snapshot.view.runs.length, 0);
  assert.equal(snapshot.view.messages.length, 2);
});

async function issuePairing() {
  const response = await fetch(`${origin}/api/pairings`, {
    method: "POST",
    body: JSON.stringify({ repository: "Test workspace", adapter: "demo" }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as {
    code: string;
    deviceSecret: string;
    expiresIn: number;
  };
}
async function pollPairing(
  code: string,
  deviceSecret: string,
  action = "poll",
) {
  return fetch(`${origin}/api/pairings/${code}/${action}`, {
    method: "POST",
    body: JSON.stringify({ deviceSecret }),
  });
}
test("one-time pairing requires the host and device secret, and preserves manual connection credentials", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  const pairing = await issuePairing();
  assert.equal(pairing.expiresIn, 600);
  assert.equal(
    (await pollPairing(pairing.code, crypto.randomUUID())).status,
    403,
  );
  assert.equal(
    (
      (await (
        await pollPairing(pairing.code, pairing.deviceSecret)
      ).json()) as any
    ).status,
    "pending",
  );
  assert.equal(
    (await pollPairing(pairing.code, pairing.deviceSecret, "confirm")).status,
    403,
  );
  g.peer.send({ type: "pair", code: pairing.code });
  await g.peer.wait(
    (m) => m.type === "error" && m.message.includes("Only the host"),
  );
  host.send({ type: "pair", code: pairing.code.toLowerCase() });
  await host.wait(
    (m) => m.type === "paired" && m.repository === "Test workspace",
  );
  const approved = (await (
    await pollPairing(pairing.code, pairing.deviceSecret)
  ).json()) as any;
  assert.equal(approved.status, "approved");
  assert.equal(approved.connection.roomId, room.roomId);
  assert.notEqual(approved.connection.connectorToken, room.connectorToken);
  // An uncertain HTTP response may be retried by the same device until it confirms persistence.
  const retry = (await (
    await pollPairing(pairing.code, pairing.deviceSecret)
  ).json()) as any;
  assert.deepEqual(retry.connection, approved.connection);
  const other = await create();
  other.host.send({ type: "pair", code: pairing.code });
  await other.host.wait(
    (m) => m.type === "error" && m.message.includes("already used"),
  );
  const paired = await new Peer(
    room.roomId,
    approved.connection.connectorToken,
  ).ready();
  paired.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await paired.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  const response = await pollPairing(
    pairing.code,
    pairing.deviceSecret,
    "confirm",
  );
  assert.equal(response.status, 200);
  const consumed = (await (
    await pollPairing(pairing.code, pairing.deviceSecret)
  ).json()) as any;
  assert.equal(consumed.status, "consumed");
  assert.equal(consumed.connection, undefined);
  host.send(ask("Test paired connector"));
  const run = await paired.wait((m) => m.type === "run");
  paired.send({
    type: "event",
    id: crypto.randomUUID(),
    runId: run.runId,
    event: { kind: "done", status: "completed" },
  });
  await host.wait(
    (m) => m.type === "snapshot" && m.view.runs[0]?.status === "completed",
  );
  paired.ws.close();
  await host.wait(
    (m) =>
      m.type === "snapshot" &&
      !m.view.connectorOnline &&
      m.view.runs.length === 1,
  );
  const manual = await new Peer(room.roomId, room.connectorToken).ready();
  manual.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await manual.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
});
test("two rooms cannot claim the same pairing code, and host attempts are limited", async () => {
  const first = await create(),
    second = await create(),
    pairing = await issuePairing();
  first.host.send({ type: "pair", code: pairing.code });
  second.host.send({ type: "pair", code: pairing.code });
  const results = await Promise.all([
    first.host.wait((m) => m.type === "paired" || m.type === "error"),
    second.host.wait((m) => m.type === "paired" || m.type === "error"),
  ]);
  assert.equal(results.filter((m) => m.type === "paired").length, 1);
  assert.equal(results.filter((m) => m.type === "error").length, 1);
  const limited = await create();
  for (let i = 0; i < 5; i++) {
    limited.host.send({ type: "pair", code: "ZZZZZZZZ" });
    await limited.host.wait(
      (m) => m.type === "error" && m.message.includes("not found"),
    );
  }
  limited.host.send({ type: "pair", code: pairing.code });
  await limited.host.wait(
    (m) =>
      m.type === "error" && m.message.includes("Too many pairing attempts"),
  );
  const expired = (await (
    await pollPairing("YYYY-YYYY", pairing.deviceSecret)
  ).json()) as any;
  assert.equal(expired.status, "expired");
});

test("invited guests can join and chat through the configured tunnel origin", async () => {
  const { room, host } = await create();
  host.send({ type: "invite", name: "Remote guest" });
  const invite = await host.wait((m) => m.type === "invite");
  const headers = {
    Host: developmentTunnelHost,
    Origin: developmentTunnelOrigin,
    "Content-Type": "application/json",
  };
  const response = await fetch(`${origin}/api/rooms/${room.roomId}/join`, {
    method: "POST",
    headers,
    body: JSON.stringify({ token: invite.token }),
  });
  assert.equal(response.status, 200);
  const joined = (await response.json()) as any;
  const remote = await new Peer(
    room.roomId,
    joined.guestToken,
    headers,
  ).ready();
  remote.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Joined through the tunnel",
  });
  await host.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.messages.some((x: any) => x.text === "Joined through the tunnel"),
  );
  const createRemote = await fetch(`${origin}/api/rooms`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Remote host" }),
  });
  assert.equal(createRemote.status, 201);
  const hostile = await fetch(`${origin}/api/health`, {
    headers: {
      Host: developmentTunnelHost,
      Origin: "https://untrusted.example",
    },
  });
  assert.equal(hostile.status, 403);
});

test("typing is attributed by the server, scoped to a channel, and cleared on send or disconnect", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  g.peer.send({
    type: "typing",
    channel: "team",
    active: true,
    name: "Impersonated host",
    participantId: "fake",
  });
  const indicator = await host.wait(
    (m) =>
      m.type === "typing" &&
      m.participants.some((p: any) => p.name === "Guest"),
  );
  assert.equal(indicator.participants.length, 1);
  assert.equal(indicator.participants[0].channel, "team");
  assert.ok(indicator.participants[0].expiresAt > Date.now());
  assert.equal(JSON.stringify(indicator).includes("Impersonated"), false);
  const self = await g.peer.wait((m) => m.type === "typing");
  assert.deepEqual(self.participants, []);
  const later = await new Peer(room.roomId, room.hostToken).ready();
  await later.wait(
    (m) =>
      m.type === "typing" &&
      m.participants.some((p: any) => p.name === "Guest"),
  );
  g.peer.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Finished typing",
  });
  await host.wait((m) => m.type === "typing" && m.participants.length === 0);
  const snapshot = await host.wait(
    (m) => m.type === "snapshot" && m.view.messages.length === 1,
  );
  assert.equal(snapshot.view.messages[0].text, "Finished typing");
  assert.equal(snapshot.view.runs.length, 0);
  assert.equal("typing" in snapshot.view, false);
  g.peer.send({ type: "typing", channel: "team", active: true });
  await host.wait((m) => m.type === "typing" && m.participants.length === 1);
  g.peer.ws.close();
  await host.wait((m) => m.type === "typing" && m.participants.length === 0);
});
test("typing switches channels, excludes connectors, and stops explicitly", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  const connector = await new Peer(room.roomId, room.connectorToken).ready();
  connector.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await connector.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  g.peer.send({ type: "typing", channel: "team", active: true });
  await host.wait(
    (m) =>
      m.type === "typing" &&
      m.participants.some((p: any) => p.channel === "team"),
  );
  g.peer.send({ type: "typing", channel: "agent", active: true });
  const switched = await host.wait(
    (m) =>
      m.type === "typing" &&
      m.participants.some((p: any) => p.channel === "agent"),
  );
  assert.equal(switched.participants.length, 1);
  connector.send({ type: "typing", channel: "team", active: true });
  await connector.wait((m) => m.type === "error");
  g.peer.send({ type: "typing", channel: "agent", active: false });
  await host.wait((m) => m.type === "typing" && m.participants.length === 0);
});

test("email invitations are host-only, previewable, idempotent, and redeemable", async () => {
  const { room, host } = await create();
  const g = await guest(room, host);
  const action = {
    type: "invite",
    id: crypto.randomUUID(),
    name: "Email guest",
    email: "guest@example.test",
    origin: developmentTunnelOrigin,
  };
  g.peer.send(action);
  await g.peer.wait(
    (m) => m.type === "error" && m.message.includes("Only the host"),
  );
  host.send(action);
  const invitation = await host.wait(
    (m) => m.type === "invite" && m.email === "guest@example.test",
  );
  assert.equal(invitation.delivery, "preview");
  assert.ok(invitation.message.includes("No email was sent"));
  assert.equal(invitation.preview.from.email, "invites@rudala.com");
  assert.ok(
    invitation.preview.text.includes(
      `${developmentTunnelOrigin}/#join/${room.roomId}/${invitation.token}`,
    ),
  );
  host.send(action);
  await host.wait(
    (m) =>
      m.type === "emailInvite" && m.id === action.id && m.status === "preview",
  );
  host.send({ ...action, id: crypto.randomUUID() });
  await host.wait((m) => m.type === "error" && m.message.includes("just sent"));
  const response = await fetch(`${origin}/api/rooms/${room.roomId}/join`, {
    method: "POST",
    body: JSON.stringify({ token: invitation.token }),
  });
  assert.equal(response.status, 200);
  const result = (await response.json()) as any;
  const recipient = await new Peer(room.roomId, result.guestToken).ready();
  recipient.send({
    type: "message",
    id: crypto.randomUUID(),
    mode: "discuss",
    text: "Joined from email",
  });
  const snapshot = await host.wait(
    (m) =>
      m.type === "snapshot" &&
      m.view.messages.some((x: any) => x.text === "Joined from email"),
  );
  assert.equal(JSON.stringify(snapshot).includes("guest@example.test"), false);
  host.send({
    ...action,
    id: crypto.randomUUID(),
    email: "other@example.test",
    origin: "https://wrong.example",
  });
  await host.wait(
    (m) => m.type === "error" && m.message.includes("configured public"),
  );
});

test("anonymous public hosts can create rooms and register room-specific pairing codes", async () => {
  const headers = {
    Host: developmentTunnelHost,
    Origin: developmentTunnelOrigin,
    "Content-Type": "application/json",
  };
  const response = await fetch(`${origin}/api/rooms`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Anonymous host" }),
  });
  assert.equal(response.status, 201);
  const room = (await response.json()) as any;
  const host = await new Peer(room.roomId, room.hostToken, headers).ready();
  const registration = await fetch(`${origin}/api/pairings`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      repository: "Cloud workspace",
      adapter: "demo",
      roomId: room.roomId,
    }),
  });
  assert.equal(registration.status, 201);
  const pairing = (await registration.json()) as any;
  const other = await create();
  other.host.send({ type: "pair", code: pairing.code });
  await other.host.wait(
    (m) => m.type === "error" && m.message.includes("different room"),
  );
  host.send({ type: "pair", code: pairing.code });
  await host.wait((m) => m.type === "paired");
  const approved = (await (
    await pollPairing(pairing.code, pairing.deviceSecret)
  ).json()) as any;
  assert.equal(approved.connection.roomId, room.roomId);
  const connector = await new Peer(
    room.roomId,
    approved.connection.connectorToken,
    headers,
  ).ready();
  connector.send({ type: "ready", activeRunId: null, adapter: "demo" });
  await host.wait((m) => m.type === "snapshot" && m.view.connectorOnline);
  const bad = await fetch(`${origin}/api/pairings`, {
    method: "POST",
    headers: { Origin: "https://other.example" },
    body: JSON.stringify({ repository: "No", adapter: "demo" }),
  });
  assert.equal(bad.status, 403);
});
