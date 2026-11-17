import { useEffect, useRef, useState } from "react";
import {
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_MINIGAME_DURATION_SECONDS,
  BOARD_GAME_MINIGAME_REWARD,
  type BoardGameAction,
  type BoardGameView,
  type SafeUserInfo,
} from "@gamenite/shared";
import "./JamboreeMiniGame.css";

interface JamboreeMiniGameProps {
  view: BoardGameView;
  players: SafeUserInfo[];
  userPlayerIndex: number;
  makeMove: (move: BoardGameAction) => void;
}

const FISHING_CASTS = [1, 2, 3] as const;
const LUMBER_LANES = [0, 1, 2] as const;

export default function JamboreeMiniGame({
  view,
  players,
  userPlayerIndex,
  makeMove,
}: JamboreeMiniGameProps) {
  const miniGame = view.miniGame;
  const [now, setNow] = useState(miniGame?.startedAt ?? 0);
  const lastFinishAttempt = useRef<{ startedAt: number; sentAt: number } | null>(null);

  useEffect(() => {
    if (view.phase !== "minigame" || !miniGame) return;

    const playEndsAt =
      miniGame.startedAt +
      (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000;
    const tick = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      const lastAttempt = lastFinishAttempt.current;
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
  }, [makeMove, miniGame, userPlayerIndex, view.phase]);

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
    !miniGame.completed[userPlayerIndex];
  const getPlayerName = (index: number) => {
    const human = players[index];
    if (human) return human.display;
    const boardPlayer = view.players[index];
    return boardPlayer?.isBot ? `Bot ${index - players.length + 1}` : `Player ${index + 1}`;
  };

  const title =
    miniGame.kind === "digging"
      ? "Digging Dash"
      : miniGame.kind === "fishing"
        ? "Fishing Frenzy"
        : "Lumber Tumble";

  const instructions =
    miniGame.kind === "digging"
      ? "Click or tap Dig as many times as you can. Every click earns one point."
      : miniGame.kind === "fishing"
        ? "Choose a cast to catch fish. Longer casts are harder but earn more points."
        : "Choose a clear lane to dodge each log. Each successful dodge earns one point.";

  return (
    <section className="jamboreeMiniGame" aria-label={`${title} minigame`}>
      <header className="jamboreeMiniGameHeader">
        <div>
          <p className="jamboreeMiniGameEyebrow">Round {miniGame.round} minigame</p>
          <h3>{title}</h3>
        </div>
        <div
          className={`jamboreeMiniGameTimer${view.phase === "minigame" && tutorialTimeLeft === 0 ? " is-active" : ""}`}
          role="timer"
          aria-live="polite"
          aria-label={
            view.phase !== "minigame"
              ? "Minigame results"
              : tutorialTimeLeft > 0
                ? "Tutorial time remaining"
                : "Minigame time remaining"
          }
        >
          {view.phase === "minigame" ? (tutorialTimeLeft > 0 ? tutorialTimeLeft : timeLeft) : "★"}
          {view.phase === "minigame" && (
            <span>{tutorialTimeLeft > 0 ? "Tutorial" : "seconds left"}</span>
          )}
        </div>
      </header>

      {view.phase === "minigame" ? (
        <div className={`jamboreeMiniGamePlay jamboreeMiniGamePlay-${miniGame.kind}`}>
          {tutorialTimeLeft > 0 ? (
            <div className="jamboreeMiniGameTutorial">
              <h4>How to play</h4>
              <p>{instructions}</p>
              <p>Highest score wins 10 coins. You have 15 seconds to play.</p>
            </div>
          ) : miniGame.kind === "digging" ? (
            <>
              <p className="jamboreeMiniGamePrompt">
                Tap the shovel as fast as you can to dig for treasure!
              </p>
              <button
                type="button"
                className="jamboreeDigButton"
                disabled={!canPlay}
                onClick={() => makeMove({ type: "digClick" })}
              >
                ⛏ Dig!
              </button>
            </>
          ) : miniGame.kind === "fishing" ? (
            <>
              <p className="jamboreeMiniGamePrompt">
                Cast your line! Riskier casts earn more when you catch a fish.
              </p>
              <div className="jamboreeFishingActions">
                {FISHING_CASTS.map((cast) => (
                  <button
                    key={cast}
                    type="button"
                    className="secondary narrow"
                    disabled={!canPlay}
                    onClick={() => makeMove({ type: "fishingCast", cast })}
                  >
                    {["Short", "Medium", "Long"][cast - 1]} cast
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="jamboreeMiniGamePrompt">
                A log is tumbling down lane {(miniGame.hazardLane ?? 0) + 1}. Dodge into a clear
                lane!
              </p>
              <div className="jamboreeLumberLanes" role="group" aria-label="Choose a lane">
                {LUMBER_LANES.map((lane) => (
                  <button
                    key={lane}
                    type="button"
                    className={`jamboreeLumberLane${lane === miniGame.hazardLane ? " has-log" : ""}`}
                    disabled={!canPlay}
                    onClick={() => makeMove({ type: "lumberDodge", lane })}
                  >
                    <span>{lane === miniGame.hazardLane ? "🪵" : "🌲"}</span>
                    Lane {lane + 1}
                  </button>
                ))}
              </div>
            </>
          )}
          {tutorialTimeLeft === 0 && (
            <div className="jamboreeMiniGameLiveScores" aria-label="Player minigame scores">
              {miniGame.scores.map((score, index) => (
                <div
                  key={index}
                  className={index === userPlayerIndex ? "is-you" : undefined}
                  title={getPlayerName(index)}
                >
                  <span>{getPlayerName(index)}</span>
                  <strong>{score}</strong>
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
          <ol className="jamboreeMiniGameRankings" aria-label="Minigame scores">
            {miniGame.scores
              .map((score, index) => ({ index, score }))
              .sort((left, right) => right.score - left.score)
              .map(({ index, score }) => {
                const isWinner = score === Math.max(...miniGame.scores);
                return (
                  <li key={index} className={isWinner ? "is-winner" : ""}>
                    <span>
                      {getPlayerName(index)}
                      {isWinner ? " — winner" : ""}
                    </span>
                    <strong>
                      {score} pts{isWinner ? ` · +${BOARD_GAME_MINIGAME_REWARD} coins` : ""}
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
                className="primary narrow"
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
