import "../components/Charts.css";
import { NavLink, useParams, useSearchParams } from "react-router-dom";
import {
  ACTIVITY_SORTS,
  SORT_ORDERS,
  zActivityOutcome,
  type ActivityHistoryQuery,
  type ActivityOutcome,
  type ActivitySort,
  type GameKey,
  type SortOrder,
} from "@gamenite/shared";
import ActivityItem from "../components/ActivityItem.tsx";
import useAsyncData from "../hooks/useAsyncData.ts";
import useProfile from "../hooks/useProfile.ts";
import { getHistory } from "../services/profileService.ts";
import { gameNames, LISTED_GAMES } from "../util/consts.ts";

/** How many activities are on a page */
const PAGE_SIZE = 10;

const GAMES = LISTED_GAMES;
const OUTCOMES = zActivityOutcome.options;

const outcomeLabels: { [key in ActivityOutcome]: string } = {
  win: "Win",
  loss: "Loss",
  draw: "Draw",
};
const sortLabels: { [key in ActivitySort]: string } = {
  date: "Date",
  game: "Game",
  outcome: "Result",
};
const orderLabels: { [key in SortOrder]: string } = { desc: "Descending", asc: "Ascending" };

/** Settings with these values are left out of the page's URL */
const DEFAULTS: Record<string, string> = { sort: "date", order: "desc", page: "1" };

/** @returns `value` if it is one of the `allowed` options, otherwise `fallback` */
function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((option) => option === value) ?? fallback;
}

/** @returns `value` if it looks like a date from a date input ("2026-01-31"), otherwise "" */
function asDate(value: string | null): string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

/**
 * A user's full activity history. The activities can be filtered by game,
 * result, opponent, and date, and sorted by date, game, or result. What is
 * chosen is kept in the page's URL, so it survives going back to the page.
 */
export default function ActivityHistory() {
  const { username } = useParams();
  const [params, setParams] = useSearchParams();

  // non-nullish assertion is okay here given that ActivityHistory is only called in a
  // route with `:username` on the path
  const profile = useProfile(username!);
  if ("message" in profile) return <div className="content">{profile.message}</div>;

  const game = pick<GameKey | "">(params.get("game"), ["", ...GAMES], "");
  const outcome = pick<ActivityOutcome | "">(params.get("outcome"), ["", ...OUTCOMES], "");
  const opponent = params.get("opponent") ?? "";
  const from = asDate(params.get("from"));
  const to = asDate(params.get("to"));
  const sort = pick(params.get("sort"), ACTIVITY_SORTS, "date");
  const order = pick(params.get("order"), SORT_ORDERS, "desc");
  const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes)) {
      if (value === "" || value === DEFAULTS[name]) next.delete(name);
      else next.set(name, value);
    }
    // Showing something different starts again from the first page
    const changesPage = "page" in changes;
    if (!changesPage) next.delete("page");
    setParams(next, { replace: !changesPage });
  };

  const filtered =
    game !== "" || outcome !== "" || opponent.trim() !== "" || from !== "" || to !== "";
  const query: ActivityHistoryQuery = {
    game: game === "" ? undefined : game,
    outcome: outcome === "" ? undefined : outcome,
    opponent: opponent.trim() === "" ? undefined : opponent.trim(),
    from: from === "" ? undefined : from,
    to: to === "" ? undefined : to,
    sort,
    order,
    page,
    pageSize: PAGE_SIZE,
  };

  return (
    <div className="content" data-profile-theme={profile.details.customization.theme}>
      <section className="spacedSection">
        <h2>Activity history for {profile.user.display}</h2>
        <NavLink to={`/profile/${profile.user.username}`}>Back to profile</NavLink>
      </section>
      <section className="spacedSection">
        <div className="chartControls" role="group" aria-label="Filter and sort activities">
          <label>
            Game
            <select
              aria-label="Game"
              value={game}
              onChange={(e) => update({ game: e.target.value })}
            >
              <option value="">All games</option>
              {GAMES.map((option) => (
                <option key={option} value={option}>
                  {gameNames[option]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Result
            <select
              aria-label="Result"
              value={outcome}
              onChange={(e) => update({ outcome: e.target.value })}
            >
              <option value="">Any result</option>
              {OUTCOMES.map((option) => (
                <option key={option} value={option}>
                  {outcomeLabels[option]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Opponent
            <input
              aria-label="Opponent"
              type="text"
              maxLength={50}
              placeholder="Name or username"
              value={opponent}
              onChange={(e) => update({ opponent: e.target.value })}
            />
          </label>
          <label>
            From
            <input
              aria-label="From date"
              type="date"
              value={from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label>
            To
            <input
              aria-label="To date"
              type="date"
              value={to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
          <label>
            Sort by
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => update({ sort: e.target.value })}
            >
              {ACTIVITY_SORTS.map((option) => (
                <option key={option} value={option}>
                  {sortLabels[option]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Order
            <select
              aria-label="Order"
              value={order}
              onChange={(e) => update({ order: e.target.value })}
            >
              {SORT_ORDERS.map((option) => (
                <option key={option} value={option}>
                  {orderLabels[option]}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <button
              onClick={() => update({ game: "", outcome: "", opponent: "", from: "", to: "" })}
            >
              Clear filters
            </button>
          )}
        </div>
        {from !== "" && to !== "" && from > to ? (
          <p>The end date must not be before the start date.</p>
        ) : (
          <HistoryResults
            username={profile.user.username}
            query={query}
            filtered={filtered}
            onPage={(next) => update({ page: `${next}` })}
          />
        )}
      </section>
    </div>
  );
}

/**
 * Loads one page of the history and shows it with a summary and buttons to
 * move between pages.
 */
function HistoryResults({
  username,
  query,
  filtered,
  onPage,
}: {
  username: string;
  query: ActivityHistoryQuery;
  filtered: boolean;
  onPage: (page: number) => void;
}) {
  const history = useAsyncData(`${username}/${JSON.stringify(query)}`, () =>
    getHistory(username, query),
  );
  if ("message" in history) return <p>{history.message}</p>;

  const { items, total, page, pageSize, pageCount } = history;
  if (total === 0) {
    return (
      <p role="status">{filtered ? "No activities match these filters." : "No activity yet."}</p>
    );
  }

  const first = (page - 1) * pageSize + 1;
  const last = first + items.length - 1;
  return (
    <>
      <p role="status">
        {`Showing ${first} to ${last} of ${total} ${total === 1 ? "activity" : "activities"}`}
      </p>
      <ul className="plainList">
        {items.map((activity) => (
          <ActivityItem key={activity.activityId} username={username} activity={activity} />
        ))}
      </ul>
      <div className="buttonRow">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span>{`Page ${page} of ${pageCount}`}</span>
        <button disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
