import "./Game.css";
import { useParams } from "react-router-dom";
import { getGameById } from "../services/gameService.ts";
import { useCallback, useEffect, useState } from "react";
import type { GameInfo } from "@gamenite/shared";
import ChatPanel from "../components/ChatPanel.tsx";
import GamePanel from "../components/GamePanel.tsx";

export default function Game() {
  const { gameId } = useParams();
  const [game, setGame] = useState<GameInfo | null>(null);
  const [chatOpen, setChatOpen] = useState(true);

  useEffect(() => {
    let ignore = false;
    // non-nullish assertion is ok here given that Game is only called in a
    // route with `:gameId`
    getGameById(gameId!)
      .then((game) => {
        if (ignore) return;
        setGame(game);
      })
      .catch(() => {
        // ignore
      });

    return () => {
      ignore = true;
    };
  }, [gameId]);

  // The chat starts open in the lobby and folds away once the game starts, to give the game
  // more room. The player can open or close it at any time.
  const handlePlayingChange = useCallback((playing: boolean) => setChatOpen(!playing), []);

  return (
    game && (
      <>
        <div className={`gameContainer${chatOpen ? "" : " chatCollapsed"}`}>
          <GamePanel {...game} onPlayingChange={handlePlayingChange} />
          <div className="gameChat">
            <button
              type="button"
              className="gameChatToggle"
              aria-expanded={chatOpen}
              aria-controls="game-chat"
              onClick={() => setChatOpen((open) => !open)}
            >
              {chatOpen ? "Hide chat ›" : "‹ Chat"}
            </button>
            <div id="game-chat" className="gameChatBody" hidden={!chatOpen}>
              <ChatPanel chatId={game.chat} />
            </div>
          </div>
        </div>
      </>
    )
  );
}
