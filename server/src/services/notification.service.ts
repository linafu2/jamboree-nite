import { type NotificationInfo, type NotificationKind } from "@gamenite/shared";
import { getChatMemberIds } from "./chat.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { type UserWithId } from "../types.ts";
import { type NotificationRecord } from "../models.ts";
import { NotificationRepo, TournamentInviteRepo, TournamentRepo } from "../repository.ts";

/**
 * Expand a stored notification
 *
 * @param notificationId - Valid notification id
 * @param notification - The stored notification
 * @returns the expanded notification info object
 */
async function populateNotificationInfo(
  notificationId: string,
  notification: NotificationRecord,
): Promise<NotificationInfo> {
  const sentBy = await populateSafeUserInfo(notification.sentBy);
  const tournament = await TournamentRepo.find(notification.tournamentId);
  const shared = {
    notificationId,
    sentBy,
    tournamentId: notification.tournamentId,
    tournamentName: tournament?.tournamentName ?? "a tournament",
    createdAt: new Date(notification.createdAt),
  };
  if (notification.kind === "tournamentGameReady") {
    return { ...shared, kind: notification.kind, link: `/game/${notification.gameId}` };
  }
  if (notification.kind !== "tournamentInvite") {
    return {
      ...shared,
      kind: notification.kind,
      link: `/tournament/${notification.tournamentId}`,
    };
  }
  return {
    ...shared,
    kind: notification.kind,
    inviteId: notification.inviteId,
    link:
      notification.chat.kind === "group"
        ? `/chats/group/${notification.chat.chatId}`
        : `/chats/${sentBy.username}`,
  };
}

/**
 * Makes a notification for each player who was just sent a tournament invite.
 * An invite for one user notifies that user; an invite for a group chat
 * notifies every member of the group. The sender, the tournament's host, and
 * its cohost are never notified.
 *
 * @param sender - The host or cohost who sent the invite
 * @param inviteId - Valid id of the invite that was just created
 * @param createdAt - When the invite was sent
 * @returns each recipient's user id and their new notification
 */
export async function createInviteNotifications(
  sender: UserWithId,
  inviteId: string,
  createdAt: Date,
): Promise<{ userId: string; notification: NotificationInfo }[]> {
  const invite = await TournamentInviteRepo.get(inviteId);
  const tournament = await TournamentRepo.get(invite.tournamentId);
  const organizers = new Set([sender.userId, tournament.host, tournament.coHost]);

  let recipients: string[];
  let chat: Extract<NotificationRecord, { kind: "tournamentInvite" }>["chat"];
  if (invite.audience.kind === "user") {
    recipients = [invite.audience.userId];
    chat = { kind: "direct" };
  } else {
    recipients = (await getChatMemberIds(invite.audience.chatId)) ?? [];
    chat = { kind: "group", chatId: invite.audience.chatId };
  }

  return Promise.all(
    [...new Set(recipients)]
      .filter((userId) => !organizers.has(userId))
      .map(async (userId) => {
        const record: NotificationRecord = {
          userId,
          kind: "tournamentInvite",
          sentBy: sender.userId,
          tournamentId: invite.tournamentId,
          inviteId,
          chat,
          createdAt: createdAt.toISOString(),
        };
        const notificationId = await NotificationRepo.add(record);
        return { userId, notification: await populateNotificationInfo(notificationId, record) };
      }),
  );
}

/**
 * Makes a notification telling a player what a host decided about them in a
 * tournament's lobby, such as moving them off the waitlist.
 *
 * @param senderId - User id of the host or cohost who decided
 * @param userId - The player the decision was about
 * @param kind - What was decided (any kind except `tournamentInvite`)
 * @param tournamentId - Valid tournament id
 * @param createdAt - When it was decided
 * @returns the player's user id and their new notification
 */
export async function createTournamentNotification(
  senderId: string,
  userId: string,
  kind: Exclude<NotificationKind, "tournamentInvite" | "tournamentGameReady">,
  tournamentId: string,
  createdAt: Date,
): Promise<{ userId: string; notification: NotificationInfo }> {
  const record: NotificationRecord = {
    userId,
    kind,
    sentBy: senderId,
    tournamentId,
    createdAt: createdAt.toISOString(),
  };
  const notificationId = await NotificationRepo.add(record);
  return { userId, notification: await populateNotificationInfo(notificationId, record) };
}

/**
 * Makes a notification telling a player their board game for a tournament's
 * round is ready, linking to the game.
 *
 * @param hostId - User id of the tournament's host
 * @param userId - The player seated in the game
 * @param tournamentId - Valid tournament id
 * @param gameId - The board game
 * @param createdAt - When the round started
 * @returns the player's user id and their new notification
 */
export async function createGameReadyNotification(
  hostId: string,
  userId: string,
  tournamentId: string,
  gameId: string,
  createdAt: Date,
): Promise<{ userId: string; notification: NotificationInfo }> {
  const record: NotificationRecord = {
    userId,
    kind: "tournamentGameReady",
    gameId,
    sentBy: hostId,
    tournamentId,
    createdAt: createdAt.toISOString(),
  };
  const notificationId = await NotificationRepo.add(record);
  return { userId, notification: await populateNotificationInfo(notificationId, record) };
}

/**
 * Finds the ids of a user's stored notifications.
 *
 * @param userId - The user whose notifications to find
 * @returns the ids and stored notifications
 */
async function findUserNotifications(
  userId: string,
): Promise<{ notificationId: string; notification: NotificationRecord }[]> {
  const keys = await NotificationRepo.getAllKeys();
  const records = await NotificationRepo.getMany(keys);
  return keys
    .map((notificationId, i) => ({ notificationId, notification: records[i] }))
    .filter(({ notification }) => notification.userId === userId);
}

/**
 * Gets a user's notifications.
 *
 * @param userId - The user whose notifications to get
 * @returns the user's notifications, newest first
 */
export async function getNotifications(userId: string): Promise<NotificationInfo[]> {
  const found = await findUserNotifications(userId);
  const infos = await Promise.all(
    found.map(({ notificationId, notification }) =>
      populateNotificationInfo(notificationId, notification),
    ),
  );
  return infos.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Deletes one of a user's notifications. Only the user the notification is
 * for can delete it.
 *
 * @param user - The user deleting the notification
 * @param notificationId - Ostensible notification id
 * @returns the user's remaining notifications, newest first
 * @throws if the notification does not exist or belongs to someone else
 */
export async function deleteNotification(
  user: UserWithId,
  notificationId: string,
): Promise<NotificationInfo[]> {
  const notification = await NotificationRepo.find(notificationId);
  // Someone else's notification is reported as missing, so its id reveals nothing
  if (!notification || notification.userId !== user.userId) {
    throw new Error("Notification not found");
  }
  await NotificationRepo.delete(notificationId);
  return getNotifications(user.userId);
}

/**
 * Deletes all of a user's notifications.
 *
 * @param user - The user clearing their notifications
 */
export async function clearNotifications(user: UserWithId): Promise<void> {
  const found = await findUserNotifications(user.userId);
  await Promise.all(found.map(({ notificationId }) => NotificationRepo.delete(notificationId)));
}
