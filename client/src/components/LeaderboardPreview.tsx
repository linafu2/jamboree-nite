import "./LeaderboardPreview.css";
import { useCallback, useEffect, useState } from "react";
import type { TournamentLeaderboard, TournamentStanding } from "@gamenite/shared";
import useLoginContext from "../hooks/useLoginContext.ts";
import { getTournamentLeaderboard } from "../services/tournamentService.ts";

/** How many players each category shows */
const CATEGORY_SIZE = 3;
/** How many players the overall leaderboard shows */
const OVERALL_SIZE = 6;

/** A player's name: their display name with their username, or "🤖 Bot N" */
function StandingName({ standing }: { standing: TournamentStanding }) {
  return standing.user ? (
    <span className="leaderboardName">
      {standing.name} <span className="smallAndGray">@{standing.user.username}</span>
    </span>
  ) : (
    <span className="leaderboardName">
      <span aria-hidden="true">🤖 </span>
      {standing.name} <span className="smallAndGray">AI player</span>
    </span>
  );
}

/** A player's identity, for React keys */
const keyOf = (standing: TournamentStanding) => standing.user?.username ?? standing.name;

/**
 * One category, such as Most Stars: the top players by one total, with their
 * overall order breaking ties
 */
function Category({
  title,
  standings,
  value,
  unit,
}: {
  title: string;
  standings: TournamentStanding[];
  value: (standing: TournamentStanding) => number;
  unit: string;
}) {
  const top = [...standings].sort((a, b) => value(b) - value(a)).slice(0, CATEGORY_SIZE);
  const headingId = `leaderboard-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section className="leaderboardCategory" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      <ol className="leaderboardList">
        {top.map((standing) => (
          <li key={keyOf(standing)}>
            <StandingName standing={standing} />
            <span className="leaderboardValue">
              {value(standing)} {unit}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The live lobby's leaderboard preview: the top players for most stars, most
 * coins, and most mini-games won across the tournament's games, and the top
 * of the overall leaderboard (stars first, then coins, or once the rounds have
 * started, the official standings by placement points). It updates live, over
 * the socket, as the games are played.
 *
 * @param tournamentId - The tournament
 */
export default function LeaderboardPreview({ tournamentId }: { tournamentId: string }) {
  const { socket } = useLoginContext();
  const [leaderboard, setLeaderboard] = useState<TournamentLeaderboard | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);

  /** Loads the leaderboard as it is now */
  const load = useCallback(() => {
    getTournamentLeaderboard(tournamentId)
      .then(setLeaderboard)
      .catch((err: unknown) =>
        setFailed({ id: tournamentId, error: err instanceof Error ? err.message : String(err) }),
      );
  }, [tournamentId]);

  useEffect(() => {
    load();
  }, [load]);

  // The live lobby already watches the tournament, so its leaderboard updates
  // arrive here. After reconnecting, load it again in case an update was missed.
  useEffect(() => {
    const handleUpdate = (update: TournamentLeaderboard) => {
      if (update.tournamentId === tournamentId) setLeaderboard(update);
    };
    socket.on("tournamentLeaderboardUpdated", handleUpdate);
    socket.on("connect", load);
    return () => {
      socket.off("tournamentLeaderboardUpdated", handleUpdate);
      socket.off("connect", load);
    };
  }, [socket, tournamentId, load]);

  const standings = leaderboard?.tournamentId === tournamentId ? leaderboard.standings : null;
  const error = failed?.id === tournamentId ? failed.error : null;

  return (
    <section className="lobbyCard leaderboardPreview" aria-labelledby="leaderboard-preview-heading">
      <h2 id="leaderboard-preview-heading">Leaderboard preview</h2>
      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : standings === null ? (
        <p className="smallAndGray">Loading leaderboard…</p>
      ) : standings.length === 0 ? (
        <p className="smallAndGray">
          The leaderboard will fill in once games begin: most stars, most coins, most mini-games
          won, and the overall standings.
        </p>
      ) : (
        <div className="leaderboardCategories">
          <Category
            title="Most Stars"
            standings={standings}
            value={(standing) => standing.stars}
            unit="★"
          />
          <Category
            title="Most Coins"
            standings={standings}
            value={(standing) => standing.coins}
            unit="coins"
          />
          <Category
            title="Most Mini-games"
            standings={standings}
            value={(standing) => standing.minigamesWon}
            unit="won"
          />
          <section
            className="leaderboardCategory leaderboardOverall"
            aria-labelledby="leaderboard-overall"
          >
            <h3 id="leaderboard-overall">Overall Leaderboard</h3>
            <ol className="leaderboardList">
              {standings.slice(0, OVERALL_SIZE).map((standing) => (
                <li key={keyOf(standing)}>
                  <span className="leaderboardRank">{standing.rank}.</span>
                  <StandingName standing={standing} />
                  <span className="leaderboardValue">
                    {standing.points === undefined ? (
                      <span aria-label={`${standing.stars} stars, ${standing.coins} coins`}>
                        <span aria-hidden="true">
                          ★ {standing.stars} · ● {standing.coins}
                        </span>
                      </span>
                    ) : (
                      <span aria-label={`${standing.points} points, ${standing.stars} stars`}>
                        <span aria-hidden="true">
                          {standing.points} pts · ★ {standing.stars}
                        </span>
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </section>
  );
}
