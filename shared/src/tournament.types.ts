import { z } from "zod";
import {
  type BoardGameCharacterId,
  type BoardGameRoundCount,
  type BoardGameSpace,
  zBoardGameRoundCount,
} from "./games/boardGame.types.ts";
import { type SafeUserInfo } from "./user.types.ts";

/**
 * The status of a tournament participant.
 * - `invited`: sent an invite link, but hasn't used it yet
 * - `accepted`: a contestant
 * - `banned`: may not take part
 * - `waitlist`: waiting for a host to move them into the contestants
 * - `requested`: asked to join without an invite, waiting for a host to decide
 */
export type ParticipantStatus = z.infer<typeof zParticipantStatus>;
export const zParticipantStatus = z.enum([
  "invited",
  "accepted",
  "banned",
  "waitlist",
  "requested",
]);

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
 * How a tournament's rounds are organized.
 * - `roundRobin`: every contestant shares a game with every other contestant
 *   at least once; standings accumulate over every round
 * - `partialRoundRobin`: like a round robin, but for a chosen number of
 *   rotations (one rotation is one round, in which every contestant plays
 *   exactly one game), fewer than a full round robin needs
 * - `bracket`: the top two contestants of each game advance to the next round,
 *   until the contestants left fit in one game: the final
 * - `combination`: a round robin, then a bracket for the round robin's best
 *   contestants
 */
export type TournamentFormat = z.infer<typeof zTournamentFormat>;
export const zTournamentFormat = z.enum([
  "roundRobin",
  "partialRoundRobin",
  "bracket",
  "combination",
]);

/**
 * The format a tournament is set to. Tournaments that don't name a format
 * (everything made before formats existed, and everything the current create
 * form makes) take it from their `roundRobin` and `bracket` flags: round robin
 * only, bracket only, or both for a combination. With neither flag, there is
 * no format.
 *
 * @param tournament - The tournament's format setting and flags
 * @returns the tournament's format, or null if it has none
 */
export function tournamentFormatOf({
  format,
  roundRobin,
  bracket,
}: {
  format?: TournamentFormat;
  roundRobin: boolean;
  bracket: boolean;
}): TournamentFormat | null {
  if (format) return format;
  if (roundRobin && bracket) return "combination";
  if (roundRobin) return "roundRobin";
  if (bracket) return "bracket";
  return null;
}

/**
 * The `roundRobin` and `bracket` flags that describe a format, so tournaments
 * with a format still read correctly wherever only the flags are used.
 *
 * @param format - The tournament's format
 * @returns the flags for that format
 */
export function formatFlags(format: TournamentFormat): { roundRobin: boolean; bracket: boolean } {
  return {
    roundRobin: format !== "bracket",
    bracket: format === "bracket" || format === "combination",
  };
}

/**
 * One seat's result in one game of a tournament's schedule.
 * - `slot`: the contestant in the seat (see `TournamentScheduleInfo`), or null
 *   for an AI bot that only filled an empty seat and isn't a contestant
 * - `rank`: 1-based place in the game: more stars first, then more coins;
 *   seats with equal stars and coins share a rank
 * - `stars`, `coins`, `minigamesWon`: the seat's final score
 */
export interface TournamentPlacement {
  slot: number | null;
  rank: number;
  stars: number;
  coins: number;
  minigamesWon: number;
}

/**
 * The result of one game in a tournament's schedule.
 * - `status`: `completed` if the game finished, or `abandoned` if an organizer
 *   ended it early, in which case the placements are from the score it had
 * - `placements`: every seat's result, best first
 */
export interface TournamentGameResult {
  status: "completed" | "abandoned";
  placements: TournamentPlacement[];
}

/**
 * One game in a round of a tournament's schedule.
 * - `slots`: the contestants seated in it; any other seats are filled with AI bots
 * - `gameId`: the board game being played for it, once there is one
 * - `result`: how it ended, once it has
 */
export interface TournamentScheduledGame {
  slots: number[];
  gameId?: string;
  result?: TournamentGameResult;
}

/**
 * One round of a tournament's schedule.
 * - `round`: the round's number, from 1
 * - `phase`: whether it is a round robin round or a bracket round
 * - `status`: `pending` until it starts, `active` while its games are played,
 *   then `complete`
 * - `games`: the round's games
 */
export interface TournamentScheduledRound {
  round: number;
  phase: "roundRobin" | "bracket";
  status: "pending" | "active" | "complete";
  games: TournamentScheduledGame[];
}

/**
 * One contestant's standing in a tournament's schedule.
 * - `slot`: the contestant
 * - `user`: the player in the slot now, or null if an AI bot plays it
 * - `points`: placement points from every game played (3 for first, 2 for
 *   second, 1 for third, 0 for fourth; tied seats all get the better place's
 *   points)
 * - `stars`, `coins`, `minigamesWon`: totals across every game played
 * - `gamesPlayed`: how many games of the schedule they have finished
 * - `roundReached`: the last bracket round they played in, or 0 if they
 *   haven't played in the bracket
 * - `rank`: 1-based place overall (see `rankScheduleStandings`)
 */
export interface TournamentFormatStanding {
  slot: number;
  user: SafeUserInfo | null;
  points: number;
  stars: number;
  coins: number;
  minigamesWon: number;
  gamesPlayed: number;
  roundReached: number;
  rank: number;
}

/**
 * Who advances from one bracket game that has a result.
 * - `round`: the round's number
 * - `game`: the game's place in the round, from 0
 * - `slots`: the advancing contestants, best first (in the final, the first
 *   is the winner)
 */
export interface TournamentGameAdvancers {
  round: number;
  game: number;
  slots: number[];
}

/**
 * A bracket round that hasn't been made yet: how many contestants each of its
 * games will seat, once the round before it is complete.
 * - `round`: the round's number
 * - `phase`: always `bracket` (round robin rounds are all made up front)
 * - `gameSizes`: each game's number of contestants
 */
export interface TournamentUpcomingRound {
  round: number;
  phase: "bracket";
  gameSizes: number[];
}

/**
 * How contestants move through a tournament's schedule, from the server's
 * own advancement rules, for showing the rounds.
 * - `advancing`: who advances from each bracket game that has a result
 * - `upcomingRounds`: the bracket rounds still to be made
 * - `bracketEntrantCount`: for a combination, how many contestants the round
 *   robin sends into the bracket
 */
export interface TournamentScheduleProgression {
  advancing: TournamentGameAdvancers[];
  upcomingRounds: TournamentUpcomingRound[];
  bracketEntrantCount?: number;
}

/**
 * A tournament's schedule, once an organizer has started it.
 * - `format`: the format it was scheduled for
 * - `seed`: the seed it was shuffled with; the same seed and players give the
 *   same schedule
 * - `playersPerGame`: seats in each game
 * - `slots`: every contestant, by slot number: the player who holds the slot
 *   now, or null if an AI bot does
 * - `roundRobinRounds`, `bracketRounds`: how many rounds of each kind the
 *   schedule has (a bracket's rounds are made one at a time, as results come in)
 * - `rounds`: the rounds made so far
 * - `bracketEntrants`: for a combination, the slots that advanced from the
 *   round robin into the bracket, once they have
 * - `standings`: every contestant, best first
 * - `done`: whether the tournament is over
 * - `winner`: the winning slot, once there is one (null if no player can win,
 *   for instance because only bots are left)
 * - `progression`: who advances, and the bracket rounds still to come
 */
export interface TournamentScheduleInfo {
  format: TournamentFormat;
  seed: number;
  playersPerGame: number;
  slots: { slot: number; user: SafeUserInfo | null }[];
  roundRobinRounds: number;
  bracketRounds: number;
  rounds: TournamentScheduledRound[];
  bracketEntrants?: number[];
  standings: TournamentFormatStanding[];
  done: boolean;
  winner?: number | null;
  progression?: TournamentScheduleProgression;
}

/**
 * Represents a JamboreeNite tournament as exposed to the client
 * - `tournamentId`: database key
 * - `tournamentName`: tournament name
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
 * - `gameRoundCount`: number of board game rounds in each Jamboree game (5, 10, or 15)
 * - `hasBeenFull`: whether the contestants have ever reached capacity; once they
 *   have, new players can only join the waitlist
 * - `botCount`: how many AI bots fill contestant spots: the spots that were still
 *   open when the lineup locked (see `TOURNAMENT_LINEUP_LOCK_MINUTES`), plus any
 *   spot a bot took over from a player who left; 0 until the lineup locks
 * - `leaveRequests`: contestants asking to leave after the lineup locked, who
 *   are waiting for a host to elect a replacement
 * - `capacity`: the most participants who can be accepted; anyone who joins after
 *   that is waitlisted
 * - `editedAt`: when the tournament was last modified (if, indeed, it was)
 * - `date`: date when tournament will be hosted
 * - `format`: how the rounds are organized (see `tournamentFormatOf`), if set
 * - `rotations`: for a partial round robin, how many rotations it has
 * - `schedule`: the tournament's rounds and standings, once it has started
 */
export interface TournamentInfo {
  tournamentId: string;
  tournamentName: string;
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
  gameRoundCount: BoardGameRoundCount;
  capacity: number;
  hasBeenFull: boolean;
  botCount: number;
  leaveRequests: TournamentLeaveRequestInfo[];
  editedAt?: Date;
  date: Date;
  format?: TournamentFormat;
  rotations?: number;
  schedule?: TournamentScheduleInfo;
}

/**
 * How long before a tournament starts its lineup locks. From then on nobody
 * can join, leave, or be moved in or out, the tournament can't be edited, and
 * open contestant spots are filled: first from the waitlist, then with AI bots.
 */
export const TOURNAMENT_LINEUP_LOCK_MINUTES = 15;

/**
 * Whether a tournament's lineup has locked: it starts within
 * `TOURNAMENT_LINEUP_LOCK_MINUTES`, or has already started.
 *
 * @param date - When the tournament starts
 * @param now - The current time
 */
export function isLineupLocked(date: Date, now: Date = new Date()): boolean {
  return now.getTime() >= date.getTime() - TOURNAMENT_LINEUP_LOCK_MINUTES * 60 * 1000;
}

/**
 * A contestant's request to leave a tournament after its lineup locked. Their
 * spot is offered to the waitlist, and a host elects a replacement (or a bot).
 * - `requestId`: identifies the request (and the open spot)
 * - `user`: the contestant asking to leave
 * - `createdAt`: when they asked
 * - `interested`: waitlisted players who said they'd like the spot
 */
export interface TournamentLeaveRequestInfo {
  requestId: string;
  user: SafeUserInfo;
  createdAt: Date;
  interested: SafeUserInfo[];
}

/*** TYPES USED IN THE TOURNAMENT API ***/

export const MIN_BANNED_WORD_LIMIT = 1;
export const MAX_BANNED_WORD_LIMIT = 1000;
export const MIN_TOURNAMENT_ROUNDS = 1;
export const MAX_TOURNAMENT_ROUNDS = 10;
export const MIN_TOURNAMENT_CAPACITY = 2;
export const MAX_TOURNAMENT_CAPACITY = 100;

/** Fields shared by creating and editing a tournament */
const zTournamentSettingsFields = z.object({
  tournamentName: z.string().trim().min(1),
  description: z.string(),
  rules: z.string(),
  roundRobin: z.boolean(),
  bracket: z.boolean(),
  bannedWords: z.array(z.string().trim().min(1)),
  bannedWordLimit: z.int().min(MIN_BANNED_WORD_LIMIT).max(MAX_BANNED_WORD_LIMIT).optional(),
  kickOut: z.boolean(),
  roundCount: z.int().min(MIN_TOURNAMENT_ROUNDS).max(MAX_TOURNAMENT_ROUNDS),
  gameRoundCount: zBoardGameRoundCount,
  capacity: z.int().min(MIN_TOURNAMENT_CAPACITY).max(MAX_TOURNAMENT_CAPACITY),
  date: z.iso.datetime(),
  format: zTournamentFormat.optional(),
  rotations: z.int().min(1).max(MAX_TOURNAMENT_ROUNDS).optional(),
});

/** Kicking players out needs a limit to kick them out at */
const KICK_OUT_NEEDS_LIMIT = [
  ({ kickOut, bannedWordLimit }: { kickOut: boolean; bannedWordLimit?: number }) =>
    !kickOut || bannedWordLimit !== undefined,
  { message: "A banned word limit is required to kick out players" },
] as const;

/**
 * The tournament details a host or cohost can change, both when creating a
 * tournament and when editing it before it starts.
 * - `tournamentName`: tournament name; required, and can't be blank
 * - `description`: tournament description
 * - `rules`: tournament rules
 * - `roundRobin`: every player plays against each other in the first half of tournament
 * - `bracket`: top two players progress to next round in second half of tournament
 * - `bannedWords`: words not allowed in tournament chat
 * - `bannedWordLimit`: number of times contestant can say banned words before being banned;
 *   required if `kickOut` is true
 * - `kickOut`: kick out contestants after reaching banned word limit
 * - `roundCount`: total number of rounds
 * - `gameRoundCount`: number of board game rounds in each Jamboree game (5, 10, or 15)
 * - `capacity`: the most participants who can be accepted
 * - `date`: when the tournament will be hosted, as an ISO date string
 * - `format`: how the rounds are organized; if left out, it comes from
 *   `roundRobin` and `bracket` (see `tournamentFormatOf`), and if given, it
 *   decides those flags
 * - `rotations`: for a partial round robin, how many rotations it has
 *   (required for that format)
 */
export type TournamentSettings = z.infer<typeof zTournamentSettings>;
export const zTournamentSettings = zTournamentSettingsFields.refine(...KICK_OUT_NEEDS_LIMIT);

/**
 * The details a host gives when creating a tournament: its settings (see
 * `TournamentSettings`), and
 * - `coHost`: username of the cohost (if there is one)
 * - `invited`: usernames of the players to invite
 */
export type TournamentCreatePayload = z.infer<typeof zTournamentCreatePayload>;
export const zTournamentCreatePayload = zTournamentSettingsFields
  .extend({
    coHost: z.string().min(1).optional(),
    invited: z.array(z.string().min(1)),
  })
  .refine(...KICK_OUT_NEEDS_LIMIT);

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
 * A host's or cohost's decision about a player on the waitlist or one who
 * asked to join.
 * - `username`: the player
 * - `action`: `accept` moves them into the contestants (a player who asked to
 *   join goes to the waitlist instead if the contestants are full); `remove`
 *   takes them off the waitlist, or turns down their request
 */
export type TournamentParticipantDecision = z.infer<typeof zTournamentParticipantDecision>;
export const zTournamentParticipantDecision = z.object({
  username: z.string().min(1),
  action: z.enum(["accept", "remove"]),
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

/**
 * A request naming one leave request (one open spot), used to cancel it, to
 * say you're interested in it, or for a host to give it to a bot.
 * - `requestId`: the leave request
 */
export type TournamentLeaveRequestAction = z.infer<typeof zTournamentLeaveRequestAction>;
export const zTournamentLeaveRequestAction = z.object({
  requestId: z.string().min(1),
});

/**
 * A host's or cohost's choice of who replaces a contestant who asked to leave.
 * - `requestId`: the leave request
 * - `username`: the waitlisted player who takes the spot
 */
export type TournamentReplacementElection = z.infer<typeof zTournamentReplacementElection>;
export const zTournamentReplacementElection = z.object({
  requestId: z.string().min(1),
  username: z.string().min(1),
});

/**
 * One seat in a tournament game, as the live lobby's tournament preview shows it.
 * - `user`: the player in the seat, or null for an AI bot
 * - `characterId`: the seat's character, in games that have them
 * - `position`: the board space the seat is on, in games with a board
 * - `stars`, `coins`: the seat's score so far
 * - `minigamesWon`: mini-games the seat has won or tied (games without
 *   mini-games always have 0)
 */
export interface TournamentGameSeat {
  user: SafeUserInfo | null;
  characterId: BoardGameCharacterId | null;
  position: number | null;
  stars: number;
  coins: number;
  minigamesWon: number;
}

/**
 * A board game being played as part of a tournament, as the live lobby's
 * tournament preview shows it: its board, where each seat is, and the score.
 * - `gameId`: the game
 * - `type`: which board game it is
 * - `round`, `totalRounds`: the game round being played, and how many there are
 * - `done`: whether the game has finished
 * - `spaces`: the board's spaces, or null for a game without a board
 * - `starSpaceIndex`: the space the star is on, or null for a game without a board
 * - `seats`: each seat, in seat order
 */
export interface TournamentGamePreview {
  gameId: string;
  type: "jamboree";
  round: number;
  totalRounds: number;
  done: boolean;
  spaces: BoardGameSpace[] | null;
  starSpaceIndex: number | null;
  seats: TournamentGameSeat[];
}

/**
 * One player's totals across all of a tournament's games, for its leaderboard.
 * - `user`: the player, or null for an AI bot
 * - `name`: the player's display name, or "Bot N" for a bot (each bot seat in
 *   each game is its own bot, numbered in game and seat order)
 * - `stars`, `coins`, `minigamesWon`: totals across every game they played
 * - `gamesPlayed`: how many of the tournament's games they played in
 * - `rank`: 1-based place overall. Once the tournament's schedule has
 *   started, this is its official standing (see `TournamentFormatStanding`:
 *   placement points, then stars and coins); before that, more stars first,
 *   then more coins, with equal players sharing a rank
 * - `points`: once the schedule has started, the placement points earned
 *   (bots are then each a contestant, "Bot N" in slot order)
 */
export interface TournamentStanding {
  user: SafeUserInfo | null;
  name: string;
  stars: number;
  coins: number;
  minigamesWon: number;
  gamesPlayed: number;
  rank: number;
  points?: number;
}

/**
 * A tournament's leaderboard, built from the games played so far.
 * - `tournamentId`: the tournament
 * - `standings`: every player, in overall order (best first)
 */
export interface TournamentLeaderboard {
  tournamentId: string;
  standings: TournamentStanding[];
}

/**
 * An organizer's request to start a tournament's schedule.
 * - `seed`: shuffles who plays whom; the same seed and players give the same
 *   schedule. If left out, a random seed is chosen (and saved with the schedule)
 */
export type TournamentScheduleStart = z.infer<typeof zTournamentScheduleStart>;
export const zTournamentScheduleStart = z.object({
  seed: z.int().min(0).max(0xffffffff).optional(),
});

/**
 * A request naming one round of a tournament's schedule.
 * - `round`: the round's number, from 1
 */
export type TournamentRoundAction = z.infer<typeof zTournamentRoundAction>;
export const zTournamentRoundAction = z.object({
  round: z.int().min(1),
});

/**
 * A request naming one game of a tournament's schedule.
 * - `round`: the round's number, from 1
 * - `game`: the game's place in the round, from 0
 */
export type TournamentGameAction = z.infer<typeof zTournamentGameAction>;
export const zTournamentGameAction = zTournamentRoundAction.extend({
  game: z.int().min(0),
});

/**
 * An organizer's report of how one game of a tournament's schedule ended.
 * Ranks are worked out from the scores.
 * - `round`, `game`: the game (see `TournamentGameAction`)
 * - `seats`: every seat's final score: the contestant in it (by slot), or
 *   null for an AI bot filling an empty seat
 */
export type TournamentGameResultPayload = z.infer<typeof zTournamentGameResultPayload>;
export const zTournamentGameResultPayload = zTournamentGameAction.extend({
  seats: z
    .array(
      z.object({
        slot: z.int().min(0).nullable(),
        stars: z.int().min(0),
        coins: z.int().min(0),
        minigamesWon: z.int().min(0),
      }),
    )
    .min(1),
});

/**
 * A tournament's live lobby chat, as one user sees it.
 * - `chatId`: the chat that holds the messages
 * - `strikes`: how many banned words the user has said in it
 * - `bannedWordLimit`: how many banned words anyone can say before they are
 *   banned from the chat, if the tournament has a limit
 * - `chatBanned`: whether the user has reached the limit, so can no longer
 *   send messages (they can still read them)
 * - `exempt`: whether the user is the host or cohost, whose banned words are
 *   counted and hidden but who are never banned from the chat
 * - `muted`: whether a host or cohost has muted the user, so they can't send
 *   messages (they can still read them)
 * - `mutedUsers`: for the host and cohost, everyone they have muted
 */
export interface TournamentChatInfo {
  tournamentId: string;
  chatId: string;
  strikes: number;
  bannedWordLimit?: number;
  chatBanned: boolean;
  exempt: boolean;
  muted: boolean;
  mutedUsers?: SafeUserInfo[];
}

/**
 * A host's or cohost's choice to mute or unmute someone in a tournament's chat.
 * - `username`: who to mute or unmute
 * - `muted`: true to mute them, false to unmute them
 */
export type TournamentChatMute = z.infer<typeof zTournamentChatMute>;
export const zTournamentChatMute = z.object({
  username: z.string().min(1),
  muted: z.boolean(),
});

/**
 * A host's or cohost's choice to ban someone from a tournament.
 * - `username`: who to ban
 */
export type TournamentBan = z.infer<typeof zTournamentBan>;
export const zTournamentBan = z.object({
  username: z.string().min(1),
});
