import {
  type ParticipantStatus,
  type TournamentInfo,
  type TournamentInviteAudience,
  type TournamentInviteInfo,
} from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import { getChatMemberIds } from "./chat.service.ts";
import { populateTournamentInfo } from "./tournament.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { type UserWithId } from "../types.ts";
import { type TournamentInviteRecord, type TournamentRecord } from "../models.ts";
import { TournamentInviteRepo, TournamentRepo } from "../repository.ts";

/**
 * Expand a stored invite
 *
 * @param inviteId - Valid invite id
 * @returns the expanded invite info object
 */
async function populateTournamentInviteInfo(inviteId: string): Promise<TournamentInviteInfo> {
  const invite = await TournamentInviteRepo.get(inviteId);
  return {
    inviteId,
    tournamentId: invite.tournamentId,
    audience:
      invite.audience.kind === "user"
        ? { kind: "user", user: await populateSafeUserInfo(invite.audience.userId) }
        : { kind: "group", chatId: invite.audience.chatId },
    createdBy: await populateSafeUserInfo(invite.createdBy),
    createdAt: new Date(invite.createdAt),
  };
}

/**
 * Creates an invite link for a tournament. Only the host or cohost can make
 * one, for a single user or for the members of a group chat.
 *
 * @param user - The host or cohost making the link
 * @param tournamentId - Ostensible tournament id
 * @param audience - Who the link is for
 * @param createdAt - When the link is made
 * @returns the new invite's info object
 * @throws if the tournament does not exist, the user is not its host or
 * cohost, or the audience is not a valid user or group chat
 */
export async function createTournamentInvite(
  user: UserWithId,
  tournamentId: string,
  audience: TournamentInviteAudience,
  createdAt: Date,
): Promise<TournamentInviteInfo> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  if (tournament.host !== user.userId && tournament.coHost !== user.userId) {
    throw new Error("Only the host or cohost can make invite links");
  }

  let stored: TournamentInviteRecord["audience"];
  if (audience.kind === "user") {
    const invitee = await getUserByUsername(audience.username);
    if (!invitee) throw new Error(`No user ${audience.username}`);
    if (invitee.userId === tournament.host) throw new Error("The host cannot be invited");
    stored = { kind: "user", userId: invitee.userId };
  } else {
    if ((await getChatMemberIds(audience.chatId)) === null) {
      throw new Error("Invite links can only be sent to group chats");
    }
    stored = { kind: "group", chatId: audience.chatId };
  }

  const inviteId = await TournamentInviteRepo.add({
    tournamentId,
    createdBy: user.userId,
    createdAt: createdAt.toISOString(),
    audience: stored,
    redeemedBy: [],
  });
  return populateTournamentInviteInfo(inviteId);
}

/**
 * Checks whether an invite link works for a user, right now. Group membership
 * is checked when the link is used, so a player who joined the group chat
 * after the link was sent can use it, and one who left cannot.
 *
 * @param inviteId - Ostensible invite id
 * @param user - The user who opened the link
 * @param now - The current time
 * @returns the invite and its tournament
 * @throws with the reason, if the link does not work for this user
 */
async function validateInvite(
  inviteId: string,
  user: UserWithId,
  now: Date,
): Promise<{ invite: TournamentInviteRecord; tournament: TournamentRecord }> {
  const invite = await TournamentInviteRepo.find(inviteId);
  if (!invite) throw new Error("Invite link not found");
  const tournament = await TournamentRepo.find(invite.tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  if (new Date(tournament.date).getTime() <= now.getTime()) {
    throw new Error("This tournament has already started");
  }

  if (invite.audience.kind === "user") {
    if (invite.audience.userId !== user.userId) throw new Error("This invite link isn't for you");
  } else {
    const members = await getChatMemberIds(invite.audience.chatId);
    if (!members?.includes(user.userId)) throw new Error("This invite link isn't for you");
  }
  if (invite.redeemedBy.includes(user.userId)) {
    throw new Error("You have already used this invite link");
  }

  if (tournament.host === user.userId) throw new Error("You are hosting this tournament");
  const status = tournament.participants.find(({ userId }) => userId === user.userId)?.status;
  if (status === "banned") throw new Error("You are banned from this tournament");
  if (status === "accepted" || status === "waitlist") {
    throw new Error("You have already joined this tournament");
  }

  return { invite, tournament };
}

/**
 * Checks whether an invite link works for a user, without using it.
 *
 * @param inviteId - Ostensible invite id
 * @param user - The user who opened the link
 * @param now - The current time
 * @returns the tournament the link is for
 * @throws with the reason, if the link does not work for this user
 */
export async function checkTournamentInvite(
  inviteId: string,
  user: UserWithId,
  now: Date,
): Promise<TournamentInfo> {
  const { invite } = await validateInvite(inviteId, user, now);
  return populateTournamentInfo(invite.tournamentId);
}

/**
 * Uses an invite link to join a tournament. The user is accepted if the
 * tournament has room, and waitlisted if it is at capacity. Either way, the
 * link stops working for them: a link for one user stops working entirely,
 * and a group link keeps working for the other members.
 *
 * @param inviteId - Ostensible invite id
 * @param user - The user who opened the link
 * @param now - The current time
 * @returns the updated tournament
 * @throws with the reason, if the link does not work for this user
 */
export async function joinWithTournamentInvite(
  inviteId: string,
  user: UserWithId,
  now: Date,
): Promise<TournamentInfo> {
  const { invite, tournament } = await validateInvite(inviteId, user, now);

  const accepted = tournament.participants.filter(({ status }) => status === "accepted").length;
  const status: ParticipantStatus = accepted < tournament.capacity ? "accepted" : "waitlist";
  // Players invited by username already have an entry, which is replaced
  const others = tournament.participants.filter(({ userId }) => userId !== user.userId);

  await TournamentRepo.set(invite.tournamentId, {
    ...tournament,
    participants: [...others, { userId: user.userId, status }],
  });
  await TournamentInviteRepo.set(inviteId, {
    ...invite,
    redeemedBy: [...invite.redeemedBy, user.userId],
  });
  return populateTournamentInfo(invite.tournamentId);
}
