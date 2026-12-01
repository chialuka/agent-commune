import { useEffect, useState } from "react";
import type { View } from "../shared/protocol";
function storedCursor(key: string | null) {
  if (!key) return null;
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
export function useUnreadChat(
  view: View | null,
  participantId: string | undefined,
  canRead: boolean,
) {
  const key =
    view && participantId
      ? `community.chat-read:${view.id}:${participantId}`
      : null;
  const [read, setRead] = useState<{
    key: string;
    messageId: string | null;
  } | null>(null);
  const cursor = read?.key === key ? read.messageId : storedCursor(key);
  const messages = view?.messages.filter((m) => m.mode === "discuss") ?? [];
  const lastMessageId = messages.at(-1)?.id ?? null;
  const cursorIndex = cursor ? messages.findIndex((m) => m.id === cursor) : -1;
  const unread =
    !participantId || canRead
      ? 0
      : messages.filter(
          (m, index) => index > cursorIndex && m.authorId !== participantId,
        ).length;
  useEffect(() => {
    if (!canRead || !key || !lastMessageId || cursor === lastMessageId) return;
    try {
      sessionStorage.setItem(key, lastMessageId);
    } catch {
      /* Read state still works in memory if storage is unavailable. */
    }
    setRead({ key, messageId: lastMessageId });
  }, [canRead, key, lastMessageId, cursor]);
  return unread;
}
