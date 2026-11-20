import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import type { TournamentInfo } from "@gamenite/shared";
import useAuth from "../hooks/useAuth.ts";
import {
  checkTournamentInvite,
  getInviteTournamentId,
  getTournamentById,
  joinWithTournamentInvite,
} from "../services/tournamentService.ts";
import { hasStarted } from "../util/tournamentLinks.ts";

/**
 * Opens a tournament invite link: shows the tournament, or why the link
 * doesn't work, and lets the player join. Once the tournament has started,
 * the link goes to its live lobby instead.
 */
export default function TournamentInvite() {
  const { inviteId } = useParams<{ inviteId: string }>();
  const auth = useAuth();
  const [tournament, setTournament] = useState<TournamentInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const [liveLobby, setLiveLobby] = useState<string | null>(null);

  useEffect(() => {
    checkTournamentInvite(auth, inviteId!)
      .then(setTournament)
      .catch(async (e: unknown) => {
        // A link to a tournament that has started opens its live lobby
        try {
          const tournamentId = await getInviteTournamentId(inviteId!);
          if (hasStarted(await getTournamentById(tournamentId))) {
            setLiveLobby(`/tournament/${tournamentId}/live`);
            return;
          }
        } catch {
          // Show why the link doesn't work, below
        }
        setError(e instanceof Error ? e.message : "Something went wrong");
      });
  }, [auth, inviteId]);

  const handleJoin = async () => {
    try {
      const updated = await joinWithTournamentInvite(auth, inviteId!);
      const me = updated.participants.find(({ user }) => user.username === auth.username);
      setTournament(updated);
      setJoined(
        me?.status === "waitlist"
          ? "The tournament is full, so you're on the waitlist."
          : "You're in! See you at the tournament.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  };

  if (liveLobby) return <Navigate to={liveLobby} replace />;
  if (error) {
    return (
      <div className="content">
        <h2>Tournament invite</h2>
        <p className="chatError">{error}</p>
      </div>
    );
  }
  if (!tournament) return <div className="content">Loading invite…</div>;

  const accepted = tournament.participants.filter(({ status }) => status === "accepted").length;

  return (
    <div className="content">
      <div className="inviteSummary">
        <h2>🏆 You're invited</h2>
        <p className="inviteTitle">{tournament.description || "Untitled tournament"}</p>
        <p>
          Hosted by <strong>{tournament.host.display}</strong>
          {tournament.coHost && <> with {tournament.coHost.display}</>}
        </p>
        <p>{new Date(tournament.date).toLocaleString()}</p>
        <p className="smallAndGray">
          {accepted} of {tournament.capacity} spots filled
        </p>
        {tournament.rules && <p className="inviteRules">{tournament.rules}</p>}
        {joined ? (
          <p className="inviteJoined">{joined}</p>
        ) : (
          <button className="primary" onClick={() => void handleJoin()}>
            Join tournament
          </button>
        )}
      </div>
    </div>
  );
}
