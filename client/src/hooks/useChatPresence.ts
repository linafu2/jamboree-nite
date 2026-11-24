import { useEffect, useState } from "react";
import type { PresenceInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import { getChatPresence } from "../services/presenceService.ts";

/** How often to reload chat members' presence, in milliseconds */
const RELOAD_MS = 30 * 1000;

/**
 * Custom hook that keeps the presence of everyone the logged-in user shares
 * a chat with up to date by reloading it every so often.
 * @param refreshKey - Reloads right away whenever this changes, such as when
 *   someone joins or leaves one of the user's chats
 * @returns each person's presence, by username
 */
export default function useChatPresence(refreshKey: string) {
  const auth = useAuth();
  const [presence, setPresence] = useState<Map<string, PresenceInfo>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getChatPresence(auth)
        .then((list) => {
          if (!cancelled) setPresence(new Map(list.map((p) => [p.username, p])));
        })
        .catch(() => {
          // Keep the last statuses we had; the next reload will try again
        });

    void load();
    const timer = setInterval(() => void load(), RELOAD_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [auth, refreshKey]);

  return presence;
}
