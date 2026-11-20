import { useEffect, useState } from "react";
import useAuth from "./useAuth.ts";
import type {
  BoardGameCharacterId,
  BoardGameLobbyConfig,
  GamePlayInfo,
  SafeUserInfo,
  TaggedGameView,
} from "@gamenite/shared";
import useLoginContext from "./useLoginContext.ts";

/**
 * Custom hook to manage socket connection for a game
 * @throws if outside a LoginContext
 * @returns an object containing:
 * - `hasWatched`: Boolean that goes from false to true once the server has
 *   acknowledged the socket connection request
 * - `players`: The current list of game players.
 * - `userPlayerIndex`: The index of the current user in the `players` array,
 *   or null if the user is not a player
 * - `view`: The current game view for this user
 * - `joinGame`: Joins the game (if not started)
 * - `startGame`: Start the game (once joined)
 */
export default function useSocketsForGame(
  gameId: string,
  initialPlayers: SafeUserInfo[],
  initialLobby?: BoardGameLobbyConfig,
) {
  const { user, socket } = useLoginContext();
  const auth = useAuth();
  const [view, setView] = useState<null | TaggedGameView>(null);
  const [hasWatched, setHasWatched] = useState<boolean>(false);
  const [players, setPlayers] = useState<SafeUserInfo[]>(initialPlayers);
  const [lobby, setLobby] = useState(initialLobby);
  const [selectionPending, setSelectionPending] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const userPlayerIndex = players.findIndex(({ username }) => username === user.username);

  useEffect(() => {
    let lobbyUpdated = false;
    const handleWatched = (game: GamePlayInfo) => {
      if (game.gameId !== gameId) return;
      socket.off("gameWatched", handleWatched);
      setHasWatched(true);
      setPlayers(game.players);
      setView(game.view);
      if (!lobbyUpdated) setLobby(game.boardGameLobby);
    };

    const handlePlayersUpdated = (newPlayers: SafeUserInfo[]) => {
      setPlayers(newPlayers);
    };

    const handleLobbyUpdated = (update: { gameId: string; lobby: BoardGameLobbyConfig }) => {
      if (update.gameId === gameId) {
        lobbyUpdated = true;
        setLobby(update.lobby);
      }
    };

    const handleStateUpdated = (view: TaggedGameView & { forPlayer: boolean }) => {
      if (!view) return;
      if (userPlayerIndex >= 0 && !view.forPlayer) return;
      setView(view);
    };

    socket.on("gameWatched", handleWatched);
    socket.on("gamePlayersUpdated", handlePlayersUpdated);
    socket.on("gameLobbyUpdated", handleLobbyUpdated);
    socket.on("gameStateUpdated", handleStateUpdated);
    socket.emit("gameWatch", { auth, payload: gameId });

    return () => {
      socket.off("gameWatched", handleWatched);
      socket.off("gamePlayersUpdated", handlePlayersUpdated);
      socket.off("gameLobbyUpdated", handleLobbyUpdated);
      socket.off("gameStateUpdated", handleStateUpdated);
    };
  }, [gameId, socket, userPlayerIndex, auth]);

  function joinGame() {
    socket.emit("gameJoinAsPlayer", { auth, payload: gameId });
  }

  function startGame() {
    socket.emit("gameStart", { auth, payload: gameId });
  }

  function selectCharacter(characterId: BoardGameCharacterId) {
    if (!socket.connected) {
      setSelectionError("Cannot select a character while disconnected.");
      return;
    }
    setSelectionError(null);
    setSelectionPending(true);
    socket
      .timeout(5000)
      .emit(
        "gameSelectCharacter",
        { auth, payload: { gameId, characterId } },
        (error, accepted) => {
          setSelectionPending(false);
          if (error) setSelectionError("Could not confirm your choice. Please try again.");
          else if (!accepted)
            setSelectionError("That character is unavailable. Please try another.");
        },
      );
  }

  return {
    hasWatched,
    players,
    userPlayerIndex,
    view,
    joinGame,
    startGame,
    lobby,
    selectCharacter,
    selectionPending,
    selectionError,
  };
}
