/**
 * Whether a player is using the site right now.
 * - `online`: connected, and active in the last few minutes
 * - `idle`: connected, but hasn't touched the page for a while
 * - `offline`: no pages open
 */
export type PresenceStatus = "online" | "idle" | "offline";

/** How long a connected player can go without activity before they count as idle */
export const IDLE_AFTER_MS = 5 * 60 * 1000;

/**
 * A player's presence, as the server reports it.
 * - `username`: the player
 * - `connected`: has the site open on at least one page
 * - `lastActiveAt`: the last time they interacted with the site, or null if never
 */
export interface PresenceInfo {
  username: string;
  connected: boolean;
  lastActiveAt: Date | null;
}

/**
 * Works out a player's status from their presence.
 * @param presence - The player's presence
 * @param now - The current time
 * @returns online, idle, or offline
 */
export function presenceStatus(presence: PresenceInfo, now: Date): PresenceStatus {
  if (!presence.connected) return "offline";
  if (
    presence.lastActiveAt &&
    now.getTime() - presence.lastActiveAt.getTime() < IDLE_AFTER_MS
  ) {
    return "online";
  }
  return "idle";
}