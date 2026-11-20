import { useNavigate } from "react-router-dom";

/**
 * The Full Leaderboard button, under a tournament lobby's waitlist: opens the
 * tournament's leaderboard page, on its Local tab.
 *
 * @param tournamentId - The tournament
 * @param tournamentName - The tournament's name, for the button's label
 */
export default function FullLeaderboardButton({
  tournamentId,
  tournamentName,
}: {
  tournamentId: string;
  tournamentName: string;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="primary lobbyFullLeaderboard"
      aria-label={`Full leaderboard for ${tournamentName}`}
      onClick={() => void navigate(`/tournament/${tournamentId}/leaderboard`)}
    >
      Full Leaderboard
    </button>
  );
}
