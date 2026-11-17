import { createRoot } from "react-dom/client";
import type { BoardGameMiniGameKind, BoardGameView } from "@gamenite/shared";
import JamboreeGame from "../../../src/games/JamboreeGame";
import JamboreeMiniGameScene from "../../../src/games/JamboreeMiniGameScene";

export function mount() {
  const now = Date.now();
  const view: BoardGameView = {
    phase: "turn",
    round: 1,
    totalRounds: 5,
    turnOrder: [0, 1, 2, 3],
    currentPlayerIndex: 0,
    players: (["toad", "peach", "mario", "luigi"] as const).map((characterId, index) => ({
      characterId,
      position: 0,
      coins: 10,
      stars: 0,
      isBot: index > 0,
    })),
    spaces: Array.from({ length: 24 }, (_, index) => ({ index, kind: "blue" as const })),
    starSpaceIndex: 5,
    lastRoll: null,
    activityLog: [],
    miniGame: null,
  };
  const scenes: BoardGameMiniGameKind[] = ["digging", "fishing", "lumber-tumble"];
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  createRoot(container).render(
    <>
      <div style={{ width: 900, height: 600 }}>
        <JamboreeGame view={view} players={[]} userPlayerIndex={0} makeMove={() => {}} />
      </div>
      {scenes.map((kind) => (
        <div key={kind} data-scene={kind}>
          <JamboreeMiniGameScene
            view={{
              ...view,
              miniGame: {
                kind,
                round: 1,
                startedAt: now - 5000,
                scores: [0, 0, 0, 0],
                completed: [false, true, true, true],
                ready: [false, true, true, true],
                hazardLane: kind === "lumber-tumble" ? 0 : null,
                fishing: {
                  casts: view.players.map((_, index) => ({
                    fish: index % 3,
                    biteAt: now + 1000,
                    expiresAt: now + 10000,
                  })),
                  feedback: [null, null, null, null],
                },
              },
            }}
            userPlayerIndex={0}
            now={now}
          />
        </div>
      ))}
    </>,
  );
}
