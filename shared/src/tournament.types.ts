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
 * - `roundCount`: total number of rounds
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
  roundCount?: number;
  editedAt?: Date;
  date: Date;
}