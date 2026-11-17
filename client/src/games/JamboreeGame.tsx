import "./JamboreeGame.css";
import {
  boardGameCharacterLabels,
  type BoardGameAction,
  type BoardGameView,
} from "@gamenite/shared";
import type { GameProps } from "../util/types.ts";
import JamboreeMiniGame from "./JamboreeMiniGame.tsx";
import JamboreeFinale from "./JamboreeFinale.tsx";
import { jamboreeCharacterColors } from "./jamboreeCharacterColors.ts";

function getSpaceGridPosition(index: number) {
  if (index < 8) return { gridColumn: index + 1, gridRow: 1 };
  if (index < 12) return { gridColumn: 8, gridRow: index - 6 };
  if (index < 20) return { gridColumn: 20 - index, gridRow: 6 };
  return { gridColumn: 1, gridRow: 25 - index };
}

export default function JamboreeGame({
  view,
  players,
  userPlayerIndex,
  makeMove,
  isHost = false,
}: GameProps<BoardGameView, BoardGameAction> & { isHost?: boolean }) {
  const getPlayerName = (playerIndex: number) => {
    const human = players[playerIndex];
    if (human) return human.display;
    if (view.players[playerIndex]?.isBot) return `Bot ${playerIndex - players.length + 1}`;
    return `Player ${playerIndex + 1}`;
  };
  const isMyTurn = userPlayerIndex === view.currentPlayerIndex && view.phase === "turn";
  const isMyStarChoice =
    userPlayerIndex === view.currentPlayerIndex && view.phase === "star-choice";
  const activeCoins = view.players[view.currentPlayerIndex]?.coins ?? 0;
  const isMiniGame =
    view.phase === "minigame" || view.phase === "minigame-results" || view.phase === "finished";
  const lastRollEvent = [...view.activityLog].reverse().find((event) => event.type === "roll");
  const lastTurnEvents = lastRollEvent
    ? view.activityLog.slice(view.activityLog.lastIndexOf(lastRollEvent))
    : [];
  const lastMoveEvent = lastTurnEvents.find((event) => event.type === "move");
  const lastCoinEvent = lastTurnEvents.find((event) => event.type === "coins");
  const activePlayerName = getPlayerName(view.currentPlayerIndex);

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
          {view.phase === "star-choice"
            ? `${activePlayerName} has a star choice`
            : view.phase === "minigame"
              ? "Minigame in progress"
              : view.phase === "minigame-results"
                ? "Minigame results"
                : view.phase === "finished"
                  ? view.finale && view.finale.stage !== "podium"
                    ? "Final ceremony"
                    : "Game complete"
                  : `${activePlayerName} is up`}
        </p>
      </header>

      {view.phase === "finished" && view.finale ? (
        <JamboreeFinale
          view={view}
          getPlayerName={getPlayerName}
          isHost={isHost}
          makeMove={makeMove}
        />
      ) : (
        isMiniGame && (
          <JamboreeMiniGame
            view={view}
            players={players}
            userPlayerIndex={userPlayerIndex}
            makeMove={makeMove}
          />
        )
      )}
      <div className="jamboreeBoard" role="grid" aria-label="24-space board" hidden={isMiniGame}>
        <div className="jamboreeBoardCenter">
          <h3>
            {view.phase === "turn"
              ? `${activePlayerName}'s turn`
              : view.phase === "star-choice"
                ? `${activePlayerName} landed on the star!`
                : "Round complete"}
          </h3>
          {lastRollEvent && lastMoveEvent ? (
            <p className="jamboreeRollResult" aria-live="polite">
              {getPlayerName(lastRollEvent.playerIndex)} rolled {lastRollEvent.value} and moved from
              space {lastMoveEvent.from + 1} to {lastMoveEvent.to + 1}
              {lastCoinEvent &&
                `; ${lastCoinEvent.change > 0 ? "gained" : "lost"} ${Math.abs(lastCoinEvent.change)} coins`}
              .
            </p>
          ) : (
            <p>Roll to move 1-10 spaces.</p>
          )}
          <div className="jamboreeStarLocation">
            <span aria-hidden="true">★</span> Star at space {view.starSpaceIndex + 1}
          </div>
          {view.phase === "turn" ? (
            <button
              type="button"
              className="primary narrow jamboreeRollButton"
              disabled={!isMyTurn}
              onClick={() => makeMove({ type: "roll" })}
            >
              {isMyTurn ? "Roll Dice" : `Waiting for ${activePlayerName}`}
            </button>
          ) : view.phase === "star-choice" ? (
            isMyStarChoice ? (
              <div className="jamboreeStarActions">
                <p>
                  {activeCoins >= 20
                    ? "Spend 20 coins to gain a star?"
                    : `You need 20 coins; you have ${activeCoins}.`}
                </p>
                <button
                  type="button"
                  className="primary narrow"
                  disabled={activeCoins < 20}
                  onClick={() => makeMove({ type: "buyStar", purchase: true })}
                >
                  Buy Star (20 coins)
                </button>
                <button
                  type="button"
                  className="secondary narrow"
                  onClick={() => makeMove({ type: "buyStar", purchase: false })}
                >
                  Continue
                </button>
              </div>
            ) : (
              <p>{`Waiting for ${activePlayerName} to choose.`}</p>
            )
          ) : (
            <p className="jamboreePhaseNotice">Minigame phase is next.</p>
          )}
        </div>

        {view.spaces.map((space) => {
          const occupants = view.players.flatMap((player, index) =>
            player.position === space.index ? [index] : [],
          );
          const hasStar = space.index === view.starSpaceIndex;
          const spaceName = space.kind === "blue" ? "Blue space" : "Red space";
          const marker = space.kind === "blue" ? "+" : "−";

          return (
            <div
              key={space.index}
              className={`jamboreeSpace jamboreeSpace-${space.kind}${hasStar ? " has-star" : ""}`}
              style={getSpaceGridPosition(space.index)}
              role="gridcell"
              aria-label={`Space ${space.index + 1}, ${spaceName}${hasStar ? ", current star location" : ""}${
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
              {hasStar && (
                <span className="jamboreeSpaceStar" aria-label="Star location">
                  ★
                </span>
              )}
              {occupants.length > 0 && (
                <span className="jamboreeMarkers" aria-hidden="true">
                  {occupants.map((index) => (
                    <span
                      key={index}
                      className="jamboreePlayerMarker"
                      style={{
                        backgroundColor: jamboreeCharacterColors[view.players[index].characterId],
                      }}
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
          const isActive = !isMiniGame && index === view.currentPlayerIndex;

          return (
            <div
              key={player?.username ?? index}
              className={`jamboreeScore${isActive ? " is-active" : ""}`}
              aria-current={isActive ? "step" : undefined}
            >
              <span
                className="jamboreePlayerMarker"
                style={{ backgroundColor: jamboreeCharacterColors[boardPlayer.characterId] }}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div className="jamboreeScoreName">
                <strong>{getPlayerName(index)}</strong>
              </div>
              <div className="jamboreeScoreStats">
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
              <div className="jamboreeScoreCharacter">
                {boardGameCharacterLabels[boardPlayer.characterId]}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
