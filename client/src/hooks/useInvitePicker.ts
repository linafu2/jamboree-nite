import { useState } from "react";
import type { ConversationSummary, SafeUserInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import usePlayerSearch from "./usePlayerSearch.ts";
import { getConversations, getFriendInfo } from "../services/friendService.ts";
import { allMembersInvited } from "../util/groupInvites.ts";

/**
 * Custom hook for choosing who to invite to a tournament: players found by
 * username or picked from the user's friends, and the user's group chats.
 * Used by the host-a-tournament form and the tournament lobby.
 * @throws if outside a LoginContext
 * @returns an object containing:
 * - `search`: the username search box (see `usePlayerSearch`)
 * - `invited`, `invite`, `uninvite`, `isInvited`, `inviteByUsername`: the chosen players
 * - `friends`, `showFriends`, `toggleFriends`: the user's friends, loaded when first shown
 * - `groups`, `showGroups`, `toggleGroups`: the user's group chats, loaded when first shown
 * - `invitedGroups`, `inviteGroup`, `uninviteGroup`: the chosen group chats
 * - `isGroupCovered`: whether every member of a group is already invited, so
 *   inviting it would reach nobody new
 * - `blockedGroup`: the chat id of a group the user just tried to invite even
 *   though it was covered, to explain why nothing happened
 * - `err`: an error message, such as for trying to invite yourself
 * - `clear`: forgets everyone chosen
 * @param alreadyInvited - usernames who are already invited or hosting, such
 *   as a tournament's participants, hosts, or the chosen cohost
 */
export default function useInvitePicker(alreadyInvited: string[] = []) {
  const auth = useAuth();
  const search = usePlayerSearch();
  const [invited, setInvited] = useState<SafeUserInfo[]>([]);
  const [friends, setFriends] = useState<SafeUserInfo[] | null>(null);
  const [showFriends, setShowFriends] = useState(false);
  const [groups, setGroups] = useState<ConversationSummary[] | null>(null);
  const [showGroups, setShowGroups] = useState(false);
  const [invitedGroups, setInvitedGroups] = useState<ConversationSummary[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [blockedGroup, setBlockedGroup] = useState<string | null>(null);

  /**
   * Adds a player to the invited players, ignoring the user and duplicates.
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

  const isInvited = (user: SafeUserInfo) =>
    invited.some(({ username }) => username === user.username);

  /**
   * Invites the player whose username is in the search box, if there is one.
   */
  const inviteByUsername = async () => {
    const [user] = await search.search();
    if (user) {
      invite(user);
      search.clear();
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
   * Whether every member of a group is already covered: invited or hosting
   * already, chosen as a player, or in another chosen group (for example, a
   * different group chat with the same members).
   */
  const isGroupCovered = (group: ConversationSummary) =>
    allMembersInvited(group, [
      ...alreadyInvited,
      ...invited.map(({ username }) => username),
      ...invitedGroups
        .filter(({ chatId }) => chatId !== group.chatId)
        .flatMap(({ members }) => members.map(({ username }) => username)),
    ]);

  /**
   * Adds a group chat to the groups that get an invite link, ignoring
   * duplicates. A group whose members are all covered isn't added; it is
   * remembered as `blockedGroup` so the reason can be shown.
   */
  const inviteGroup = (group: ConversationSummary) => {
    if (isGroupCovered(group)) {
      setBlockedGroup(group.chatId);
      return;
    }
    setBlockedGroup(null);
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

  /** Forgets every chosen player and group, and any error */
  const clear = () => {
    setInvited([]);
    setInvitedGroups([]);
    search.clear();
    setErr(null);
    setBlockedGroup(null);
  };

  return {
    search,
    invited,
    invite,
    uninvite,
    isInvited,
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
    isGroupCovered,
    blockedGroup,
    err,
    clear,
  };
}

export type InvitePicker = ReturnType<typeof useInvitePicker>;
