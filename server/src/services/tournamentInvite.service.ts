import {
  type ParticipantStatus,
  type TournamentInfo,
  type TournamentInviteAudience,
  type TournamentInviteInfo,
} from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import { getChatMemberIds } from "./chat.service.ts";
import {
  acceptedCount,
  hasBeenFull,
  isOrganizer,
  lineupLockedReason,
  populateTournamentInfo,
  withFullFlag,
} from "./tournament.service.ts";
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
  if (!isOrganizer(tournament, user.userId)) {
    throw new Error("Only the host or cohost can make invite links");
  }
  // Nobody new can join once the lineup has locked, so there's nothing to invite them to
  const locked = lineupLockedReason(tournament, createdAt);
  if (locked) throw new Error(locked);

  let stored: TournamentInviteRecord["audience"];
  if (audience.kind === "user") {
    const invitee = await getUserByUsername(audience.username);
    if (!invitee) throw new Error(`No user ${audience.username}`);
    if (invitee.userId === tournament.host) throw new Error("The host cannot be invited");
    stored = { kind: "user", userId: invitee.userId };
    // List the player as invited in the lobby, as inviting them when creating the tournament does
    if (!tournament.participants.some(({ userId }) => userId === invitee.userId)) {
      await TournamentRepo.set(tournamentId, {
        ...tournament,
        participants: [...tournament.participants, { userId: invitee.userId, status: "invited" }],
      });
    }
  } else {
    const members = await getChatMemberIds(audience.chatId);
    if (members === null) {
      throw new Error("Invite links can only be sent to group chats");
    }
    stored = { kind: "group", chatId: audience.chatId };
    // List the group's members as invited too (but not the hosts, or anyone
    // already listed), so the lobby shows who has been invited
    const listed = new Set(tournament.participants.map(({ userId }) => userId));
    const newlyInvited = [...new Set(members)].filter(
      (userId) => !isOrganizer(tournament, userId) && !listed.has(userId),
    );
    if (newlyInvited.length > 0) {
      await TournamentRepo.set(tournamentId, {
        ...tournament,
        participants: [
          ...tournament.participants,
          ...newlyInvited.map((userId) => ({ userId, status: "invited" as const })),
        ],
      });
    }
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
  const locked = lineupLockedReason(tournament, now);
  if (locked) throw new Error(locked);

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
 * Finds an invite link that the user could use right now to join a
 * tournament: one sent to them, or to a group chat they are in.
 *
 * @param user - The user who wants to join
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the id of a usable invite, or null if they have none
 */
export async function findUsableInvite(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<string | null> {
  const inviteIds = await TournamentInviteRepo.getAllKeys();
  const invites = await TournamentInviteRepo.getMany(inviteIds);
  for (const [i, inviteId] of inviteIds.entries()) {
    if (invites[i].tournamentId !== tournamentId) continue;
    try {
      await validateInvite(inviteId, user, now);
      return inviteId;
    } catch {
      // This invite doesn't work for them; try the next one
    }
  }
  return null;
}

/**
 * Uses an invite link to join a tournament. The user is accepted if the
 * tournament has room and has never been full, and waitlisted otherwise
 * (once a tournament has been full, hosts fill open spots from the
 * waitlist). Either way, the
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

  const status: ParticipantStatus =
    !hasBeenFull(tournament) && acceptedCount(tournament) < tournament.capacity
      ? "accepted"
      : "waitlist";
  // Players invited by username already have an entry, which is replaced
  const others = tournament.participants.filter(({ userId }) => userId !== user.userId);

  await TournamentRepo.set(
    invite.tournamentId,
    withFullFlag({ ...tournament, participants: [...others, { userId: user.userId, status }] }),
  );
  await TournamentInviteRepo.set(inviteId, {
    ...invite,
    redeemedBy: [...invite.redeemedBy, user.userId],
  });
  return populateTournamentInfo(invite.tournamentId);
}

/**
 * Which tournament an invite link is for. Anyone with the link can know this,
 * since the link is what's secret; the tournament itself is public.
 *
 * @param inviteId - Ostensible invite id
 * @returns the tournament's id, or null if there is no such invite
 */
export async function getInviteTournamentId(inviteId: string): Promise<string | null> {
  return (await TournamentInviteRepo.find(inviteId))?.tournamentId ?? null;
}
