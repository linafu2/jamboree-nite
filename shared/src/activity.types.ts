import { z } from "zod";
import { type GameKey } from "./game.types.ts";
import { type SafeUserInfo } from "./user.types.ts";

/**
 * How a completed activity ended for one particular player.
 */
export type ActivityOutcome = z.infer<typeof zActivityOutcome>;
export const zActivityOutcome = z.enum(["win", "loss", "draw"]);

/**
 * Represents one player's record of one completed activity (currently, a
 * finished game). A game with N players produces N activities, one per
 * player, so a player's history can be filtered and paginated without
 * loading every other player's data.
 * - `activityId`: database key, always `${gameId}:${userId}` so that
 *   recording the same finished game twice cannot create a duplicate
 * - `gameId`: the game this activity came from
 * - `type`: which game was played
 * - `outcome`: how the game ended for this player
 * - `metrics`: numeric details of the result (e.g. `moves`, `durationSeconds`)
 *   suitable for display and charting. Each game decides its own metric
 *   names; every value must be a finite number.
 * - `opponents`: the other players in the game
 * - `startedAt`: when the game started
 * - `completedAt`: when the game finished; this orders the activity history
 */
export interface ActivityInfo {
  activityId: string;
  gameId: string;
  type: GameKey;
  outcome: ActivityOutcome;
  metrics: Record<string, number>;
  opponents: SafeUserInfo[];
  startedAt: Date;
  completedAt: Date;
}
