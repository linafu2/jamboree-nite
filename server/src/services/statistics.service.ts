import type {
  ActivityInfo,
  ActivityOutcome,
  OutcomeCounts,
  StatisticsInfo,
} from "@gamenite/shared";

/**
 * The parts of an activity that affect statistics
 */
type StatisticsActivity = Pick<ActivityInfo, "type" | "outcome" | "completedAt">;

/**
 * @returns counts for a player who has played nothing
 */
export function emptyCounts(): OutcomeCounts {
  return { played: 0, wins: 0, losses: 0, draws: 0 };
}

/**
 * @returns statistics for a player who has finished no activities
 */
export function emptyStatistics(): StatisticsInfo {
  return {
    overall: emptyCounts(),
    byGame: {},
    currentWinStreak: 0,
    bestWinStreak: 0,
    xp: 0,
    lastActivityAt: null,
  };
}

function addOutcome(counts: OutcomeCounts, outcome: ActivityOutcome): OutcomeCounts {
  return {
    played: counts.played + 1,
    wins: counts.wins + (outcome === "win" ? 1 : 0),
    losses: counts.losses + (outcome === "loss" ? 1 : 0),
    draws: counts.draws + (outcome === "draw" ? 1 : 0),
  };
}

/**
 * Adds one newly-completed activity to a player's statistics. Activities have
 * to be applied in the order they were completed for the streaks to be right.
 *
 * @param stats - the statistics so far (not modified)
 * @param activity - the activity to add
 * @returns the new statistics
 */
export function applyActivity(
  stats: StatisticsInfo,
  { type, outcome, completedAt }: StatisticsActivity,
): StatisticsInfo {
  const currentWinStreak = outcome === "win" ? stats.currentWinStreak + 1 : 0;
  const latest =
    stats.lastActivityAt && stats.lastActivityAt.getTime() > completedAt.getTime()
      ? stats.lastActivityAt
      : completedAt;
  return {
    overall: addOutcome(stats.overall, outcome),
    byGame: { ...stats.byGame, [type]: addOutcome(stats.byGame[type] ?? emptyCounts(), outcome) },
    currentWinStreak,
    bestWinStreak: Math.max(stats.bestWinStreak, currentWinStreak),
    xp: stats.xp,
    lastActivityAt: latest,
  };
}

/**
 * Sorts activities from earliest to latest completion
 */
export function byCompletionTime(a: StatisticsActivity, b: StatisticsActivity): number {
  return a.completedAt.getTime() - b.completedAt.getTime();
}

/**
 * Calculates a player's statistics from their activities.
 *
 * @param activities - all of a player's activities, in any order
 * @returns the statistics summary
 */
export function computeStatistics(activities: ActivityInfo[]): StatisticsInfo {
  return [...activities].sort(byCompletionTime).reduce(applyActivity, emptyStatistics());
}
