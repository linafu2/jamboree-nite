import "./TournamentLobby.css";
import { useEffect, useState } from "react";
import type { SafeUserInfo, TournamentInfo } from "@gamenite/shared";
import { Navigate, NavLink, useParams } from "react-router-dom";
import AwardCeremonyLink from "../components/AwardCeremonyLink.tsx";
import FullLeaderboardButton from "../components/FullLeaderboardButton.tsx";
import LeaderboardPreview from "../components/LeaderboardPreview.tsx";
import TournamentChat from "../components/TournamentChat.tsx";
import TournamentLeaveRequests from "../components/TournamentLeaveRequests.tsx";
import TournamentPreview from "../components/TournamentPreview.tsx";
import useAuth from "../hooks/useAuth.ts";
import useTournamentUpdates from "../hooks/useTournamentUpdates.ts";
import { getTournamentById, leaveTournament } from "../services/tournamentService.ts";
import { hasStarted } from "../util/tournamentLinks.ts";

/** A link to a player's profile, with their username */
function PlayerLink({ user }: { user: SafeUserInfo }) {
  return (
    <>
      <NavLink to={`/profile/${user.username}`}>{user.display}</NavLink>{" "}
      <span className="smallAndGray">@{user.username}</span>
    </>
  );
}

/**
 * The live lobby for a tournament that has started, at
 * `/tournament/:tournamentId/live`. Once a tournament starts, its waiting room
 * sends everyone here.
 *
 * On the left are the tournament's name and hosts, and the tournament
 * preview: a live map of each board game being played, with where each
 * contestant is, and under it the leaderboard preview. On the right are the contestants (AI bots included,
 * labelled as bots) and the waitlist, where contestants can ask to leave,
 * waitlisted players say they'd like an open spot, and the hosts elect
 * replacements, and the tournament's chat for everyone it hasn't banned.
 * Everything on it updates live.
 *
 * This is a first version, to expand once tournaments run their games.
 */
export default function LiveTournamentLobby() {
  const { tournamentId } = useParams();
  const id = tournamentId ?? "";
  const auth = useAuth();
  // Each result remembers which tournament it is for, so a stale one is never shown
  const [loaded, setLoaded] = useState<{ id: string; tournament: TournamentInfo } | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const update = (tournament: TournamentInfo) => setLoaded({ id, tournament });

  useEffect(() => {
    let stale = false;
    getTournamentById(id)
      .then((tournament) => {
        if (!stale) setLoaded({ id, tournament });
      })
      .catch((err: unknown) => {
        if (!stale) setFailed({ id, error: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      stale = true;
    };
  }, [id]);

  useTournamentUpdates(id, update);

  if (failed?.id === id) return <div className="content">Error: {failed.error}</div>;
  const tournament = loaded?.id === id ? loaded.tournament : null;
  if (!tournament) return <div className="content">Loading...</div>;
  // The live lobby is for tournaments that have started; until then, the waiting room
  if (!hasStarted(tournament)) return <Navigate to={`/tournament/${id}`} replace />;

  const contestants = tournament.participants
    .filter(({ status }) => status === "accepted")
    .map(({ user }) => user);
  const waitlist = tournament.participants
    .filter(({ status }) => status === "waitlist")
    .map(({ user }) => user);
  const leaving = new Set(tournament.leaveRequests.map(({ user }) => user.username));
  const onWaitlist = waitlist.some(({ username }) => username === auth.username);
  // Everyone but the tournament's banned players can use its chat
  const banned = tournament.participants.some(
    ({ user, status }) => user.username === auth.username && status === "banned",
  );

  return (
    <div className="content tournamentLobby">
      <div className="spacedSection">
        <h1>{tournament.tournamentName}: Live Lobby</h1>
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
        <p>Started {new Date(tournament.date).toLocaleString()}</p>
        <div>
          <AwardCeremonyLink tournamentId={id} tournamentName={tournament.tournamentName} />
        </div>

        <TournamentPreview tournamentId={id} started={hasStarted(tournament)} />
        <LeaderboardPreview tournamentId={id} />
      </div>

      <aside className="lobbySide" aria-label="Contestants and waitlist">
        <section className="lobbyCard" aria-labelledby="live-contestants-heading">
          <h2 id="live-contestants-heading">
            Contestants{" "}
            <span className="smallAndGray">
              {contestants.length + tournament.botCount}/{tournament.capacity}
            </span>
          </h2>
          {contestants.length + tournament.botCount === 0 ? (
            <p className="smallAndGray">No contestants.</p>
          ) : (
            <ul className="lobbyList">
              {contestants.map((user) => (
                <li key={user.username}>
                  <span>
                    <PlayerLink user={user} />
                  </span>
                  {leaving.has(user.username) && <span className="leavingTag">asked to leave</span>}
                </li>
              ))}
              {Array.from({ length: tournament.botCount }, (_, index) => (
                <li key={`bot-${index}`}>
                  <span>
                    <span aria-hidden="true">🤖 </span>Bot {index + 1}{" "}
                    <span className="smallAndGray">AI player</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lobbyCard" aria-labelledby="live-waitlist-heading">
          <h2 id="live-waitlist-heading">Waitlist</h2>
          {waitlist.length === 0 ? (
            <p className="smallAndGray">Nobody is waiting.</p>
          ) : (
            <ul className="lobbyList">
              {waitlist.map((user) => (
                <li key={user.username}>
                  <PlayerLink user={user} />
                </li>
              ))}
            </ul>
          )}
          {leaveError && (
            <p className="error-message" role="alert">
              {leaveError}
            </p>
          )}
          {onWaitlist && (
            <button
              type="button"
              className="lobbyLeave narrow"
              onClick={() => {
                setLeaveError(null);
                leaveTournament(auth, id)
                  .then(update)
                  .catch((err: unknown) =>
                    setLeaveError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              Leave Waitlist
            </button>
          )}
        </section>

        <FullLeaderboardButton
          tournamentId={tournament.tournamentId}
          tournamentName={tournament.tournamentName}
        />

        <TournamentLeaveRequests tournament={tournament} onUpdate={update} />

        {!banned && <TournamentChat tournamentId={id} />}
      </aside>
    </div>
  );
}
