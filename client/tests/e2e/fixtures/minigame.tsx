import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BOARD_GAME_FISH_VALUES,
  BOARD_GAME_FISH_BITE_WINDOWS_MS,
  BOARD_GAME_FISH_REEL_GRACE_MS,
  BOARD_GAME_FISH_TYPES,
  type BoardGameAction,
  type BoardGameMiniGameKind,
  type BoardGameView,
} from "@gamenite/shared";
import JamboreeMiniGame from "../../../src/games/JamboreeMiniGame";

function Fixture({
  kind,
  startedAt,
  eliminated,
  results,
  userPlayerIndex,
  movementDelay,
  noSurvivors,
}: {
  kind: BoardGameMiniGameKind;
  startedAt: number;
  eliminated: boolean;
  results: boolean;
  userPlayerIndex: number;
  movementDelay: number;
  noSurvivors: boolean;
}) {
  const [miniGame, setMiniGame] = useState<NonNullable<BoardGameView["miniGame"]>>({
    kind,
    round: 1,
    startedAt,
    scores: results ? [1, 0, 0, 2] : kind === "digging" ? [0, 5, 20, 60] : [0, 0, 0, 0],
    completed: [false, true, true, true],
    ready: [false, true, true, true],
    hazardLane: kind === "lumber-tumble" ? 50 : null,
    ...(kind === "fishing" && {
      fishing: {
        casts: [
          null,
          { fish: 1, biteAt: startedAt + 4500, expiresAt: startedAt + 15000 },
          null,
          null,
        ],
        feedback: [null, null, { fish: 2, caught: true, at: startedAt + 5000 }, null],
      },
    }),
    ...(kind === "lumber-tumble" && {
      lumber: {
        positions: [20, 40, 60, 80],
        horizontalPositions: [60, 60, 60, 60],
        alive: noSurvivors ? [false, false, false, false] : [!eliminated, true, false, true],
        wave: 0,
        botsMoved: false,
      },
    }),
  });
  useEffect(() => {
    const updateScore = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "number") return;
      const index = event.detail;
      if (!Number.isInteger(index) || index < 0 || index >= 4) return;
      setMiniGame((current) => ({
        ...current,
        scores: current.scores.map((score, playerIndex) =>
          playerIndex === index ? score + 1 : score,
        ),
      }));
    };
    window.addEventListener("fixture-dig-score", updateScore);
    document.body.dataset.fixtureDigReady = "true";
    return () => {
      window.removeEventListener("fixture-dig-score", updateScore);
      delete document.body.dataset.fixtureDigReady;
    };
  }, []);
  useEffect(() => {
    const eliminate = () => {
      setMiniGame((current) => {
        if (!current.lumber) return current;
        const alive = [...current.lumber.alive];
        alive[0] = false;
        return { ...current, lumber: { ...current.lumber, alive } };
      });
    };
    window.addEventListener("fixture-lumber-eliminate", eliminate);
    document.body.dataset.fixtureLumberReady = "true";
    return () => {
      window.removeEventListener("fixture-lumber-eliminate", eliminate);
      delete document.body.dataset.fixtureLumberReady;
    };
  }, []);
  useEffect(() => {
    const advanceWave = () => {
      setMiniGame((current) =>
        current.lumber
          ? {
              ...current,
              lumber: {
                ...current.lumber,
                wave: current.lumber.wave + 1,
                lastUpdateAt: Date.now(),
              },
            }
          : current,
      );
    };
    window.addEventListener("fixture-lumber-wave", advanceWave);
    return () => window.removeEventListener("fixture-lumber-wave", advanceWave);
  }, []);
  const view: BoardGameView = {
    phase: results ? "minigame-results" : "minigame",
    round: 1,
    totalRounds: 5,
    turnOrder: [0, 1, 2, 3],
    currentPlayerIndex: 0,
    players: (["mario", "luigi", "peach", "toad"] as const).map((characterId, index) => ({
      characterId,
      position: 0,
      coins: 10,
      stars: 0,
      isBot: index > 0,
    })),
    spaces: [],
    starSpaceIndex: 0,
    lastRoll: null,
    activityLog: [],
    miniGame,
  };
  const makeMove = (action: BoardGameAction, acknowledge?: (accepted: boolean) => void) => {
    if (action.type === "digClick") {
      setMiniGame((current) => ({
        ...current,
        scores: [current.scores[0] + 1, ...current.scores.slice(1)],
      }));
    }
    if (action.type === "fishingCast") {
      const biteAt = Date.now() + 500;
      setMiniGame((current) =>
        current.fishing?.casts.some(
          (cast, index) => cast?.fish === action.fish && index !== 0 && Date.now() < cast.expiresAt,
        )
          ? {
              ...current,
              fishing: {
                casts: current.fishing.casts,
                feedback: [
                  { fish: action.fish, caught: false, at: Date.now(), reason: "occupied" },
                  ...current.fishing.feedback.slice(1),
                ],
              },
            }
          : {
              ...current,
              fishing: {
                casts: [
                  {
                    fish: action.fish,
                    biteAt,
                    expiresAt:
                      biteAt + BOARD_GAME_FISH_BITE_WINDOWS_MS[BOARD_GAME_FISH_TYPES[action.fish]],
                  },
                  ...(current.fishing?.casts.slice(1) ?? [null, null, null]),
                ],
                feedback: [null, ...(current.fishing?.feedback.slice(1) ?? [null, null, null])],
              },
            },
      );
    }
    if (action.type === "fishingReel") {
      const now = Date.now();
      setMiniGame((current) => {
        const cast = current.fishing?.casts[0];
        if (!cast) return current;
        const caught = now >= cast.biteAt && now < cast.expiresAt + BOARD_GAME_FISH_REEL_GRACE_MS;
        return {
          ...current,
          scores: [
            current.scores[0] +
              (caught ? BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[cast.fish]] : 0),
            0,
            0,
            0,
          ],
          fishing: {
            casts: [null, ...current.fishing!.casts.slice(1)],
            feedback: [{ fish: cast.fish, caught, at: now }, ...current.fishing!.feedback.slice(1)],
          },
        };
      });
    }
    if (action.type === "lumberMove") {
      document.body.dataset.fixtureLumberMoves = String(
        Number(document.body.dataset.fixtureLumberMoves ?? 0) + 1,
      );
      const applyMove = () => {
        setMiniGame((current) => {
          if (!current.lumber?.alive[0]) return current;
          const positions = [...current.lumber.positions];
          const horizontalPositions = [...(current.lumber.horizontalPositions ?? [60, 60, 60, 60])];
          if (action.axis === "horizontal") {
            horizontalPositions[0] = Math.max(
              35,
              Math.min(85, horizontalPositions[0] + 5 * action.direction),
            );
          } else {
            positions[0] += 5 * action.direction;
          }
          return { ...current, lumber: { ...current.lumber, positions, horizontalPositions } };
        });
        acknowledge?.(true);
      };
      if (movementDelay > 0) window.setTimeout(applyMove, movementDelay);
      else applyMove();
    }
  };
  return (
    <JamboreeMiniGame
      view={view}
      players={[]}
      userPlayerIndex={userPlayerIndex}
      makeMove={makeMove}
    />
  );
}

export function mount(
  kind: BoardGameMiniGameKind,
  eliminated = false,
  results = false,
  elapsed = 5000,
  userPlayerIndex = 0,
  movementDelay = 0,
  noSurvivors = false,
) {
  const container = document.createElement("div");
  container.style.cssText = "container-type:size;width:100%;height:100%;";
  document.body.replaceChildren(container);
  document.body.style.margin = "0";
  document.body.style.height = "100vh";
  createRoot(container).render(
    <Fixture
      kind={kind}
      startedAt={Date.now() - elapsed}
      eliminated={eliminated}
      results={results}
      userPlayerIndex={userPlayerIndex}
      movementDelay={movementDelay}
      noSurvivors={noSurvivors}
    />,
  );
}
