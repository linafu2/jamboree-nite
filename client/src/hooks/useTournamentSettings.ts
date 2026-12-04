import { useState } from "react";
import {
  type BoardGameRoundCount,
  MAX_BANNED_WORD_LIMIT,
  MAX_TOURNAMENT_CAPACITY,
  MAX_TOURNAMENT_ROUNDS,
  MIN_BANNED_WORD_LIMIT,
  MIN_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_ROUNDS,
  type TournamentFormat,
  type TournamentInfo,
  type TournamentSettings,
  tournamentFormatOf,
} from "@gamenite/shared";
import {
  dateToZonedTime,
  defaultTimeZone,
  earliestTournamentTime,
  zonedTimeToDate,
} from "../util/tournamentTime.ts";

/** The choices for the number of board game rounds in each game */
export const GAME_ROUND_CHOICES: BoardGameRoundCount[] = [5, 10, 15];
const DEFAULT_GAME_ROUNDS: BoardGameRoundCount = 10;

/**
 * Parses a whole number from a form field.
 * @returns the number, or null if the field is empty or not a whole number in range
 */
function parseWholeNumber(value: string, min: number, max: number): number | null {
  const n = Number(value);
  if (value.trim() === "" || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

/**
 * Custom hook to manage the tournament settings fields shared by the host
 * tournament and edit tournament forms.
 * @param initial - a tournament to start from (when editing); the fields are
 *   empty if this is left out
 * @returns the form values, their setters, and `validate`
 */
export default function useTournamentSettings(initial?: TournamentInfo) {
  const startTimeZone = defaultTimeZone() || "America/New_York";
  const [tournamentName, setTournamentName] = useState(initial?.tournamentName ?? "");
  const [bannedWordInput, setBannedWordInput] = useState("");
  const [bannedWords, setBannedWords] = useState<string[]>(initial?.bannedWords ?? []);
  const [bannedWordLimit, setBannedWordLimit] = useState(
    initial?.bannedWordLimit?.toString() ?? "",
  );
  const [kickOut, setKickOut] = useState(initial?.kickOut ?? false);
  const [roundCount, setRoundCount] = useState(initial?.roundCount?.toString() ?? "");
  const [gameRoundCount, setGameRoundCount] = useState<BoardGameRoundCount>(
    initial?.gameRoundCount ?? DEFAULT_GAME_ROUNDS,
  );
  const [capacity, setCapacity] = useState(initial?.capacity.toString() ?? "");
  const [timeZone, setTimeZone] = useState(initial ? startTimeZone : defaultTimeZone());
  const [date, setDate] = useState(
    initial ? dateToZonedTime(new Date(initial.date), startTimeZone) : "",
  );
  // How the rounds are organized; empty until the host picks one
  const [format, setFormat] = useState<TournamentFormat | "">(
    (initial && tournamentFormatOf(initial)) ?? "",
  );
  const [rotations, setRotations] = useState(initial?.rotations?.toString() ?? "1");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [rules, setRules] = useState(initial?.rules ?? "");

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
   * Checks the settings fields and builds the settings.
   * @param isNew - true for a new tournament, which must be after today; an
   *   edited tournament only has to be in the future
   * @returns the settings, or an error message describing the first problem
   */
  const validate = (isNew: boolean): TournamentSettings | string => {
    if (tournamentName.trim() === "") return "Give the tournament a name";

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

    let rotationCount: number | undefined;
    if (format === "partialRoundRobin") {
      const parsed = parseWholeNumber(rotations, 1, MAX_TOURNAMENT_ROUNDS);
      if (parsed === null) {
        return `Rotations must be a whole number from 1 to ${MAX_TOURNAMENT_ROUNDS}`;
      }
      rotationCount = parsed;
    }

    if (date === "") return "Select a time for the tournament";
    if (timeZone === "") return "Select a time zone";
    const when = zonedTimeToDate(date, timeZone);
    if (isNew && date < earliestTournamentTime()) return "The tournament must be after today";
    if (!isNew && when.getTime() <= Date.now()) return "The tournament must be in the future";

    return {
      tournamentName: tournamentName.trim(),
      description: description.trim(),
      rules: rules.trim(),
      // The format, and the older flags that say the same
      roundRobin:
        format === "roundRobin" || format === "partialRoundRobin" || format === "combination",
      bracket: format === "bracket" || format === "combination",
      ...(format !== "" ? { format } : {}),
      ...(rotationCount !== undefined ? { rotations: rotationCount } : {}),
      bannedWords,
      ...(limit !== undefined ? { bannedWordLimit: limit } : {}),
      kickOut,
      roundCount: rounds,
      gameRoundCount,
      capacity: maxPlayers,
      date: when.toISOString(),
    };
  };

  return {
    tournamentName,
    setTournamentName,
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
    gameRoundCount,
    setGameRoundCount,
    capacity,
    setCapacity,
    date,
    setDate,
    timeZone,
    setTimeZone,
    format,
    setFormat,
    rotations,
    setRotations,
    description,
    setDescription,
    rules,
    setRules,
    validate,
  };
}

export type TournamentSettingsForm = ReturnType<typeof useTournamentSettings>;
