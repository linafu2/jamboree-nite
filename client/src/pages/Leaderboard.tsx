import "./TournamentLobby.css";
import "./Leaderboard.css";
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import type {
  GlobalLeaderboard,
  LeaderboardRow,
  TournamentFullLeaderboard,
} from "@gamenite/shared";
import { NavLink, useParams, useSearchParams } from "react-router-dom";
import AchievementIcons from "../components/AchievementIcons.tsx";
import useAuth from "../hooks/useAuth.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import useTournamentUpdates from "../hooks/useTournamentUpdates.ts";
import {
  getGlobalLeaderboard,
  getTournamentFullLeaderboard,
} from "../services/leaderboardService.ts";

/** How many players each page of the global leaderboard shows */
const GLOBAL_PAGE_SIZE = 20;

/** The two leaderboards, in tab order */
const VIEWS = [
  { id: "local", label: "Local" },
  { id: "global", label: "Global" },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** A column after Rank and Player: its heading, and what each row shows */
interface Column {
  heading: string;
  value: (row: LeaderboardRow) => string | number;
  /** Less important columns are hidden on narrow screens */
  optional?: boolean;
}

/** Columns for leaderboards ranked by wins across JamboreeNite */
const WIN_COLUMNS: Column[] = [
  { heading: "Wins", value: ({ wins }) => wins },
  { heading: "Played", value: ({ played }) => played, optional: true },
  {
    heading: "Win rate",
    value: ({ winRate }) => (winRate === null ? "–" : `${winRate}%`),
    optional: true,
  },
];

/** Columns for a tournament's leaderboard once it has results */
const TOURNAMENT_COLUMNS: Column[] = [
  { heading: "Stars", value: ({ tournament }) => tournament?.stars ?? 0 },
  { heading: "Coins", value: ({ tournament }) => tournament?.coins ?? 0 },
  {
    heading: "Mini-games",
    value: ({ tournament }) => tournament?.minigamesWon ?? 0,
    optional: true,
  },
  { heading: "Games", value: ({ tournament }) => tournament?.gamesPlayed ?? 0, optional: true },
];

/** Columns for a tournament's official standings, once its rounds have started */
const POINTS_COLUMNS: Column[] = [
  { heading: "Points", value: ({ tournament }) => tournament?.points ?? 0 },
  ...TOURNAMENT_COLUMNS,
];

/** Whether a row is the viewer's own */
const isMine = (row: LeaderboardRow, username: string) => row.user?.username === username;

/** One player's row: rank, name (linking to their profile), stats, achievements */
function Row({
  row,
  columns,
  username,
  pinned = false,
}: {
  row: LeaderboardRow;
  columns: Column[];
  username: string;
  pinned?: boolean;
}) {
  const mine = isMine(row, username);
  const classes = [mine ? "leaderboardMine" : "", pinned ? "leaderboardPinned" : ""];
  return (
    <tr className={classes.join(" ").trim() || undefined} aria-current={mine ? "true" : undefined}>
      <td className="leaderboardRank">{row.rank}</td>
      <th scope="row" className="leaderboardPlayer">
        {row.user ? (
          <>
            <NavLink to={`/profile/${row.user.username}`}>{row.name}</NavLink>{" "}
            <span className="smallAndGray">@{row.user.username}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">🤖 </span>
            {row.name} <span className="smallAndGray">AI player</span>
          </>
        )}
        {mine && <span className="leaderboardYouTag">You</span>}
      </th>
      {columns.map((column) => (
        <td
          key={column.heading}
          className={`leaderboardNumber${column.optional ? " leaderboardOptional" : ""}`}
        >
          {column.value(row)}
        </td>
      ))}
      <td className="leaderboardAchievements">
        {row.user ? (
          <AchievementIcons playerName={row.name} achievements={row.achievements} />
        ) : (
          <span className="smallAndGray">–</span>
        )}
      </td>
    </tr>
  );
}

/**
 * A leaderboard table. When the viewer's own row isn't among the rows, it is
 * pinned at the bottom, separately.
 */
function LeaderboardTable({
  caption,
  rows,
  columns,
  you,
}: {
  caption: string;
  rows: LeaderboardRow[];
  columns: Column[];
  you: LeaderboardRow | null;
}) {
  const { username } = useAuth();
  const pinYou = you !== null && !rows.some((row) => isMine(row, username));
  return (
    <div className="leaderboardScroll">
      <table className="leaderboardTable">
        <caption className="visuallyHidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Player</th>
            {columns.map((column) => (
              <th
                key={column.heading}
                scope="col"
                className={`leaderboardNumber${column.optional ? " leaderboardOptional" : ""}`}
              >
                {column.heading}
              </th>
            ))}
            <th scope="col">Achievements</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row
              key={row.user?.username ?? row.name}
              row={row}
              columns={columns}
              username={username}
            />
          ))}
        </tbody>
        {pinYou && (
          <tbody aria-label="Your rank">
            <Row row={you} columns={columns} username={username} pinned />
          </tbody>
        )}
      </table>
    </div>
  );
}

/**
 * The tournament's own leaderboard. It reloads whenever the tournament or
 * its games change, over the socket.
 */
function LocalLeaderboard({ tournamentId }: { tournamentId: string }) {
  const { username } = useAuth();
  const { socket } = useLoginContext();
  const [loaded, setLoaded] = useState<TournamentFullLeaderboard | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);
  // Only the latest request's answer is shown
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    getTournamentFullLeaderboard(tournamentId, username)
      .then((board) => {
        if (request === latest.current) setLoaded(board);
      })
      .catch((err: unknown) => {
        if (request === latest.current) {
          setFailed({ id: tournamentId, error: err instanceof Error ? err.message : String(err) });
        }
      });
  }, [tournamentId, username]);

  useEffect(() => {
    load();
  }, [load]);

  // Players joining or leaving, and moves in the tournament's games, change the ranking
  useTournamentUpdates(tournamentId, load);
  useEffect(() => {
    const handleUpdate = (update: { tournamentId: string }) => {
      if (update.tournamentId === tournamentId) load();
    };
    socket.on("tournamentLeaderboardUpdated", handleUpdate);
    socket.on("connect", load);
    return () => {
      socket.off("tournamentLeaderboardUpdated", handleUpdate);
      socket.off("connect", load);
    };
  }, [socket, tournamentId, load]);

  const error = failed?.id === tournamentId ? failed.error : null;
  const board = loaded?.tournamentId === tournamentId ? loaded : null;
  if (error) {
    return (
      <p className="error-message" role="alert">
        {error === "Tournament not found"
          ? "This tournament doesn't exist, so it has no leaderboard. The global leaderboard is still available."
          : error}
      </p>
    );
  }
  if (!board) return <p className="smallAndGray">Loading leaderboard…</p>;

  const columns =
    board.metric === "points"
      ? POINTS_COLUMNS
      : board.metric === "stars"
        ? TOURNAMENT_COLUMNS
        : WIN_COLUMNS;
  return (
    <>
      <p className="smallAndGray leaderboardExplain">
        {board.metric === "points"
          ? "The official standings: ranked by placement points (3 for first in a game, 2 for second, 1 for third), then stars and coins. In a bracket, players who went further come first."
          : board.started
            ? "Ranked by stars, then coins, across this tournament's games."
            : "The tournament hasn't started yet, so contestants are ranked by their total wins across JamboreeNite."}
      </p>
      {!board.hasResults ? (
        <p className="leaderboardEmpty">
          No tournament results yet. Players will be ranked here once the tournament's games are
          played.
        </p>
      ) : board.rows.length === 0 ? (
        <p className="leaderboardEmpty">No players yet.</p>
      ) : (
        <LeaderboardTable
          caption={`${board.tournamentName} leaderboard`}
          rows={board.rows}
          columns={columns}
          you={board.you}
        />
      )}
    </>
  );
}

/** Every JamboreeNite user, ranked by total wins, a page at a time */
function GlobalLeaderboardView({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const { username } = useAuth();
  const [loaded, setLoaded] = useState<GlobalLeaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    getGlobalLeaderboard({ page, pageSize: GLOBAL_PAGE_SIZE, viewer: username })
      .then((board) => {
        if (!stale) {
          setLoaded(board);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!stale) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      stale = true;
    };
  }, [page, username]);

  if (error) {
    return (
      <p className="error-message" role="alert">
        {error}
      </p>
    );
  }
  const board = loaded?.page === page ? loaded : null;
  if (!board) return <p className="smallAndGray">Loading leaderboard…</p>;

  const pages = Math.max(1, Math.ceil(board.total / board.pageSize));
  return (
    <>
      <p className="smallAndGray leaderboardExplain">
        Every JamboreeNite player, ranked by total wins. Players with equal wins share a rank.
      </p>
      {board.rows.length === 0 ? (
        <p className="leaderboardEmpty">No players on this page.</p>
      ) : (
        <LeaderboardTable
          caption="Global leaderboard"
          rows={board.rows}
          columns={WIN_COLUMNS}
          you={board.you}
        />
      )}
      <nav className="leaderboardPages" aria-label="Leaderboard pages">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span aria-live="polite">
          Page {Math.min(page, pages)} of {pages}
        </span>
        <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </nav>
    </>
  );
}

/**
 * A tournament's leaderboard page, at `/tournament/:tournamentId/leaderboard`.
 * It shows one leaderboard at a time, chosen with the tabs: Local (this
 * tournament's players, the default) or Global (every JamboreeNite player). The
 * chosen tab and page are kept in the URL (`?view=global&page=2`).
 */
export default function Leaderboard() {
  const { tournamentId } = useParams();
  const id = tournamentId ?? "";
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "global" ? "global" : "local";
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (next: View) => setParams(next === "global" ? { view: "global" } : {});

  /** Left and right arrows (and Home and End) move between the tabs */
  const handleKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (e.key) {
      case "ArrowRight":
        next = (index + 1) % VIEWS.length;
        break;
      case "ArrowLeft":
        next = (index - 1 + VIEWS.length) % VIEWS.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = VIEWS.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    choose(VIEWS[next].id);
    tabs.current[next]?.focus();
  };

  return (
    <div className="content leaderboardPage">
      <p>
        <NavLink to={`/tournament/${id}`}>← Back to the tournament</NavLink>
      </p>
      <h1>Leaderboard</h1>

      <div className="leaderboardTabs" role="tablist" aria-label="Leaderboards">
        {VIEWS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`leaderboard-tab-${tab.id}`}
            aria-selected={view === tab.id}
            aria-controls={`leaderboard-panel-${tab.id}`}
            tabIndex={view === tab.id ? 0 : -1}
            className="leaderboardTab"
            onClick={() => choose(tab.id)}
            onKeyDown={(e) => handleKey(e, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section
        className="lobbyCard leaderboardPanel"
        role="tabpanel"
        id={`leaderboard-panel-${view}`}
        aria-labelledby={`leaderboard-tab-${view}`}
      >
        {view === "local" ? (
          <LocalLeaderboard tournamentId={id} />
        ) : (
          <GlobalLeaderboardView
            page={page}
            onPage={(next) => setParams({ view: "global", page: String(next) })}
          />
        )}
      </section>
    </div>
  );
}
