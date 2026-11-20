import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { type SafeUserInfo, type TournamentCreatePayload } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useInvitePicker from "./useInvitePicker.ts";
import useLoginContext from "./useLoginContext.ts";
import usePlayerSearch from "./usePlayerSearch.ts";
import useTournamentSettings from "./useTournamentSettings.ts";
import { createTournament } from "../services/tournamentService.ts";
import { sendTournamentInvites } from "../util/sendTournamentInvites.ts";

/**
 * Custom hook to manage tournament creation form logic
 * @throws if outside a LoginContext
 * @returns an object containing the settings form (see `useTournamentSettings`),
 * the cohost value and search, who to invite (`picker`, see `useInvitePicker`),
 * and the form handlers
 */
export default function useNewTournamentForm() {
  const auth = useAuth();
  const navigate = useNavigate();
  const { socket } = useLoginContext();
  const settings = useTournamentSettings();
  const coHostSearch = usePlayerSearch();
  const [hasCoHost, setHasCoHost] = useState(false);
  const [coHost, setCoHost] = useState<SafeUserInfo | null>(null);
  // The cohost doesn't need an invite, so a group of just them counts as invited
  const picker = useInvitePicker(coHost ? [coHost.username] : []);

  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { invited, invitedGroups } = picker;

  /**
   * Turns the cohost option on or off. Turning it off forgets the cohost.
   */
  const handleHasCoHost = (value: boolean) => {
    setHasCoHost(value);
    if (!value) {
      setCoHost(null);
      coHostSearch.clear();
    }
  };

  /**
   * Picks a player found by the cohost search as the cohost.
   */
  const chooseCoHost = (user: SafeUserInfo) => {
    if (user.username === auth.username) {
      setErr("You are already the host");
      return;
    }
    setCoHost(user);
    coHostSearch.clear();
    setErr(null);
  };

  /**
   * Checks the form and builds the tournament details.
   * @returns the details, or an error message describing the first problem
   */
  const validate = (): TournamentCreatePayload | string => {
    if (hasCoHost && !coHost) return "Choose a cohost, or select N for cohost";
    const checked = settings.validate(true);
    if (typeof checked === "string") return checked;
    return {
      ...checked,
      ...(coHost ? { coHost: coHost.username } : {}),
      invited: invited.map(({ username }) => username),
    };
  };

  /**
   * Handles submission of the form: creates the tournament and sends the
   * invite links. Goes to the new tournament's lobby if every invite was
   * sent, and otherwise stays to say which invites couldn't be sent.
   */
  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = validate();
    if (typeof payload === "string") {
      setErr(payload);
      return;
    }
    try {
      const tournament = await createTournament(auth, payload);
      const { skippedPlayers, skippedGroups } = await sendTournamentInvites(
        auth,
        socket,
        tournament,
        invited,
        invitedGroups,
      );
      setErr(null);

      if (skippedPlayers.length === 0 && skippedGroups.length === 0) {
        void navigate(`/tournament/${tournament.tournamentId}`);
        return;
      }
      const sent =
        invited.length + invitedGroups.length - skippedPlayers.length - skippedGroups.length;
      setNotice(
        `Tournament created for ${new Date(tournament.date).toLocaleString()}.` +
          (sent > 0 ? " Invites were sent in your chats." : "") +
          (skippedPlayers.length > 0
            ? ` Couldn't message ${skippedPlayers.join(", ")}, since you aren't friends. Send them an invite link from a group chat instead.`
            : "") +
          (skippedGroups.length > 0
            ? ` Couldn't send an invite to ${skippedGroups.join(", ")}.`
            : ""),
      );
    } catch (error) {
      setErr(`${error}`);
      setNotice(null);
    }
  };

  return {
    settings,
    coHostSearch,
    picker,
    hasCoHost,
    handleHasCoHost,
    coHost,
    setCoHost,
    chooseCoHost,
    err,
    notice,
    handleSubmit,
  };
}
