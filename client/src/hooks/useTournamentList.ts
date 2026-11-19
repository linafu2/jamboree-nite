import type { ErrorMsg, TournamentInfo } from "@gamenite/shared";
import { useEffect, useState } from "react";
import { tournamentList } from "../services/tournamentService.ts";

/**
 * Custom hook to get the list of all tournaments and decide on an
 * appropriate message if that list is not available.
 * @param maxTournaments - the maximum number of tournaments desired (default is all of them)
 * @returns A message to display to the user (Loading... or an error message), or a list
 */
export default function useTournamentList(
  maxTournaments?: number,
): { message: string } | TournamentInfo[] {
  const [tournaments, setTournaments] = useState<TournamentInfo[] | ErrorMsg | null>(null);

  useEffect(() => {
    tournamentList()
      .then(setTournaments)
      .catch((err) => {
        setTournaments({ error: `${err}` });
      });
  }, []);

  if (!tournaments) return { message: "Loading..." };
  if ("error" in tournaments) return { message: `Error: ${tournaments.error}` };
  if (tournaments.length === 0) return { message: "No tournaments found..." };
  if (maxTournaments) return tournaments.slice(0, maxTournaments);
  return tournaments;
}
