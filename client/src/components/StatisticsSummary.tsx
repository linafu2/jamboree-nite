import "./Profile.css";
import type { GameKey, StatisticsInfo } from "@gamenite/shared";
import { NavLink } from "react-router-dom";
import { gameNames } from "../util/consts.ts";

/**
 * The profile's statistics section: totals, win rate, streak, and a
 * breakdown for each game the player has played, with a link to charts
 * of how they have changed over time.
 */
export default function StatisticsSummary({
  username,
  statistics,
}: {
  username: string;
  statistics: StatisticsInfo;
}) {
  const { overall, byGame, bestWinStreak } = statistics;
  const tiles = [
    { label: "Played", value: overall.played },
    { label: "Wins", value: overall.wins },
    { label: "Losses", value: overall.losses },
    { label: "Draws", value: overall.draws },
    {
      label: "Win rate",
      value: overall.played === 0 ? "—" : `${Math.round((100 * overall.wins) / overall.played)}%`,
    },
    { label: "Best streak", value: bestWinStreak },
  ];
  const gamesPlayed = (Object.keys(gameNames) as GameKey[]).flatMap((game) =>
    byGame[game] ? [{ game, counts: byGame[game] }] : [],
  );

  return (
    <section aria-labelledby="statistics-heading" className="spacedSection">
      <h3 id="statistics-heading">Statistics</h3>
      <div className="statTiles">
        {tiles.map(({ label, value }) => (
          <div className="statTile" role="group" aria-label={label} key={label}>
            <div className="statValue">{value}</div>
            <div className="smallAndGray">{label}</div>
          </div>
        ))}
      </div>
      {overall.played === 0 ? (
        <p>No games played yet.</p>
      ) : (
        <ul className="plainList">
          {gamesPlayed.map(({ game, counts }) => (
            <li key={game}>
              {gameNames[game]}: {counts.wins} won, {counts.losses} lost, {counts.draws} drawn (
              {counts.played} played)
            </li>
          ))}
        </ul>
      )}
      <NavLink to={`/profile/${username}/statistics`}>View charts and comparisons</NavLink>
    </section>
  );
}
