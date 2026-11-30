import { useContext } from "react";
import { presenceStatus, type PresenceInfo } from "@gamenite/shared";
import { TimeContext } from "../contexts/TimeContext.tsx";
import useTimeSince from "../hooks/useTimeSince.ts";
import "./PresenceStatus.css";

/**
 * Formats how long a player has been inactive: minutes for the first hour,
 * then hours.
 * @param ms - How long they have been inactive, in milliseconds
 */
function formatInactive(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

interface PresenceStatusProps {
  presence?: PresenceInfo;
  dotOnly?: boolean;
}

/**
 * A colored dot and label for a player's presence: green "Online", yellow
 * "Inactive for X minutes", or red "Last online X ago". Shows nothing until
 * the presence has loaded.
 * - `presence`: the player's presence, or undefined while it loads
 * - `dotOnly`: show just the dot, with the label as a tooltip and for screen
 *   readers, for tight spaces like the chat list
 */
export default function PresenceStatus({ presence, dotOnly = false }: PresenceStatusProps) {
  const now = useContext(TimeContext);
  const timeSince = useTimeSince();
  if (!presence) return null;

  const status = presenceStatus(presence, now);
  const lastActiveMs = presence.lastActiveAt?.getTime() ?? now.getTime();

  let label: string;
  if (status === "online") {
    label = "Online";
  } else if (status === "idle") {
    label = `Inactive for ${formatInactive(now.getTime() - lastActiveMs)}`;
  } else {
    label = presence.lastActiveAt ? `Last online ${timeSince(presence.lastActiveAt)}` : "Offline";
  }

  if (dotOnly) {
    return (
      <span className={`presenceStatus ${status}`} role="img" aria-label={label} title={label}>
        <span className="presenceDot" />
      </span>
    );
  }

  return (
    <span className={`presenceStatus ${status}`}>
      <span className="presenceDot" aria-hidden="true" />
      {label}
    </span>
  );
}
