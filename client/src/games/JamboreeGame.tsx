import type { BoardGameAction, BoardGameView } from "@gamenite/shared";
import type { GameProps } from "../util/types.ts";

export default function JamboreeGame({ view, players }: GameProps<BoardGameView, BoardGameAction>) {
  const activePlayer = players[view.currentPlayerIndex];

  return (
    <section className="content spacedSection" aria-label="Jamboree game">
      <h2>
        Round {view.round} of {view.totalRounds}
      </h2>
      <p>Current turn: {activePlayer?.display ?? "Unknown player"}</p>
      <p>The four-player lobby is ready. Board turns and minigames are not implemented yet.</p>
      <ul>
        {view.players.map((boardPlayer, index) => (
          <li key={players[index]?.username ?? index}>
            {players[index]?.display ?? `Player ${index + 1}`}: {boardPlayer.coins} coins,{" "}
            {boardPlayer.stars} stars
          </li>
        ))}
      </ul>
    </section>
  );
}
