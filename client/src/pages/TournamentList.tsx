import { useNavigate } from "react-router-dom";
import TournamentSummaryView from "../components/TournamentSummaryView.tsx";
import useGameList from "../hooks/useGameList.ts";
import useTournamentList from "../hooks/useTournamentList.ts";

export default function TournamentList() {
  const gameList = useGameList();
  const tournamentList = useTournamentList();
  const navigate = useNavigate();

  return (
    <div className="content">
      <div className="spacedSection">
        <h2>All tournaments</h2>
        <div>
          <button className="primary narrow" onClick={() => navigate("/tournament/new")}>
            Host Tournament
          </button>
        </div>
        <>
          {"message" in tournamentList ? (
            tournamentList.message
          ) : (
            <div className="dottedList">
              {tournamentList.map((tournament) => (
                <TournamentSummaryView {...tournament} key={tournament.tournamentId} />
              ))}
            </div>
          )}
        </>
      </div>
    </div>
  );
}
