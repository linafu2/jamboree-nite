import "./GameSummaryView.css";
import type { TournamentInfo } from "@gamenite/shared";
import { NavLink, useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth.ts";
import useTimeSince from "../hooks/useTimeSince.ts";

/**
 * Summarizes information for a single tournament as part of a list of
 * tournaments. It looks like a game summary. The link goes to the edit page
 * for the host or cohost until the tournament is about to begin (its lineup
 * locks), and to the lobby otherwise.
 */
export default function TournamentSummaryView(tournament: TournamentInfo) {
  const { tournamentId, tournamentName, participants, capacity, createdAt, createdBy } = tournament;
  const timeSince = useTimeSince();
  const navigate = useNavigate();
  const link = `/tournament/${tournamentId}`;
  // AI bots fill the open spots once the lineup locks, and count as players
  const accepted =
    participants.filter(({ status }) => status === "accepted").length + tournament.botCount;
  return (
    <div className="gameSummary" role="listitem">
      <div className="stats" onClick={() => void navigate(link)}>
        {accepted}/{capacity} players
      </div>
      <NavLink to={link} className="mid">
        A tournament: {tournamentName}
      </NavLink>
      <div className="lastActivity">
        {createdBy.display} created {timeSince(createdAt)}
      </div>
    </div>
  );
}
