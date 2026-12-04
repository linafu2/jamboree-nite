import "./JamboreeGame.css";
import { useEffect, useRef, useState } from "react";
import {
  BOARD_GAME_ROLL_ANIMATION_MS,
  BOARD_GAME_MOVEMENT_STEP_MS,
  BOARD_GAME_MINIGAME_REWARD,
  boardGameShortestDistance,
  boardGameCharacterLabels,
  type BoardGameAction,
  type BoardGameLogEntry,
  type BoardGamePlayerState,
  type BoardGameView,
} from "@gamenite/shared";
import type { GameProps } from "../util/types.ts";
import JamboreeMiniGame from "./JamboreeMiniGame.tsx";
import JamboreeFinale from "./JamboreeFinale.tsx";
import { jamboreeCharacterColors } from "./jamboreeCharacterColors.ts";
import { jamboreeCharacterImages } from "./jamboreeCharacterImages.ts";
import { getSpaceGridPosition } from "./jamboreeBoardLayout.ts";

function MovingMarker({
  move,
  roll,
  player,
  spaceCount,
  startedAt,
}: {
  move: Extract<BoardGameLogEntry, { type: "move" }>;
  roll: number;
  player: BoardGamePlayerState;
  spaceCount: number;
  startedAt?: number;
}) {
  const [startTime] = useState(() => startedAt ?? Date.now());
  const [step, setStep] = useState(() =>
    Math.min(roll, Math.max(0, Math.floor((Date.now() - startTime) / BOARD_GAME_MOVEMENT_STEP_MS))),
  );
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setStep(
        Math.min(
          roll,
          Math.max(0, Math.floor((Date.now() - startTime) / BOARD_GAME_MOVEMENT_STEP_MS)),
        ),
      );
    }, 20);
    return () => window.clearInterval(timer);
  }, [roll, startTime]);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const forward = (move.from + roll) % spaceCount === move.to;
  const spaceAt = (stepsTaken: number) =>
    (move.from + (forward ? stepsTaken : -stepsTaken) + spaceCount) % spaceCount;
  const position = reducedMotion ? move.to : spaceAt(step);
  // The spaces the piece has passed so far light up behind it, the newest brightest
  const trail = reducedMotion
    ? []
    : Array.from({ length: Math.max(0, step - 1) }, (_, index) => spaceAt(index + 1));
  return (
    <>
      {trail.map((space, index) => (
        <div
          key={space}
          className="jamboreeTrail"
          style={{
            ...getSpaceGridPosition(space),
            opacity: 0.35 + (0.55 * (index + 1)) / Math.max(1, trail.length),
          }}
          aria-hidden="true"
        />
      ))}
      <div
        className={`jamboreeMovingMarker${step < roll && !reducedMotion ? " is-moving" : ""}`}
        style={getSpaceGridPosition(position)}
        data-position={position}
        aria-hidden="true"
      >
        <img
          className="jamboreePlayerMarker"
          src={jamboreeCharacterImages[player.characterId]}
          alt=""
          data-player-number={move.playerIndex + 1}
          style={{ backgroundColor: jamboreeCharacterColors[player.characterId] }}
        />
      </div>
    </>
  );
}

function CoinDelta({
  event,
  delay,
  startedAt,
}: {
  event: Extract<BoardGameLogEntry, { type: "coins" }>;
  delay: number;
  startedAt?: number;
}) {
  const [elapsed] = useState(() => (startedAt ? Math.max(0, Date.now() - startedAt) : 0));
  return (
    <span
      className={`jamboreeCoinDelta${event.change < 0 ? " is-loss" : ""}`}
      style={{ animationDelay: `${delay - elapsed}ms` }}
      aria-label={`${event.change > 0 ? "Gained" : "Lost"} ${Math.abs(event.change)} coins`}
    >
      {event.change > 0 ? "+" : ""}
      {event.change} ●
    </span>
  );
}

function PurchaseStar({ startedAt }: { startedAt?: number }) {
  const [elapsed] = useState(() => (startedAt ? Math.max(0, Date.now() - startedAt) : 0));
  return (
    <div
      className="jamboreePurchaseStar"
      role="img"
      aria-label="Star purchased"
      style={{ animationDelay: `${-elapsed}ms` }}
    >
      ★
    </div>
  );
}

function describeActivity(event: BoardGameLogEntry) {
  switch (event.type) {
    case "roll":
      return `rolled ${event.value}`;
    case "move":
      return `moved from space ${event.from + 1} to space ${event.to + 1}`;
    case "coins":
      return `${event.change > 0 ? "gained" : "lost"} ${Math.abs(event.change)} coins (${event.reason.replaceAll("-", " ")})`;
    case "star":
      return "purchased a star";
    case "minigame": {
      const name =
        event.kind === "digging"
          ? "Digging Dash"
          : event.kind === "fishing"
            ? "Fishing Frenzy"
            : "Lumber Tumble";
      if (event.result === "loss") return `lost ${name}`;
      return `${event.result === "tie" ? "tied" : "won"} ${name} and earned ${BOARD_GAME_MINIGAME_REWARD} coins`;
    }
  }
}

export default function JamboreeGame({
  view,
  players,
  userPlayerIndex,
  makeMove,
  isHost = false,
}: GameProps<BoardGameView, BoardGameAction> & { isHost?: boolean }) {
  const [revealedRollIndex, setRevealedRollIndex] = useState(-1);
  const [directionsVisible, setDirectionsVisible] = useState(true);
  const [activityLogPhase, setActivityLogPhase] = useState<string | null>(null);
  const activityLogButtonRef = useRef<HTMLButtonElement>(null);
  const getPlayerName = (playerIndex: number) => {
    const human = players[playerIndex];
    if (human) return human.display;
    if (view.players[playerIndex]?.isBot) return `Bot ${playerIndex - players.length + 1}`;
    return `Player ${playerIndex + 1}`;
  };
  const isMyTurn = userPlayerIndex === view.currentPlayerIndex && view.phase === "turn";
  const isMyMovementChoice =
    userPlayerIndex === view.currentPlayerIndex &&
    view.phase === "movement-choice" &&
    (view.selectedDirection === null || view.selectedDirection === undefined);
  const isMyStarChoice =
    userPlayerIndex === view.currentPlayerIndex && view.phase === "star-choice";
  const activeCoins = view.players[view.currentPlayerIndex]?.coins ?? 0;
  const isMiniGame =
    view.phase === "minigame" || view.phase === "minigame-results" || view.phase === "finished";
  const lastRollEvent = [...view.activityLog].reverse().find((event) => event.type === "roll");
  const rollIndex = lastRollEvent ? view.activityLog.lastIndexOf(lastRollEvent) : -1;
  const isRolling =
    view.phase === "movement-choice" &&
    (view.selectedDirection === undefined || view.selectedDirection === null) &&
    revealedRollIndex !== rollIndex;
  useEffect(() => {
    if (view.phase !== "movement-choice" || rollIndex < 0) return;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : BOARD_GAME_ROLL_ANIMATION_MS;
    const timer = window.setTimeout(() => setRevealedRollIndex(rollIndex), delay);
    return () => window.clearTimeout(timer);
  }, [view.phase, rollIndex]);
  const activityLogVisible = activityLogPhase === view.phase && !isMiniGame;
  const lastTurnEvents = lastRollEvent
    ? view.activityLog.slice(view.activityLog.lastIndexOf(lastRollEvent))
    : [];
  const visibleActivity = [...view.activityLog]
    .filter(
      (event) =>
        !(event.type === "coins" && event.reason === "minigame") &&
        !(event.type === "minigame" && event.result === "loss"),
    )
    .reverse();
  // The most recent thing worth telling the next player about: coins, a star, or a minigame win,
  // or failing those the last move
  const lastNotableEvent =
    visibleActivity.find(
      (event) => event.type === "coins" || event.type === "star" || event.type === "minigame",
    ) ?? visibleActivity.find((event) => event.type === "move");
  const lastMoveEvent = lastTurnEvents.find((event) => event.type === "move");
  const lastCoinEvent = lastTurnEvents.find((event) => event.type === "coins");
  const lastPurchase =
    view.phase === "star-purchase"
      ? [...view.activityLog].reverse().find((event) => event.type === "star")
      : undefined;
  const lastPurchaseIndex = lastPurchase ? view.activityLog.lastIndexOf(lastPurchase) : -1;
  const activePlayerName = getPlayerName(view.currentPlayerIndex);
  const movementPlayer = view.players[view.currentPlayerIndex];
  const movementRoll = view.phase === "movement-choice" && !isRolling ? view.lastRoll : null;
  const getLanding = (direction: -1 | 1) =>
    movementPlayer && movementRoll !== null
      ? (movementPlayer.position + direction * movementRoll + view.spaces.length) %
        view.spaces.length
      : null;
  const forwardLanding = getLanding(1);
  const backwardLanding = getLanding(-1);
  const forwardKind = forwardLanding === null ? undefined : view.spaces[forwardLanding]?.kind;
  const backwardKind = backwardLanding === null ? undefined : view.spaces[backwardLanding]?.kind;
  const spacesToStar = (position: number | null) =>
    position === null
      ? null
      : boardGameShortestDistance(position, view.starSpaceIndex, view.spaces.length);
  const starDistanceLabel = (position: number | null) => {
    const distance = spacesToStar(position);
    if (distance === null) return "";
    if (distance === 0) return "★!";
    return `${distance} ${distance === 1 ? "space" : "spaces"} to ★`;
  };

  return (
    <section className="jamboreeGame" aria-label="Jamboree game">
      <header className="jamboreeGameHeader">
        <div className="jamboreeGameTitle">
          <p className="jamboreeEyebrow">Jamboree</p>
          <h2>
            Round {view.round} <span>of {view.totalRounds}</span>
          </h2>
        </div>
        <p className="jamboreeTurn" aria-live="polite">
          <span className="jamboreeTurnDot" />
          {view.phase === "movement-choice"
            ? isRolling
              ? `${activePlayerName} is rolling`
              : `${activePlayerName} is choosing a direction`
            : view.phase === "landing"
              ? `${activePlayerName} is moving`
              : view.phase === "star-choice"
                ? `${activePlayerName} has a star choice`
                : view.phase === "star-purchase"
                  ? `${activePlayerName} got a star!`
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

      <div className="jamboreePlayArea">
        {view.phase === "finished" && view.finale ? (
          <JamboreeFinale
            view={view}
            getPlayerName={getPlayerName}
            isHost={isHost}
            makeMove={makeMove}
          />
        ) : isMiniGame ? (
          <JamboreeMiniGame
            view={view}
            players={players}
            userPlayerIndex={userPlayerIndex}
            makeMove={makeMove}
          />
        ) : null}
        <div className="jamboreeBoard" role="grid" aria-label="24-space board" hidden={isMiniGame}>
          <div
            className={`jamboreeBoardCenter${view.phase === "star-choice" ? " is-star-encounter" : ""}`}
          >
            {!isMiniGame && (
              <button
                ref={activityLogButtonRef}
                type="button"
                className="secondary jamboreeActivityButton"
                aria-label="Activity log"
                title="Activity log"
                aria-expanded={activityLogVisible}
                aria-haspopup="dialog"
                aria-controls="jamboree-activity-popover"
                onClick={() =>
                  setActivityLogPhase((phase) => (phase === view.phase ? null : view.phase))
                }
                onKeyDown={(event) => {
                  if (event.key === "Escape") setActivityLogPhase(null);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M4 7h3M4 12h3M4 17h3M11 7h9M11 12h9M11 17h9" />
                </svg>
              </button>
            )}
            {activityLogVisible && (
              <aside
                className="jamboreeActivityPopover"
                id="jamboree-activity-popover"
                role="dialog"
                aria-modal="false"
                aria-labelledby="jamboree-activity-title"
              >
                <header>
                  <h3 id="jamboree-activity-title">Activity log</h3>
                </header>
                {visibleActivity.length === 0 ? (
                  <p className="jamboreeActivityEmpty">No activity yet.</p>
                ) : (
                  <ol aria-live="polite">
                    {visibleActivity.map((event, index) => (
                      <li key={`${index}-${event.type}`}>
                        <span>Round {event.round}</span>
                        <p>
                          <strong>{getPlayerName(event.playerIndex)}</strong>{" "}
                          {describeActivity(event)}.
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </aside>
            )}
            {view.phase !== "movement-choice" && (
              <h3>
                {view.phase === "turn"
                  ? `${activePlayerName}'s turn`
                  : view.phase === "landing"
                    ? `${activePlayerName} is moving`
                    : view.phase === "star-choice"
                      ? `${activePlayerName} landed on the star!`
                      : view.phase === "star-purchase"
                        ? `${activePlayerName} got a star!`
                        : "Round complete"}
              </h3>
            )}
            {isRolling ? (
              <div
                className="jamboreeRollingDice"
                role="status"
                aria-label={`${activePlayerName} is rolling the die`}
              >
                <span className="jamboreeRollingDie" aria-hidden="true">
                  <svg className="jamboreeRollingDieFace" viewBox="0 0 24 24">
                    <rect
                      x="1.5"
                      y="1.5"
                      width="21"
                      height="21"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    {[
                      [[12, 12]],
                      [
                        [7, 7],
                        [17, 17],
                      ],
                      [
                        [7, 7],
                        [12, 12],
                        [17, 17],
                      ],
                      [
                        [7, 7],
                        [17, 7],
                        [7, 17],
                        [17, 17],
                      ],
                      [
                        [7, 7],
                        [17, 7],
                        [12, 12],
                        [7, 17],
                        [17, 17],
                      ],
                      [
                        [7, 7],
                        [17, 7],
                        [7, 12],
                        [17, 12],
                        [7, 17],
                        [17, 17],
                      ],
                    ].map((dots, index) => (
                      <g
                        key={dots.length}
                        style={{ animationDelay: `${-((6 - index) % 6) * 0.15}s` }}
                      >
                        {dots.map(([x, y]) => (
                          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" />
                        ))}
                      </g>
                    ))}
                  </svg>
                </span>
                <span>{activePlayerName} is rolling...</span>
              </div>
            ) : view.phase === "movement-choice" && movementRoll !== null ? (
              <p className="jamboreeRollResult jamboreeDiceReveal" aria-live="polite">
                {activePlayerName} rolled{" "}
                <strong className="jamboreeDie" key={view.activityLog.length}>
                  {movementRoll}
                </strong>
                <span className="jamboreeDirectionStatus">
                  {view.selectedDirection !== undefined && view.selectedDirection !== null
                    ? `${activePlayerName} chose ${view.selectedDirection === 1 ? "forward" : "backward"}.`
                    : isMyMovementChoice
                      ? "Choose travel direction."
                      : `Waiting for ${activePlayerName} to choose travel direction.`}
                </span>
              </p>
            ) : view.phase === "landing" &&
              lastRollEvent &&
              lastRollEvent.playerIndex === view.currentPlayerIndex &&
              lastMoveEvent ? (
              <p className="jamboreeRollResult" aria-live="polite">
                {getPlayerName(lastRollEvent.playerIndex)} rolled {lastRollEvent.value}.
                <br />
                Moved from space {lastMoveEvent.from + 1} to {lastMoveEvent.to + 1}.
                {lastCoinEvent && (
                  <>
                    <br />
                    {lastCoinEvent.change > 0 ? "Gained" : "Lost"} {Math.abs(lastCoinEvent.change)}{" "}
                    coins.
                  </>
                )}
              </p>
            ) : view.phase === "star-choice" || view.phase === "star-purchase" ? null : (
              <p>Roll to move 1-10 spaces.</p>
            )}
            {view.phase === "star-purchase" && (
              <PurchaseStar startedAt={view.starPurchaseStartedAt} />
            )}
            {view.phase === "turn" && (
              <div className="jamboreeStarLocation">
                <span aria-hidden="true">★</span> Star at space {view.starSpaceIndex + 1}
              </div>
            )}
            {view.phase === "turn" ? (
              <button
                type="button"
                className="primary narrow jamboreeRollButton jamboreeGreenButton"
                disabled={!isMyTurn}
                onClick={() => makeMove({ type: "roll" })}
              >
                {isMyTurn ? "Roll Dice" : `Waiting for ${activePlayerName}`}
              </button>
            ) : view.phase === "movement-choice" ? (
              !isRolling && (
                <div className="jamboreeMovementActions">
                  <button
                    type="button"
                    className={`primary narrow jamboreeDirectionButton${forwardLanding === view.starSpaceIndex ? " is-star" : forwardKind ? ` is-${forwardKind}` : ""}${view.selectedDirection === 1 ? " is-selected" : ""}`}
                    disabled={!isMyMovementChoice}
                    aria-pressed={view.selectedDirection === 1}
                    title={
                      forwardKind === "blue"
                        ? "Blue space: gain 3 coins"
                        : forwardKind === "red"
                          ? "Red space: lose 3 coins"
                          : undefined
                    }
                    onClick={
                      isMyMovementChoice
                        ? () => makeMove({ type: "chooseDirection", direction: 1 })
                        : undefined
                    }
                  >
                    <span className="jamboreeDirectionLabel">
                      Forward to
                      <br />
                      {forwardLanding === null ? "" : `space ${forwardLanding + 1}`}
                    </span>
                    <small>{starDistanceLabel(forwardLanding)}</small>
                  </button>
                  <button
                    type="button"
                    className={`secondary narrow jamboreeDirectionButton${backwardLanding === view.starSpaceIndex ? " is-star" : backwardKind ? ` is-${backwardKind}` : ""}${view.selectedDirection === -1 ? " is-selected" : ""}`}
                    disabled={!isMyMovementChoice}
                    aria-pressed={view.selectedDirection === -1}
                    title={
                      backwardKind === "blue"
                        ? "Blue space: gain 3 coins"
                        : backwardKind === "red"
                          ? "Red space: lose 3 coins"
                          : undefined
                    }
                    onClick={
                      isMyMovementChoice
                        ? () => makeMove({ type: "chooseDirection", direction: -1 })
                        : undefined
                    }
                  >
                    <span className="jamboreeDirectionLabel">
                      Backward to
                      <br />
                      {backwardLanding === null ? "" : `space ${backwardLanding + 1}`}
                    </span>
                    <small>{starDistanceLabel(backwardLanding)}</small>
                  </button>
                </div>
              )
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
                    className="primary narrow jamboreeGoldButton"
                    disabled={activeCoins < 20}
                    onClick={() => makeMove({ type: "buyStar", purchase: true })}
                  >
                    Buy Star (20 coins)
                  </button>
                  <button
                    type="button"
                    className="primary narrow jamboreeGreenButton"
                    onClick={() => makeMove({ type: "buyStar", purchase: false })}
                  >
                    Continue
                  </button>
                </div>
              ) : (
                <p>{`Waiting for ${activePlayerName} to choose whether to purchase a star.`}</p>
              )
            ) : view.phase === "landing" || view.phase === "star-purchase" ? null : (
              <p className="jamboreePhaseNotice">Minigame phase is next.</p>
            )}
            {view.phase === "turn" && lastNotableEvent && (
              <p className="jamboreeLastEvent">
                <span>Last:</span> <strong>{getPlayerName(lastNotableEvent.playerIndex)}</strong>{" "}
                {describeActivity(lastNotableEvent)}
              </p>
            )}
          </div>

          {view.spaces.map((space) => {
            const occupants = view.players.flatMap((player, index) =>
              player.position === space.index &&
              !(view.phase === "landing" && lastMoveEvent?.playerIndex === index)
                ? [index]
                : [],
            );
            const hasStar = space.index === view.starSpaceIndex;
            const spaceName = space.kind === "blue" ? "Blue space" : "Red space";
            // The coins a space gives or takes, as the directions describe it
            const marker = space.kind === "blue" ? "+3" : "−3";

            return (
              <div
                key={space.index}
                className={`jamboreeSpace jamboreeSpace-${space.kind}${hasStar ? " has-star" : ""}${
                  space.index === forwardLanding ? " is-forward-option" : ""
                }${space.index === backwardLanding ? " is-backward-option" : ""}`}
                style={getSpaceGridPosition(space.index)}
                role="gridcell"
                aria-label={`Space ${space.index + 1}, ${spaceName}${hasStar ? ", current star location" : ""}${
                  occupants.length
                    ? `, player ${occupants.map((index) => index + 1).join(", player ")}`
                    : ""
                }`}
                title={`Space ${space.index + 1}: ${spaceName}${
                  space.index === forwardLanding
                    ? `, forward option, ${spacesToStar(space.index)} spaces to star`
                    : space.index === backwardLanding
                      ? `, backward option, ${spacesToStar(space.index)} spaces to star`
                      : ""
                }`}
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
                  <span
                    className="jamboreeMarkers"
                    data-count={occupants.length}
                    aria-hidden="true"
                  >
                    {occupants.map((index) => (
                      <img
                        key={`${index}-${view.players[index].position}`}
                        className={`jamboreePlayerMarker${
                          !isMiniGame && index === view.currentPlayerIndex ? " is-current" : ""
                        }`}
                        src={jamboreeCharacterImages[view.players[index].characterId]}
                        alt=""
                        data-player-number={index + 1}
                        style={{
                          backgroundColor: jamboreeCharacterColors[view.players[index].characterId],
                        }}
                      />
                    ))}
                  </span>
                )}
              </div>
            );
          })}
          {view.phase === "landing" && lastMoveEvent && lastRollEvent && (
            <MovingMarker
              key={view.activityLog.lastIndexOf(lastMoveEvent)}
              move={lastMoveEvent}
              roll={lastRollEvent.value}
              player={view.players[lastMoveEvent.playerIndex]}
              spaceCount={view.spaces.length}
              startedAt={view.landingStartedAt}
            />
          )}
        </div>
      </div>

      <div className="jamboreeScoreboard" aria-label="Player scores">
        {view.players.map((boardPlayer, index) => {
          const player = players[index];
          const isActive = !isMiniGame && index === view.currentPlayerIndex;

          return (
            <div
              key={player?.username ?? index}
              className={`jamboreeScore${isActive ? " is-active" : ""}${
                lastCoinEvent?.playerIndex === index ? " has-coin-animation" : ""
              }`}
              aria-current={isActive ? "step" : undefined}
            >
              <img
                className="jamboreePlayerMarker"
                src={jamboreeCharacterImages[boardPlayer.characterId]}
                alt=""
                data-player-number={index + 1}
                style={{ backgroundColor: jamboreeCharacterColors[boardPlayer.characterId] }}
                aria-hidden="true"
              />
              <div className="jamboreeScoreName">
                <strong>{getPlayerName(index)}</strong>
              </div>
              <div className="jamboreeScoreStats">
                <div className="jamboreeScoreStat" aria-label={`${boardPlayer.coins} coins`}>
                  <span className="jamboreeCoinIcon" aria-hidden="true">
                    ●
                  </span>
                  {boardPlayer.coins}
                  {view.phase === "landing" &&
                    lastCoinEvent?.playerIndex === index &&
                    lastRollEvent && (
                      <CoinDelta
                        key={view.activityLog.lastIndexOf(lastCoinEvent)}
                        event={lastCoinEvent}
                        delay={lastRollEvent.value * BOARD_GAME_MOVEMENT_STEP_MS}
                        startedAt={view.landingStartedAt}
                      />
                    )}
                </div>
                <div
                  key={lastPurchase?.playerIndex === index ? lastPurchaseIndex : "star"}
                  className={`jamboreeScoreStat${lastPurchase?.playerIndex === index ? " has-star-animation" : ""}`}
                  aria-label={`${boardPlayer.stars} stars`}
                >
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
      {directionsVisible && (
        <div className="jamboreeDirectionsOverlay">
          <section
            className="jamboreeDirectionsCard"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jamboree-directions-title"
          >
            <p className="jamboreeEyebrow">Jamboree</p>
            <h2 id="jamboree-directions-title">How to play</h2>
            <ul>
              <li>Roll a 10-sided dice, then choose to move forward or backward.</li>
              <li>Blue spaces give 3 coins. Red spaces take 3 coins.</li>
              <li>One space has a star. Land on it, and spend 20 coins to get the star.</li>
              <li>
                After each round, play a random minigame (Digging Dash, Fishing Frenzy, Lumber
                Tumble). Winners earn 10 coins.
              </li>
              <li>Most stars wins!</li>
            </ul>
            <button
              type="button"
              className="primary narrow jamboreeGreenButton"
              autoFocus
              onClick={() => setDirectionsVisible(false)}
            >
              Start playing
            </button>
          </section>
        </div>
      )}
    </section>
  );
}
