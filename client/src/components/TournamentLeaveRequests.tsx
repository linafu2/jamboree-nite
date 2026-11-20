import "../pages/TournamentLobby.css";
import { useState } from "react";
import type { SafeUserInfo, TournamentInfo } from "@gamenite/shared";
import ConfirmDialog from "./ConfirmDialog.tsx";
import useAuth from "../hooks/useAuth.ts";
import {
  cancelLeaveRequest,
  electReplacement,
  expressInterestInSpot,
  type LeaveOutcome,
  replaceWithBot,
  requestToLeaveTournament,
} from "../services/tournamentService.ts";
import { isOrganizer } from "../util/tournamentLinks.ts";

/** An action waiting for the user to confirm it */
interface PendingConfirm {
  message: string;
  label: string;
  run: () => Promise<LeaveOutcome>;
}

/**
 * Leaving a tournament once its lineup has locked: contestants ask to leave
 * (and can cancel), waitlisted players say they're interested in an open
 * spot, and the host or cohost elects a replacement from the waitlist or
 * gives the spot to an AI bot. Used by the lobby (in the last minutes before
 * the start) and the live lobby.
 *
 * @param tournament - The tournament, as last loaded
 * @param onUpdate - Called with the tournament after an action changes it
 */
export default function TournamentLeaveRequests({
  tournament,
  onUpdate,
}: {
  tournament: TournamentInfo;
  onUpdate: (tournament: TournamentInfo) => void;
}) {
  const auth = useAuth();
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { tournamentId, tournamentName, leaveRequests } = tournament;
  const organizer = isOrganizer(tournament, auth.username);
  const myStatus = tournament.participants.find(
    ({ user }) => user.username === auth.username,
  )?.status;
  const myRequest = leaveRequests.find(({ user }) => user.username === auth.username);
  const waitlist: SafeUserInfo[] = tournament.participants
    .filter(({ status }) => status === "waitlist")
    .map(({ user }) => user);

  /** Runs an action, showing the updated tournament or why it failed */
  const run = async (action: () => Promise<LeaveOutcome>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { tournament: updated, replacedByBot } = await action();
      if (replacedByBot) setNotice("An AI bot took your spot, so you've left the tournament.");
      onUpdate(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Asks the user to confirm an action, then runs it */
  const ask = (pending: PendingConfirm) => setConfirm(pending);

  return (
    <>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="smallAndGray" role="status">
          {notice}
        </p>
      )}

      {myStatus === "accepted" &&
        (myRequest ? (
          <div className="lobbyStarted">
            <p className="smallAndGray">
              You asked to leave. A host will choose who takes your spot.
            </p>
            <button
              type="button"
              className="lobbyLeave narrow"
              aria-label="Cancel your request to leave"
              disabled={busy}
              onClick={() =>
                void run(() => cancelLeaveRequest(auth, tournamentId, myRequest.requestId))
              }
            >
              Cancel request
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="lobbyLeave narrow"
            aria-label={`Request to leave ${tournamentName}`}
            disabled={busy}
            onClick={() =>
              ask({
                message:
                  waitlist.length > 0
                    ? `Ask to leave ${tournamentName}? A host will choose someone from the waitlist to take your spot.`
                    : `Ask to leave ${tournamentName}? Nobody is on the waitlist, so an AI bot will take your spot right away.`,
                label: "Request to Leave",
                run: () => requestToLeaveTournament(auth, tournamentId),
              })
            }
          >
            Request to Leave
          </button>
        ))}

      {leaveRequests.length > 0 && (
        <section className="lobbyCard" aria-labelledby="open-spots-heading">
          <h2 id="open-spots-heading">Open spots</h2>
          <ul className="lobbyList leaveRequests">
            {leaveRequests.map((request) => {
              const interested = (user: SafeUserInfo) =>
                request.interested.some(({ username }) => username === user.username);
              const iAmInterested = request.interested.some(
                ({ username }) => username === auth.username,
              );
              return (
                <li key={request.requestId} className="leaveRequest">
                  <div>
                    <strong>{request.user.display}</strong> asked to leave
                    {request.interested.length > 0 && (
                      <div className="smallAndGray">
                        Interested: {request.interested.map(({ display }) => display).join(", ")}
                      </div>
                    )}
                  </div>

                  {myStatus === "waitlist" && (
                    <button
                      type="button"
                      className="primary narrow"
                      aria-label={`I'm interested in ${request.user.display}'s spot`}
                      disabled={busy || iAmInterested}
                      onClick={() =>
                        void run(() => expressInterestInSpot(auth, tournamentId, request.requestId))
                      }
                    >
                      {iAmInterested ? "You're interested ✓" : "I'm interested"}
                    </button>
                  )}

                  {organizer && (
                    <div className="leaveRequestChoices">
                      {waitlist.length === 0 ? (
                        <p className="smallAndGray">Nobody is on the waitlist.</p>
                      ) : (
                        <ul
                          className="lobbyList"
                          aria-label={`Replacements for ${request.user.display}`}
                        >
                          {waitlist.map((user) => (
                            <li key={user.username}>
                              <span>
                                {user.display}{" "}
                                {interested(user) && (
                                  <span className="interestedTag">interested</span>
                                )}
                              </span>
                              <button
                                type="button"
                                className="primary narrow"
                                aria-label={`Elect ${user.display} to replace ${request.user.display}`}
                                disabled={busy}
                                onClick={() =>
                                  ask({
                                    message: `Elect ${user.display} to take ${request.user.display}'s spot? ${request.user.display} will leave the tournament.`,
                                    label: "Elect",
                                    run: () =>
                                      electReplacement(
                                        auth,
                                        tournamentId,
                                        request.requestId,
                                        user.username,
                                      ),
                                  })
                                }
                              >
                                Elect
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <button
                        type="button"
                        className="lobbyLeave narrow"
                        aria-label={`Replace ${request.user.display} with an AI bot`}
                        disabled={busy}
                        onClick={() =>
                          ask({
                            message: `Give ${request.user.display}'s spot to an AI bot? ${request.user.display} will leave the tournament.`,
                            label: "Replace with bot",
                            run: () => replaceWithBot(auth, tournamentId, request.requestId),
                          })
                        }
                      >
                        Replace with bot
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={confirm !== null}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.label ?? "Confirm"}
        onConfirm={() => {
          const pending = confirm;
          setConfirm(null);
          if (pending) void run(pending.run);
        }}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
