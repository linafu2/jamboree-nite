import { z } from "zod";
import type { SafeUserInfo } from "./user.types.ts";

/**
 * Represents a notification as exposed to the client. Right now the only
 * kind is a tournament invite.
 * - `notificationId`: database key
 * - `kind`: what the notification is about
 * - `sentBy`: the host or cohost who sent the invite
 * - `tournamentId`: the tournament the invite is for
 * - `inviteId`: the invite that was sent
 * - `chatPath`: the app route of the chat the invite was sent in
 * - `createdAt`: when the notification was made
 */
export interface NotificationInfo {
  notificationId: string;
  kind: "tournamentInvite";
  sentBy: SafeUserInfo;
  tournamentId: string;
  inviteId: string;
  chatPath: string;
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
