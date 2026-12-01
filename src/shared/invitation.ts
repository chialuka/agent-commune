import { z } from "zod";
const invitationSchema = z.object({
  roomId: z.string().uuid(),
  token: z.string().min(16).max(200),
});
export function parseInvitation(value: string) {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Paste the full invitation link from the room host.");
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Use an HTTP or HTTPS invitation link.");
  const parts = url.hash.slice(1).split("/");
  if (parts.length !== 3 || parts[0] !== "join")
    throw new Error(
      "This is not a room invitation. Ask the host for a link from Members.",
    );
  const result = invitationSchema.safeParse({
    roomId: parts[1],
    token: parts[2],
  });
  if (!result.success)
    throw new Error("This invitation link is incomplete or invalid.");
  return result.data;
}
export function invitationLink(origin: string, roomId: string, token: string) {
  const url = new URL(origin);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Use an HTTP or HTTPS invitation address.");
  return `${url.origin}/#join/${roomId}/${token}`;
}
