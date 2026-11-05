import "./JamboreeGame.css";
import type { BoardGameAction, BoardGameView } from "@gamenite/shared";
import type { GameProps } from "../util/types.ts";

function getSpaceGridPosition(index: number) {
  if (index < 8) return { gridColumn: index + 1, gridRow: 1 };
  if (index < 12) return { gridColumn: 8, gridRow: index - 6 };
  if (index < 20) return { gridColumn: 20 - index, gridRow: 6 };
  return { gridColumn: 1, gridRow: 25 - index };
}

export default function JamboreeGame({ view, players }: GameProps<BoardGameView, BoardGameAction>) {
  const activePlayer = players[view.currentPlayerIndex];

  return (
    <section className="jamboreeGame" aria-label="Jamboree game">
      <header className="jamboreeGameHeader">
        <div>
          <p className="jamboreeEyebrow">Jamboree</p>
          <h2>
            Round {view.round} <span>of {view.totalRounds}</span>
          </h2>
        </div>
        <p className="jamboreeTurn" aria-live="polite">
          <span className="jamboreeTurnDot" />
          {activePlayer?.display ?? `Player ${view.currentPlayerIndex + 1}`} is up
        </p>
      </header>

      <div className="jamboreeBoard" role="grid" aria-label="24-space board">
        <div className="jamboreeBoardCenter">
          <h3>{activePlayer?.display ?? `Player ${view.currentPlayerIndex + 1}`}&apos;s turn</h3>
          <p>Follow the trail to the star.</p>
          <div className="jamboreeStarLocation">
            <span aria-hidden="true">★</span> Star at space {view.starSpaceIndex + 1}
          </div>
        </div>

        {view.spaces.map((space) => {
          const occupants = view.players.flatMap((player, index) =>
            player.position === space.index ? [index] : [],
          );
          const hasStar = space.index === view.starSpaceIndex;
          const spaceName =
            space.kind === "blue"
              ? "Blue space"
              : space.kind === "red"
                ? "Red space"
                : "Star space";
          const marker =
            space.kind === "blue" ? "+" : space.kind === "red" ? "−" : hasStar ? "★" : "☆";

          return (
            <div
              key={space.index}
              className={`jamboreeSpace jamboreeSpace-${space.kind}${hasStar ? " is-current-star" : ""}`}
              style={getSpaceGridPosition(space.index)}
              role="gridcell"
              aria-label={`Space ${space.index + 1}, ${spaceName}${
                occupants.length
                  ? `, player ${occupants.map((index) => index + 1).join(", player ")}`
                  : ""
              }`}
              title={`Space ${space.index + 1}: ${spaceName}`}
            >
              <span className="jamboreeSpaceNumber">
                {String(space.index + 1).padStart(2, "0")}
              </span>
              <span className="jamboreeSpaceMark" aria-hidden="true">
                {marker}
              </span>
              {occupants.length > 0 && (
                <span className="jamboreeMarkers" aria-hidden="true">
                  {occupants.map((index) => (
                    <span
                      key={index}
                      className={`jamboreePlayerMarker jamboreePlayerMarker-${index}`}
                    >
                      {index + 1}
                    </span>
                  ))}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="jamboreeScoreboard" aria-label="Player scores">
        {view.players.map((boardPlayer, index) => {
          const player = players[index];
          const isActive = index === view.currentPlayerIndex;

          return (
            <div
              key={player?.username ?? index}
              className={`jamboreeScore${isActive ? " is-active" : ""}`}
              aria-current={isActive ? "step" : undefined}
            >
              <span
                className={`jamboreePlayerMarker jamboreePlayerMarker-${index}`}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div className="jamboreeScoreName">
                <strong>{player?.display ?? `Player ${index + 1}`}</strong>
                <span>{boardPlayer.characterId}</span>
              </div>
              <div className="jamboreeScoreStat" aria-label={`${boardPlayer.coins} coins`}>
                <span className="jamboreeCoinIcon" aria-hidden="true">
                  ●
                </span>
                {boardPlayer.coins}
              </div>
              <div className="jamboreeScoreStat" aria-label={`${boardPlayer.stars} stars`}>
                <span className="jamboreeStarIcon" aria-hidden="true">
                  ★
                </span>
                {boardPlayer.stars}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
