import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { type SafeUserInfo, type TournamentCreatePayload } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import usePlayerSearch from "./usePlayerSearch.ts";
import useTournamentSettings from "./useTournamentSettings.ts";
import { getFriendInfo } from "../services/friendService.ts";
import { createTournament } from "../services/tournamentService.ts";

/**
 * Custom hook to manage tournament creation form logic
 * @throws if outside a LoginContext
 * @returns an object containing the settings form (see `useTournamentSettings`),
 * the cohost and invite values and searches, and the form handlers
 */
export default function useNewTournamentForm() {
  const auth = useAuth();
  const navigate = useNavigate();
  const settings = useTournamentSettings();
  const coHostSearch = usePlayerSearch();
  const inviteSearch = usePlayerSearch();

  const [hasCoHost, setHasCoHost] = useState(false);
  const [coHost, setCoHost] = useState<SafeUserInfo | null>(null);
  const [invited, setInvited] = useState<SafeUserInfo[]>([]);
  const [friends, setFriends] = useState<SafeUserInfo[] | null>(null);
  const [showFriends, setShowFriends] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
   * Adds a player to the invited players, ignoring the host and duplicates.
   */
  const invite = (user: SafeUserInfo) => {
    if (user.username === auth.username) {
      setErr("You don't need to invite yourself");
      return;
    }
    if (!invited.some(({ username }) => username === user.username)) {
      setInvited([...invited, user]);
    }
    setErr(null);
  };

  const uninvite = (username: string) => {
    setInvited(invited.filter((user) => user.username !== username));
  };

  /**
   * Invites the player whose username is in the invite box, if there is one.
   */
  const inviteByUsername = async () => {
    const [user] = await inviteSearch.search();
    if (user) {
      invite(user);
      inviteSearch.clear();
    }
  };

  /**
   * Shows or hides the user's friends, loading them the first time.
   */
  const toggleFriends = async () => {
    setShowFriends(!showFriends);
    if (friends !== null) return;
    try {
      setFriends((await getFriendInfo(auth)).friends);
    } catch (error) {
      setErr(`${error}`);
    }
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
   * Handles submission of the form, going to the new tournament's lobby if
   * it is created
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
      setErr(null);
      void navigate(`/tournament/${tournament.tournamentId}`);
    } catch (error) {
      setErr(`${error}`);
    }
  };

  return {
    settings,
    coHostSearch,
    inviteSearch,
    hasCoHost,
    handleHasCoHost,
    coHost,
    setCoHost,
    chooseCoHost,
    invited,
    invite,
    uninvite,
    inviteByUsername,
    friends,
    showFriends,
    toggleFriends,
    err,
    handleSubmit,
  };
}
