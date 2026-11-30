import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BOARD_GAME_LANDING_DELAY_MS,
  BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
  type BoardGameAction,
  type BoardGameSpaceKind,
  type BoardGameView,
} from "@gamenite/shared";
import JamboreeGame from "../../../src/games/JamboreeGame";

type FixturePhase =
  | "turn"
  | "star-choice"
  | "bot-star-purchase"
  | "minigame"
  | "minigame-results"
  | "bot-turn"
  | "bot-roll"
  | "bot-selected"
  | "human-roll"
  | "human-selected-forward"
  | "human-selected-backward"
  | "landing-gain"
  | "landing-loss"
  | "next-turn";

function Fixture({
  phase,
  forwardKind,
  backwardKind,
  starSpaceIndex,
  userPlayerIndex,
}: {
  phase: FixturePhase;
  forwardKind: BoardGameSpaceKind;
  backwardKind: BoardGameSpaceKind;
  starSpaceIndex: number;
  userPlayerIndex: number;
}) {
  const isBotTurn =
    phase === "bot-roll" || phase === "bot-selected" || phase === "bot-star-purchase";
  const isOtherTurn =
    isBotTurn ||
    phase === "human-roll" ||
    phase === "human-selected-forward" ||
    phase === "human-selected-backward";
  const isLanding = phase === "landing-gain" || phase === "landing-loss";
  const hasMovement = isLanding || phase === "next-turn" || phase === "star-choice";
  const backwards = phase === "landing-loss";
  const [startedAt] = useState(() => Date.now());
  const [view, setView] = useState<BoardGameView>({
    phase:
      phase === "bot-star-purchase"
        ? "star-purchase"
        : isOtherTurn
          ? "movement-choice"
          : isLanding
            ? "landing"
            : phase === "next-turn" || phase === "bot-turn"
              ? "turn"
              : phase,
    round: 1,
    totalRounds: 5,
    turnOrder: [0, 1, 2, 3],
    currentPlayerIndex: isOtherTurn || phase === "next-turn" || phase === "bot-turn" ? 1 : 0,
    players: (["mario", "luigi", "peach", "toad"] as const).map((characterId, index) => ({
      characterId,
      position: hasMovement && index === 0 ? (backwards ? 23 : 1) : 0,
      coins: 25,
      stars: 0,
      isBot: (isBotTurn || phase === "bot-turn") && index > 0,
    })),
    spaces: Array.from({ length: 24 }, (_, index) => ({
      index,
      kind: index === 6 ? forwardKind : index === 18 ? backwardKind : "blue",
    })),
    starSpaceIndex,
    lastRoll: isOtherTurn ? 6 : hasMovement ? 2 : null,
    landingStartedAt: isLanding ? startedAt : undefined,
    selectedDirection:
      phase === "bot-selected" || phase === "human-selected-forward"
        ? 1
        : phase === "human-selected-backward"
          ? -1
          : null,
    activityLog: isOtherTurn
      ? [
          { type: "roll", round: 1, playerIndex: 1, value: 6 },
          ...(phase === "bot-star-purchase"
            ? [
                {
                  type: "star" as const,
                  round: 1,
                  playerIndex: 1,
                  change: 1 as const,
                  reason: "purchase" as const,
                },
              ]
            : []),
        ]
      : hasMovement
        ? [
            { type: "roll", round: 1, playerIndex: 0, value: 2 },
            {
              type: "move",
              round: 1,
              playerIndex: 0,
              from: backwards ? 1 : 23,
              to: backwards ? 23 : 1,
            },
            {
              type: "coins",
              round: 1,
              playerIndex: 0,
              change: backwards ? -3 : 3,
              reason: backwards ? "red-space" : "blue-space",
            },
            ...(phase === "landing-gain"
              ? [
                  {
                    type: "minigame" as const,
                    round: 2,
                    playerIndex: 0 as const,
                    kind: "fishing" as const,
                    result: "tie" as const,
                  },
                  {
                    type: "minigame" as const,
                    round: 2,
                    playerIndex: 1 as const,
                    kind: "fishing" as const,
                    result: "loss" as const,
                  },
                  {
                    type: "coins" as const,
                    round: 2,
                    playerIndex: 0 as const,
                    change: 10,
                    reason: "minigame" as const,
                  },
                ]
              : []),
          ]
        : [],
    miniGame:
      phase === "minigame" || phase === "minigame-results"
        ? {
            kind: "digging",
            round: 1,
            startedAt: phase === "minigame" ? startedAt : 0,
            scores: [1, 0, 0, 0],
            completed: [true, true, true, true],
            ready: [false, false, false, false],
            hazardLane: null,
          }
        : null,
  });
  useEffect(() => {
    if (!isLanding) return;
    const timer = window.setTimeout(
      () => setView((current) => ({ ...current, phase: "turn", currentPlayerIndex: 1 })),
      BOARD_GAME_LANDING_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isLanding]);
  useEffect(() => {
    if (view.phase !== "star-purchase") return;
    const timer = window.setTimeout(
      () =>
        setView((current) => ({
          ...current,
          phase: "turn",
          currentPlayerIndex: current.currentPlayerIndex + 1,
        })),
      BOARD_GAME_STAR_PURCHASE_ANIMATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [view.phase]);
  useEffect(() => {
    document.body.dataset.fixtureReady = "true";
    return () => {
      delete document.body.dataset.fixtureReady;
    };
  }, []);
  const makeMove = (action: BoardGameAction) => {
    document.body.dataset.fixtureLastMove = JSON.stringify(action);
    if (action.type === "roll") {
      setView((current) => ({
        ...current,
        phase: "movement-choice",
        lastRoll: 6,
        activityLog: [...current.activityLog, { type: "roll", round: 1, playerIndex: 0, value: 6 }],
      }));
    }
    if (action.type === "chooseDirection") {
      setView((current) => ({ ...current, selectedDirection: action.direction }));
    }
    if (action.type === "buyStar" && action.purchase) {
      setView((current) => ({
        ...current,
        phase: "star-purchase",
        starPurchaseStartedAt: Date.now(),
        activityLog: [
          ...current.activityLog,
          { type: "star", round: 1, playerIndex: 0, change: 1, reason: "purchase" },
        ],
      }));
    }
  };
  return (
    <JamboreeGame view={view} players={[]} userPlayerIndex={userPlayerIndex} makeMove={makeMove} />
  );
}

export function mount(
  phase: FixturePhase,
  forwardKind: BoardGameSpaceKind = "blue",
  backwardKind: BoardGameSpaceKind = "blue",
  starSpaceIndex = 0,
  userPlayerIndex = 0,
) {
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:100vh";
  document.body.replaceChildren(container);
  delete document.body.dataset.fixtureLastMove;
  delete document.body.dataset.fixtureReady;
  createRoot(container).render(
    <Fixture
      phase={phase}
      forwardKind={forwardKind}
      backwardKind={backwardKind}
      starSpaceIndex={starSpaceIndex}
      userPlayerIndex={userPlayerIndex}
    />,
  );
}
