import { useCallback, useEffect, useRef, useState } from "react";
import useAuth from "./useAuth";
import type { ConversationSummary } from "@gamenite/shared";
import { getConversations } from "../services/friendService.ts";
import useLoginContext from "./useLoginContext.ts";

/**
 * Custom hook to load the player's conversations.
 * @param refreshKey - Reloads the list whenever it changes, such as the open chat's username
 * @returns An object containing:
 *   - conversations: The conversations, most recent first, or null while loading
 *   - err: The current error message, if any
 */
export default function useConversations(refreshKey?: string) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [error, setErr] = useState<string | null>(null);

  const latestLoad = useRef(0);

  /** Loads the conversation list */
  const reload = useCallback(() => {
    latestLoad.current += 1;
    const thisLoad = latestLoad.current;
    return getConversations(auth)
      .then((list) => {
        if (thisLoad !== latestLoad.current) return;
        setConversations(list);
        setErr(null);
      })
      .catch((e: unknown) => {
        if (thisLoad !== latestLoad.current) return;
        setErr(e instanceof Error ? e.message : "Something went wrong");
      });
  }, [auth]);

  useEffect(() => {
    const handleUpdate = () => void reload();
    const subscribe = () => socket.emit("userSubscribe", { auth, payload: null });
    socket.on("conversationUpdated", handleUpdate);
    socket.on("connect", subscribe);

    subscribe();
    handleUpdate();

    return () => {
      socket.off("conversationUpdated", handleUpdate);
      socket.off("connect", subscribe);
    };
  }, [auth, socket, reload, refreshKey]);

  return { conversations, error, reload };
}
