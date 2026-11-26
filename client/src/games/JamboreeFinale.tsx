import { useState } from "react";
import {
  type BoardGameAction,
  type BoardGameBonusCategory,
  type BoardGameView,
} from "@gamenite/shared";
import { jamboreeCharacterColors } from "./jamboreeCharacterColors.ts";
import { jamboreeCharacterImages } from "./jamboreeCharacterImages.ts";
import "./JamboreeFinale.css";

const categoryLabels: Record<BoardGameBonusCategory, string> = {
  minigame: "Minigame Star",
  rich: "Rich Star",
  eventful: "Eventful Star",
  sightseer: "Sightseer Star",
  slowpoke: "Slowpoke Star",
};
const descriptions: Record<BoardGameBonusCategory, string> = {
  minigame: "Most minigames won",
  rich: "Most coins held at once",
  eventful: "Most red spaces landed on",
  sightseer: "Most spaces traveled",
  slowpoke: "Fewest spaces traveled",
};

export default function JamboreeFinale({
  view,
  getPlayerName,
  isHost,
  makeMove,
}: {
  view: BoardGameView;
  getPlayerName: (index: number) => string;
  isHost: boolean;
  makeMove: (move: BoardGameAction) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const finale = view.finale!;
  const { stage } = finale;
  const base = stage === "pre-bonus";
  const standings = view.players
    .map((player, index) => ({
      index,
      stars: base ? finale.basePlayers[index].stars : player.stars,
      coins: base ? finale.basePlayers[index].coins : player.coins,
    }))
    .sort((a, b) => b.stars - a.stars || b.coins - a.coins || a.index - b.index);
  const bonusIndex = stage === "bonus-1" ? 0 : stage === "bonus-2" ? 1 : -1;
  const bonus = finale.bonuses[bonusIndex];
  const winner = standings[0];
  const champions = standings.filter(
    (player) => player.stars === winner.stars && player.coins === winner.coins,
  );
  const nextLabels = {
    "pre-bonus": "Reveal first bonus star",
    "bonus-1": "Reveal second bonus star",
    "bonus-2": "Show final standings",
    standings: "Show superstar podium",
  } as const;
  return (
    <section className="jamboreeFinale" aria-label="Final standings ceremony">
      <header>
        <p className="jamboreeMiniGameEyebrow">Jamboree finale</p>
        <h3>
          {stage === "pre-bonus"
            ? "Pre-Bonus Standings"
            : bonus
              ? "Bonus Star Roulette"
              : stage === "standings"
                ? "Final Standings"
                : "Superstar Podium"}
        </h3>
      </header>
      {bonus && (
        <div key={stage} className="jamboreeBonusCard" aria-live="polite">
          <strong>{categoryLabels[bonus.category]}</strong>
          <span>{descriptions[bonus.category]}</span>
          <p className="jamboreeBonusWinners">
            ★ +1 star: {bonus.winners.map(getPlayerName).join(", ")}
          </p>
        </div>
      )}
      {stage === "podium" && (
        <div className="jamboreePodium" aria-live="polite">
          <span aria-hidden="true">👑</span>
          <strong>{champions.length > 1 ? "Shared Superstars" : "Superstar"}</strong>
          <span>{champions.map(({ index }) => getPlayerName(index)).join(" & ")}</span>
        </div>
      )}
      <ol
        className="jamboreeFinaleStandings"
        aria-label={base ? "Pre-bonus standings" : "Current standings"}
      >
        {standings.map((player, order) => {
          const rank =
            standings.findIndex(
              (other) => other.stars === player.stars && other.coins === player.coins,
            ) + 1;
          return (
            <li
              key={player.index}
              className={stage === "podium" && order < champions.length ? "is-champion" : undefined}
            >
              <span className="jamboreeFinaleRank">{rank}</span>
              <img
                className="jamboreePlayerMarker"
                src={jamboreeCharacterImages[view.players[player.index].characterId]}
                alt=""
                style={{
                  backgroundColor: jamboreeCharacterColors[view.players[player.index].characterId],
                }}
              />
              <strong>{getPlayerName(player.index)}</strong>
              <span>
                <span className="jamboreeStarIcon">★</span> {player.stars}{" "}
                <span className="jamboreeCoinIcon">●</span> {player.coins}
              </span>
            </li>
          );
        })}
      </ol>
      {!base && !bonus && (
        <p className="jamboreeFinaleTie">
          Stars rank first; coins break star ties. Equal stars and coins share the victory.
        </p>
      )}
      {stage === "podium" && (
        <div className="jamboreeFinaleStats">
          <button
            type="button"
            className="secondary narrow"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Hide match stats" : "Show match stats"}
          </button>
          {expanded && (
            <ul aria-label="Match stats">
              {finale.stats.map((stat, index) => (
                <li key={index}>
                  <strong>{getPlayerName(index)}</strong>: {stat.minigamesWon} minigame wins,{" "}
                  {stat.spacesTraveled} spaces traveled, {stat.blueLandings} blue,{" "}
                  {stat.redLandings} red
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {stage !== "podium" &&
        (isHost ? (
          <button
            type="button"
            className="primary narrow"
            onClick={() => makeMove({ type: "finaleAdvance", stage })}
          >
            {nextLabels[stage]}
          </button>
        ) : (
          <p className="jamboreeFinaleTie">Waiting for the host to continue.</p>
        ))}
    </section>
  );
}
