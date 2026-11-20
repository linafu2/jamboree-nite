import { NavLink, useParams } from "react-router-dom";
import useAsyncData from "../hooks/useAsyncData.ts";
import { getTournamentById } from "../services/tournamentService.ts";
import { hasStarted } from "../util/tournamentLinks.ts";

/**
 * The live lobby for a tournament that has started, at
 * `/tournament/:tournamentId/live`.
 *
 * This is a placeholder until the live tournament features are built: for now
 * it shows the tournament's contestants and links back to its details.
 */
export default function LiveTournamentLobby() {
  const { tournamentId } = useParams();
  const id = tournamentId ?? "";
  const tournament = useAsyncData(id, () => getTournamentById(id));

  if ("message" in tournament) {
    return <div className="content">{tournament.message}</div>;
  }

  const contestants = tournament.participants
    .filter(({ status }) => status === "accepted")
    .map(({ user }) => user);

  return (
    <div className="content spacedSection">
      <h1>{tournament.tournamentName}: Live Lobby</h1>
      <p>
        <NavLink to={`/tournament/${tournament.tournamentId}`}>Back to tournament details</NavLink>
      </p>
      {!hasStarted(tournament) ? (
        <p className="smallAndGray">
          This tournament hasn't started yet. It starts {new Date(tournament.date).toLocaleString()}
          .
        </p>
      ) : (
        <>
          <p>Started {new Date(tournament.date).toLocaleString()}</p>
          <h2>Contestants</h2>
          {contestants.length + tournament.botCount === 0 ? (
            <p className="smallAndGray">No contestants.</p>
          ) : (
            <ul>
              {contestants.map((user) => (
                <li key={user.username}>
                  <NavLink to={`/profile/${user.username}`}>{user.display}</NavLink>{" "}
                  <span className="smallAndGray">@{user.username}</span>
                </li>
              ))}
              {Array.from({ length: tournament.botCount }, (_, index) => (
                <li key={`bot-${index}`}>
                  <span aria-hidden="true">🤖 </span>Bot {index + 1}{" "}
                  <span className="smallAndGray">AI player</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
