import "./Charts.css";
import type {
  ActivityContribution as Contribution,
  GameKey,
  OutcomeCounts,
} from "@gamenite/shared";
import { gameNames } from "../util/consts.ts";
import { formatChange } from "../util/chartFormat.ts";

/** "1st", "2nd", "3rd", "4th", "11th", "22nd", ... */
function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** Wins as a percentage of games played, or null if none were played */
function winRate({ played, wins }: OutcomeCounts): number | null {
  return played === 0 ? null : (100 * wins) / played;
}

/**
 * How one activity changed the player's statistics: where it falls in their
 * history, their statistics before and after it, and any achievements it unlocked.
 */
export default function ActivityContribution({
  contribution,
  game,
}: {
  contribution: Contribution;
  game: GameKey;
}) {
  const { position, gamePosition, before, after, unlocked } = contribution;
  const gameBefore = before.byGame[game] ?? { played: 0, wins: 0, losses: 0, draws: 0 };
  const gameAfter = after.byGame[game] ?? gameBefore;

  const rows: { label: string; before: number | null; after: number | null; unit?: string }[] = [
    { label: "Games played", before: before.overall.played, after: after.overall.played },
    { label: "Wins", before: before.overall.wins, after: after.overall.wins },
    { label: "Losses", before: before.overall.losses, after: after.overall.losses },
    { label: "Draws", before: before.overall.draws, after: after.overall.draws },
    {
      label: "Win rate",
      before: winRate(before.overall),
      after: winRate(after.overall),
      unit: "%",
    },
    { label: "Current win streak", before: before.currentWinStreak, after: after.currentWinStreak },
    { label: "Best win streak", before: before.bestWinStreak, after: after.bestWinStreak },
    {
      label: `${gameNames[game]} games played`,
      before: gameBefore.played,
      after: gameAfter.played,
    },
    { label: `${gameNames[game]} wins`, before: gameBefore.wins, after: gameAfter.wins },
  ];

  const show = (value: number | null, unit = "") =>
    value === null ? "—" : `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`;

  return (
    <div className="contribution">
      <p>
        This was your {ordinal(position)} game overall and your {ordinal(gamePosition)}{" "}
        {gameNames[game]} game.
      </p>

      <table className="contributionTable">
        <caption className="visuallyHidden">Your statistics before and after this game</caption>
        <thead>
          <tr>
            <th scope="col">Statistic</th>
            <th scope="col">Before</th>
            <th scope="col">After</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, before: b, after: a, unit }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{show(b, unit)}</td>
              <td>{show(a, unit)}</td>
              <td className={a !== null && b !== null && a !== b ? "changed" : ""}>
                {a === null || b === null ? "—" : formatChange(a - b, unit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {unlocked.length > 0 && (
        <div>
          <strong>Achievements unlocked by this game</strong>
          <ul className="plainList">
            {unlocked.map(({ id, icon, name, description }) => (
              <li key={id}>
                <span aria-hidden="true">{icon}</span> <strong>{name}</strong>{" "}
                <span className="smallAndGray">{description}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
