import { useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import useAuth from "../hooks/useAuth.ts";
import {
  getInviteTournamentId,
  getTournamentById,
  joinWithTournamentInvite,
} from "../services/tournamentService.ts";
import { hasStarted, isOrganizer } from "../util/tournamentLinks.ts";

/** Where the invite link sends the user, and what the lobby tells them */
interface Destination {
  to: string;
  joined?: string;
}

/**
 * Opens a tournament invite link: using the link adds the player to the
 * tournament (as a contestant, or on the waitlist if it is full) and opens
 * its lobby. If the player is already in the tournament or hosting it, the
 * link just opens the lobby (or the live lobby, once it has started);
 * otherwise it shows why the link doesn't work.
 */
export default function TournamentInvite() {
  const { inviteId } = useParams<{ inviteId: string }>();
  const auth = useAuth();
  const [destination, setDestination] = useState<Destination | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Opening the link joins once, even when React runs the effect twice
  const joining = useRef<string | null>(null);

  useEffect(() => {
    if (!inviteId || joining.current === inviteId) return;
    joining.current = inviteId;
    joinWithTournamentInvite(auth, inviteId)
      .then((tournament) => {
        const me = tournament.participants.find(({ user }) => user.username === auth.username);
        setDestination({
          to: `/tournament/${tournament.tournamentId}`,
          joined:
            me?.status === "waitlist"
              ? "The tournament is full, so you're on the waitlist."
              : "You're in! See you at the tournament.",
        });
      })
      .catch(async (e: unknown) => {
        // The link may still lead somewhere: a tournament that has started, or
        // one the user is already in or hosting
        try {
          const tournamentId = await getInviteTournamentId(inviteId);
          const tournament = await getTournamentById(tournamentId);
          if (hasStarted(tournament)) {
            setDestination({ to: `/tournament/${tournamentId}/live` });
            return;
          }
          const status = tournament.participants.find(
            ({ user }) => user.username === auth.username,
          )?.status;
          if (
            isOrganizer(tournament, auth.username) ||
            status === "accepted" ||
            status === "waitlist"
          ) {
            setDestination({ to: `/tournament/${tournamentId}` });
            return;
          }
        } catch {
          // Show why the link doesn't work, below
        }
        setError(e instanceof Error ? e.message : "Something went wrong");
      });
  }, [auth, inviteId]);

  if (destination) {
    return (
      <Navigate
        to={destination.to}
        replace
        state={destination.joined ? { joined: destination.joined } : undefined}
      />
    );
  }
  if (error) {
    return (
      <div className="content">
        <h2>Tournament invite</h2>
        <p className="chatError">{error}</p>
      </div>
    );
  }
  return <div className="content">Joining tournament…</div>;
}
