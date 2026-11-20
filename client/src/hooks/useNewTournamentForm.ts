import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  type ConversationSummary,
  type SafeUserInfo,
  type TournamentCreatePayload,
  type TournamentInfo,
} from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useLoginContext from "./useLoginContext.ts";
import usePlayerSearch from "./usePlayerSearch.ts";
import useTournamentSettings from "./useTournamentSettings.ts";
import { getConversations, getDirectChat, getFriendInfo } from "../services/friendService.ts";
import { createTournament, createTournamentInvite } from "../services/tournamentService.ts";
import { inviteLink } from "../util/inviteLinks.ts";

/**
 * Custom hook to manage tournament creation form logic
 * @throws if outside a LoginContext
 * @returns an object containing the settings form (see `useTournamentSettings`),
 * the cohost and invite values and searches, and the form handlers
 */
export default function useNewTournamentForm() {
  const auth = useAuth();
  const navigate = useNavigate();
  const { socket } = useLoginContext();
  const settings = useTournamentSettings();
  const coHostSearch = usePlayerSearch();
  const inviteSearch = usePlayerSearch();

  const [hasCoHost, setHasCoHost] = useState(false);
  const [coHost, setCoHost] = useState<SafeUserInfo | null>(null);
  const [invited, setInvited] = useState<SafeUserInfo[]>([]);
  const [friends, setFriends] = useState<SafeUserInfo[] | null>(null);
  const [showFriends, setShowFriends] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [groups, setGroups] = useState<ConversationSummary[] | null>(null);
  const [showGroups, setShowGroups] = useState(false);
  const [invitedGroups, setInvitedGroups] = useState<ConversationSummary[]>([]);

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
   * Shows or hides the user's group chats, loading them the first time.
   */
  const toggleGroups = async () => {
    setShowGroups(!showGroups);
    if (groups !== null) return;
    try {
      setGroups((await getConversations(auth)).filter(({ kind }) => kind === "group"));
    } catch (error) {
      setErr(`${error}`);
    }
  };

  /**
   * Adds a group chat to the groups that get an invite link, ignoring duplicates.
   */
  const inviteGroup = (group: ConversationSummary) => {
    if (!invitedGroups.some(({ chatId }) => chatId === group.chatId)) {
      setInvitedGroups([...invitedGroups, group]);
    }
  };

  /**
   * Removes a group chat from the groups that get an invite link.
   */
  const uninviteGroup = (chatId: string) => {
    setInvitedGroups(invitedGroups.filter((group) => group.chatId !== chatId));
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
   * Sends each invited player an invite link in a direct chat, and each invited group
   * an invite link in the group chat. Players you can't message are skipped.
   * @param tournament - The tournament that was just created
   * @returns the names of the players and groups that couldn't be sent an invite
   */
  const sendInviteMessages = async (
    tournament: TournamentInfo,
  ): Promise<{ skippedPlayers: string[]; skippedGroups: string[] }> => {
    const skippedPlayers: string[] = [];
    const skippedGroups: string[] = [];
    const name = tournament.description || "my tournament";

    for (const user of invited) {
      try {
        const { chatId } = await getDirectChat(auth, user.username);
        const invite = await createTournamentInvite(auth, tournament.tournamentId, {
          kind: "user",
          username: user.username,
        });
        socket.emit("chatSendMessage", {
          auth,
          payload: {
            chatId,
            text: `🏆 You're invited to ${name}! ${inviteLink(window.location.origin, invite.inviteId)}`,
          },
        });
      } catch {
        skippedPlayers.push(user.display);
      }
    }

    for (const group of invitedGroups) {
      try {
        const invite = await createTournamentInvite(auth, tournament.tournamentId, {
          kind: "group",
          chatId: group.chatId,
        });
        socket.emit("chatSendMessage", {
          auth,
          payload: {
            chatId: group.chatId,
            text: `🏆 Everyone's invited to ${name}! ${inviteLink(window.location.origin, invite.inviteId)}`,
          },
        });
      } catch {
        skippedGroups.push(group.title);
      }
    }

    return { skippedPlayers, skippedGroups };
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
      const { skippedPlayers, skippedGroups } = await sendInviteMessages(tournament);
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
    groups,
    showGroups,
    toggleGroups,
    invitedGroups,
    inviteGroup,
    uninviteGroup,
    err,
    notice,
    handleSubmit,
  };
}
