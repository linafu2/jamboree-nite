import type { TournamentInfo } from "@gamenite/shared";
import { useNavigate } from "react-router-dom";
import { isTournamentFinished } from "../hooks/useAwardCeremony.ts";

/**
 * The View Award Ceremony button, for a tournament that has finished. Shows
 * nothing for a tournament that hasn't.
 *
 * @param tournament - The tournament
 */
export default function AwardCeremonyLink({ tournament }: { tournament: TournamentInfo }) {
  const navigate = useNavigate();
  const { tournamentId, tournamentName } = tournament;
  if (!isTournamentFinished(tournament)) return null;
  return (
    <button
      type="button"
      className="primary narrow"
      aria-label={`View award ceremony for ${tournamentName}`}
      onClick={() => void navigate(`/tournament/${tournamentId}/ceremony`)}
    >
      🏆 View Award Ceremony
    </button>
  );
}
