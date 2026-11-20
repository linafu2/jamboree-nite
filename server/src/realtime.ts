import { type NotificationInfo } from "@gamenite/shared";
import { type GameServer } from "./types.ts";

let io: GameServer | null = null;

/**
 * Stores the socket server so REST controllers can send live updates.
 * Called once when the server starts.
 * @param server - The socket server
 */
export function setSocketServer(server: GameServer) {
  io = server;
}

/**
 * Tells players to reload their conversation lists after a chat changes, and
 * stops sending the chat's messages to players who are no longer in it.
 * @param chatId - The chat that changed
 * @param notify - User ids of the chat's current members
 * @param removed - User ids of players who were removed or left
 */
export function notifyConversationChange(chatId: string, notify: string[], removed: string[] = []) {
  if (!io) return;
  for (const userId of removed) {
    io.in(`user:${userId}`).socketsLeave(chatId);
  }
  for (const userId of [...notify, ...removed]) {
    io.to(`user:${userId}`).emit("conversationUpdated", { chatId });
  }
}

/**
 * Sends each user their new notification, on every page they have open.
 * Users who aren't logged in get nothing now, and see the notification the
 * next time their notifications are loaded.
 * @param notifications - Each recipient's user id and their new notification
 */
export function sendNotifications(
  notifications: { userId: string; notification: NotificationInfo }[],
) {
  if (!io) return;
  for (const { userId, notification } of notifications) {
    io.to(`user:${userId}`).emit("notificationNew", notification);
  }
}
