import { z } from "zod";
import {
  BOARD_GAME_PLAYER_COUNT,
  BOARD_GAME_STARTING_COINS,
  type BoardGameRoundCount,
} from "./boardGame.types.ts";

/*
 * A stand-in for the Jamboree board game, for developing tournament features
 * without playing a real 10-15 minute game. It seats players exactly like
 * Jamboree (four seats, the same lobby config, bots fill empty seats) and ends
 * with the same kind of result (stars and coins per seat), but any seated
 * player can play a game round instantly, finish the whole game, or set the
 * scores by hand (for example, to make a tie).
 *
 * Field names match `BoardGameState` where they mean the same thing, so code
 * written against this game carries over to Jamboree.
 */

export const DUMMY_JAMBOREE_STARTING_COINS = BOARD_GAME_STARTING_COINS;

/**
 * One seat in a dummy Jamboree game.
 * - `stars`, `coins`: the seat's score; stars rank first, coins break ties
 * - `isBot`: whether a bot holds the seat (bots never act, they just score)
 */
export interface DummyJamboreePlayer {
  stars: number;
  coins: number;
  isBot: boolean;
}

/**
 * The state of a dummy Jamboree game.
 * - `phase`: `"playing"` until the last game round, then `"finished"`
 * - `round`: the next game round to play (1-based); `totalRounds + 1` once finished
 * - `totalRounds`: how many game rounds the game lasts
 * - `playerIds`: user ids for human seats, then `bot:<uuid>` ids for bots
 * - `players`: each seat's score, in seat order
 */
export interface DummyJamboreeState {
  phase: "playing" | "finished";
  round: number;
  totalRounds: BoardGameRoundCount;
  playerIds: string[];
  players: DummyJamboreePlayer[];
}

/** What players see: everything except the seat ids */
export type DummyJamboreeView = Omit<DummyJamboreeState, "playerIds">;

/**
 * A move in a dummy Jamboree game. Any seated human can make any move while
 * the game is being played.
 * - `playRound`: play the next game round; every seat gains random stars and coins
 * - `finish`: play every remaining game round at once
 * - `setScore`: set one seat's stars and coins exactly, without using up a game round
 */
export type DummyJamboreeMove = z.infer<typeof zDummyJamboreeMove>;
export const zDummyJamboreeMove = z.discriminatedUnion("type", [
  z.object({ type: z.literal("playRound") }),
  z.object({ type: z.literal("finish") }),
  z.object({
    type: z.literal("setScore"),
    seat: z.int().gte(0).lt(BOARD_GAME_PLAYER_COUNT),
    stars: z.int().gte(0),
    coins: z.int().gte(0),
  }),
]);

/**
 * One seat's place in the final standings.
 * - `seat`: the seat index
 * - `rank`: 1-based place; seats with equal stars and coins share a rank
 * - `stars`, `coins`, `isBot`: copied from the seat
 */
export interface DummyJamboreeStanding {
  seat: number;
  rank: number;
  stars: number;
  coins: number;
  isBot: boolean;
}

/**
 * Ranks the seats the way Jamboree's final standings do: more stars first,
 * then more coins. Seats with equal stars and coins share a rank, and the next
 * rank skips accordingly (1, 1, 3, 4).
 *
 * @param players - each seat's score, in seat order
 * @returns one standing per seat, best first (ties in seat order)
 */
export function dummyJamboreeStandings(players: DummyJamboreePlayer[]): DummyJamboreeStanding[] {
  const ordered = players
    .map((player, seat) => ({ seat, ...player }))
    .sort((a, b) => b.stars - a.stars || b.coins - a.coins || a.seat - b.seat);
  return ordered.map((player) => ({
    ...player,
    rank:
      1 +
      ordered.filter(
        (other) =>
          other.stars > player.stars ||
          (other.stars === player.stars && other.coins > player.coins),
      ).length,
  }));
}
