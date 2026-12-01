import { developmentTunnelOrigin } from "../shared/dev-hosts";
import { z } from "zod";
import { invitationLink } from "../shared/invitation";
export interface InvitationEmail {
  from: { email: string; name: string };
  to: string;
  subject: string;
  text: string;
  html: string;
}
export class EmailDeliveryError extends Error {}
export function buildInvitationEmail(input: {
  from: string;
  to: string;
  hostName: string;
  guestName: string;
  link: string;
}): InvitationEmail {
  const escape = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c]!,
    );
  const host = input.hostName.replace(/[\r\n]+/g, " ");
  return {
    from: { email: input.from, name: "Agent Community" },
    to: input.to,
    subject: `${host} invited you to a coding session`,
    text: `Hi ${input.guestName},\n\n${input.hostName} invited you to join their Agent Community room.\n\nJoin the room: ${input.link}\n\nThis invitation can be used once and expires in 15 minutes. If you were not expecting it, you can ignore this email.`,
    html: `<!doctype html><html><body style="margin:0;background:#f5f5fa;font-family:Arial,sans-serif;color:#242735"><main style="max-width:480px;margin:32px auto;padding:32px;background:#fff;border:1px solid #e7e8ef;border-radius:12px"><p style="font-size:13px;color:#77718e">Agent Community</p><h1 style="font-size:22px">Join your teammate</h1><p>Hi ${escape(input.guestName)},</p><p>${escape(input.hostName)} invited you to join their coding session.</p><p style="margin:28px 0"><a href="${escape(input.link)}" style="background:#5c5bd5;color:white;text-decoration:none;padding:12px 18px;border-radius:7px">Join room</a></p><p style="font-size:12px;color:#858498">This invitation can be used once and expires in 15 minutes.</p><p style="font-size:12px;color:#858498">If the button does not work, open this link:<br><a href="${escape(input.link)}">${escape(input.link)}</a></p><p style="font-size:12px;color:#858498">If you were not expecting this invitation, you can ignore it.</p></main></body></html>`,
  };
}
export function emailInviteLink(
  origin: string,
  configuredOrigin: string,
  roomId: string,
  token: string,
) {
  const supplied = new URL(origin),
    configured = new URL(configuredOrigin || developmentTunnelOrigin);
  if (supplied.origin !== configured.origin || configured.protocol !== "https:")
    throw new Error(
      "Email invitations must use the configured public app address.",
    );
  return invitationLink(configured.origin, roomId, token);
}
export async function sendInvitationEmail(
  env: Pick<Env, "RESEND_API_KEY" | "EMAIL_FROM" | "EMAIL_MODE">,
  input: {
    email: string;
    hostName: string;
    guestName: string;
    link: string;
    roomId: string;
    requestId: string;
  },
  request: typeof fetch = fetch,
) {
  if (env.EMAIL_MODE === "disabled")
    throw new EmailDeliveryError(
      "Email delivery is not configured yet. You can copy the invitation link instead.",
    );
  if (!["preview", "live"].includes(env.EMAIL_MODE))
    throw new Error("Invalid email delivery configuration.");
  const from = z.string().email().parse(env.EMAIL_FROM);
  const message = buildInvitationEmail({ from, to: input.email, ...input });
  if (env.EMAIL_MODE === "preview")
    return { status: "preview" as const, preview: message };
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey || apiKey === "replace-with-your-resend-api-key")
    throw new EmailDeliveryError(
      "The Resend API key is not configured. Copy the invitation link instead.",
    );
  let response: Response;
  try {
    response = await request("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "agent-community/0.1.0",
        "Idempotency-Key": `room-invite/${input.roomId}/${input.requestId}`,
      },
      body: JSON.stringify({
        from: `${message.from.name} <${message.from.email}>`,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
  } catch {
    throw new EmailDeliveryError(
      "Could not confirm delivery with Resend. The email may have been accepted; copy the invitation link instead.",
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    const message =
      response.status === 401
        ? "Resend rejected the API key."
        : response.status === 403
          ? "Resend rejected the sender or API key. Verify rudala.com and key permissions."
          : response.status === 429
            ? "Resend is rate limiting invitations. Wait before retrying."
            : "Resend could not accept the invitation.";
    throw new EmailDeliveryError(
      message + " Copy the invitation link instead.",
    );
  }
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new EmailDeliveryError(
      "Resend returned an unreadable response. The email may have been accepted; copy the invitation link.",
    );
  }
  const parsed = z.object({ id: z.string().min(1) }).safeParse(result);
  if (!parsed.success)
    throw new EmailDeliveryError(
      "Resend did not confirm the message ID. The email may have been accepted; copy the invitation link.",
    );
  return { status: "accepted" as const, messageId: parsed.data.id };
}
