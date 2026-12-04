import { type TournamentChatInfo } from "@gamenite/shared";
import { withLock } from "../lock.ts";
import { type RecordId, type TournamentChatRecord, type TournamentRecord } from "../models.ts";
import { ChatRepo, TournamentChatRepo, TournamentRepo } from "../repository.ts";
import { type UserWithId } from "../types.ts";
import { getUserByUsername } from "./auth.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";

/*
 * A tournament's chat, shown in both its waiting room and its live lobby: a
 * chat anyone can read and write in, except the tournament's banned players.
 * Its banned words are hidden in every message, and each one a user says
 * counts against them; once a user has said as many as the tournament's
 * banned word limit, they can no longer send messages. The host and cohost
 * are counted too, but are never banned from the chat. The host and cohost
 * can also mute anyone else, who then can't send messages until unmuted.
 */

/** Characters that make up words, for matching banned words as whole words */
const WORD_CHARACTER = "[\\p{L}\\p{N}_]";

/**
 * A pattern that finds a tournament's banned words as whole words, ignoring
 * case, or null if it has none
 */
function bannedWordPattern(bannedWords: string[]): RegExp | null {
  const words = bannedWords.map((word) => word.trim()).filter((word) => word.length > 0);
  if (words.length === 0) return null;
  // Longer words first, so a banned phrase wins over a banned word inside it
  const alternatives = [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return new RegExp(`(?<!${WORD_CHARACTER})(?:${alternatives})(?!${WORD_CHARACTER})`, "giu");
}

/**
 * Hides the banned words in a message.
 *
 * @param text - The message
 * @param bannedWords - The tournament's banned words
 * @returns the message with each banned word replaced by asterisks, and how
 *   many banned words it had
 */
export function censorBannedWords(
  text: string,
  bannedWords: string[],
): { text: string; count: number } {
  const pattern = bannedWordPattern(bannedWords);
  if (!pattern) return { text, count: 0 };
  let count = 0;
  const censored = text.replace(pattern, (word) => {
    count += 1;
    return "*".repeat([...word].length);
  });
  return { text: censored, count };
}

/** Whether a user is a tournament's host or cohost */
function isOrganizer(tournament: TournamentRecord, userId: RecordId): boolean {
  return tournament.host === userId || tournament.coHost === userId;
}

/**
 * Whether a user's strikes ban them from a tournament's chat: they reach the
 * banned word limit, and they aren't its host or cohost
 */
function isChatBanned(tournament: TournamentRecord, userId: RecordId, strikes: number): boolean {
  return (
    !isOrganizer(tournament, userId) &&
    tournament.bannedWordLimit !== undefined &&
    strikes >= tournament.bannedWordLimit
  );
}

/**
 * Loads a tournament, or says it doesn't exist
 */
async function load(tournamentId: string): Promise<TournamentRecord> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  return tournament;
}

/**
 * Checks that a user isn't banned from a tournament, so may use its chat
 *
 * @throws if they are banned
 */
function enforceNotBanned(tournament: TournamentRecord, user: UserWithId) {
  const banned = tournament.participants.some(
    ({ userId, status }) => userId === user.userId && status === "banned",
  );
  if (banned) throw new Error("You are banned from this tournament");
}

/** Whether a user is muted in a tournament's chat */
function isMuted(chat: TournamentChatRecord, userId: RecordId): boolean {
  return chat.muted?.includes(userId) ?? false;
}

/**
 * How one user sees a tournament's chat. The host and cohost also see who is
 * muted.
 */
async function chatInfo(
  tournamentId: string,
  tournament: TournamentRecord,
  chat: TournamentChatRecord,
  userId: RecordId,
): Promise<TournamentChatInfo> {
  const strikes = chat.strikes[userId] ?? 0;
  const organizer = isOrganizer(tournament, userId);
  return {
    tournamentId,
    chatId: chat.chatId,
    strikes,
    ...(tournament.bannedWordLimit !== undefined && {
      bannedWordLimit: tournament.bannedWordLimit,
    }),
    chatBanned: isChatBanned(tournament, userId, strikes),
    exempt: organizer,
    muted: isMuted(chat, userId),
    ...(organizer && {
      mutedUsers: await Promise.all((chat.muted ?? []).map((id) => populateSafeUserInfo(id))),
    }),
  };
}

/**
 * A tournament's chat, made if it doesn't have one yet
 */
async function ensureChat(tournamentId: string, now: Date): Promise<TournamentChatRecord> {
  return withLock(`tournamentChat:${tournamentId}`, async () => {
    const stored = await TournamentChatRepo.find(tournamentId);
    if (stored) return stored;
    const chatId = await ChatRepo.add({ createdAt: now.toISOString(), messages: [], tournamentId });
    const created: TournamentChatRecord = { chatId, strikes: {} };
    await TournamentChatRepo.set(tournamentId, created);
    return created;
  });
}

/**
 * A tournament's live lobby chat, made the first time anyone asks for it.
 *
 * @param user - The user asking
 * @param tournamentId - Ostensible tournament id
 * @param now - The current time, for a new chat
 * @returns the chat, as the user sees it
 * @throws if there is no such tournament, or the user is banned from it
 */
export async function getTournamentChat(
  user: UserWithId,
  tournamentId: string,
  now: Date,
): Promise<TournamentChatInfo> {
  const tournament = await load(tournamentId);
  enforceNotBanned(tournament, user);
  const chat = await ensureChat(tournamentId, now);
  return chatInfo(tournamentId, tournament, chat, user.userId);
}

/**
 * Checks that a user may use a tournament's chat: read it, or join it
 *
 * @param tournamentId - The tournament the chat belongs to
 * @param user - The user
 * @throws if there is no such tournament, or the user is banned from it
 */
export async function enforceTournamentChatAccess(
  tournamentId: string,
  user: UserWithId,
): Promise<void> {
  enforceNotBanned(await load(tournamentId), user);
}

/**
 * Applies a tournament's banned word rules to a message a user wants to send
 * in its chat. Each banned word in it counts against the user, and is hidden.
 * The message that reaches the limit is still sent; after it, the user can't
 * send any more, unless they are the host or cohost. A muted user can't send
 * anything.
 *
 * @param tournamentId - The tournament the chat belongs to
 * @param user - The sender
 * @param text - The message
 * @returns the message to send, with its banned words hidden, or null if the
 *   user can no longer send messages; and the user's standing in the chat
 * @throws if there is no such tournament or chat, or the user is banned from
 *   the tournament
 */
export async function screenTournamentMessage(
  tournamentId: string,
  user: UserWithId,
  text: string,
): Promise<{ text: string | null; info: TournamentChatInfo; changed: boolean }> {
  const tournament = await load(tournamentId);
  enforceNotBanned(tournament, user);
  return withLock(`tournamentChat:${tournamentId}`, async () => {
    const chat = await TournamentChatRepo.find(tournamentId);
    if (!chat) throw new Error(`Tournament ${tournamentId} has no chat`);
    const strikes = chat.strikes[user.userId] ?? 0;
    if (isMuted(chat, user.userId) || isChatBanned(tournament, user.userId, strikes)) {
      return {
        text: null,
        info: await chatInfo(tournamentId, tournament, chat, user.userId),
        changed: false,
      };
    }
    const censored = censorBannedWords(text, tournament.bannedWords);
    if (censored.count === 0) {
      return {
        text,
        info: await chatInfo(tournamentId, tournament, chat, user.userId),
        changed: false,
      };
    }
    const updated: TournamentChatRecord = {
      ...chat,
      strikes: { ...chat.strikes, [user.userId]: strikes + censored.count },
    };
    await TournamentChatRepo.set(tournamentId, updated);
    return {
      text: censored.text,
      info: await chatInfo(tournamentId, tournament, updated, user.userId),
      changed: true,
    };
  });
}

/**
 * Mutes or unmutes someone in a tournament's chat, as its host or cohost. A
 * muted user can still read the chat, but can't send messages.
 *
 * @param organizer - The host or cohost
 * @param tournamentId - Ostensible tournament id
 * @param username - Who to mute or unmute
 * @param muted - Whether to mute them
 * @param now - The current time, in case the chat has to be made
 * @returns the organizer's and the user's views of the chat, the user's id,
 *   and whether this changed anything
 * @throws if there is no such tournament or user, the user asking isn't its
 *   host or cohost, or the user to mute is
 */
export async function setTournamentChatMute(
  organizer: UserWithId,
  tournamentId: string,
  username: string,
  muted: boolean,
  now: Date,
): Promise<{
  organizerInfo: TournamentChatInfo;
  userInfo: TournamentChatInfo;
  userId: RecordId;
  changed: boolean;
}> {
  const tournament = await load(tournamentId);
  if (!isOrganizer(tournament, organizer.userId)) {
    throw new Error("Only the host or cohost can do this");
  }
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`There is no user named ${username}`);
  if (isOrganizer(tournament, user.userId)) {
    throw new Error("The host and cohost can't be muted");
  }
  await ensureChat(tournamentId, now);
  const { chat, changed } = await withLock(`tournamentChat:${tournamentId}`, async () => {
    const stored = (await TournamentChatRepo.find(tournamentId))!;
    if (isMuted(stored, user.userId) === muted) return { chat: stored, changed: false };
    const others = (stored.muted ?? []).filter((id) => id !== user.userId);
    const updated: TournamentChatRecord = {
      ...stored,
      muted: muted ? [...others, user.userId] : others,
    };
    await TournamentChatRepo.set(tournamentId, updated);
    return { chat: updated, changed: true };
  });
  return {
    organizerInfo: await chatInfo(tournamentId, tournament, chat, organizer.userId),
    userInfo: await chatInfo(tournamentId, tournament, chat, user.userId),
    userId: user.userId,
    changed,
  };
}
