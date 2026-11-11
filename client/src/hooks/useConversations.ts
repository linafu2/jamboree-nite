import { useEffect, useState } from "react";
import useAuth from "./useAuth";
import type { ConversationSummary } from "@gamenite/shared";
import { getConversations } from "../services/friendService.ts";

/**
 * Custom hook to load the player's conversations.
 * @returns An object containing:
 *   - conversations: The conversations, most recent first, or null while loading
 *   - err: The current error message, if any
 */
export default function useConversations() {
  const auth = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [error, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setConversations(await getConversations(auth));
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong");
      }
    };
    void load();
  }, [auth]);

  return { conversations, error };
}
