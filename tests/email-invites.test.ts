import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildInvitationEmail,
  emailInviteLink,
  sendInvitationEmail,
} from "../src/worker/email-invites";
const input = {
  email: "guest@example.test",
  hostName: "Host",
  guestName: "Guest",
  link: "https://room.example/#join/room/token",
  roomId: crypto.randomUUID(),
  requestId: crypto.randomUUID(),
};
function environment(
  mode: string,
  key = "re_test_only",
): Pick<Env, "RESEND_API_KEY" | "EMAIL_FROM" | "EMAIL_MODE"> {
  return {
    RESEND_API_KEY: key,
    EMAIL_FROM: "invites@rudala.com",
    EMAIL_MODE: mode,
  };
}
test("email invitations escape content and include plain text, a one-time link and Rudala sender", () => {
  const mail = buildInvitationEmail({
    from: "invites@rudala.com",
    to: input.email,
    hostName: "Host\r\nInjected",
    guestName: "<img src=x onerror=alert(1)>",
    link: input.link,
  });
  assert.deepEqual(mail.from, {
    email: "invites@rudala.com",
    name: "Agent Community",
  });
  assert.equal(mail.to, input.email);
  assert.equal(mail.subject.includes("\n"), false);
  assert.ok(mail.html.includes("&lt;img"));
  assert.equal(mail.html.includes("<img"), false);
  assert.ok(mail.text.includes(input.link));
  assert.ok(mail.text.includes("15 minutes"));
  assert.throws(
    () =>
      emailInviteLink(
        "https://elsewhere.example",
        "https://room.example",
        "id",
        "token",
      ),
    /configured public/,
  );
});
test("live Resend requests carry the sender, secret, text and stable idempotency key", async () => {
  const requests: { url: unknown; options: RequestInit | undefined }[] = [];
  const transport: typeof fetch = async (url, options) => {
    requests.push({ url, options });
    return Response.json({ id: "mail-123" });
  };
  const result = await sendInvitationEmail(
    environment("live"),
    input,
    transport,
  );
  assert.deepEqual(result, { status: "accepted", messageId: "mail-123" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.resend.com/emails");
  const options = requests[0].options!;
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  const headers = new Headers(options.headers);
  assert.equal(headers.get("Authorization"), "Bearer re_test_only");
  assert.equal(headers.get("User-Agent"), "agent-community/0.1.0");
  assert.equal(
    headers.get("Idempotency-Key"),
    `room-invite/${input.roomId}/${input.requestId}`,
  );
  const body = JSON.parse(String(options.body));
  assert.equal(body.from, "Agent Community <invites@rudala.com>");
  assert.deepEqual(body.to, [input.email]);
  assert.ok(body.html.includes(input.link));
  assert.ok(body.text.includes(input.link));
  assert.equal("requestId" in body, false);
  await sendInvitationEmail(environment("live"), input, transport);
  assert.equal(
    new Headers(requests[1].options?.headers).get("Idempotency-Key"),
    headers.get("Idempotency-Key"),
  );
});
test("Resend failures are safe and never treated as successful delivery", async () => {
  for (const status of [401, 403, 429, 500]) {
    await assert.rejects(
      sendInvitationEmail(environment("live"), input, async () =>
        Response.json(
          { message: "private provider content re_test_only" },
          { status },
        ),
      ),
      (error) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes("Resend"));
        assert.equal(error.message.includes("private provider content"), false);
        assert.equal(error.message.includes("re_test_only"), false);
        return true;
      },
    );
  }
  await assert.rejects(
    sendInvitationEmail(environment("live"), input, async () => {
      throw new TypeError("network error re_test_only");
    }),
    /may have been accepted/,
  );
  await assert.rejects(
    sendInvitationEmail(environment("live"), input, async () =>
      Response.json({}),
    ),
    /message ID/,
  );
  await assert.rejects(
    sendInvitationEmail(
      environment("live"),
      input,
      async () => new Response("not-json"),
    ),
    /unreadable/,
  );
});
test("preview, disabled mode, and missing API keys never make network requests", async () => {
  let sends = 0;
  const transport: typeof fetch = async () => {
    sends++;
    return Response.json({ id: "unexpected" });
  };
  const preview = await sendInvitationEmail(
    environment("preview", ""),
    input,
    transport,
  );
  assert.equal(preview.status, "preview");
  await assert.rejects(
    sendInvitationEmail(environment("disabled", ""), input, transport),
    /not configured/,
  );
  await assert.rejects(
    sendInvitationEmail(environment("live", ""), input, transport),
    /API key is not configured/,
  );
  assert.equal(sends, 0);
});
