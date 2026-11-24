import { useNavigate } from "react-router-dom";
import { isTournamentFinished } from "../hooks/useAwardCeremony.ts";

/**
 * The View Award Ceremony button, for a tournament that has finished. Shows
 * nothing for a tournament that hasn't.
 *
 * @param tournamentId - The tournament
 * @param tournamentName - The tournament's name, for the button's label
 */
export default function AwardCeremonyLink({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string;
  tournamentName: string;
}) {
  const navigate = useNavigate();
  if (!isTournamentFinished(tournamentId)) return null;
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
