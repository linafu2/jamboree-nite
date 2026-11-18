import "./Charts.css";
import type {
  ActivityOutcome,
  ActivityContribution as Contribution,
  GameKey,
  OutcomeCounts,
} from "@gamenite/shared";
import { gameNames } from "../util/consts.ts";

/** "1st", "2nd", "3rd", "4th", "11th", "22nd", ... */
export function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** Wins as a percentage of games played, or null if none were played */
function winRate({ played, wins }: OutcomeCounts): number | null {
  return played === 0 ? null : (100 * wins) / played;
}

const EMPTY: OutcomeCounts = { played: 0, wins: 0, losses: 0, draws: 0 };

/**
 * One statistic's tile.
 */
interface Tile {
  label: string;
  before: number | null;
  after: number | null;
  unit?: string;
  better: "up" | "down" | "none";
}

/** Formats a value, with a dash when there is none */
function show(value: number | null, unit = ""): string {
  if (value === null) return "—";
  return `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`;
}

/** The colored badge showing how much a statistic changed */
function ChangeBadge({ before, after, unit = "", better }: Tile) {
  if (before === null || after === null || after === before) {
    return <span className="changeBadge neutral">No change</span>;
  }
  const change = after - before;
  const tone = better === "none" ? "neutral" : change > 0 === (better === "up") ? "good" : "bad";
  const arrow = change > 0 ? "▲" : "▼";
  return (
    <span className={`changeBadge ${tone}`}>
      <span aria-hidden="true">{arrow} </span>
      {change > 0 ? "+" : "−"}
      {show(Math.abs(change), unit)}
    </span>
  );
}

/**
 * Short sentences about what an activity did, like extending a win streak
 * or reaching a new best.
 */
function highlights(
  { gamePosition, before, after }: Contribution,
  game: GameKey,
  outcome: ActivityOutcome,
): string[] {
  const notes: string[] = [];
  if (gamePosition === 1) notes.push(`Your first ${gameNames[game]} game!`);

  if (outcome === "win") {
    if (after.bestWinStreak > before.bestWinStreak && after.bestWinStreak > 1) {
      notes.push(`New best win streak: ${after.bestWinStreak} in a row!`);
    } else if (after.currentWinStreak > 1) {
      notes.push(`Extended your win streak to ${after.currentWinStreak}.`);
    } else {
      notes.push("Started a new win streak.");
    }
  } else if (before.currentWinStreak > 1) {
    notes.push(`Ended a ${before.currentWinStreak}-game win streak.`);
  }

  const rateBefore = winRate(before.overall);
  const rateAfter = winRate(after.overall);
  if (
    rateBefore !== null &&
    rateAfter !== null &&
    Math.round(rateAfter) !== Math.round(rateBefore)
  ) {
    const direction = rateAfter > rateBefore ? "Raised" : "Lowered";
    notes.push(
      `${direction} your win rate from ${Math.round(rateBefore)}% to ${Math.round(rateAfter)}%.`,
    );
  }
  return notes;
}

/**
 * How one activity changed the player's statistics: highlights, a tile for
 * each statistic showing its new value and how much it changed, and any
 * achievements the activity unlocked.
 */
export default function ActivityContribution({
  contribution,
  game,
  outcome,
}: {
  contribution: Contribution;
  game: GameKey;
  outcome: ActivityOutcome;
}) {
  const { before, after, unlocked } = contribution;
  const gameBefore = before.byGame[game] ?? EMPTY;
  const gameAfter = after.byGame[game] ?? gameBefore;

  const overallTiles: Tile[] = [
    {
      label: "Games played",
      before: before.overall.played,
      after: after.overall.played,
      better: "none",
    },
    { label: "Wins", before: before.overall.wins, after: after.overall.wins, better: "up" },
    { label: "Losses", before: before.overall.losses, after: after.overall.losses, better: "down" },
    { label: "Draws", before: before.overall.draws, after: after.overall.draws, better: "none" },
    {
      label: "Win rate",
      before: winRate(before.overall),
      after: winRate(after.overall),
      unit: "%",
      better: "up",
    },
    {
      label: "Win streak",
      before: before.currentWinStreak,
      after: after.currentWinStreak,
      better: "up",
    },
    {
      label: "Best streak",
      before: before.bestWinStreak,
      after: after.bestWinStreak,
      better: "up",
    },
  ];

  const gameTiles: Tile[] = [
    { label: "Played", before: gameBefore.played, after: gameAfter.played, better: "none" },
    { label: "Wins", before: gameBefore.wins, after: gameAfter.wins, better: "up" },
    {
      label: "Win rate",
      before: winRate(gameBefore),
      after: winRate(gameAfter),
      unit: "%",
      better: "up",
    },
  ];

  const notes = highlights(contribution, game, outcome);

  const renderTiles = (tiles: Tile[]) => (
    <div className="deltaTiles">
      {tiles.map((tile) => (
        <div className="deltaTile" role="group" aria-label={tile.label} key={tile.label}>
          <div className="smallAndGray">{tile.label}</div>
          <div className="statValue">{show(tile.after, tile.unit)}</div>
          <div className="deltaFrom">
            <span className="smallAndGray">from {show(tile.before, tile.unit)}</span>{" "}
            <ChangeBadge {...tile} />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="contribution">
      {notes.length > 0 && (
        <ul className="plainList highlights">
          {notes.map((note) => (
            <li key={note} className="highlight">
              {note}
            </li>
          ))}
        </ul>
      )}

      {unlocked.length > 0 && (
        <div className="unlockedAchievements">
          <div className="smallAndGray">Achievements unlocked by this game</div>
          <ul className="plainList achievementBadges">
            {unlocked.map(({ id, icon, name, description }) => (
              <li key={id} className="achievementBadge" title={description}>
                <span className="achievementBadgeIcon" aria-hidden="true">
                  {icon}
                </span>
                <span>
                  <strong>{name}</strong>
                  <span className="smallAndGray">{description}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h5 className="tileHeading">Overall</h5>
      {renderTiles(overallTiles)}

      <h5 className="tileHeading">{gameNames[game]}</h5>
      {renderTiles(gameTiles)}
    </div>
  );
}
