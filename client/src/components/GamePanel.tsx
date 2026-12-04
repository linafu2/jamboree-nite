import "./GamePanel.css";
import { boardGameCharacterLabels, zBoardGameCharacterId, type GameInfo } from "@gamenite/shared";
import { BOARD_GAME_LOBBY_GAMES, gameNames } from "../util/consts.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import GameDispatch from "../games/GameDispatch.tsx";
import useSocketsForGame from "../hooks/useSocketsForGame.ts";
import useTimeSince from "../hooks/useTimeSince.ts";
import { jamboreeCharacterImages } from "../games/jamboreeCharacterImages.ts";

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
  tournamentId,
}: GameInfo) {
  const { user } = useLoginContext();
  const timeSince = useTimeSince();

  const {
    view,
    players,
    userPlayerIndex,
    hasWatched,
    joinGame,
    startGame,
    lobby,
    selectCharacter,
    selectionPending,
    selectionError,
  } = useSocketsForGame(gameId, initialPlayers, boardGameLobby);
  const isJamboree = BOARD_GAME_LOBBY_GAMES.includes(type);
  const hasCharacterSelection = type === "jamboree";
  const botCount = isJamboree ? (lobby?.botCount ?? 0) : 0;
  const humanSeatCount = isJamboree ? 4 - botCount : (maxPlayers ?? Number.POSITIVE_INFINITY);
  const isHost = user.username === createdBy.username;
  // A tournament's game has no host among its players: any of them can start it
  const canStart = isHost || (tournamentId !== undefined && userPlayerIndex >= 0);
  const isFull = players.length >= humanSeatCount;
  const playersNeeded = Math.max(0, humanSeatCount - players.length);

  return hasWatched ? (
    <div className="gamePanel">
      <div className="gameRoster">
        <h2>{gameNames[type]}</h2>
        <div className="smallAndGray">Game room created {timeSince(createdAt)}</div>
        {isJamboree && !view && (
          <div className="content">
            <p>Rounds: {lobby?.rounds ?? "Not set"}</p>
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
                      ? `${player.display}${player.username === createdBy.username ? " (host)" : ""}${hasCharacterSelection ? ` — ${lobby?.characterIds[index] ? boardGameCharacterLabels[lobby.characterIds[index]] : "Character not selected"}` : ""}`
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
              disabled={!canStart || players.length !== humanSeatCount || selectionPending}
              onClick={startGame}
            >
              {!canStart ? "Host starts game" : "Start Game"}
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
        <div className={isJamboree ? "gameFrame jamboreeFrame jamboreeGameFrame" : "gameFrame"}>
          <GameDispatch
            gameId={gameId}
            userPlayerIndex={userPlayerIndex}
            players={players}
            view={view}
            isHost={canStart}
          />
        </div>
      ) : hasCharacterSelection && lobby ? (
        <div className="gameFrame waiting jamboreeCharacterSelection">
          <h3>Choose your character</h3>
          <p>
            {userPlayerIndex < 0
              ? "Join the game to choose a character."
              : "Choose a character or receive an available one when the game starts."}
          </p>
          <div className="jamboreeCharacterGrid" role="group" aria-label="Character choices">
            {zBoardGameCharacterId.options.map((characterId) => {
              const selectedBy = lobby.characterIds.indexOf(characterId);
              const selected = selectedBy === userPlayerIndex && userPlayerIndex >= 0;
              const taken = selectedBy >= 0 && !selected;
              return (
                <button
                  type="button"
                  key={characterId}
                  className={`jamboreeCharacterOption${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  disabled={userPlayerIndex < 0 || taken || selectionPending}
                  onClick={() => selectCharacter(characterId)}
                >
                  <img
                    className="jamboreeCharacterImage"
                    src={jamboreeCharacterImages[characterId]}
                    alt=""
                  />
                  <span className="jamboreeCharacterLabel">
                    {boardGameCharacterLabels[characterId]}
                  </span>
                  {taken && <small>Taken</small>}
                  {selected && <small>Your choice</small>}
                </button>
              );
            })}
          </div>
          {selectionError && <p role="alert">{selectionError}</p>}
        </div>
      ) : (
        <div className="gameFrame waiting content">waiting for game to begin</div>
      )}
    </div>
  ) : (
    <div></div>
  );
}
