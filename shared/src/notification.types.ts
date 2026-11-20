import { z } from "zod";
import type { SafeUserInfo } from "./user.types.ts";

/**
 * What a notification is about.
 * - `tournamentInvite`: a host sent you an invite link in a chat
 * - `tournamentAccepted`: a host moved you into a tournament's contestants
 * - `tournamentWaitlisted`: a host accepted your request to join, but the
 *   contestants were full, so you are on the waitlist
 * - `tournamentRemoved`: a host took you off a tournament's waitlist
 * - `tournamentRequestDeclined`: a host turned down your request to join
 */
export type NotificationKind =
  | "tournamentInvite"
  | "tournamentAccepted"
  | "tournamentWaitlisted"
  | "tournamentRemoved"
  | "tournamentRequestDeclined";

/**
 * Represents a notification as exposed to the client.
 * - `notificationId`: database key
 * - `kind`: what the notification is about
 * - `sentBy`: the host or cohost who caused it
 * - `tournamentId`: the tournament it is about
 * - `tournamentName`: that tournament's name, or "a tournament" if it was deleted
 * - `inviteId`: for an invite, the invite that was sent
 * - `link`: the app route to open: the chat an invite was sent in, or the
 *   tournament's lobby
 * - `createdAt`: when the notification was made
 */
export interface NotificationInfo {
  notificationId: string;
  kind: NotificationKind;
  sentBy: SafeUserInfo;
  tournamentId: string;
  tournamentName: string;
  inviteId?: string;
  link: string;
  createdAt: Date;
}

/*** TYPES USED IN THE NOTIFICATION API ***/

/**
 * A request naming one of the user's notifications, used to delete it.
 * - `notificationId`: the notification to delete
 */
export type NotificationAction = z.infer<typeof zNotificationAction>;
export const zNotificationAction = z.object({
  notificationId: z.string().min(1),
});
