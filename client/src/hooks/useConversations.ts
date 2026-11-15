import { useCallback, useEffect, useState } from "react";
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

  /** Loads the conversation list */
  const reload = useCallback(
    () =>
      getConversations(auth)
        .then((list) => {
          setConversations(list);
          setErr(null);
        })
        .catch((e: unknown) => {
          setErr(e instanceof Error ? e.message : "Something went wrong");
        }),
    [auth],
  );

  useEffect(() => {
    const handleUpdate = () => void reload();
    socket.on("conversationUpdated", handleUpdate);
    socket.emit("userSubscribe", { auth, payload: null });

    getConversations(auth)
      .then((list) => {
        setConversations(list);
        setErr(null);
      })
      .catch((e: unknown) => {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      });

    return () => {
      socket.off("conversationUpdated", handleUpdate);
    };
  }, [auth, socket, reload, refreshKey]);

  return { conversations, error, reload };
}
