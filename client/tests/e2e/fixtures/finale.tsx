import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { BoardGameAction, BoardGameView } from "@gamenite/shared";
import JamboreeGame from "../../../src/games/JamboreeGame";

function Fixture({ isHost, tied }: { isHost: boolean; tied: boolean }) {
  const [view, setView] = useState<BoardGameView>({
    phase: "finished",
    round: 5,
    totalRounds: 5,
    turnOrder: [0, 1, 2, 3],
    currentPlayerIndex: 0,
    players: (["mario", "luigi", "peach", "toad"] as const).map((characterId, index) => ({
      characterId,
      position: 0,
      coins: [10, tied ? 30 : 90, 30, 30][index],
      stars: [2, 1, 1, 1][index],
      isBot: true,
    })),
    spaces: [],
    starSpaceIndex: 0,
    lastRoll: null,
    miniGame: null,
    activityLog: [],
    finale: {
      stage: "pre-bonus",
      basePlayers: [
        { stars: 2, coins: 10 },
        { stars: 1, coins: tied ? 30 : 90 },
        { stars: 1, coins: 30 },
        { stars: 1, coins: 30 },
      ],
      stats: [
        { minigamesWon: 0, spacesTraveled: 10, blueLandings: 1, redLandings: 0, peakCoins: 10 },
        { minigamesWon: 2, spacesTraveled: 20, blueLandings: 2, redLandings: 1, peakCoins: 90 },
        { minigamesWon: 2, spacesTraveled: 30, blueLandings: 3, redLandings: 2, peakCoins: 30 },
        { minigamesWon: 0, spacesTraveled: 40, blueLandings: 4, redLandings: 3, peakCoins: 30 },
      ],
      bonuses: [
        { category: "minigame", winners: [1, 2] },
        { category: "eventful", winners: tied ? [1, 2] : [2] },
      ],
    },
  });
  const makeMove = (action: BoardGameAction) => {
    if (action.type !== "finaleAdvance") return;
    setView((current) => {
      const finale = current.finale!;
      const stages = {
        "pre-bonus": "bonus-1",
        "bonus-1": "bonus-2",
        "bonus-2": "standings",
        standings: "podium",
      } as const;
      const stage = stages[action.stage];
      const bonus =
        stage === "bonus-1"
          ? finale.bonuses[0]
          : stage === "bonus-2"
            ? finale.bonuses[1]
            : undefined;
      return {
        ...current,
        finale: { ...finale, stage },
        players: current.players.map((player, index) =>
          bonus?.winners.includes(index) ? { ...player, stars: player.stars + 1 } : player,
        ),
      };
    });
  };
  return (
    <JamboreeGame
      view={view}
      players={[]}
      userPlayerIndex={0}
      isHost={isHost}
      makeMove={makeMove}
    />
  );
}

export function mount(isHost = true, tied = false) {
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:100vh";
  document.body.replaceChildren(container);
  document.body.style.margin = "0";
  createRoot(container).render(<Fixture isHost={isHost} tied={tied} />);
}
