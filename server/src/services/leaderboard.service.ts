import {
  type ActivityInfo,
  type GlobalLeaderboard,
  type LeaderboardAchievement,
  type LeaderboardQuery,
  type LeaderboardRow,
  type SafeUserInfo,
  type TournamentFullLeaderboard,
} from "@gamenite/shared";
import { type AchievementProgressRecord } from "../models.ts";
import { AchievementProgressRepo, ActivityRepo, TournamentRepo, UserRepo } from "../repository.ts";
import { evaluateAchievements } from "./achievement.service.ts";
import { computeStatistics } from "./statistics.service.ts";
import { getTournamentLeaderboard } from "./tournamentGames.service.ts";

/**
 * A GameNite user's totals and unlocked achievements, as the leaderboards use
 * them. Everything here is worked out the same way as on their profile.
 */
interface PlayerSummary {
  user: SafeUserInfo;
  wins: number;
  played: number;
  winRate: number | null;
  achievements: LeaderboardAchievement[];
}

/**
 * Works out every user's wins, games played, and unlocked achievements, with
 * one read each of the users, activities, and achievement progress, instead
 * of one per player. Statistics and achievements come from the same
 * functions the profile uses (`computeStatistics` and `evaluateAchievements`),
 * so the leaderboard always agrees with profiles.
 *
 * @returns each user's summary, by username
 */
export async function loadPlayerSummaries(): Promise<Map<string, PlayerSummary>> {
  const userIds = await UserRepo.getAllKeys();
  const users = await UserRepo.getMany(userIds);

  const activityKeys = await ActivityRepo.getAllKeys();
  const activityRecords = await ActivityRepo.getMany(activityKeys);
  const activities = new Map<string, ActivityInfo[]>();
  activityRecords.forEach((record, index) => {
    // Only the game, outcome, and finish time count toward statistics and achievements
    const activity: ActivityInfo = {
      activityId: activityKeys[index],
      gameId: record.gameId,
      type: record.type,
      outcome: record.outcome,
      metrics: record.metrics,
      opponents: [],
      startedAt: new Date(record.startedAt),
      completedAt: new Date(record.completedAt),
    };
    activities.set(record.userId, [...(activities.get(record.userId) ?? []), activity]);
  });

  const progressKeys = await AchievementProgressRepo.getAllKeys();
  const progressRecords = await AchievementProgressRepo.getMany(progressKeys);
  const progress = new Map<string, AchievementProgressRecord[]>();
  for (const record of progressRecords) {
    progress.set(record.userId, [...(progress.get(record.userId) ?? []), record]);
  }

  const evaluated = userIds.map((userId, index) => {
    const own = activities.get(userId) ?? [];
    const stats = computeStatistics(own);
    const unlocked = evaluateAchievements(own, progress.get(userId) ?? []).filter(
      ({ progress: { unlockedAt } }) => unlockedAt !== null,
    );
    const record = users[index];
    return {
      user: {
        username: record.username,
        display: record.display,
        createdAt: new Date(record.createdAt),
      },
      wins: stats.overall.wins,
      played: stats.overall.played,
      unlocked,
    };
  });

  // How many users have unlocked each achievement, to rank them by rarity
  const unlockedBy = new Map<string, number>();
  for (const { unlocked } of evaluated) {
    for (const { definition } of unlocked) {
      unlockedBy.set(definition.id, (unlockedBy.get(definition.id) ?? 0) + 1);
    }
  }

  return new Map(
    evaluated.map(({ user, wins, played, unlocked }) => [
      user.username,
      {
        user,
        wins,
        played,
        winRate: played === 0 ? null : Math.round((wins / played) * 100),
        achievements: unlocked
          .map(({ definition, progress: { unlockedAt } }) => ({
            achievementId: definition.id,
            name: definition.name,
            description: definition.description,
            icon: definition.icon,
            unlockedAt: unlockedAt!,
            unlockedBy: unlockedBy.get(definition.id) ?? 0,
          }))
          // Rarest first; between equally rare ones, the most recently unlocked
          .sort(
            (a, b) =>
              a.unlockedBy - b.unlockedBy || b.unlockedAt.getTime() - a.unlockedAt.getTime(),
          ),
      },
    ]),
  );
}

/** A leaderboard row for a user, before it is ranked */
function userRow(summary: PlayerSummary): Omit<LeaderboardRow, "rank"> {
  const { user, wins, played, winRate, achievements } = summary;
  return { user, name: user.display, wins, played, winRate, achievements };
}

/** A leaderboard row for an AI bot, before it is ranked: bots have no stats or achievements */
function botRow(name: string): Omit<LeaderboardRow, "rank"> {
  return { user: null, name, wins: 0, played: 0, winRate: null, achievements: [] };
}

/**
 * Ranks rows by a score, best first. Rows with equal scores share a rank, and
 * the next rank skips accordingly (1, 1, 3). Within a tie, players who needed
 * fewer games come first, then players in alphabetical order, so the order is
 * the same on every page.
 *
 * @param rows - The rows to rank
 * @param compare - Negative if the first row scores higher, 0 for a tie
 * @returns the rows, ranked
 */
export function rankRows(
  rows: Omit<LeaderboardRow, "rank">[],
  compare: (a: Omit<LeaderboardRow, "rank">, b: Omit<LeaderboardRow, "rank">) => number,
): LeaderboardRow[] {
  const ordered = [...rows].sort(
    (a, b) => compare(a, b) || a.played - b.played || a.name.localeCompare(b.name),
  );
  return ordered.map((row) => ({
    ...row,
    rank: 1 + ordered.filter((other) => compare(other, row) < 0).length,
  }));
}

/** More wins first */
const byWins = (a: { wins: number }, b: { wins: number }) => b.wins - a.wins;

/** More tournament stars first, then more tournament coins (how Jamboree ranks) */
const byStars = (a: Omit<LeaderboardRow, "rank">, b: Omit<LeaderboardRow, "rank">) =>
  (b.tournament?.stars ?? 0) - (a.tournament?.stars ?? 0) ||
  (b.tournament?.coins ?? 0) - (a.tournament?.coins ?? 0);

/**
 * One page of the global leaderboard: every GameNite user ranked by total
 * wins. Bots are never users, so they never appear here.
 *
 * @param query - The page, page size, and viewer
 * @returns the page, with the viewer's own row wherever it is
 */
export async function getGlobalLeaderboard(query: LeaderboardQuery): Promise<GlobalLeaderboard> {
  const summaries = await loadPlayerSummaries();
  const ranked = rankRows([...summaries.values()].map(userRow), byWins);
  const start = (query.page - 1) * query.pageSize;
  return {
    rows: ranked.slice(start, start + query.pageSize),
    total: ranked.length,
    page: query.page,
    pageSize: query.pageSize,
    you: ranked.find(({ user }) => user?.username === query.viewer) ?? null,
  };
}

/**
 * A tournament's full leaderboard. Before the tournament starts, its
 * contestants (and any AI bots) are ranked by their total wins across
 * GameNite. Once it starts, players are ranked by stars, then coins, across
 * the tournament's games, with contestants who haven't played yet at 0. A
 * tournament that has started without any games has no results yet, so no rows.
 *
 * @param tournamentId - Ostensible tournament id
 * @param viewer - The username of the player looking, if any
 * @param now - The current time
 * @returns the leaderboard, or null if there is no such tournament
 */
export async function getTournamentFullLeaderboard(
  tournamentId: string,
  viewer: string | undefined,
  now: Date = new Date(),
): Promise<TournamentFullLeaderboard | null> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) return null;
  // A schedule can start once the lineup locks, a little before the start time
  const started =
    tournament.schedule !== undefined || new Date(tournament.date).getTime() <= now.getTime();
  const summaries = await loadPlayerSummaries();
  const contestants = await Promise.all(
    tournament.participants
      .filter(({ status }) => status === "accepted")
      .map(async ({ userId }) => (await UserRepo.get(userId)).username),
  );
  const contestantRow = (username: string) => {
    const summary = summaries.get(username);
    return summary ? userRow(summary) : null;
  };

  let rows: LeaderboardRow[];
  let hasResults = true;
  if (!started) {
    const people = contestants.flatMap((username) => contestantRow(username) ?? []);
    const bots = Array.from({ length: tournament.botCount ?? 0 }, (_, index) =>
      botRow(`Bot ${index + 1}`),
    );
    rows = rankRows([...people, ...bots], byWins);
  } else {
    const { standings } = await getTournamentLeaderboard(tournamentId);
    hasResults = standings.length > 0;
    const results = (standing: (typeof standings)[number]) => ({
      stars: standing.stars,
      coins: standing.coins,
      minigamesWon: standing.minigamesWon,
      gamesPlayed: standing.gamesPlayed,
      ...(standing.points !== undefined ? { points: standing.points } : {}),
    });
    const played = standings.map((standing) => {
      const base = standing.user ? contestantRow(standing.user.username) : null;
      return { ...(base ?? botRow(standing.name)), tournament: results(standing) };
    });
    // Contestants who haven't played a game yet are on the leaderboard at 0
    const seen = new Set(standings.flatMap(({ user }) => user?.username ?? []));
    const waiting = contestants
      .filter((username) => !seen.has(username))
      .flatMap((username) => {
        const row = contestantRow(username);
        return row
          ? [{ ...row, tournament: { stars: 0, coins: 0, minigamesWon: 0, gamesPlayed: 0 } }]
          : [];
      });
    if (tournament.schedule) {
      // The official standings: every contestant is in them, already ranked
      rows = played.map((row, index) => ({ ...row, rank: standings[index].rank }));
    } else {
      rows = hasResults ? rankRows([...played, ...waiting], byStars) : [];
    }
  }

  return {
    tournamentId,
    tournamentName: tournament.tournamentName,
    started,
    metric: !started ? "wins" : tournament.schedule ? "points" : "stars",
    hasResults,
    rows,
    you: rows.find(({ user }) => viewer !== undefined && user?.username === viewer) ?? null,
  };
}
