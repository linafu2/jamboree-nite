import {
  PROFILE_DECORATION_OPTIONS,
  type AchievementCondition,
  type AchievementMetric,
  type AchievementReward,
} from "@gamenite/shared";

/** What each metric counts, as it reads after a number: "2 / 3 wins in a row" */
const metricUnits: { [metric in AchievementMetric]: string } = {
  played: "matches played",
  wins: "wins",
  losses: "losses",
  draws: "draws",
  bestWinStreak: "wins in a row",
  friends: "friends",
  tournamentWins: "tournaments won",
  themeChanges: "theme changes",
};

/**
 * What an achievement's progress counts, including the game when it only
 * counts one game, like "wins in Nim".
 * @param condition - The achievement's condition
 * @param gameName - The name of the game it counts, when it only counts one
 * @returns the unit to show after the progress numbers
 */
export function progressUnit({ metric }: AchievementCondition, gameName?: string): string {
  return gameName ? `${metricUnits[metric]} in ${gameName}` : metricUnits[metric];
}

/**
 * What unlocking an achievement gives the player, like
 * `"Winner" title, a profile badge, Bubbles decoration`.
 * @param reward - The achievement's reward, if it has one
 * @returns the description, or null if it gives nothing
 */
export function rewardText(reward: AchievementReward | undefined): string | null {
  if (!reward) return null;
  const decoration =
    reward.decoration &&
    PROFILE_DECORATION_OPTIONS.find(({ id }) => id === reward.decoration)?.name;
  const parts = [
    ...(reward.title ? [`"${reward.title}" title`] : []),
    ...(reward.badge ? ["a profile badge"] : []),
    ...(decoration ? [`${decoration} decoration`] : []),
  ];
  return parts.length > 0 ? parts.join(", ") : null;
}
