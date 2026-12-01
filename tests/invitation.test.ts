import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInvitation, invitationLink } from "../src/shared/invitation";
test("public invitation links retain the room and guest capability without depending on localhost", () => {
  const roomId = crypto.randomUUID(),
    token = crypto.randomUUID() + crypto.randomUUID();
  const link = invitationLink("https://public.example", roomId, token);
  assert.equal(new URL(link).origin, "https://public.example");
  assert.deepEqual(parseInvitation(link), { roomId, token });
  assert.deepEqual(
    parseInvitation(`http://localhost:5173/#join/${roomId}/${token}`),
    { roomId, token },
  );
  assert.throws(
    () => parseInvitation("https://public.example"),
    /not a room invitation/,
  );
  assert.throws(() => parseInvitation("bad input"), /full invitation/);
  assert.throws(
    () => parseInvitation("https://public.example/#join/missing/token"),
    /invalid/,
  );
  assert.throws(
    () => parseInvitation(`javascript:alert(1)#join/${roomId}/${token}`),
    /HTTP/,
  );
  assert.throws(
    () => invitationLink("https://user:password@example.test", roomId, token),
    /invitation address/,
  );
});
