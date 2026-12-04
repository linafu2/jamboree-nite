import {
  type NotificationKind,
  type ParticipantStatus,
  type TournamentInfo,
  type TournamentParticipantDecision,
} from "@gamenite/shared";
import { getUserByUsername } from "./auth.service.ts";
import {
  acceptedCount,
  hasBeenFull,
  isOrganizer,
  lineupLockedReason,
  populateTournamentInfo,
  withFullFlag,
} from "./tournament.service.ts";
import { findUsableInvite, joinWithTournamentInvite } from "./tournamentInvite.service.ts";
import { withoutInterest } from "./tournamentLeave.service.ts";
import { type UserWithId } from "../types.ts";
import { type TournamentRecord } from "../models.ts";
import { TournamentRepo } from "../repository.ts";

/*
 * What players and hosts can do from a tournament's lobby, before it starts:
 *
 * - A player with an invite link joins with it (`joinTournament`).
 * - A player without one asks to join (`requestToJoin`); a host decides.
 * - Once the tournament has ever been full, new players can only join the
 *   waitlist (`joinWaitlist`), and hosts move them in as spots open.
 * - Contestants and waitlisted players can leave (`leaveTournament`).
 * - Hosts accept or remove players on the waitlist, and accept or turn down
 *   requests (`decideParticipant`).
 */

/**
 * Loads a tournament that players can still join or leave: its lineup hasn't
 * locked (see `TOURNAMENT_LINEUP_LOCK_MINUTES`).
 *
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the stored tournament
 * @throws if there is no such tournament, or its lineup has locked
 */
async function openTournament(tournamentId: string, now: Date): Promise<TournamentRecord> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  const locked = lineupLockedReason(tournament, now);
  if (locked) throw new Error(locked);
  return tournament;
}

/**
 * A user's status in a tournament, if they have one.
 */
function statusOf(tournament: TournamentRecord, userId: string): ParticipantStatus | undefined {
  return tournament.participants.find((participant) => participant.userId === userId)?.status;
}

/**
 * Stores a tournament with a user's status set (or, with `null`, removed),
 * keeping their place in the list if they were already in it.
 */
async function setStatus(
  tournamentId: string,
  tournament: TournamentRecord,
  userId: string,
  status: ParticipantStatus | null,
): Promise<TournamentInfo> {
  const others = tournament.participants.filter((participant) => participant.userId !== userId);
  const participants =
    status === null
      ? others
      : statusOf(tournament, userId) === undefined
        ? [...others, { userId, status }]
        : tournament.participants.map((participant) =>
            participant.userId === userId ? { userId, status } : participant,
          );
  await TournamentRepo.set(tournamentId, withFullFlag({ ...tournament, participants }));
  return populateTournamentInfo(tournamentId);
}

/**
 * Checks that a user can join a tournament as a player, rather than being
 * one of its hosts, banned, or already in it.
 *
 * @throws with the reason, if they can't
 */
function checkCanJoin(tournament: TournamentRecord, user: UserWithId) {
  if (isOrganizer(tournament, user.userId)) throw new Error("You are hosting this tournament");
  const status = statusOf(tournament, user.userId);
  if (status === "banned") throw new Error("You are banned from this tournament");
  if (status === "accepted") throw new Error("You are already a contestant");
  if (status === "waitlist") throw new Error("You are already on the waitlist");
}

/**
 * Whether a user has an invite link they could use right now to join a
 * tournament. The lobby shows them Join Tournament if so.
 *
 * @param user - The user viewing the lobby
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 */
export async function hasUsableInvite(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<boolean> {
  return (await findUsableInvite(user, tournamentId, now)) !== null;
}

/**
 * Joins a tournament with an invite link the user was sent in a direct or
 * group chat. They become a contestant if there is room and the tournament
 * has never been full, and join the waitlist otherwise.
 *
 * @param user - The user joining
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the updated tournament
 * @throws if the tournament doesn't exist or has started, or the user has no usable invite
 */
export async function joinTournament(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await openTournament(tournamentId, now);
  checkCanJoin(tournament, user);
  const inviteId = await findUsableInvite(user, tournamentId, now);
  if (!inviteId) throw new Error("You haven't been invited to this tournament");
  return joinWithTournamentInvite(inviteId, user, now);
}

/**
 * Asks to join a tournament without an invite. A host then accepts or turns
 * down the request.
 *
 * @param user - The user asking
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the updated tournament
 * @throws if the tournament doesn't exist or has started, the user can't
 * join it, has an invite to use instead, or has already asked
 */
export async function requestToJoin(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await openTournament(tournamentId, now);
  checkCanJoin(tournament, user);
  if (statusOf(tournament, user.userId) === "requested") {
    throw new Error("You have already asked to join");
  }
  if (hasBeenFull(tournament)) throw new Error("This tournament is full; join the waitlist");
  if (await findUsableInvite(user, tournamentId, now)) {
    throw new Error("You have an invite; join with it instead");
  }
  return setStatus(tournamentId, tournament, user.userId, "requested");
}

/**
 * Joins a tournament's waitlist. This is only possible once the tournament
 * has been full; a request to join or an unused invite is replaced.
 *
 * @param user - The user joining the waitlist
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the updated tournament
 * @throws if the tournament doesn't exist, has started, or has never been
 * full, or the user can't join it
 */
export async function joinWaitlist(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await openTournament(tournamentId, now);
  checkCanJoin(tournament, user);
  if (!hasBeenFull(tournament)) {
    throw new Error("The waitlist opens once the tournament is full");
  }
  return setStatus(tournamentId, tournament, user.userId, "waitlist");
}

/**
 * Leaves a tournament, as a contestant or from the waitlist. Nobody is moved
 * up from the waitlist automatically; the hosts decide who fills the spot.
 *
 * Contestants can only leave this way until the lineup locks; after that
 * they ask to leave instead (see `tournamentLeave.service.ts`). Waitlisted
 * players can leave the waitlist at any time, which also drops their
 * interest in any open spot.
 *
 * @param user - The user leaving
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time
 * @returns the updated tournament
 * @throws if the tournament doesn't exist, the user is a contestant and the
 * lineup has locked, or the user is neither a contestant nor on the waitlist
 */
export async function leaveTournament(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  const status = statusOf(tournament, user.userId);
  if (status === "waitlist") {
    return setStatus(tournamentId, withoutInterest(tournament, user.userId), user.userId, null);
  }
  const locked = lineupLockedReason(tournament, now);
  if (locked) throw new Error(locked);
  if (status !== "accepted") throw new Error("You aren't in this tournament");
  return setStatus(tournamentId, tournament, user.userId, null);
}

/**
 * A host's or cohost's decision about a waitlisted player or a request to
 * join. Accepting moves a waitlisted player into the contestants (only if
 * there is room), and accepts a request into the contestants, or onto the
 * waitlist if the contestants are full. Removing takes the player off the
 * waitlist, or turns down their request.
 *
 * @param host - The host or cohost deciding
 * @param tournamentId - Ostensible tournament id
 * @param decision - The player and what to do with them
 * @param now - The current time
 * @returns the updated tournament, the player, and what to notify them of
 * @throws if the tournament doesn't exist or has started, the user isn't its
 * host or cohost, the player isn't waitlisted or asking to join, or a
 * waitlisted player is accepted while the contestants are full
 */
export async function decideParticipant(
  host: UserWithId,
  tournamentId: string,
  { username, action }: TournamentParticipantDecision,
  now: Date,
): Promise<{
  tournament: TournamentInfo;
  playerId: string;
  notify: Extract<
    NotificationKind,
    | "tournamentRequestDeclined"
    | "tournamentRemoved"
    | "tournamentAccepted"
    | "tournamentWaitlisted"
  >;
}> {
  const tournament = await openTournament(tournamentId, now);
  if (!isOrganizer(tournament, host.userId)) {
    throw new Error("Only the host or cohost can do this");
  }
  const player = await getUserByUsername(username);
  const status = player ? statusOf(tournament, player.userId) : undefined;
  if (!player || (status !== "waitlist" && status !== "requested")) {
    throw new Error(`${username} isn't on the waitlist or asking to join`);
  }

  const full = acceptedCount(tournament) >= tournament.capacity;
  if (action === "remove") {
    return {
      tournament: await setStatus(tournamentId, tournament, player.userId, null),
      playerId: player.userId,
      notify: status === "requested" ? "tournamentRequestDeclined" : "tournamentRemoved",
    };
  }
  if (status === "waitlist" && full) throw new Error("The tournament is full");
  const newStatus: ParticipantStatus = full ? "waitlist" : "accepted";
  return {
    tournament: await setStatus(tournamentId, tournament, player.userId, newStatus),
    playerId: player.userId,
    notify: newStatus === "accepted" ? "tournamentAccepted" : "tournamentWaitlisted",
  };
}

/**
 * Bans someone from a tournament, as its host or cohost. A banned player
 * can't join, can't use the tournament's chat, and only sees the
 * tournament's title and hosts. Anyone can be banned, including people who
 * have only been watching, except the host and cohost. Contestants can only
 * be banned until the lineup locks, since after that they hold a spot in the
 * schedule; they can still be muted in the chat.
 *
 * @param organizer - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param username - Who to ban
 * @param now - The current time
 * @returns the updated tournament
 * @throws if there is no such tournament or user, the user asking isn't its
 *   host or cohost, the user to ban is, they are already banned, or they are
 *   a contestant and the lineup has locked
 */
export async function banParticipant(
  organizer: UserWithId,
  tournamentId: string,
  username: string,
  now: Date,
): Promise<TournamentInfo> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  if (!isOrganizer(tournament, organizer.userId)) {
    throw new Error("Only the host or cohost can do this");
  }
  const player = await getUserByUsername(username);
  if (!player) throw new Error(`There is no user named ${username}`);
  if (isOrganizer(tournament, player.userId)) {
    throw new Error("The host and cohost can't be banned");
  }
  const status = statusOf(tournament, player.userId);
  if (status === "banned") throw new Error(`${username} is already banned`);
  if (status === "accepted" && lineupLockedReason(tournament, now)) {
    throw new Error("Contestants can't be banned once the lineup is final; mute them instead");
  }
  return setStatus(
    tournamentId,
    withoutInterest(tournament, player.userId),
    player.userId,
    "banned",
  );
}
