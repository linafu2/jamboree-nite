import { NavLink, useNavigate } from "react-router-dom";
import { MOCK_CEREMONY_TOURNAMENT_ID } from "../mocks/awardCeremonyMock.ts";
import TournamentSummaryView from "../components/TournamentSummaryView.tsx";
import useTournamentList from "../hooks/useTournamentList.ts";

export default function TournamentList() {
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
        {import.meta.env.DEV && (
          // Temporary, for development: the award ceremony with dummy data
          <p className="smallAndGray">
            <NavLink to={`/tournament/${MOCK_CEREMONY_TOURNAMENT_ID}/ceremony`}>
              Preview award ceremony (dev only)
            </NavLink>
          </p>
        )}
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
