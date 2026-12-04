import { useEffect, useState } from "react";
import type { PresenceInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import { getFriendPresence } from "../services/presenceService.ts";

/** How often to reload friends' presence, in milliseconds */
const RELOAD_MS = 30 * 1000;

/**
 * Custom hook that keeps the presence of the logged-in user's friends up to
 * date by reloading it every so often.
 * @param friendCount - How many friends the user has; the presence reloads
 *   right away when this changes
 * @returns each friend's presence, by username
 */
export default function useFriendPresence(friendCount: number) {
  const auth = useAuth();
  const [presence, setPresence] = useState<Map<string, PresenceInfo>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getFriendPresence(auth)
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
  }, [auth, friendCount]);

  return presence;
}
