import { z } from "zod";
import { type GameKey, zGameKey } from "./game.types.ts";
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

/**
 * What an activity history can be sorted by.
 * - `date`: when the activity was completed
 * - `game`: the name of the game, alphabetically
 * - `outcome`: wins first, then draws, then losses
 */
export const ACTIVITY_SORTS = ["date", "game", "outcome"] as const;
export type ActivitySort = (typeof ACTIVITY_SORTS)[number];

/**
 * Which way a sort goes: `asc` is oldest first (or wins first), and `desc`
 * is newest first (or losses first).
 */
export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** The most activities one page of history can hold */
export const MAX_HISTORY_PAGE_SIZE = 50;

/**
 * Which part of a player's activity history to show. Every field is optional
 * in the URL.
 * - `game`: only this game; every game if absent
 * - `outcome`: only activities that ended this way; every outcome if absent
 * - `opponent`: only activities against a player whose username or display
 *   name contains this text (ignoring upper and lower case)
 * - `from`: only activities completed on or after this UTC date ("2026-01-31")
 * - `to`: only activities completed on or before this UTC date, so a `to`
 *   date includes that whole day
 * - `sort`, `order`: how to order the activities (default: newest first)
 * - `page`: which page to show, counting from 1 (default 1)
 * - `pageSize`: how many activities are on a page (default 10)
 */
export type ActivityHistoryQuery = z.infer<typeof zActivityHistoryQuery>;
export const zActivityHistoryQuery = z
  .object({
    game: zGameKey.optional(),
    outcome: zActivityOutcome.optional(),
    opponent: z.string().trim().min(1).max(50).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(ACTIVITY_SORTS).default("date"),
    order: z.enum(SORT_ORDERS).default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_HISTORY_PAGE_SIZE).default(10),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: "`from` must not be after `to`",
  });

/**
 * One page of a player's activity history.
 * - `items`: the activities on this page, in the requested order
 * - `total`: how many activities match the filters, across every page
 * - `page`: the page that was returned; the last page if a later one was asked for
 * - `pageSize`: how many activities fit on a page
 * - `pageCount`: how many pages there are, at least 1 even when nothing matches
 */
export interface ActivityHistoryPage {
  items: ActivityInfo[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}
