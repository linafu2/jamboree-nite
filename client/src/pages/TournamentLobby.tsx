import "./NewTournament.css";
import "./TournamentLobby.css";
import { useState } from "react";
import type { ParticipantStatus, SafeUserInfo, TournamentInfo } from "@gamenite/shared";
import { Navigate, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import BannedTournamentView, {
  HostedBy,
  isBannedFrom,
} from "../components/BannedTournamentView.tsx";
import ConfirmDialog from "../components/ConfirmDialog.tsx";
import FullLeaderboardButton from "../components/FullLeaderboardButton.tsx";
import TournamentChat from "../components/TournamentChat.tsx";
import TournamentLeaveRequests from "../components/TournamentLeaveRequests.tsx";
import TournamentInvitePicker from "../components/TournamentInvitePicker.tsx";
import useAuth from "../hooks/useAuth.ts";
import useInvitePicker from "../hooks/useInvitePicker.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import useTournamentLobby from "../hooks/useTournamentLobby.ts";
import { getTournamentById } from "../services/tournamentService.ts";
import { canEdit, hasStarted, isLocked, isOrganizer } from "../util/tournamentLinks.ts";
import { sendTournamentInvites } from "../util/sendTournamentInvites.ts";
import { tournamentInvitees } from "../util/groupInvites.ts";

/** Section headings for each participant status, in the order they are shown */
const STATUS_HEADINGS: [ParticipantStatus, string][] = [
  ["accepted", "Accepted"],
  ["waitlist", "Waitlist"],
  ["invited", "Invited"],
  ["requested", "Asked to join"],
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

/** The players in a tournament with a status, in the order they joined */
function withStatus(tournament: TournamentInfo, status: ParticipantStatus): SafeUserInfo[] {
  return tournament.participants
    .filter((participant) => participant.status === status)
    .map(({ user }) => user);
}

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
 * For hosts: invite more players, by username, from friends, or to a group
 * chat. The invites are sent right away, as on the host-a-tournament form.
 */
function LobbyInvites({
  tournament,
  onSent,
}: {
  tournament: TournamentInfo;
  onSent: (tournament: TournamentInfo) => void;
}) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  // Anyone the tournament already lists (or its hosts) counts as invited
  const picker = useInvitePicker(tournamentInvitees(tournament));
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const chosen = picker.invited.length + picker.invitedGroups.length;

  const send = async () => {
    setSending(true);
    setNotice(null);
    const { skippedPlayers, skippedGroups } = await sendTournamentInvites(
      auth,
      socket,
      tournament,
      picker.invited,
      picker.invitedGroups,
    );
    const sent = chosen - skippedPlayers.length - skippedGroups.length;
    setNotice(
      (sent > 0 ? "Invites were sent in your chats." : "") +
        (skippedPlayers.length > 0
          ? ` Couldn't message ${skippedPlayers.join(", ")}, since you aren't friends. Send them an invite link from a group chat instead.`
          : "") +
        (skippedGroups.length > 0
          ? ` Couldn't send an invite to ${skippedGroups.join(", ")}.`
          : ""),
    );
    picker.clear();
    try {
      // Invited players are now listed as invited
      onSent(await getTournamentById(tournament.tournamentId));
    } catch {
      // The invites went out; the list just catches up on the next visit
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="newTournament lobbyInvites spacedSection" aria-label="Invite players">
      <TournamentInvitePicker picker={picker} />
      <div>
        <button
          type="button"
          className="primary narrow"
          disabled={chosen === 0 || sending}
          onClick={() => void send()}
        >
          {sending ? "Sending…" : "Send invites"}
        </button>
      </div>
      {notice && (
        <p className="smallAndGray" role="status">
          {notice.trim()}
        </p>
      )}
    </section>
  );
}

/**
 * The lobby for one tournament, at `/tournament/:tournamentId`: its details
 * and participants on the left, and its contestants and waitlist on the
 * right, with the buttons for joining, leaving, and (for hosts) deciding who
 * gets in, and the tournament's chat (the same one as its live lobby's).
 * Players banned from the tournament only see its title and hosts.
 */
export default function TournamentLobby() {
  const { tournamentId } = useParams();
  const { username } = useAuth();
  const lobby = useTournamentLobby(tournamentId ?? "");
  const { tournament, busy } = lobby;
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const navigate = useNavigate();
  // An invite link that just added the user says so here
  const joined = (useLocation().state as { joined?: string } | null)?.joined;

  if (lobby.loadError) return <div className="content">Error: {lobby.loadError}</div>;
  if (!tournament) return <div className="content">Loading...</div>;
  // Once a tournament starts, its waiting room is replaced by the live lobby
  if (hasStarted(tournament)) {
    return <Navigate to={`/tournament/${tournament.tournamentId}/live`} replace />;
  }
  // Banned players only see who hosts the tournament
  if (isBannedFrom(tournament, username)) {
    return <BannedTournamentView tournament={tournament} title={tournament.tournamentName} />;
  }

  const organizer = isOrganizer(tournament, username);
  // From shortly before the start, nobody can join, leave, or be moved in or out
  const locked = isLocked(tournament);
  const myStatus = tournament.participants.find(({ user }) => user.username === username)?.status;
  const contestants = withStatus(tournament, "accepted");
  const waitlist = withStatus(tournament, "waitlist");
  const requests = withStatus(tournament, "requested");
  const full = contestants.length >= tournament.capacity;
  // AI bots take the spots that were still open when the lineup locked
  const seated = contestants.length + tournament.botCount;
  // Players who could still get in: not a host, banned, or already in
  const canJoin =
    !organizer &&
    !locked &&
    myStatus !== "banned" &&
    myStatus !== "accepted" &&
    myStatus !== "waitlist";

  return (
    <div className="content tournamentLobby">
      <div className="spacedSection">
        <h1>{tournament.tournamentName}</h1>
        <HostedBy tournament={tournament} />
        <p>Starts {new Date(tournament.date).toLocaleString()}</p>
        {/* Only the host and cohost can edit, and only until the lineup locks */}
        {canEdit(tournament, username) && (
          <button
            type="button"
            className="primary narrow"
            aria-label={`Edit ${tournament.tournamentName}`}
            onClick={() => void navigate(`/tournament/${tournament.tournamentId}/edit`)}
          >
            Edit Tournament
          </button>
        )}

        {/* <div>
          <AwardCeremonyLink
            tournamentId={tournament.tournamentId}
            tournamentName={tournament.tournamentName}
          />
        </div> */}
        {joined && (
          <p className="lobbyJoined" role="status">
            {joined}
          </p>
        )}
        {tournament.description && <p>{tournament.description}</p>}

        <h2>Details</h2>
        <ul>
          <li>Format: {formatOf(tournament)}</li>
          {tournament.roundCount !== undefined && <li>Rounds: {tournament.roundCount}</li>}
          <li>Board game rounds per game: {tournament.gameRoundCount}</li>
          <li>
            Players: {seated}/{tournament.capacity}
            {tournament.botCount > 0 &&
              ` (${tournament.botCount} AI bot${tournament.botCount === 1 ? "" : "s"})`}
          </li>
          <li>
            Banned words:{" "}
            {tournament.bannedWords.length > 0 ? tournament.bannedWords.join(", ") : "None"}
          </li>
          {tournament.bannedWordLimit !== undefined && (
            <li>
              Banned word limit: {tournament.bannedWordLimit}
              {tournament.kickOut && ", then players are kicked out"}
            </li>
          )}
        </ul>

        <h2>Rules</h2>
        {tournament.rules ? <p>{tournament.rules}</p> : <p className="smallAndGray">No rules.</p>}

        <h2>Participants</h2>
        {tournament.participants.length === 0 ? (
          <p className="smallAndGray">No participants yet.</p>
        ) : (
          STATUS_HEADINGS.map(([status, heading]) => {
            const users = withStatus(tournament, status);
            return (
              users.length > 0 && (
                <div key={status}>
                  <h3>{heading}</h3>
                  <ul>
                    {users.map((user) => (
                      <li key={user.username}>
                        <PlayerLink user={user} />
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })
        )}
        {organizer && !locked && (
          <LobbyInvites tournament={tournament} onSent={lobby.setTournament} />
        )}
      </div>

      <aside className="lobbySide" aria-label="Contestants and waitlist">
        {locked && (
          <>
            <p className="smallAndGray">
              This tournament is about to begin, so the lineup is final.
            </p>
            {/* From now on, contestants ask to leave and the hosts pick replacements */}
            <TournamentLeaveRequests tournament={tournament} onUpdate={lobby.setTournament} />
          </>
        )}
        {lobby.actionError && (
          <p className="error-message" role="alert">
            {lobby.actionError}
          </p>
        )}

        <section className="lobbyCard" aria-labelledby="contestants-heading">
          <h2 id="contestants-heading">
            Contestants{" "}
            <span className="smallAndGray">
              {seated}/{tournament.capacity}
            </span>
          </h2>
          {seated === 0 ? (
            <p className="smallAndGray">No contestants yet.</p>
          ) : (
            <ul className="lobbyList">
              {contestants.map((user) => (
                <li key={user.username}>
                  <PlayerLink user={user} />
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
          {!locked && myStatus === "accepted" && (
            <button
              type="button"
              className="lobbyLeave narrow"
              aria-label={`Leave ${tournament.tournamentName}`}
              disabled={busy}
              onClick={() => setConfirmingLeave(true)}
            >
              Leave Tournament
            </button>
          )}
          {canJoin && myStatus === "requested" && (
            <p className="smallAndGray">Your request to join is waiting for a host.</p>
          )}
          {canJoin && myStatus !== "requested" && !tournament.hasBeenFull && lobby.hasInvite && (
            <button
              type="button"
              className="primary narrow"
              disabled={busy}
              onClick={() => void lobby.join()}
            >
              Join Tournament
            </button>
          )}
          {canJoin && myStatus !== "requested" && !tournament.hasBeenFull && !lobby.hasInvite && (
            <button
              type="button"
              className="primary narrow"
              disabled={busy}
              onClick={() => void lobby.request()}
            >
              Request to Join
            </button>
          )}
        </section>

        <section className="lobbyCard" aria-labelledby="waitlist-heading">
          <h2 id="waitlist-heading">Waitlist</h2>
          {waitlist.length === 0 ? (
            <p className="smallAndGray">Nobody is waiting.</p>
          ) : (
            <ul className="lobbyList">
              {waitlist.map((user) => (
                <li key={user.username}>
                  <span>
                    <PlayerLink user={user} />
                  </span>
                  {organizer && !locked && (
                    <span className="lobbyDecision">
                      <button
                        type="button"
                        className="lobbyAccept"
                        aria-label={`Move ${user.display} to contestants`}
                        title={full ? "The tournament is full" : "Move to contestants"}
                        disabled={busy || full}
                        onClick={() =>
                          void lobby.decide({ username: user.username, action: "accept" })
                        }
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        className="lobbyRemove"
                        aria-label={`Remove ${user.display} from the waitlist`}
                        title="Remove from the waitlist"
                        disabled={busy}
                        onClick={() =>
                          void lobby.decide({ username: user.username, action: "remove" })
                        }
                      >
                        ✗
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {myStatus === "waitlist" && (
            <button
              type="button"
              className="lobbyLeave narrow"
              disabled={busy}
              onClick={() => void lobby.leave()}
            >
              Leave Waitlist
            </button>
          )}
          {canJoin && tournament.hasBeenFull && (
            <button
              type="button"
              className="primary narrow"
              disabled={busy}
              onClick={() => void lobby.joinWaitlist()}
            >
              Join Waitlist
            </button>
          )}
        </section>

        <FullLeaderboardButton
          tournamentId={tournament.tournamentId}
          tournamentName={tournament.tournamentName}
        />

        {organizer && requests.length > 0 && (
          <section className="lobbyCard" aria-labelledby="requests-heading">
            <h2 id="requests-heading">Requests to join</h2>
            <ul className="lobbyList">
              {requests.map((user) => (
                <li key={user.username}>
                  <span>
                    <PlayerLink user={user} />
                  </span>
                  {!locked && (
                    <span className="lobbyDecision">
                      <button
                        type="button"
                        className="lobbyAccept"
                        aria-label={`Accept ${user.display}'s request`}
                        title={full ? "Accept onto the waitlist" : "Accept into contestants"}
                        disabled={busy}
                        onClick={() =>
                          void lobby.decide({ username: user.username, action: "accept" })
                        }
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        className="lobbyRemove"
                        aria-label={`Decline ${user.display}'s request`}
                        title="Decline the request"
                        disabled={busy}
                        onClick={() =>
                          void lobby.decide({ username: user.username, action: "remove" })
                        }
                      >
                        ✗
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <TournamentChat
          tournamentId={tournament.tournamentId}
          onTournamentUpdate={lobby.setTournament}
        />

        <ConfirmDialog
          open={confirmingLeave}
          message={`Leave ${tournament.tournamentName}? Your spot will open up for someone else.`}
          confirmLabel="Leave Tournament"
          onConfirm={() => {
            setConfirmingLeave(false);
            void lobby.leave();
          }}
          onCancel={() => setConfirmingLeave(false)}
        />
      </aside>
    </div>
  );
}
