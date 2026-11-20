import type {
  ActivityHistoryPage,
  ActivityHistoryQuery,
  ActivityInfo,
  ActivityOutcome,
  ActivitySort,
  GameKey,
  SortOrder,
} from "@gamenite/shared";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Where each outcome falls when sorting by outcome: wins, then draws, then losses */
const outcomeRank: { [key in ActivityOutcome]: number } = { win: 0, draw: 1, loss: 2 };

/**
 * Where each game falls when sorting by game: alphabetical by the names that
 * players see (Jamboree Board Game, Jamboree Dummy (dev), Nim, Number
 * Guesser). A new game has to be added here, or this does not compile.
 */
const gameRank: { [key in GameKey]: number } = {
  jamboree: 0,
  jamboreeDummy: 1,
  nim: 2,
  guess: 3,
};

/**
 * Keeps the activities that match every filter of a history query.
 *
 * @param activities - A player's activities, in any order
 * @param query - The filters to apply; sorting and paging are ignored here
 * @returns the matching activities, in their original order
 */
export function filterHistory(
  activities: ActivityInfo[],
  query: ActivityHistoryQuery,
): ActivityInfo[] {
  const from = query.from === undefined ? undefined : Date.parse(`${query.from}T00:00:00.000Z`);
  // `to` is a whole day, so the range ends where the next day begins
  const to = query.to === undefined ? undefined : Date.parse(`${query.to}T00:00:00.000Z`) + DAY_MS;
  const opponent = query.opponent?.toLowerCase();

  return activities.filter((activity) => {
    const completed = activity.completedAt.getTime();
    return (
      (query.game === undefined || activity.type === query.game) &&
      (query.outcome === undefined || activity.outcome === query.outcome) &&
      (from === undefined || completed >= from) &&
      (to === undefined || completed < to) &&
      (opponent === undefined ||
        activity.opponents.some(
          ({ username, display }) =>
            username.toLowerCase().includes(opponent) || display.toLowerCase().includes(opponent),
        ))
    );
  });
}

function compareBy(sort: ActivitySort, a: ActivityInfo, b: ActivityInfo): number {
  switch (sort) {
    case "date":
      return a.completedAt.getTime() - b.completedAt.getTime();
    case "game":
      return gameRank[a.type] - gameRank[b.type];
    case "outcome":
      return outcomeRank[a.outcome] - outcomeRank[b.outcome];
  }
}

/**
 * Sorts activities. Activities that tie on the sort (two wins, say) are
 * always put newest first, so the order never changes between requests and a
 * page boundary never shuffles the same activity onto two pages.
 *
 * @param activities - The activities to sort (not modified)
 * @param sort - What to sort by
 * @param order - `asc` for oldest or best first, `desc` for newest or worst first
 * @returns a sorted copy
 */
export function sortHistory(
  activities: ActivityInfo[],
  sort: ActivitySort,
  order: SortOrder,
): ActivityInfo[] {
  const direction = order === "asc" ? 1 : -1;
  return [...activities].sort(
    (a, b) =>
      direction * compareBy(sort, a, b) ||
      b.completedAt.getTime() - a.completedAt.getTime() ||
      a.activityId.localeCompare(b.activityId),
  );
}

/**
 * Filters, sorts, and pages a player's activity history.
 *
 * @param activities - All of a player's activities, in any order
 * @param query - Which activities to show, in what order, and which page
 * @returns the requested page; if the page is past the end, the last page
 */
export function queryHistory(
  activities: ActivityInfo[],
  query: ActivityHistoryQuery,
): ActivityHistoryPage {
  const matching = sortHistory(filterHistory(activities, query), query.sort, query.order);
  const { pageSize } = query;
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const page = Math.min(query.page, pageCount);
  return {
    items: matching.slice((page - 1) * pageSize, page * pageSize),
    total: matching.length,
    page,
    pageSize,
    pageCount,
  };
}
