import { useEffect, useRef } from "react";
import type { TournamentInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useLoginContext from "./useLoginContext.ts";

/**
 * Custom hook to hear about every change to a tournament while a page is
 * open (players joining or leaving, leave requests, elections, bots joining),
 * over the socket.
 * @param tournamentId - The tournament to watch
 * @param onUpdate - Called with the tournament each time it changes
 * @throws if outside a LoginContext
 */
export default function useTournamentUpdates(
  tournamentId: string,
  onUpdate: (tournament: TournamentInfo) => void,
) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const onUpdateRef = useRef(onUpdate);

  // Keep the latest callback available to the listener below
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  });

  useEffect(() => {
    const handleUpdate = (tournament: TournamentInfo) => {
      if (tournament.tournamentId === tournamentId) onUpdateRef.current(tournament);
    };
    // Watch again after reconnecting, since the server forgets this socket's rooms
    const watch = () => socket.emit("tournamentWatch", { auth, payload: tournamentId });
    socket.on("tournamentUpdated", handleUpdate);
    socket.on("connect", watch);
    watch();
    return () => {
      socket.off("tournamentUpdated", handleUpdate);
      socket.off("connect", watch);
      socket.emit("tournamentUnwatch", { auth, payload: tournamentId });
    };
  }, [auth, socket, tournamentId]);
}
