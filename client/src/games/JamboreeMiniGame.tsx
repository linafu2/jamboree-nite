import { useEffect, useRef, useState } from "react";
import {
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_MINIGAME_DURATION_SECONDS,
  BOARD_GAME_MINIGAME_REWARD,
  type BoardGameAction,
  type BoardGameView,
  miniGameLevels,
  miniGameNames,
  type SafeUserInfo,
} from "@gamenite/shared";
import "./JamboreeMiniGame.css";
import JamboreeMiniGameScene from "./JamboreeMiniGameScene";

interface JamboreeMiniGameProps {
  view: BoardGameView;
  players: SafeUserInfo[];
  userPlayerIndex: number;
  makeMove: (move: BoardGameAction, acknowledge?: (accepted: boolean) => void) => void;
}

export default function JamboreeMiniGame({
  view,
  players,
  userPlayerIndex,
  makeMove,
}: JamboreeMiniGameProps) {
  const miniGame = view.miniGame;
  const [now, setNow] = useState(miniGame?.startedAt ?? 0);
  const lastFinishAttempt = useRef<{ startedAt: number; sentAt: number } | null>(null);
  const lastProgressTick = useRef<{ startedAt: number; sentAt: number } | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const makeMoveRef = useRef(makeMove);
  const lumberMovePending = useRef(false);
  const lumberAlive = miniGame?.lumber?.alive[userPlayerIndex];
  const playerCompleted = miniGame?.completed[userPlayerIndex];

  useEffect(() => {
    makeMoveRef.current = makeMove;
  }, [makeMove]);

  useEffect(() => {
    if (view.phase !== "minigame" || !miniGame) return;

    const playEndsAt =
      miniGame.startedAt +
      (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000;
    const tick = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      const lastAttempt = lastFinishAttempt.current;
      const lastTick = lastProgressTick.current;
      if (
        userPlayerIndex >= 0 &&
        (miniGame.kind === "lumber-tumble" || view.players.some((player) => player.isBot)) &&
        currentTime >= miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 &&
        currentTime < playEndsAt &&
        (!lastTick ||
          lastTick.startedAt !== miniGame.startedAt ||
          currentTime - lastTick.sentAt >= (miniGame.kind === "digging" ? 200 : 250))
      ) {
        lastProgressTick.current = { startedAt: miniGame.startedAt, sentAt: currentTime };
        makeMove({ type: "minigameTick", round: miniGame.round });
      }
      if (
        currentTime >= playEndsAt &&
        userPlayerIndex >= 0 &&
        (!lastAttempt ||
          lastAttempt.startedAt !== miniGame.startedAt ||
          currentTime - lastAttempt.sentAt >= 1000)
      ) {
        lastFinishAttempt.current = { startedAt: miniGame.startedAt, sentAt: currentTime };
        makeMove({ type: "minigameFinish" });
      }
    };

    tick();
    const timerId = window.setInterval(tick, 100);
    return () => window.clearInterval(timerId);
  }, [makeMove, miniGame, userPlayerIndex, view.phase, view.players]);

  useEffect(() => {
    if (view.phase !== "minigame" || miniGame?.kind !== "lumber-tumble" || userPlayerIndex < 0)
      return;
    const heldKeys = new Set<string>();
    const move = () => {
      const key = Array.from(heldKeys).at(-1);
      if (
        !key ||
        lumberMovePending.current ||
        Date.now() < miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 ||
        Date.now() >=
          miniGame.startedAt +
            (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000
      )
        return;
      lumberMovePending.current = true;
      makeMoveRef.current(
        {
          type: "lumberMove",
          direction: key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1,
          axis: key === "ArrowLeft" || key === "ArrowRight" ? "horizontal" : "vertical",
          round: miniGame.round,
        },
        (accepted) => {
          lumberMovePending.current = false;
          if (!accepted) heldKeys.clear();
        },
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))
      )
        return;
      if (
        Date.now() < miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 ||
        Date.now() >=
          miniGame.startedAt +
            (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000 ||
        lumberAlive === false ||
        playerCompleted
      )
        return;
      event.preventDefault();
      if (heldKeys.has(event.key)) return;
      heldKeys.add(event.key);
      move();
    };
    const onKeyUp = (event: KeyboardEvent) => heldKeys.delete(event.key);
    const onBlur = () => heldKeys.clear();
    const onVisibilityChange = () => {
      if (document.hidden) heldKeys.clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const timerId = window.setInterval(move, 100);
    return () => {
      heldKeys.clear();
      window.clearInterval(timerId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    miniGame?.kind,
    miniGame?.startedAt,
    miniGame?.round,
    lumberAlive,
    playerCompleted,
    userPlayerIndex,
    view.phase,
  ]);

  if (!miniGame) return null;

  const tutorialEndsAt = miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000;
  const playEndsAt = tutorialEndsAt + BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000;
  const tutorialTimeLeft = Math.max(0, Math.ceil((tutorialEndsAt - now) / 1000));
  const timeLeft = Math.max(0, Math.ceil((playEndsAt - now) / 1000));
  const canPlay =
    view.phase === "minigame" &&
    now >= tutorialEndsAt &&
    now < playEndsAt &&
    userPlayerIndex >= 0 &&
    !miniGame.completed[userPlayerIndex] &&
    (miniGame.kind !== "lumber-tumble" || miniGame.lumber?.alive[userPlayerIndex] !== false);
  const getPlayerName = (index: number) => {
    const human = players[index];
    if (human) return human.display;
    const boardPlayer = view.players[index];
    return boardPlayer?.isBot ? `Bot ${index - players.length + 1}` : `Player ${index + 1}`;
  };

  const title = miniGameNames[miniGame.kind];
  const level = miniGameLevels[miniGame.kind];

  const instructions =
    miniGame.kind === "digging"
      ? "Click or tap anywhere on the minigame. Each dig earns one point."
      : miniGame.kind === "fishing"
        ? "Tap a fish; tap again when it wiggles. Small, medium, large: 1, 2, 4 points."
        : "Use arrow keys or swipe to dodge logs and push rivals. Hits or falling off the edge knock you out.";

  return (
    <section
      className={`jamboreeMiniGame${miniGame.kind === "digging" && canPlay ? " is-digging" : ""}`}
      aria-label={`${title} minigame`}
      onClick={() => {
        if (miniGame.kind !== "digging" || !canPlay) return;
        makeMove({ type: "digClick" });
      }}
    >
      <header className="jamboreeMiniGameHeader">
        <div>
          <p className="jamboreeMiniGameEyebrow">Round {miniGame.round} minigame</p>
          <div className="jamboreeMiniGameTitle">
            <h3>{title}</h3>
            <span className={`jamboreeMiniGameLevel is-level-${level}`}>Level {level}</span>
          </div>
        </div>
        <div
          className={`jamboreeMiniGameTimer${view.phase === "minigame" && tutorialTimeLeft === 0 ? " is-active" : ""}`}
          role="timer"
          aria-live="polite"
          aria-label={
            view.phase !== "minigame"
              ? "Minigame results"
              : tutorialTimeLeft > 0
                ? "Instructions time remaining"
                : "Minigame time remaining"
          }
        >
          {view.phase === "minigame" ? (tutorialTimeLeft > 0 ? tutorialTimeLeft : timeLeft) : "★"}
          {view.phase === "minigame" && (
            <span>{tutorialTimeLeft > 0 ? "Instructions" : "seconds left"}</span>
          )}
        </div>
      </header>

      {view.phase === "minigame" ? (
        <div
          className={`jamboreeMiniGamePlay jamboreeMiniGamePlay-${miniGame.kind}`}
          onTouchStart={(event) => {
            if (miniGame.kind !== "lumber-tumble" || !canPlay) return;
            const touch = event.changedTouches[0];
            if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            const touch = event.changedTouches[0];
            if (!start || !touch || miniGame.kind !== "lumber-tumble" || !canPlay) return;
            const dy = touch.clientY - start.y;
            const dx = touch.clientX - start.x;
            const horizontal = Math.abs(dx) > Math.abs(dy);
            const distance = horizontal ? dx : dy;
            if (Math.abs(distance) >= 30) {
              const steps = Math.min(8, Math.floor(Math.abs(distance) / 30));
              for (let step = 0; step < steps; step += 1) {
                makeMove({
                  type: "lumberMove",
                  direction: distance < 0 ? -1 : 1,
                  axis: horizontal ? "horizontal" : "vertical",
                  round: miniGame.round,
                });
              }
            }
          }}
          onTouchCancel={() => {
            touchStart.current = null;
          }}
        >
          {tutorialTimeLeft > 0 ? (
            <div className="jamboreeMiniGameTutorial">
              <h4>How to play</h4>
              <p>{instructions}</p>
              <p>
                {miniGame.kind === "lumber-tumble"
                  ? "Survivors win 10 coins. No survivors, no winner."
                  : "Highest score wins 10 coins. You have 15 seconds to play."}
              </p>
            </div>
          ) : miniGame.kind === "digging" ? (
            <>
              <p className="jamboreeMiniGamePrompt">Click or tap anywhere to dig your tunnel!</p>
              <JamboreeMiniGameScene view={view} userPlayerIndex={userPlayerIndex} now={now} />
            </>
          ) : miniGame.kind === "fishing" ? (
            <>
              <p className="jamboreeMiniGamePrompt" aria-live="polite">
                {(() => {
                  if (userPlayerIndex < 0) return "Watch the players fish!";
                  const cast = miniGame.fishing?.casts[userPlayerIndex];
                  const feedback = miniGame.fishing?.feedback[userPlayerIndex];
                  if (cast && now < cast.biteAt) return "Wait for the bite...";
                  if (cast && now < cast.expiresAt)
                    return "Your fish is biting! Tap the water now!";
                  if (cast) return "It got away! Tap a shadow to try again.";
                  if (feedback?.reason === "occupied" && now - feedback.at < 1500)
                    return "That fish is already hooked. Try another shadow.";
                  if (feedback && now - feedback.at < 1500)
                    return feedback.caught
                      ? "Caught! Tap another shadow."
                      : "Missed! Tap a shadow to try again.";
                  return "Tap a fish shadow, then tap when it wiggles!";
                })()}
              </p>
              <JamboreeMiniGameScene
                view={view}
                userPlayerIndex={userPlayerIndex}
                now={now}
                onFishingTap={
                  canPlay
                    ? (fish) => {
                        const cast = miniGame.fishing?.casts[userPlayerIndex];
                        if (cast && now < cast.expiresAt) {
                          makeMove({ type: "fishingReel", round: miniGame.round });
                        } else if (fish !== null) {
                          makeMove({ type: "fishingCast", fish, round: miniGame.round });
                        }
                      }
                    : undefined
                }
              />
            </>
          ) : (
            <>
              <p className="jamboreeMiniGamePrompt jamboreeLumberPrompt">
                <span
                  aria-hidden={miniGame.lumber?.alive[userPlayerIndex] === false}
                  className={
                    miniGame.lumber?.alive[userPlayerIndex] === false ? "is-hidden" : undefined
                  }
                >
                  Dodge logs and push rivals! Use arrow keys or swipe in any direction.
                </span>
                <span
                  aria-hidden={miniGame.lumber?.alive[userPlayerIndex] !== false}
                  className={
                    miniGame.lumber?.alive[userPlayerIndex] !== false ? "is-hidden" : undefined
                  }
                >
                  You're out! Watch the remaining players.
                </span>
              </p>
              <JamboreeMiniGameScene view={view} userPlayerIndex={userPlayerIndex} now={now} />
            </>
          )}
          {tutorialTimeLeft === 0 && (
            <div
              className="jamboreeMiniGameLiveScores"
              aria-label={
                miniGame.kind === "lumber-tumble"
                  ? "Player survival status"
                  : "Player minigame scores"
              }
            >
              {miniGame.scores.map((score, index) => (
                <div
                  key={index}
                  className={index === userPlayerIndex ? "is-you" : undefined}
                  title={getPlayerName(index)}
                >
                  <span>{getPlayerName(index)}</span>
                  <strong>
                    {miniGame.kind === "lumber-tumble"
                      ? miniGame.lumber?.alive[index] === false
                        ? "Out"
                        : "Alive"
                      : score}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="jamboreeMiniGameResults">
          <p className="jamboreeMiniGamePrompt">
            {view.phase === "finished" ? "The game is over!" : "Minigame results"}
          </p>
          {miniGame.kind === "lumber-tumble" && !miniGame.lumber?.alive.some(Boolean) && (
            <p>No survivors. Nobody wins.</p>
          )}
          <ol
            className="jamboreeMiniGameRankings"
            aria-label={miniGame.kind === "lumber-tumble" ? "Minigame results" : "Minigame scores"}
          >
            {miniGame.scores
              .map((score, index) => ({ index, score }))
              .sort((left, right) =>
                miniGame.kind === "lumber-tumble"
                  ? Number(!!miniGame.lumber?.alive[right.index]) -
                    Number(!!miniGame.lumber?.alive[left.index])
                  : right.score - left.score,
              )
              .map(({ index, score }) => {
                const isWinner =
                  miniGame.kind === "lumber-tumble"
                    ? miniGame.lumber?.alive[index] === true
                    : score === Math.max(...miniGame.scores);
                return (
                  <li key={index} className={isWinner ? "is-winner" : ""}>
                    <span>
                      {getPlayerName(index)}
                      {isWinner ? " — winner" : ""}
                    </span>
                    <strong>
                      {miniGame.kind === "lumber-tumble"
                        ? isWinner
                          ? `+${BOARD_GAME_MINIGAME_REWARD} coins`
                          : "Out"
                        : `${score} pts${isWinner ? ` · +${BOARD_GAME_MINIGAME_REWARD} coins` : ""}`}
                    </strong>
                  </li>
                );
              })}
          </ol>
          {view.phase === "minigame-results" && userPlayerIndex >= 0 && (
            <div className="jamboreeMiniGameContinue">
              <p>
                {miniGame.ready[userPlayerIndex]
                  ? "Waiting for the other players to continue."
                  : "Ready for the next round?"}
              </p>
              <button
                type="button"
                className="primary narrow jamboreeGreenButton"
                disabled={miniGame.ready[userPlayerIndex]}
                onClick={() => makeMove({ type: "minigameContinue" })}
              >
                Continue
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
