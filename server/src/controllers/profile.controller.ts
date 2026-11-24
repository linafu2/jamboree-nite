import {
  ACHIEVEMENT_CATALOG,
  PROFILE_DECORATION_OPTIONS,
  describeProfileUpdateError,
  withAuth,
  zActivityHistoryQuery,
  zComparisonQuery,
  zProfileUpdateRequest,
  zTrendQuery,
  type ActivityHistoryPage,
  type ActivityInfo,
  type ActivityMetricsInfo,
  type PeriodComparison,
  type ProfileDetails,
  type ProfileInfo,
  type StatisticTrend,
} from "@gamenite/shared";
import { getActivities as getActivitiesByUserId } from "../services/activity.service.ts";
import { checkAuth, getUserByUsername } from "../services/auth.service.ts";
import {
  comparePeriods,
  computeTrend,
  describeActivityMetrics,
} from "../services/chart.service.ts";
import { queryHistory } from "../services/history.service.ts";
import {
  findLockedBadge,
  findLockedDecoration,
  findLockedShowcase,
  findLockedTitle,
  getProfileInfo,
  updateProfile,
} from "../services/profile.service.ts";
import { byCompletionTime } from "../services/statistics.service.ts";
import { type RestAPI } from "../types.ts";

/** The most activities the activity list returns */
const MAX_LISTED_ACTIVITIES = 100;

/**
 * Retrieves everything shown on a user's profile page.
 * @param req The request containing the username as a route parameter.
 * @param res The response, either returning the profile (200) or an error.
 */
export const getByUsername: RestAPI<ProfileInfo, { username: string }> = async (req, res) => {
  const profile = await getProfileInfo(req.params.username);
  if (!profile) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(profile);
};

export const postByUsername: RestAPI<ProfileDetails, { username: string }> = async (req, res) => {
  const body = withAuth(zProfileUpdateRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: describeProfileUpdateError(body.error) });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user || user.username !== req.params.username) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  // Decorations are earned: each is the reward of an achievement
  const { decorations } = body.data.payload;
  const locked = decorations && (await findLockedDecoration(req.params.username, decorations));
  if (locked) {
    const reward = ACHIEVEMENT_CATALOG.find(({ reward }) => reward?.decoration === locked);
    const name = PROFILE_DECORATION_OPTIONS.find(({ id }) => id === locked)?.name ?? locked;
    res.status(400).send({
      error: reward
        ? `The ${name} decoration is locked. Unlock it with the ${reward.name} achievement.`
        : `The ${name} decoration is locked.`,
    });
    return;
  }

  // The showcase can only feature achievements the player has unlocked
  const { showcase } = body.data.payload;
  const lockedShowcase = showcase && (await findLockedShowcase(req.params.username, showcase));
  if (lockedShowcase) {
    const name =
      ACHIEVEMENT_CATALOG.find(({ id }) => id === lockedShowcase)?.name ?? lockedShowcase;
    res.status(400).send({ error: `You haven't unlocked the ${name} achievement yet.` });
    return;
  }

  // Titles are earned too: each is the reward of an achievement
  const { title } = body.data.payload;
  const lockedTitle = title && (await findLockedTitle(req.params.username, title));
  if (lockedTitle) {
    const achievement = ACHIEVEMENT_CATALOG.find(({ reward }) => reward?.title === lockedTitle);
    res.status(400).send({
      error: achievement
        ? `The ${lockedTitle} title is locked. Unlock it with the ${achievement.name} achievement.`
        : `The ${lockedTitle} title is locked.`,
    });
    return;
  }

  // And so are badges
  const { badges } = body.data.payload;
  const lockedBadge = badges && (await findLockedBadge(req.params.username, badges));
  if (lockedBadge) {
    const achievement = ACHIEVEMENT_CATALOG.find(({ reward }) => reward?.badge === lockedBadge);
    res.status(400).send({
      error: achievement
        ? `The ${achievement.name} badge is locked. Unlock it with the ${achievement.name} achievement.`
        : `The ${lockedBadge} badge is locked.`,
    });
    return;
  }

  res.send(await updateProfile(req.params.username, body.data.payload));
};

/**
 * Looks up a player's activities by username.
 * @returns the activities, or null if there is no such player
 */
async function activitiesOf(username: string): Promise<ActivityInfo[] | null> {
  const user = await getUserByUsername(username);
  return user ? getActivitiesByUserId(user.userId) : null;
}

/**
 * Retrieves how one statistic changed over time.
 * @param req The request containing the username as a route parameter and
 *   what to plot (see `TrendQuery`) in the query string.
 * @param res The response, either returning the trend (200) or an error.
 */
export const getTrend: RestAPI<StatisticTrend, { username: string }> = async (req, res) => {
  const query = zTrendQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }
  const activities = await activitiesOf(req.params.username);
  if (!activities) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(computeTrend(activities, query.data));
};

/**
 * Retrieves how a player did in two time periods.
 * @param req The request containing the username as a route parameter and
 *   the two periods (see `ComparisonQuery`) in the query string.
 * @param res The response, either returning the comparison (200) or an error.
 */
export const getComparison: RestAPI<PeriodComparison, { username: string }> = async (req, res) => {
  const query = zComparisonQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }
  const activities = await activitiesOf(req.params.username);
  if (!activities) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(comparePeriods(activities, query.data));
};

/**
 * Lists a player's activities, most recent first, so one can be picked for a
 * detailed chart.
 * @param req The request containing the username as a route parameter.
 * @param res The response, either returning the activities (200) or an error.
 */
export const getActivities: RestAPI<ActivityInfo[], { username: string }> = async (req, res) => {
  const activities = await activitiesOf(req.params.username);
  if (!activities) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(activities.sort(byCompletionTime).reverse().slice(0, MAX_LISTED_ACTIVITIES));
};

/**
 * Retrieves the detailed results of one activity next to the player's averages.
 * @param req The request containing the username and activity id as route parameters.
 * @param res The response, either returning the metrics (200) or an error.
 */
export const getActivityMetrics: RestAPI<
  ActivityMetricsInfo,
  { username: string; activityId: string }
> = async (req, res) => {
  const activities = await activitiesOf(req.params.username);
  if (!activities) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  const metrics = describeActivityMetrics(activities, req.params.activityId);
  if (!metrics) {
    res.status(404).send({ error: "Activity not found" });
    return;
  }
  res.send(metrics);
};

/**
 * Retrieves one page of a player's activity history, filtered and sorted.
 * @param req The request containing the username as a route parameter and
 *   what to show (see `ActivityHistoryQuery`) in the query string.
 * @param res The response, either returning the page (200) or an error.
 */
export const getHistory: RestAPI<ActivityHistoryPage, { username: string }> = async (req, res) => {
  const query = zActivityHistoryQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }
  const activities = await activitiesOf(req.params.username);
  if (!activities) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(queryHistory(activities, query.data));
};
