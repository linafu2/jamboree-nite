import { randomUUID } from "node:crypto";
import {
  isLineupLocked,
  type NotificationKind,
  type TournamentInfo,
  type TournamentLeaveRequestAction,
  type TournamentReplacementElection,
} from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import { addMessageToChat, getChatMemberIds } from "./chat.service.ts";
import { createGroupChat } from "./conversation.service.ts";
import { createMessage } from "./message.service.ts";
import { createTournamentNotification } from "./notification.service.ts";
import { isOrganizer, populateTournamentInfo } from "./tournament.service.ts";
import { withSlotHolder } from "./tournamentFormat.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { notifyConversationChange, sendChatMessage, sendNotifications } from "../realtime.ts";
import { type UserWithId } from "../types.ts";
import { type MessageRecord, type TournamentRecord } from "../models.ts";
import { TournamentRepo, TournamentWaitlistChatRepo } from "../repository.ts";

/*
 * Leaving a tournament after its lineup locks (see `TOURNAMENT_LINEUP_LOCK_MINUTES`).
 *
 * Before the lineup locks, contestants leave directly (`leaveTournament` in
 * `tournamentLobby.service.ts`). After it locks, a contestant asks to leave
 * instead, and their spot is offered to the waitlist:
 *
 * - Each waitlisted player has a group chat with the hosts for the
 *   tournament (made the first time, then reused), where the app posts an
 *   automated offer with an "I'm interested" button.
 * - A host or cohost elects a replacement from the waitlist, or gives the spot
 *   to an AI bot. If the waitlist is empty when the player asks, a bot takes
 *   the spot right away.
 * - The player who asked can cancel until then.
 *
 * Swaps change the tournament's lineup straight away. (Board game seats can't
 * change mid-game, so once tournaments run games, a replacement plays from the
 * next game.) Once the tournament's schedule has started, the replacement (or
 * bot) also takes over the leaving player's slot in it, with its games and
 * standing.
 *
 * Every function here changes a tournament, so callers run it through
 * `serializeTournament`, which keeps two hosts from filling one spot at once.
 */

/** What a leave action did, for the route to answer with */
export interface LeaveOutcome {
  tournament: TournamentInfo;
  /** For a request to leave: whether a bot took the spot at once (the waitlist was empty) */
  replacedByBot?: boolean;
}

/**
 * Loads a tournament, or says it doesn't exist.
 */
async function load(tournamentId: string): Promise<TournamentRecord> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  return tournament;
}

/** The user ids of a tournament's waitlisted players, in the order they joined */
function waitlistOf(tournament: TournamentRecord): string[] {
  return tournament.participants
    .filter(({ status }) => status === "waitlist")
    .map(({ userId }) => userId);
}

/** A tournament's host, as the user automated messages are posted as */
async function hostOf(tournament: TournamentRecord): Promise<UserWithId> {
  return {
    userId: tournament.host,
    username: (await populateSafeUserInfo(tournament.host)).username,
  };
}

/** The host and cohost's user ids */
function organizersOf(tournament: TournamentRecord): string[] {
  return [tournament.host, ...(tournament.coHost ? [tournament.coHost] : [])];
}

/**
 * Sends one notification kind to several players, logging (not throwing) on
 * failure, since the change it reports is already saved.
 */
async function notify(
  senderId: string,
  userIds: string[],
  kind: Exclude<NotificationKind, "tournamentInvite" | "tournamentGameReady">,
  tournamentId: string,
  now: Date,
) {
  try {
    sendNotifications(
      await Promise.all(
        userIds.map((userId) =>
          createTournamentNotification(senderId, userId, kind, tournamentId, now),
        ),
      ),
    );
  } catch (error) {
    // eslint-disable-next-line no-console
    console.log(`ERR! couldn't send ${kind} notifications: ${String(error)}`);
  }
}

/**
 * Finds the group chat a tournament's hosts use with one waitlisted player,
 * making it the first time. A stored chat is reused as long as it still has
 * the host and the player in it.
 *
 * @returns the chat id and its members' user ids
 */
async function waitlistChat(
  tournamentId: string,
  tournament: TournamentRecord,
  userId: string,
): Promise<{ chatId: string; memberIds: string[] }> {
  const key = `${tournamentId}:${userId}`;
  const stored = await TournamentWaitlistChatRepo.find(key);
  if (stored) {
    const memberIds = await getChatMemberIds(stored.chatId);
    if (memberIds?.includes(tournament.host) && memberIds.includes(userId)) {
      return { chatId: stored.chatId, memberIds };
    }
  }

  const others = [...(tournament.coHost ? [tournament.coHost] : []), userId];
  const chatId = await createGroupChat(
    tournament.host,
    `${tournament.tournamentName}: waitlist`,
    others,
  );
  await TournamentWaitlistChatRepo.set(key, { tournamentId, userId, chatId });
  const memberIds = [tournament.host, ...others];
  notifyConversationChange(chatId, memberIds);
  return { chatId, memberIds };
}

/**
 * Posts an automated message in a chat, as a user, and delivers it live.
 */
async function post(
  chatId: string,
  memberIds: string[],
  sender: UserWithId,
  text: string,
  now: Date,
  spot?: MessageRecord["tournamentSpot"],
) {
  const message = await createMessage(sender, text, now, {
    automated: true,
    ...(spot ? { tournamentSpot: spot } : {}),
  });
  await addMessageToChat(chatId, sender, message.messageId);
  sendChatMessage(chatId, message, memberIds);
}

/**
 * Posts the same automated message, as the host, in the waitlist chats of
 * every player still on the waitlist who already has one. Chats aren't made
 * just to say a spot is gone.
 */
async function postToWaitlistChats(
  tournamentId: string,
  tournament: TournamentRecord,
  except: string[],
  text: string,
  now: Date,
) {
  const host = await hostOf(tournament);
  for (const userId of waitlistOf(tournament).filter((id) => !except.includes(id))) {
    const stored = await TournamentWaitlistChatRepo.find(`${tournamentId}:${userId}`);
    const memberIds = stored ? await getChatMemberIds(stored.chatId) : null;
    if (stored && memberIds) await post(stored.chatId, memberIds, host, text, now);
  }
}

/**
 * Finds a pending leave request, or says the spot is no longer open.
 */
function pendingRequest(tournament: TournamentRecord, requestId: string) {
  const request = tournament.leaveRequests?.find((pending) => pending.requestId === requestId);
  if (!request) throw new Error("This spot has already been filled");
  return request;
}

/**
 * Hands a contestant's slot in the tournament's schedule, if it has started,
 * to their replacement, or (with null) to a bot.
 */
function withHandover(
  tournament: TournamentRecord,
  userId: string,
  replacement: string | null,
): TournamentRecord {
  return tournament.schedule
    ? { ...tournament, schedule: withSlotHolder(tournament.schedule, userId, replacement) }
    : tournament;
}

/**
 * Takes a contestant out of a tournament (after a replacement or a bot takes
 * their spot), and closes their leave request.
 */
function withoutContestant(
  tournament: TournamentRecord,
  userId: string,
  requestId: string,
): TournamentRecord {
  return {
    ...tournament,
    participants: tournament.participants.filter((participant) => participant.userId !== userId),
    leaveRequests: (tournament.leaveRequests ?? []).filter(
      (request) => request.requestId !== requestId,
    ),
  };
}

/**
 * A contestant asks to leave a tournament whose lineup has locked. If nobody
 * is on the waitlist, an AI bot takes their spot right away. Otherwise every
 * waitlisted player is offered the spot in their group chat with the hosts,
 * and the hosts are notified.
 *
 * @param user - The contestant
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @throws if the tournament doesn't exist, its lineup hasn't locked (they can
 * leave directly), the user isn't a contestant (hosts and others can't), or
 * they already asked
 */
export async function requestToLeave(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<LeaveOutcome> {
  const tournament = await load(tournamentId);
  if (isOrganizer(tournament, user.userId)) throw new Error("You are hosting this tournament");
  if (!isLineupLocked(new Date(tournament.date), now)) {
    throw new Error("You can still leave the tournament directly");
  }
  const status = tournament.participants.find(({ userId }) => userId === user.userId)?.status;
  if (status !== "accepted") throw new Error("Only contestants can ask to leave");
  if (tournament.leaveRequests?.some(({ userId }) => userId === user.userId)) {
    throw new Error("You have already asked to leave");
  }

  const waitlist = waitlistOf(tournament);
  if (waitlist.length === 0) {
    // Nobody can replace them, so a bot takes the spot
    await TournamentRepo.set(tournamentId, {
      ...withHandover(tournament, user.userId, null),
      participants: tournament.participants.filter(({ userId }) => userId !== user.userId),
      botCount: (tournament.botCount ?? 0) + 1,
    });
    await notify(tournament.host, [user.userId], "tournamentReplacedByBot", tournamentId, now);
    return { tournament: await populateTournamentInfo(tournamentId), replacedByBot: true };
  }

  const requestId = randomUUID();
  const updated: TournamentRecord = {
    ...tournament,
    leaveRequests: [
      ...(tournament.leaveRequests ?? []),
      { requestId, userId: user.userId, createdAt: now.toISOString(), interested: [] },
    ],
  };
  await TournamentRepo.set(tournamentId, updated);

  const host = await hostOf(tournament);
  const leaving = await populateSafeUserInfo(user.userId);
  for (const userId of waitlist) {
    const { chatId, memberIds } = await waitlistChat(tournamentId, updated, userId);
    await post(
      chatId,
      memberIds,
      host,
      `🏆 A spot opened in ${tournament.tournamentName}: ${leaving.display} asked to leave. ` +
        `If you'd like to take their place, tap "I'm interested" and a host will decide.`,
      now,
      { tournamentId, requestId, forUserId: userId },
    );
  }
  await notify(
    user.userId,
    organizersOf(tournament),
    "tournamentLeaveRequested",
    tournamentId,
    now,
  );
  return { tournament: await populateTournamentInfo(tournamentId) };
}

/**
 * The player who asked to leave cancels their request, and stays. Waitlisted
 * players who were offered the spot are told it's no longer available.
 *
 * @throws if the request is no longer open, or belongs to someone else
 */
export async function cancelLeaveRequest(
  user: UserWithId,
  tournamentId: string,
  { requestId }: TournamentLeaveRequestAction,
  now: Date,
): Promise<LeaveOutcome> {
  const tournament = await load(tournamentId);
  const request = pendingRequest(tournament, requestId);
  if (request.userId !== user.userId) {
    throw new Error("Only the player who asked to leave can cancel the request");
  }
  await TournamentRepo.set(tournamentId, {
    ...tournament,
    leaveRequests: (tournament.leaveRequests ?? []).filter((pending) => pending !== request),
  });
  const leaving = await populateSafeUserInfo(user.userId);
  await postToWaitlistChats(
    tournamentId,
    tournament,
    [],
    `The spot from ${leaving.display} in ${tournament.tournamentName} is no longer available: they're staying.`,
    now,
  );
  return { tournament: await populateTournamentInfo(tournamentId) };
}

/**
 * A waitlisted player says they'd like an open spot, so the hosts see them
 * as interested. The player's group chat with the hosts says so too.
 *
 * @throws if the spot has been filled, or the user isn't on the waitlist
 */
export async function expressInterest(
  user: UserWithId,
  tournamentId: string,
  { requestId }: TournamentLeaveRequestAction,
  now: Date,
): Promise<LeaveOutcome> {
  const tournament = await load(tournamentId);
  const request = pendingRequest(tournament, requestId);
  if (!waitlistOf(tournament).includes(user.userId)) {
    throw new Error("Only players on the waitlist can take this spot");
  }
  if (request.interested.includes(user.userId)) {
    return { tournament: await populateTournamentInfo(tournamentId) };
  }

  const updated: TournamentRecord = {
    ...tournament,
    leaveRequests: (tournament.leaveRequests ?? []).map((pending) =>
      pending === request
        ? { ...pending, interested: [...pending.interested, user.userId] }
        : pending,
    ),
  };
  await TournamentRepo.set(tournamentId, updated);
  const { chatId, memberIds } = await waitlistChat(tournamentId, updated, user.userId);
  const leaving = await populateSafeUserInfo(request.userId);
  await post(chatId, memberIds, user, `I'm interested in ${leaving.display}'s spot.`, now);
  return { tournament: await populateTournamentInfo(tournamentId) };
}

/**
 * A host or cohost elects a waitlisted player to take the spot of a
 * contestant who asked to leave. The contestant leaves, the replacement
 * becomes a contestant (and leaves the waitlist), both are notified, and the
 * other waitlisted players are told the spot has been filled.
 *
 * @throws if the user isn't the host or cohost, the spot has already been
 * filled, or the player isn't on the waitlist
 */
export async function electReplacement(
  host: UserWithId,
  tournamentId: string,
  { requestId, username }: TournamentReplacementElection,
  now: Date,
): Promise<LeaveOutcome> {
  const tournament = await load(tournamentId);
  if (!isOrganizer(tournament, host.userId)) {
    throw new Error("Only the host or cohost can elect a replacement");
  }
  const request = pendingRequest(tournament, requestId);
  const replacement = await getUserByUsername(username);
  if (!replacement || !waitlistOf(tournament).includes(replacement.userId)) {
    throw new Error(`${username} isn't on the waitlist`);
  }

  const withoutLeaver = withHandover(
    withoutContestant(tournament, request.userId, requestId),
    request.userId,
    replacement.userId,
  );
  const updated: TournamentRecord = {
    ...withoutLeaver,
    participants: withoutLeaver.participants.map((participant) =>
      participant.userId === replacement.userId
        ? { ...participant, status: "accepted" }
        : participant,
    ),
    // They can't be elected for another spot now that they're a contestant
    leaveRequests: (withoutLeaver.leaveRequests ?? []).map((pending) => ({
      ...pending,
      interested: pending.interested.filter((userId) => userId !== replacement.userId),
    })),
  };
  await TournamentRepo.set(tournamentId, updated);

  await notify(host.userId, [request.userId], "tournamentReplaced", tournamentId, now);
  await notify(
    host.userId,
    [replacement.userId],
    "tournamentReplacementElected",
    tournamentId,
    now,
  );
  const leaving = await populateSafeUserInfo(request.userId);
  await postToWaitlistChats(
    tournamentId,
    tournament,
    [replacement.userId],
    `The spot from ${leaving.display} in ${tournament.tournamentName} has been filled.`,
    now,
  );
  const { chatId, memberIds } = await waitlistChat(tournamentId, updated, replacement.userId);
  await post(
    chatId,
    memberIds,
    await hostOf(tournament),
    `You're in! You took ${leaving.display}'s spot in ${tournament.tournamentName}.`,
    now,
  );
  return { tournament: await populateTournamentInfo(tournamentId) };
}

/**
 * A host or cohost gives the spot of a contestant who asked to leave to an AI
 * bot instead of a waitlisted player. The contestant leaves and is notified,
 * and waitlisted players who were offered the spot are told it's been filled.
 *
 * @throws if the user isn't the host or cohost, or the spot has already been filled
 */
export async function replaceWithBot(
  host: UserWithId,
  tournamentId: string,
  { requestId }: TournamentLeaveRequestAction,
  now: Date,
): Promise<LeaveOutcome> {
  const tournament = await load(tournamentId);
  if (!isOrganizer(tournament, host.userId)) {
    throw new Error("Only the host or cohost can replace a player with a bot");
  }
  const request = pendingRequest(tournament, requestId);
  await TournamentRepo.set(tournamentId, {
    ...withHandover(withoutContestant(tournament, request.userId, requestId), request.userId, null),
    botCount: (tournament.botCount ?? 0) + 1,
  });

  await notify(host.userId, [request.userId], "tournamentReplacedByBot", tournamentId, now);
  const leaving = await populateSafeUserInfo(request.userId);
  await postToWaitlistChats(
    tournamentId,
    tournament,
    [],
    `The spot from ${leaving.display} in ${tournament.tournamentName} has been filled.`,
    now,
  );
  return { tournament: await populateTournamentInfo(tournamentId) };
}

/**
 * Removes a player who left the waitlist from every open spot they were
 * interested in. Call this when a waitlisted player leaves.
 *
 * @param tournament - The tournament, as it will be stored
 * @param userId - The player who left the waitlist
 * @returns the tournament without their interest
 */
export function withoutInterest(tournament: TournamentRecord, userId: string): TournamentRecord {
  if (!tournament.leaveRequests) return tournament;
  return {
    ...tournament,
    leaveRequests: tournament.leaveRequests.map((request) => ({
      ...request,
      interested: request.interested.filter((id) => id !== userId),
    })),
  };
}
