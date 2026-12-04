import type { ReactNode } from "react";
import type { TournamentInfo } from "@gamenite/shared";
import { NavLink } from "react-router-dom";

/**
 * Whether a user is banned from a tournament
 *
 * @param tournament - The tournament
 * @param username - The user
 */
export function isBannedFrom(tournament: TournamentInfo, username: string): boolean {
  return tournament.participants.some(
    ({ user, status }) => user.username === username && status === "banned",
  );
}

/**
 * Who hosts a tournament: "Hosted by" its host, and its cohost if it has one
 */
export function HostedBy({ tournament }: { tournament: TournamentInfo }) {
  return (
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
  );
}

/**
 * What a banned player sees of a tournament's waiting room or live lobby: only
 * its title and hosts, and that they have been banned.
 *
 * @param tournament - The tournament
 * @param title - The page's heading
 * @param children - Anything else they may still see
 */
export default function BannedTournamentView({
  tournament,
  title,
  children,
}: {
  tournament: TournamentInfo;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="content tournamentLobby">
      <div className="spacedSection">
        <h1>{title}</h1>
        <HostedBy tournament={tournament} />
        <p className="smallAndGray" role="alert">
          You have been banned from this tournament
        </p>
        {children}
      </div>
    </div>
  );
}
