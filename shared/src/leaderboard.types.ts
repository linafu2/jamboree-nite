import { z } from "zod";
import { type SafeUserInfo } from "./user.types.ts";

/** How many achievement icons a leaderboard row shows before "+N" */
export const LEADERBOARD_ACHIEVEMENT_ICONS = 3;

/** The most rows one page of the global leaderboard can hold */
export const MAX_LEADERBOARD_PAGE_SIZE = 50;

/**
 * One of a player's unlocked achievements, as a leaderboard row shows it.
 * - `achievementId`, `name`, `description`, `icon`: from the catalog
 * - `unlockedAt`: when the player unlocked it
 * - `unlockedBy`: how many GameNite users have unlocked it; fewer is rarer
 */
export interface LeaderboardAchievement {
  achievementId: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt: Date;
  unlockedBy: number;
}

/**
 * One player on a leaderboard.
 * - `rank`: 1-based place; players tied on the leaderboard's metric share a
 *   rank, and the next rank skips accordingly (1, 1, 3)
 * - `user`: the player, or null for an AI bot (bots only appear on a
 *   tournament's leaderboard)
 * - `name`: the player's display name, or "Bot N" for a bot
 * - `wins`, `played`: the player's wins and games played across GameNite
 * - `winRate`: wins as a percentage of games played, or null with no games
 * - `tournament`: the player's results in the tournament, on a tournament's
 *   leaderboard once it has results
 * - `achievements`: every achievement the player has unlocked, rarest first
 *   (ties go to the most recently unlocked)
 */
export interface LeaderboardRow {
  rank: number;
  user: SafeUserInfo | null;
  name: string;
  wins: number;
  played: number;
  winRate: number | null;
  tournament?: {
    stars: number;
    coins: number;
    minigamesWon: number;
    gamesPlayed: number;
    points?: number;
  };
  achievements: LeaderboardAchievement[];
}

/**
 * Which page of the global leaderboard to show, and who is looking.
 * - `page`: which page, counting from 1 (default 1)
 * - `pageSize`: how many players are on a page (default 20)
 * - `viewer`: the username of the player looking, whose own row is included
 *   even when it isn't on this page
 */
export type LeaderboardQuery = z.infer<typeof zLeaderboardQuery>;
export const zLeaderboardQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_LEADERBOARD_PAGE_SIZE).default(20),
  viewer: z.string().optional(),
});

/**
 * One page of the global leaderboard: every GameNite user (never bots),
 * ranked by total wins.
 * - `rows`: the players on this page, best first
 * - `total`: how many players are ranked, across every page
 * - `page`, `pageSize`: which page this is, and how big pages are
 * - `you`: the viewer's own row, wherever it is, or null if no viewer was given
 */
export interface GlobalLeaderboard {
  rows: LeaderboardRow[];
  total: number;
  page: number;
  pageSize: number;
  you: LeaderboardRow | null;
}

/**
 * Who is looking at a tournament's leaderboard.
 * - `viewer`: the username of the player looking, whose own row is marked
 */
export const zTournamentLeaderboardQuery = z.object({ viewer: z.string().optional() });

/**
 * A tournament's full leaderboard: every player in it.
 * - `tournamentId`, `tournamentName`: the tournament
 * - `started`: whether the tournament's start time has passed
 * - `metric`: what the players are ranked by. Before the start, `wins`:
 *   each contestant's total wins across GameNite. After the start, `stars`:
 *   stars, then coins, across the tournament's games; or, once its schedule
 *   has started, `points`: its official standings (placement points, then
 *   stars and coins).
 * - `hasResults`: whether there is anything to rank by. A tournament that has
 *   started but has no games yet has no results, and no rows.
 * - `rows`: the players, best first
 * - `you`: the viewer's own row, or null if they aren't in the tournament
 */
export interface TournamentFullLeaderboard {
  tournamentId: string;
  tournamentName: string;
  started: boolean;
  metric: "wins" | "stars" | "points";
  hasResults: boolean;
  rows: LeaderboardRow[];
  you: LeaderboardRow | null;
}
