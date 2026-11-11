import type {
  ActivityHistoryPage,
  ActivityHistoryQuery,
  ActivityInfo,
  ActivityMetricsInfo,
  ComparisonQuery,
  ErrorMsg,
  PeriodComparison,
  ProfileDetails,
  ProfileInfo,
  ProfileUpdateRequest,
  StatisticTrend,
  TrendQuery,
  UserAuth,
} from "@gamenite/shared";
import { api } from "./api.ts";

const PROFILE_API_URL = `/api/profile`;

/**
 * Sends a GET request for everything shown on a user's profile page
 *
 * @param username - The username
 * @returns The profile, or an error message.
 */
export const getProfile = async (username: string): Promise<ProfileInfo> => {
  // Accept 404s so that "User not found" reaches the page as a message
  const res = await api.get<ProfileInfo | ErrorMsg>(`${PROFILE_API_URL}/${username}`, {
    validateStatus: (status) => status < 500,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to update the logged-in user's bio and avatar
 */
export const updateProfile = async (
  auth: UserAuth,
  updates: ProfileUpdateRequest,
): Promise<ProfileDetails> => {
  const res = await api.post<ProfileDetails | ErrorMsg>(`${PROFILE_API_URL}/${auth.username}`, {
    auth,
    payload: updates,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

function isErrorMsg(data: unknown): data is ErrorMsg {
  return typeof data === "object" && data !== null && "error" in data;
}

/**
 * Sends a GET request for part of a user's statistics and returns the body,
 * or throws the server's error message.
 */
async function getStatistics<T>(
  path: string,
  params?: Record<string, string | undefined>,
): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params ?? {}).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, value]],
    ),
  );
  // Accept 4xx responses so that messages like "User not found" reach the page
  const res = await api.get<unknown>(`${PROFILE_API_URL}/${path}?${query}`, {
    validateStatus: (status) => status < 500,
  });
  if (isErrorMsg(res.data)) throw new Error(res.data.error);
  return res.data as T;
}

/**
 * Sends a GET request for how a statistic changed over time
 *
 * @param username - The player
 * @param query - What to plot and over which time range
 */
export const getTrend = (username: string, query: TrendQuery): Promise<StatisticTrend> =>
  getStatistics(`${username}/trend`, {
    statistic: query.statistic,
    bucket: query.bucket,
    cumulative: `${query.cumulative}`,
    game: query.game,
    from: query.from,
    to: query.to,
  });

/**
 * Sends a GET request comparing how a player did in two time periods
 *
 * @param username - The player
 * @param query - The two periods and, optionally, the one game to compare
 */
export const getComparison = (
  username: string,
  query: ComparisonQuery,
): Promise<PeriodComparison> => getStatistics(`${username}/compare`, { ...query });

/**
 * Sends a GET request for a player's activities, most recent first
 */
export const getActivityList = (username: string): Promise<ActivityInfo[]> =>
  getStatistics(`${username}/activities`);

/**
 * Sends a GET request for one activity's metrics next to the player's averages
 */
export const getActivityMetrics = (
  username: string,
  activityId: string,
): Promise<ActivityMetricsInfo> =>
  getStatistics(`${username}/activities/${encodeURIComponent(activityId)}`);

/**
 * Sends a GET request for one page of a player's activity history
 *
 * @param username - The player
 * @param query - Which activities to show, in what order, and which page
 */
export const getHistory = (
  username: string,
  query: ActivityHistoryQuery,
): Promise<ActivityHistoryPage> =>
  getStatistics(`${username}/history`, {
    game: query.game,
    outcome: query.outcome,
    opponent: query.opponent,
    from: query.from,
    to: query.to,
    sort: query.sort,
    order: query.order,
    page: `${query.page}`,
    pageSize: `${query.pageSize}`,
  });
