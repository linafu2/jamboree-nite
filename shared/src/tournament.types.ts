import { z } from "zod";
import { type SafeUserInfo } from "./user.types.ts";

/**
 * The status of a tournament participant.
 */
export type ParticipantStatus = z.infer<typeof zParticipantStatus>;
export const zParticipantStatus = z.enum(["invited", "accepted", "banned", "waitlist"]);

/**
 * How contestants will progress and be eliminated in each round depending on
 * number of rounds and round robin / bracket style round progression.
 * - `fullRoundRobinRounds`: number rounds where every one contestant with one another
 * - `partialRoundRobins`: number of partial round rotations
 * - `normalRounds`: number of normal rounds where one contestant progresses
 * - `brackets`: number of bracket rounds where multiple contestant progress in bracket style
 */
export type TournamentRounds = z.infer<typeof zTournamentRounds>;
export const zTournamentRounds = z.object({
  fullRoundRobinRounds: z.number(),
  partialRoundRobins: z.number(),
  normalRounds: z.number(),
  brackets: z.array(z.number()).default([]),
});

/**
 * Represents a JamboreeNite tournament as exposed to the client
 * - `tournamentId`: database key
 * - `description`: tournament description
 * - `rules`: tournament rules
 * - `createdBy`: user who created the tournament
 * - `createdAt`: when the tournament was created
 * - `host`: tournament host
 * - `coHost`: tournament cohost (if there is one)
 * - `participants`: each tournament participant and their status: 'invited', 'accepted', 'banned', 'waitlist'
 * - `roundRobin`: every player plays against each other in the first half of tournament
 * - `bracket`: top two players progress to next round in second half of tournament
 * - `bannedWords`: words not allowed in tournament chat
 * - `bannedWordLimit`: number of times contestant can say banned words before being banned
 * - `kickOut`: kick out contestants after reaching banned word limit
 * - `roundCount`: total number of rounds
 * - `capacity`: the most participants who can be accepted; anyone who joins after
 *   that is waitlisted
 * - `editedAt`: when the tournament was last modified (if, indeed, it was)
 * - `date`: date when tournament will be hosted
 */
export interface TournamentInfo {
  tournamentId: string;
  description: string;
  rules: string;
  createdBy: SafeUserInfo;
  createdAt: Date;
  host: SafeUserInfo;
  coHost?: SafeUserInfo;
  participants: { user: SafeUserInfo; status: ParticipantStatus }[];
  roundRobin: boolean;
  bracket: boolean;
  bannedWords: string[];
  bannedWordLimit?: number;
  kickOut: boolean;
  roundCount?: number;
  capacity: number;
  editedAt?: Date;
  date: Date;
}

/*** TYPES USED IN THE TOURNAMENT API ***/

export const MIN_BANNED_WORD_LIMIT = 1;
export const MAX_BANNED_WORD_LIMIT = 1000;
export const MIN_TOURNAMENT_ROUNDS = 1;
export const MAX_TOURNAMENT_ROUNDS = 10;
export const MIN_TOURNAMENT_CAPACITY = 2;
export const MAX_TOURNAMENT_CAPACITY = 100;

/**
 * The details a host gives when creating a tournament.
 * - `description`: tournament description
 * - `rules`: tournament rules
 * - `coHost`: username of the cohost (if there is one)
 * - `invited`: usernames of the players to invite
 * - `roundRobin`: every player plays against each other in the first half of tournament
 * - `bracket`: top two players progress to next round in second half of tournament
 * - `bannedWords`: words not allowed in tournament chat
 * - `bannedWordLimit`: number of times contestant can say banned words before being banned;
 *   required if `kickOut` is true
 * - `kickOut`: kick out contestants after reaching banned word limit
 * - `roundCount`: total number of rounds
 * - `capacity`: the most participants who can be accepted
 * - `date`: when the tournament will be hosted, as an ISO date string
 */
export type TournamentCreatePayload = z.infer<typeof zTournamentCreatePayload>;
export const zTournamentCreatePayload = z
  .object({
    description: z.string(),
    rules: z.string(),
    coHost: z.string().min(1).optional(),
    invited: z.array(z.string().min(1)),
    roundRobin: z.boolean(),
    bracket: z.boolean(),
    bannedWords: z.array(z.string().trim().min(1)),
    bannedWordLimit: z.int().min(MIN_BANNED_WORD_LIMIT).max(MAX_BANNED_WORD_LIMIT).optional(),
    kickOut: z.boolean(),
    roundCount: z.int().min(MIN_TOURNAMENT_ROUNDS).max(MAX_TOURNAMENT_ROUNDS),
    capacity: z.int().min(MIN_TOURNAMENT_CAPACITY).max(MAX_TOURNAMENT_CAPACITY),
    date: z.iso.datetime(),
  })
  .refine(({ kickOut, bannedWordLimit }) => !kickOut || bannedWordLimit !== undefined, {
    message: "A banned word limit is required to kick out players",
  });

/**
 * Who a tournament invite link is for, as given when creating it.
 * - `user`: one player, by username, for sharing in an individual chat
 * - `group`: every member of a group chat, by chat id
 */
export type TournamentInviteAudience = z.infer<typeof zTournamentInviteAudience>;
export const zTournamentInviteAudience = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user"), username: z.string().min(1) }),
  z.object({ kind: z.literal("group"), chatId: z.string().min(1) }),
]);

/**
 * A request to create an invite link for a tournament.
 * - `tournamentId`: the tournament to invite players to
 * - `audience`: who the link is for
 */
export type TournamentInviteCreatePayload = z.infer<typeof zTournamentInviteCreatePayload>;
export const zTournamentInviteCreatePayload = z.object({
  tournamentId: z.string().min(1),
  audience: zTournamentInviteAudience,
});

/**
 * A request to check or use an invite link.
 * - `inviteId`: the id from the invite link
 */
export type TournamentInviteAction = z.infer<typeof zTournamentInviteAction>;
export const zTournamentInviteAction = z.object({
  inviteId: z.string().min(1),
});

/**
 * Represents a tournament invite link as exposed to the client. The link
 * itself is `/tournament/invite/${inviteId}`.
 * - `inviteId`: database key, and the secret part of the link
 * - `tournamentId`: the tournament the link invites players to
 * - `audience`: who the link is for
 * - `createdBy`: the host or cohost who made the link
 * - `createdAt`: when the link was made
 */
export interface TournamentInviteInfo {
  inviteId: string;
  tournamentId: string;
  audience: { kind: "user"; user: SafeUserInfo } | { kind: "group"; chatId: string };
  createdBy: SafeUserInfo;
  createdAt: Date;
}
