import type { ParticipantStatus, TournamentInfo } from "@gamenite/shared";
import { NavLink, useParams } from "react-router-dom";
import useAsyncData from "../hooks/useAsyncData.ts";
import { getTournamentById } from "../services/tournamentService.ts";

/** Section headings for each participant status, in the order they are shown */
const STATUS_HEADINGS: [ParticipantStatus, string][] = [
  ["accepted", "Accepted"],
  ["waitlist", "Waitlist"],
  ["invited", "Invited"],
  ["banned", "Banned"],
];

/**
 * Describes the tournament's format, such as "Round robin, then bracket".
 */
function formatOf({ roundRobin, bracket }: TournamentInfo): string {
  if (roundRobin && bracket) return "Round robin, then bracket";
  if (roundRobin) return "Round robin";
  if (bracket) return "Bracket";
  return "Not set";
}

/**
 * The lobby for one tournament, at `/tournament/:tournamentId`, showing its
 * details and participants.
 */
export default function TournamentLobby() {
  const { tournamentId } = useParams();
  const id = tournamentId ?? "";
  const tournament = useAsyncData(id, () => getTournamentById(id));

  if ("message" in tournament) {
    return <div className="content">{tournament.message}</div>;
  }

  const accepted = tournament.participants.filter(({ status }) => status === "accepted").length;
  return (
    <div className="content">
      <div className="spacedSection">
        <h1>{tournament.tournamentName}</h1>
        <p>
          Hosted by{" "}
          <NavLink to={`/profile/${tournament.host.username}`}>{tournament.host.display}</NavLink>
          {tournament.coHost && (
            <>
              {" "}
              with{" "}
              <NavLink to={`/profile/${tournament.coHost.username}`}>
                {tournament.coHost.display}
              </NavLink>
            </>
          )}
        </p>
        <p>Starts {new Date(tournament.date).toLocaleString()}</p>
        {tournament.description && <p>{tournament.description}</p>}

        <h2>Details</h2>
        <ul>
          <li>Format: {formatOf(tournament)}</li>
          {tournament.roundCount !== undefined && <li>Rounds: {tournament.roundCount}</li>}
          <li>Board game rounds per game: {tournament.gameRoundCount}</li>
          <li>
            Players: {accepted}/{tournament.capacity}
          </li>
          {tournament.bannedWords.length > 0 && (
            <li>Banned words: {tournament.bannedWords.join(", ")}</li>
          )}
          {tournament.bannedWordLimit !== undefined && (
            <li>
              Banned word limit: {tournament.bannedWordLimit}
              {tournament.kickOut && ", then players are kicked out"}
            </li>
          )}
        </ul>
        {tournament.rules && (
          <>
            <h2>Rules</h2>
            <p>{tournament.rules}</p>
          </>
        )}

        <h2>Participants</h2>
        {tournament.participants.length === 0 ? (
          <p className="smallAndGray">No participants yet.</p>
        ) : (
          STATUS_HEADINGS.map(([status, heading]) => {
            const users = tournament.participants
              .filter((participant) => participant.status === status)
              .map(({ user }) => user);
            return (
              users.length > 0 && (
                <div key={status}>
                  <h3>{heading}</h3>
                  <ul>
                    {users.map((user) => (
                      <li key={user.username}>
                        <NavLink to={`/profile/${user.username}`}>{user.display}</NavLink>{" "}
                        <span className="smallAndGray">@{user.username}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })
        )}
      </div>
    </div>
  );
}
