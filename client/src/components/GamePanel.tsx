import "./GamePanel.css";
import type { GameInfo } from "@gamenite/shared";
import { BOARD_GAME_LOBBY_GAMES, gameNames } from "../util/consts.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import GameDispatch from "../games/GameDispatch.tsx";
import useSocketsForGame from "../hooks/useSocketsForGame.ts";
import useTimeSince from "../hooks/useTimeSince.ts";

/**
 * A game panel allows viewing the status and players of a live game
 */
export default function GamePanel({
  gameId,
  type,
  players: initialPlayers,
  createdAt,
  createdBy,
  minPlayers,
  maxPlayers,
  boardGameLobby,
}: GameInfo) {
  const { user } = useLoginContext();
  const timeSince = useTimeSince();

  const { view, players, userPlayerIndex, hasWatched, joinGame, startGame } = useSocketsForGame(
    gameId,
    initialPlayers,
  );
  // Jamboree and its development dummy share the same four-seat lobby
  const isJamboree = BOARD_GAME_LOBBY_GAMES.includes(type);
  const botCount = isJamboree ? (boardGameLobby?.botCount ?? 0) : 0;
  const humanSeatCount = isJamboree ? 4 - botCount : (maxPlayers ?? Number.POSITIVE_INFINITY);
  const isHost = user.username === createdBy.username;
  const isFull = players.length >= humanSeatCount;
  const playersNeeded = Math.max(0, humanSeatCount - players.length);

  return hasWatched ? (
    <div className="gamePanel">
      <div className="gameRoster">
        <h2>{gameNames[type]}</h2>
        <div className="smallAndGray">Game room created {timeSince(createdAt)}</div>
        {isJamboree && !view && (
          <div className="content">
            <p>Rounds: {boardGameLobby?.rounds ?? "Not set"}</p>
            <p role="status" aria-live="polite">
              {playersNeeded > 0
                ? `Waiting for ${playersNeeded} more player${playersNeeded === 1 ? "" : "s"} to join.`
                : "All 4 seats are filled. Waiting for the host to start."}
            </p>
            <ol aria-label="Lobby seats">
              {Array.from({ length: 4 }, (_, index) => {
                const humanSeatCount = 4 - botCount;
                const player = index < humanSeatCount ? players[index] : undefined;
                return (
                  <li key={player?.username ?? `seat-${index}`}>
                    {player
                      ? `${player.display}${player.username === createdBy.username ? " (host)" : ""}`
                      : index >= humanSeatCount
                        ? `Bot ${index - humanSeatCount + 1}`
                        : "Open seat"}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        <div className="dottedList">
          {players.map((player, index) => (
            <div className="dottedListItem" role="listitem" key={player.username}>
              {player.username === user.username
                ? `you are player #${index + 1}`
                : `Player #${index + 1} is ${player.display}`}
            </div>
          ))}
        </div>
        {
          // If the game hasn't started and user hasn't joined, they can join
          userPlayerIndex < 0 && !view && !isFull && (
            <button className="primary narrow" onClick={joinGame}>
              Join Game
            </button>
          )
        }
        {
          // If the game hasn't started and the user has joined, they can start the game if a minimum number of players are present
          userPlayerIndex >= 0 && !view && isJamboree && (
            <button
              className="primary narrow"
              disabled={!isHost || players.length !== humanSeatCount}
              onClick={startGame}
            >
              {!isHost ? "Host starts game" : "Start Game"}
            </button>
          )
        }
        {
          // Other games retain their existing player-start behavior.
          userPlayerIndex >= 0 && !view && !isJamboree && players.length >= minPlayers && (
            <button className="primary narrow" onClick={startGame}>
              Start Game
            </button>
          )
        }
      </div>
      {view ? (
        <div className="gameFrame">
          <GameDispatch
            gameId={gameId}
            userPlayerIndex={userPlayerIndex}
            players={players}
            view={view}
            isHost={isHost}
          />
        </div>
      ) : (
        <div className="gameFrame waiting content">waiting for game to begin</div>
      )}
    </div>
  ) : (
    <div></div>
  );
}
