import "./GamePanel.css";
import { useEffect } from "react";
import { boardGameCharacterLabels, zBoardGameCharacterId, type GameInfo } from "@gamenite/shared";
import { BOARD_GAME_LOBBY_GAMES, gameNames } from "../util/consts.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import GameDispatch from "../games/GameDispatch.tsx";
import useSocketsForGame from "../hooks/useSocketsForGame.ts";
import useTimeSince from "../hooks/useTimeSince.ts";
import { jamboreeCharacterImages } from "../games/jamboreeCharacterImages.ts";

interface GamePanelProps extends GameInfo {
  /** Told whether a board game is being played, so the page can make room for the board */
  onPlayingChange?: (playing: boolean) => void;
}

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
  onPlayingChange,
}: GamePanelProps) {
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
  const isPlayingBoardGame = isJamboree && !!view;

  useEffect(() => {
    onPlayingChange?.(isPlayingBoardGame);
  }, [isPlayingBoardGame, onPlayingChange]);

  return hasWatched ? (
    <div className="gamePanel">
      <div className="gameRoster">
        {
          // During a board game the board says what it is, so its height goes to the board
          !isPlayingBoardGame && (
            <>
              <h2>{gameNames[type]}</h2>
              <div className="smallAndGray">Game room created {timeSince(createdAt)}</div>
            </>
          )
        }
        {isJamboree && !view && (
          <div className="jamboreeLobby">
            <div className="jamboreeLobbyInfo">
              <span className="jamboreePill">Rounds: {lobby?.rounds ?? "Not set"}</span>
              <p role="status" aria-live="polite">
                {playersNeeded > 0
                  ? `Waiting for ${playersNeeded} more player${playersNeeded === 1 ? "" : "s"} to join.`
                  : "All 4 seats are filled. Waiting for the host to start."}
              </p>
            </div>
            <ol className="jamboreeSeats" aria-label="Lobby seats">
              {Array.from({ length: 4 }, (_, index) => {
                const player = index < humanSeatCount ? players[index] : undefined;
                const isBot = !player && index >= humanSeatCount;
                const isYou = player?.username === user.username;
                const characterId =
                  player && hasCharacterSelection ? lobby?.characterIds[index] : undefined;
                const name = player
                  ? player.display
                  : isBot
                    ? `Bot ${index - humanSeatCount + 1}`
                    : "Open seat";
                const role = player
                  ? player.username === createdBy.username
                    ? "Host"
                    : "Player"
                  : isBot
                    ? "Computer player"
                    : "Waiting…";
                const detail =
                  player && hasCharacterSelection
                    ? `${role} · ${characterId ? boardGameCharacterLabels[characterId] : "Choosing…"}`
                    : role;
                const seatClass = player ? "" : isBot ? " is-bot" : " is-open";
                return (
                  <li
                    key={player?.username ?? `seat-${index}`}
                    className={`jamboreeSeat${seatClass}${isYou ? " is-you" : ""}`}
                  >
                    <span
                      className={`jamboreeSeatIcon${player && !characterId ? " is-initial" : ""}`}
                      aria-hidden="true"
                    >
                      {characterId ? (
                        <img src={jamboreeCharacterImages[characterId]} alt="" />
                      ) : player ? (
                        ([...player.display][0]?.toUpperCase() ?? "?")
                      ) : isBot ? (
                        "🤖"
                      ) : (
                        "+"
                      )}
                    </span>
                    <span className="jamboreeSeatText">
                      <span className="jamboreeSeatName">
                        {name}
                        {isYou && <span className="jamboreeSeatTag">You</span>}
                      </span>
                      <small>{detail}</small>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        {!isJamboree && (
          <div className="dottedList">
            {players.map((player, index) => (
              <div className="dottedListItem" role="listitem" key={player.username}>
                {player.username === user.username
                  ? `you are player #${index + 1}`
                  : `Player #${index + 1} is ${player.display}`}
              </div>
            ))}
          </div>
        )}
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
