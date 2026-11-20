import { useState } from "react";
import type { SafeUserInfo, TournamentInfo, TournamentInviteAudience } from "@gamenite/shared";
import useAuth from "../hooks/useAuth.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import { createTournamentInvite, tournamentList } from "../services/tournamentService.ts";
import { inviteLink } from "../util/inviteLinks.ts";
import {
  ALL_MEMBERS_INVITED,
  allMembersInvited,
  tournamentInvitees,
} from "../util/groupInvites.ts";

/**
 * A button that invites the people in a chat to one of the player's
 * upcoming tournaments, by posting an invite link in the chat. For a group
 * chat, give its `members` (everyone but the user): if they are all already
 * invited to the chosen tournament, Send invite is greyed out and clicking it
 * explains why instead of sending.
 */
export default function InviteToTournament({
  chatId,
  audience,
  members,
}: {
  chatId: string;
  audience: TournamentInviteAudience;
  members?: SafeUserInfo[];
}) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const [open, setOpen] = useState(false);
  const [tournaments, setTournaments] = useState<TournamentInfo[] | null>(null);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [showCovered, setShowCovered] = useState(false);

  const chosen = tournaments?.find(({ tournamentId }) => tournamentId === selected);
  const covered =
    audience.kind === "group" &&
    members !== undefined &&
    chosen !== undefined &&
    allMembersInvited({ members }, tournamentInvitees(chosen));

  /** tournament picker */
  const handleOpen = async () => {
    setOpen(!open);
    setMessage(null);
    if (tournaments !== null) return;
    try {
      const now = Date.now();
      const all = await tournamentList();
      setTournaments(
        all.filter(
          ({ host, coHost, date }) =>
            (host.username === auth.username || coHost?.username === auth.username) &&
            new Date(date).getTime() > now,
        ),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't load your tournaments");
    }
  };

  const handleSend = async () => {
    if (covered) {
      setShowCovered(true);
      return;
    }
    try {
      const invite = await createTournamentInvite(auth, selected, audience);
      const tournament = tournaments?.find(({ tournamentId }) => tournamentId === selected);
      const name = tournament?.description || "my tournament";
      socket.emit("chatSendMessage", {
        auth,
        payload: {
          chatId,
          text: `🏆 Join ${name}! ${inviteLink(window.location.origin, invite.inviteId)}`,
        },
      });
      setOpen(false);
      setSelected("");
      setMessage("Invite sent");
      // The invitees are now listed in the tournament, so load it fresh next time
      setTournaments(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't send the invite");
    }
  };

  return (
    <div className="inviteToTournament">
      <button className="chatHeaderButton" onClick={() => void handleOpen()}>
        🏆 Invite
      </button>
      {message && <span className="smallAndGray">{message}</span>}
      {open && (
        <div className="invitePicker">
          {tournaments === null ? (
            <p className="smallAndGray">Loading your tournaments…</p>
          ) : tournaments.length === 0 ? (
            <p className="smallAndGray">You aren't hosting any upcoming tournaments.</p>
          ) : (
            <>
              <select
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setShowCovered(false);
                }}
                aria-label="Tournament to invite to"
              >
                <option value="">Choose a tournament…</option>
                {tournaments.map(({ tournamentId, description, date }) => (
                  <option key={tournamentId} value={tournamentId}>
                    {description || "Untitled tournament"} · {new Date(date).toLocaleDateString()}
                  </option>
                ))}
              </select>
              <button
                className="chatHeaderButton primary"
                disabled={selected === ""}
                aria-disabled={covered || undefined}
                onClick={() => void handleSend()}
              >
                Send invite
              </button>
              {covered && showCovered && (
                <p className="smallAndGray" role="status">
                  {ALL_MEMBERS_INVITED}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
