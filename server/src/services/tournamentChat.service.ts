import { type TournamentChatInfo } from "@gamenite/shared";
import { withLock } from "../lock.ts";
import { type RecordId, type TournamentChatRecord, type TournamentRecord } from "../models.ts";
import { ChatRepo, TournamentChatRepo, TournamentRepo } from "../repository.ts";
import { type UserWithId } from "../types.ts";

/*
 * A tournament's live lobby chat: a chat anyone can read and write in,
 * except the tournament's banned players. Its banned words are hidden in
 * every message, and each one a user says counts against them; once a user
 * has said as many as the tournament's banned word limit, they can no longer
 * send messages.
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

/**
 * Whether a number of strikes reaches a tournament's banned word limit
 */
function reachesLimit(tournament: TournamentRecord, strikes: number): boolean {
  return tournament.bannedWordLimit !== undefined && strikes >= tournament.bannedWordLimit;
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

/**
 * How one user sees a tournament's chat
 */
function chatInfo(
  tournamentId: string,
  tournament: TournamentRecord,
  chat: TournamentChatRecord,
  userId: RecordId,
): TournamentChatInfo {
  const strikes = chat.strikes[userId] ?? 0;
  return {
    tournamentId,
    chatId: chat.chatId,
    strikes,
    ...(tournament.bannedWordLimit !== undefined && {
      bannedWordLimit: tournament.bannedWordLimit,
    }),
    chatBanned: reachesLimit(tournament, strikes),
  };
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
  const chat = await withLock(`tournamentChat:${tournamentId}`, async () => {
    const stored = await TournamentChatRepo.find(tournamentId);
    if (stored) return stored;
    const chatId = await ChatRepo.add({ createdAt: now.toISOString(), messages: [], tournamentId });
    const created: TournamentChatRecord = { chatId, strikes: {} };
    await TournamentChatRepo.set(tournamentId, created);
    return created;
  });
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
 * send any more.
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
    if (reachesLimit(tournament, strikes)) {
      return {
        text: null,
        info: chatInfo(tournamentId, tournament, chat, user.userId),
        changed: false,
      };
    }
    const censored = censorBannedWords(text, tournament.bannedWords);
    if (censored.count === 0) {
      return {
        text,
        info: chatInfo(tournamentId, tournament, chat, user.userId),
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
      info: chatInfo(tournamentId, tournament, updated, user.userId),
      changed: true,
    };
  });
}
