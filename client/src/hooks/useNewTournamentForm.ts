import { type SubmitEvent, useState } from "react";
import {
  MAX_BANNED_WORD_LIMIT,
  MAX_TOURNAMENT_ROUNDS,
  MIN_BANNED_WORD_LIMIT,
  MIN_TOURNAMENT_ROUNDS,
  MAX_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_CAPACITY,
  type SafeUserInfo,
  type TournamentCreatePayload,
  type TournamentInfo,
  type ConversationSummary,
} from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import usePlayerSearch from "./usePlayerSearch.ts";
import { getConversations, getDirectChat, getFriendInfo } from "../services/friendService.ts";
import { createTournament, createTournamentInvite } from "../services/tournamentService.ts";
import { TIME_ZONES } from "../util/consts.ts";
import useLoginContext from "./useLoginContext.ts";
import { inviteLink } from "../util/inviteLinks.ts";

/**
 * Formats a date as the value of a `datetime-local` input.
 */
function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * The earliest time a tournament can be scheduled: the start of tomorrow.
 */
export function earliestTournamentTime(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return toDateTimeLocal(tomorrow);
}

/**
 * Converts a wall-clock time in a time zone to the moment it refers to.
 * @param local - a `datetime-local` value such as "2026-11-02T18:30"
 * @param timeZone - an IANA time zone name such as "America/New_York"
 */
function zonedTimeToDate(local: string, timeZone: string): Date {
  const asUtc = new Date(`${local}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(asUtc);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const shown = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
  );
  // `shown - asUtc` is the zone's offset from UTC at that moment
  return new Date(2 * asUtc.getTime() - shown);
}

/**
 * Parses a whole number from a form field.
 * @returns the number, or null if the field is empty or not a whole number in range
 */
function parseWholeNumber(value: string, min: number, max: number): number | null {
  const n = Number(value);
  if (value.trim() === "" || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

const BROWSER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Custom hook to manage tournament creation form logic
 * @throws if outside a LoginContext
 * @returns an object containing the form values, their setters, the cohost
 * and invite searches, and the form handlers
 */
export default function useNewTournamentForm() {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const coHostSearch = usePlayerSearch();
  const inviteSearch = usePlayerSearch();

  const [hasCoHost, setHasCoHost] = useState(false);
  const [coHost, setCoHost] = useState<SafeUserInfo | null>(null);
  const [bannedWordInput, setBannedWordInput] = useState("");
  const [bannedWords, setBannedWords] = useState<string[]>([]);
  const [bannedWordLimit, setBannedWordLimit] = useState("");
  const [kickOut, setKickOut] = useState(false);
  const [roundCount, setRoundCount] = useState("");
  const [capacity, setCapacity] = useState("");
  const [date, setDate] = useState("");
  const [timeZone, setTimeZone] = useState(
    TIME_ZONES.some(({ value }) => value === BROWSER_TIME_ZONE) ? BROWSER_TIME_ZONE : "",
  );
  const [roundRobin, setRoundRobin] = useState(false);
  const [bracket, setBracket] = useState(false);
  const [invited, setInvited] = useState<SafeUserInfo[]>([]);
  const [friends, setFriends] = useState<SafeUserInfo[] | null>(null);
  const [showFriends, setShowFriends] = useState(false);
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState("");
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
   * Adds the word in the banned word box to the list, ignoring duplicates.
   */
  const addBannedWord = () => {
    const word = bannedWordInput.trim();
    if (word === "") return;
    if (!bannedWords.some((w) => w.toLowerCase() === word.toLowerCase())) {
      setBannedWords([...bannedWords, word]);
    }
    setBannedWordInput("");
  };

  const removeBannedWord = (word: string) => {
    setBannedWords(bannedWords.filter((w) => w !== word));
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

    let limit: number | undefined;
    if (bannedWordLimit.trim() !== "" || kickOut) {
      const parsed = parseWholeNumber(
        bannedWordLimit,
        MIN_BANNED_WORD_LIMIT,
        MAX_BANNED_WORD_LIMIT,
      );
      if (parsed === null) {
        return `Banned word limit must be a whole number from ${MIN_BANNED_WORD_LIMIT} to ${MAX_BANNED_WORD_LIMIT}`;
      }
      limit = parsed;
    }

    const rounds = parseWholeNumber(roundCount, MIN_TOURNAMENT_ROUNDS, MAX_TOURNAMENT_ROUNDS);
    if (rounds === null) {
      return `Number of rounds must be a whole number from ${MIN_TOURNAMENT_ROUNDS} to ${MAX_TOURNAMENT_ROUNDS}`;
    }

    const maxPlayers = parseWholeNumber(capacity, MIN_TOURNAMENT_CAPACITY, MAX_TOURNAMENT_CAPACITY);
    if (maxPlayers === null) {
      return `Capacity must be a whole number from ${MIN_TOURNAMENT_CAPACITY} to ${MAX_TOURNAMENT_CAPACITY}`;
    }

    if (date === "") return "Select a time for the tournament";
    if (date < earliestTournamentTime()) return "The tournament must be after today";
    if (timeZone === "") return "Select a time zone";

    return {
      description: description.trim(),
      rules: rules.trim(),
      ...(coHost ? { coHost: coHost.username } : {}),
      invited: invited.map(({ username }) => username),
      roundRobin,
      bracket,
      bannedWords,
      ...(limit !== undefined ? { bannedWordLimit: limit } : {}),
      kickOut,
      roundCount: rounds,
      capacity: maxPlayers,
      date: zonedTimeToDate(date, timeZone).toISOString(),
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
   * Handles submission of the form
   */
  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = validate();
    if (typeof payload === "string") {
      setErr(payload);
      setNotice(null);
      return;
    }
    try {
      const tournament = await createTournament(auth, payload);
      const { skippedPlayers, skippedGroups } = await sendInviteMessages(tournament);
      const sent =
        invited.length + invitedGroups.length - skippedPlayers.length - skippedGroups.length;

      setErr(null);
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
    coHostSearch,
    inviteSearch,
    hasCoHost,
    handleHasCoHost,
    coHost,
    setCoHost,
    chooseCoHost,
    bannedWordInput,
    setBannedWordInput,
    bannedWords,
    addBannedWord,
    removeBannedWord,
    bannedWordLimit,
    setBannedWordLimit,
    kickOut,
    setKickOut,
    roundCount,
    setRoundCount,
    capacity,
    setCapacity,
    date,
    setDate,
    timeZone,
    setTimeZone,
    roundRobin,
    setRoundRobin,
    bracket,
    setBracket,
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
    description,
    setDescription,
    rules,
    setRules,
    err,
    notice,
    handleSubmit,
  };
}
