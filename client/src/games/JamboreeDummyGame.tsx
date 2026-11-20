import { useState } from "react";
import {
  BOARD_GAME_PLAYER_COUNT,
  dummyJamboreeStandings,
  type DummyJamboreeMove,
  type DummyJamboreeView,
} from "@gamenite/shared";
import type { GameProps } from "../util/types.ts";

/**
 * A development stand-in for the Jamboree board game, for building tournament
 * features. Any seated player can play a game round, finish the game, or set a
 * seat's score exactly (for example, to make a tie).
 */
export default function JamboreeDummyGame({
  view,
  players,
  userPlayerIndex,
  makeMove,
}: GameProps<DummyJamboreeView, DummyJamboreeMove>) {
  const [seat, setSeat] = useState(0);
  const [stars, setStars] = useState("0");
  const [coins, setCoins] = useState("0");

  const finished = view.phase === "finished";
  const canMove = userPlayerIndex >= 0 && !finished;
  const humanCount = view.players.filter(({ isBot }) => !isBot).length;

  /** The name to show for a seat: the player's display name, or "Bot N" */
  function seatName(index: number) {
    if (index === userPlayerIndex) return "You";
    if (view.players[index]?.isBot) return `Bot ${index - humanCount + 1}`;
    return players[index]?.display ?? `Player ${index + 1}`;
  }

  const starsValue = Number(stars);
  const coinsValue = Number(coins);
  const validScore =
    stars.trim() !== "" &&
    coins.trim() !== "" &&
    Number.isInteger(starsValue) &&
    Number.isInteger(coinsValue) &&
    starsValue >= 0 &&
    coinsValue >= 0;

  return (
    <div className="content spacedSection">
      <p className="smallAndGray">
        Development dummy for Jamboree: it seats players like Jamboree and ends with stars and
        coins, but skips the actual board game.
      </p>
      <h2>{finished ? "Game finished" : `Game round ${view.round} of ${view.totalRounds}`}</h2>

      <table aria-label={finished ? "Final standings" : "Current standings"}>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Player</th>
            <th scope="col">Stars</th>
            <th scope="col">Coins</th>
          </tr>
        </thead>
        <tbody>
          {dummyJamboreeStandings(view.players).map((standing) => (
            <tr key={standing.seat}>
              <td>{standing.rank}</td>
              <td>{seatName(standing.seat)}</td>
              <td>{standing.stars}</td>
              <td>{standing.coins}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {canMove && (
        <>
          <div style={{ display: "flex", flexDirection: "row", gap: "0.5rem" }}>
            <button className="primary narrow" onClick={() => makeMove({ type: "playRound" })}>
              Play a game round
            </button>
            <button className="secondary narrow" onClick={() => makeMove({ type: "finish" })}>
              Finish game
            </button>
          </div>

          <form
            aria-label="Set a score"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: "0.5rem" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!validScore) return;
              makeMove({ type: "setScore", seat, stars: starsValue, coins: coinsValue });
            }}
          >
            <label>
              Seat{" "}
              <select value={seat} onChange={(e) => setSeat(Number(e.target.value))}>
                {Array.from({ length: BOARD_GAME_PLAYER_COUNT }, (_, index) => (
                  <option key={index} value={index}>
                    {seatName(index)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stars{" "}
              <input
                type="number"
                min={0}
                step={1}
                value={stars}
                onChange={(e) => setStars(e.target.value)}
                style={{ width: "5rem" }}
              />
            </label>
            <label>
              Coins{" "}
              <input
                type="number"
                min={0}
                step={1}
                value={coins}
                onChange={(e) => setCoins(e.target.value)}
                style={{ width: "5rem" }}
              />
            </label>
            <button className="secondary narrow" disabled={!validScore}>
              Set score
            </button>
          </form>
        </>
      )}
    </div>
  );
}
