import {
  type MessageInfo,
  type NotificationInfo,
  type TournamentChatInfo,
  type TournamentGamePreview,
  type TournamentInfo,
  type TournamentLeaderboard,
} from "@gamenite/shared";
import { type GameServer, type GameViewUpdates } from "./types.ts";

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
 * Each active game player gets a dedicated room that sends messages
 * to just their socket connections. This function derives that room name from
 * the game id and the user id.
 *
 * @param gameId - the game id, also the 'base' room name
 * @param userId - user id (not username!)
 * @returns a room name unique to that game id and user
 */
export function gameUserRoom(gameId: string, userId: string) {
  return `${gameId}-${userId}`;
}

/**
 * Sends a game's new views: the watchers' view to everyone watching it, and
 * each player's own view to that player.
 * @param server - The socket server (the stored one if left out)
 * @param gameId - The game
 * @param updates - The views to send
 */
export function sendGameViewUpdates(
  server: GameServer | null,
  gameId: string,
  updates: GameViewUpdates,
) {
  const sender = server ?? io;
  if (!sender) return;
  sender.to(gameId).emit("gameStateUpdated", { ...updates.watchers, forPlayer: false });
  for (const { userId, view } of updates.players) {
    sender.to(gameUserRoom(gameId, userId)).emit("gameStateUpdated", { ...view, forPlayer: true });
  }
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

/**
 * The socket room for everyone viewing a tournament's lobby or live lobby
 * @param tournamentId - The tournament
 */
export function tournamentRoom(tournamentId: string): string {
  return `tournament:${tournamentId}`;
}

/**
 * Sends a tournament's latest state to everyone viewing its lobby or live lobby.
 * @param tournament - The tournament, as it is now
 */
export function sendTournamentUpdate(tournament: TournamentInfo) {
  if (!io) return;
  io.to(tournamentRoom(tournament.tournamentId)).emit("tournamentUpdated", tournament);
}

/**
 * Sends the latest preview of a tournament game to everyone viewing the
 * tournament's live lobby.
 * @param tournamentId - The tournament the game is part of
 * @param game - The game's preview, as it is now
 */
export function sendTournamentGameUpdate(tournamentId: string, game: TournamentGamePreview) {
  if (!io) return;
  io.to(tournamentRoom(tournamentId)).emit("tournamentGameUpdated", { tournamentId, game });
}

/**
 * Sends a tournament's latest leaderboard to everyone viewing its live lobby.
 * @param leaderboard - The leaderboard, as it is now
 */
export function sendTournamentLeaderboardUpdate(leaderboard: TournamentLeaderboard) {
  if (!io) return;
  io.to(tournamentRoom(leaderboard.tournamentId)).emit("tournamentLeaderboardUpdated", leaderboard);
}

/**
 * Delivers a message the server posted in a chat, as if a member had sent it:
 * to everyone viewing the chat, and to every member's conversation list.
 * @param chatId - The chat the message was posted in
 * @param message - The message
 * @param memberIds - User ids of the chat's members
 */
export function sendChatMessage(chatId: string, message: MessageInfo, memberIds: string[]) {
  if (!io) return;
  io.to(chatId).emit("chatNewMessage", { chatId, message });
  for (const userId of memberIds) {
    io.to(`user:${userId}`).emit("conversationUpdated", { chatId });
  }
}

/**
 * Tells a user their standing in a tournament's chat changed, such as being
 * muted, on every page they have open
 * @param userId - The user
 * @param info - The chat, as they now see it
 */
export function sendTournamentChatUpdate(userId: string, info: TournamentChatInfo) {
  if (!io) return;
  io.to(`user:${userId}`).emit("tournamentChatUpdated", info);
}
