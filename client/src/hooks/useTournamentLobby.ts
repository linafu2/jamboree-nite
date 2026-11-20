import { useCallback, useEffect, useState } from "react";
import {
  TOURNAMENT_LINEUP_LOCK_MINUTES,
  type TournamentInfo,
  type TournamentParticipantDecision,
} from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useTournamentUpdates from "./useTournamentUpdates.ts";
import {
  decideTournamentParticipant,
  getTournamentById,
  hasTournamentInvite,
  joinTournament,
  joinTournamentWaitlist,
  leaveTournament,
  requestToJoinTournament,
} from "../services/tournamentService.ts";
import { isOrganizer } from "../util/tournamentLinks.ts";

/** Longest delay `setTimeout` can wait (about 24.8 days) */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Custom hook for a tournament's lobby: loads the tournament and whether the
 * user has an invite link to join with, and runs the lobby actions.
 * @param tournamentId - The tournament's id
 * @throws if outside a LoginContext
 * @returns an object containing:
 * - `tournament`: the tournament, or null while loading
 * - `loadError`: why the tournament couldn't be loaded, if it couldn't
 * - `hasInvite`: whether the user has an invite link they could use now
 * - `busy`: whether an action is in progress
 * - `actionError`: why the last action failed, if it did
 * - `join`, `request`, `joinWaitlist`, `leave`, `decide`: the lobby actions
 * - `setTournament`: replaces the loaded tournament (after sending invites)
 */
export default function useTournamentLobby(tournamentId: string) {
  const auth = useAuth();
  // Each result remembers which tournament it is for, so a stale one is never shown
  const [loaded, setLoaded] = useState<{ id: string; tournament: TournamentInfo } | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);
  const [hasInvite, setHasInvite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /** Checks whether the user has an invite link; hosts never need one */
  const checkInvite = useCallback(
    async (loaded: TournamentInfo) => {
      setHasInvite(
        isOrganizer(loaded, auth.username) ? false : await hasTournamentInvite(auth, tournamentId),
      );
    },
    [auth, tournamentId],
  );

  useEffect(() => {
    let stale = false;
    getTournamentById(tournamentId)
      .then(async (tournament) => {
        if (stale) return;
        setLoaded({ id: tournamentId, tournament });
        await checkInvite(tournament);
      })
      .catch((err: unknown) => {
        if (!stale) {
          setFailed({ id: tournamentId, error: err instanceof Error ? err.message : String(err) });
        }
      });
    return () => {
      stale = true;
    };
  }, [tournamentId, checkInvite]);

  // Load the tournament again when its lineup locks and when it starts, so the
  // page shows the bots and hides the buttons without the user reloading
  const date = loaded?.id === tournamentId ? loaded.tournament.date : null;
  useEffect(() => {
    if (date === null) return;
    const start = new Date(date).getTime();
    const moments = [start - TOURNAMENT_LINEUP_LOCK_MINUTES * 60 * 1000, start];
    // A short delay after each moment, so the server agrees that it has passed
    const timers = moments
      .map((moment) => moment - Date.now() + 1000)
      .filter((delay) => delay > 0 && delay < MAX_TIMEOUT_MS)
      .map((delay) =>
        setTimeout(() => {
          getTournamentById(tournamentId)
            .then((tournament) => setLoaded({ id: tournamentId, tournament }))
            .catch(() => {
              // Keep showing what we have; reloading the page catches up
            });
        }, delay),
      );
    return () => timers.forEach(clearTimeout);
  }, [date, tournamentId]);

  // Show other people's changes (and bots joining) as they happen
  useTournamentUpdates(tournamentId, (tournament) => {
    setLoaded({ id: tournamentId, tournament });
    void checkInvite(tournament).catch(() => {
      // Keep the last answer; the next update or action checks again
    });
  });

  /** Runs a lobby action, showing the updated tournament or why it failed */
  const run = (action: () => Promise<TournamentInfo>) => async () => {
    setBusy(true);
    setActionError(null);
    try {
      const updated = await action();
      setLoaded({ id: tournamentId, tournament: updated });
      await checkInvite(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return {
    tournament: loaded?.id === tournamentId ? loaded.tournament : null,
    loadError: failed?.id === tournamentId ? failed.error : null,
    hasInvite,
    busy,
    actionError,
    join: run(() => joinTournament(auth, tournamentId)),
    request: run(() => requestToJoinTournament(auth, tournamentId)),
    joinWaitlist: run(() => joinTournamentWaitlist(auth, tournamentId)),
    leave: run(() => leaveTournament(auth, tournamentId)),
    decide: (decision: TournamentParticipantDecision) =>
      run(() => decideTournamentParticipant(auth, tournamentId, decision))(),
    setTournament: (tournament: TournamentInfo) => setLoaded({ id: tournamentId, tournament }),
  };
}
