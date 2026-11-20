import { useNavigate } from "react-router-dom";
import GameSummaryView from "../components/GameSummaryView.tsx";
import TournamentSummaryView from "../components/TournamentSummaryView.tsx";
import useGameList from "../hooks/useGameList.ts";
import useTournamentList from "../hooks/useTournamentList.ts";

export default function GameList() {
  const gameList = useGameList();
  const tournamentList = useTournamentList();
  const navigate = useNavigate();

  return (
    <div className="content">
      <div className="spacedSection">
        <h2>All games</h2>
        <div>
          <button className="primary narrow" onClick={() => navigate("/game/new")}>
            Create New Game
          </button>
        </div>
        <>
          {"message" in gameList ? (
            gameList.message
          ) : (
            <div className="dottedList">
              {gameList.map((game) => (
                <GameSummaryView {...game} key={game.gameId.toString()} />
              ))}
            </div>
          )}
        </>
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
