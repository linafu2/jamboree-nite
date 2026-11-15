import { useEffect } from "react";
import type { ChatNewMessagePayload } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useLoginContext from "./useLoginContext.ts";

/**
 * Keeps a private chat marked as read while it's open, including messages
 * that arrive while the player is looking at it.
 * @param chatId - The open chat, or null while it's loading
 */
export default function useMarkChatRead(chatId: string | null) {
  const auth = useAuth();
  const { socket } = useLoginContext();

  useEffect(() => {
    if (!chatId) return;
    const markRead = () => socket.emit("chatRead", { auth, payload: chatId });
    const handleNewMessage = (payload: ChatNewMessagePayload) => {
      if (payload.chatId === chatId) markRead();
    };

    markRead();
    socket.on("chatNewMessage", handleNewMessage);
    return () => {
      socket.off("chatNewMessage", handleNewMessage);
    };
  }, [auth, chatId, socket]);
}
