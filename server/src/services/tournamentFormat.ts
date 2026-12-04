/*
 * Scheduling and advancement for a tournament's formats (see
 * `TournamentFormat`): round robin, partial round robin, bracket, and a round
 * robin followed by a bracket ("combination").
 *
 * Everything here is pure and deterministic: no database, no clock, and no
 * `Math.random`. Where a schedule needs shuffling, it takes a seed, and the
 * same seed always gives the same schedule.
 *
 * Contestants are numbered slots, 0 to playerCount - 1. A slot is held by a
 * player or by an AI bot (a "bot slot"); bot slots play their games, but never
 * advance or win. Games have `playersPerGame` seats; a game with fewer
 * contestants than seats has its other seats filled by AI bots that aren't
 * contestants at all ("seat fillers"). Each round, the contestants are split
 * into as few games as fit them, with game sizes as even as possible.
 */
import {
  type Random,
  seededRandom,
  shuffled,
  type TournamentFormat,
  type TournamentGameResult,
  type TournamentPlacement,
  type TournamentScheduledGame,
  type TournamentScheduledRound,
  type TournamentScheduleProgression,
  type TournamentUpcomingRound,
} from "@gamenite/shared";
import { type TournamentScheduleRecord } from "../models.ts";

// Seeded randomness lives in shared code, so the board game can use it too
export { type Random, seededRandom, shuffled };

/** How many contestants advance from each bracket game */
export const ADVANCE_PER_GAME = 2;

/** One round's games: each game is the slots seated in it */
export type RoundGroups = number[][];

/** The numbers 0 to count - 1 */
const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/**
 * How many contestants each game of a round seats: as few games as fit
 * everyone, with sizes as even as possible (they differ by at most one),
 * largest first. For example, 10 contestants in 4-player games play 4 + 3 + 3.
 *
 * @param playerCount - Contestants in the round
 * @param playersPerGame - Seats in each game
 * @returns each game's number of contestants
 */
export function groupSizes(playerCount: number, playersPerGame: number): number[] {
  if (playerCount <= 0) return [];
  const games = Math.ceil(playerCount / playersPerGame);
  const base = Math.floor(playerCount / games);
  const extra = playerCount % games;
  return range(games).map((game) => base + (game < extra ? 1 : 0));
}

/*** PAIRINGS ***/

/** How many times each pair of slots has shared a game, as an n × n table */
function meetingTable(playerCount: number, rounds: RoundGroups[]): Int32Array {
  const met = new Int32Array(playerCount * playerCount);
  for (const round of rounds) addRound(met, playerCount, round);
  return met;
}

/**
 * Counts a round's games in a meeting table.
 *
 * @returns how many pairs met for the first time
 */
function addRound(met: Int32Array, playerCount: number, round: RoundGroups): number {
  let fresh = 0;
  for (const game of round) {
    for (let i = 0; i < game.length; i += 1) {
      for (let j = i + 1; j < game.length; j += 1) {
        const a = game[i];
        const b = game[j];
        if (met[a * playerCount + b] === 0) fresh += 1;
        met[a * playerCount + b] += 1;
        met[b * playerCount + a] += 1;
      }
    }
  }
  return fresh;
}

/**
 * Summarizes who has played whom in a schedule.
 * - `pairs`: how many pairs of contestants there are
 * - `covered`: pairs that shared at least one game
 * - `uncovered`: the pairs that never did
 * - `repeats`: meetings beyond each pair's first
 * - `maxMeetings`: the most games any one pair shared
 */
export interface PairingSummary {
  pairs: number;
  covered: number;
  uncovered: [number, number][];
  repeats: number;
  maxMeetings: number;
}

/**
 * Summarizes who has played whom in a schedule.
 *
 * @param playerCount - How many slots there are
 * @param rounds - Each round's games
 * @returns the summary
 */
export function summarizePairings(playerCount: number, rounds: RoundGroups[]): PairingSummary {
  const met = meetingTable(playerCount, rounds);
  const summary: PairingSummary = {
    pairs: (playerCount * (playerCount - 1)) / 2,
    covered: 0,
    uncovered: [],
    repeats: 0,
    maxMeetings: 0,
  };
  for (let a = 0; a < playerCount; a += 1) {
    for (let b = a + 1; b < playerCount; b += 1) {
      const meetings = met[a * playerCount + b];
      if (meetings === 0) summary.uncovered.push([a, b]);
      else summary.covered += 1;
      summary.repeats += Math.max(0, meetings - 1);
      summary.maxMeetings = Math.max(summary.maxMeetings, meetings);
    }
  }
  return summary;
}

/*** ROUND ROBIN SCHEDULING ***/

/**
 * Builds one round greedily: each game is filled one contestant at a time,
 * picking whoever meets the most new opponents in it, then whoever has met
 * its players least often. A game's first contestant is whoever has the most
 * opponents left to meet.
 */
function greedyRound(
  playerCount: number,
  sizes: number[],
  met: Int32Array,
  random: Random,
): RoundGroups {
  const unmet = range(playerCount).map(
    (a) => range(playerCount).filter((b) => b !== a && met[a * playerCount + b] === 0).length,
  );
  const free = new Set(range(playerCount));
  return sizes.map((size) => {
    const game: number[] = [];
    while (game.length < size) {
      let best = -1;
      let bestScore = -Infinity;
      for (const candidate of free) {
        let fresh = 0;
        let meetings = 0;
        for (const seated of game) {
          const count = met[candidate * playerCount + seated];
          if (count === 0) fresh += 1;
          meetings += count;
        }
        const score = fresh * 1e6 - meetings * 1e3 + unmet[candidate] + random();
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      game.push(best);
      free.delete(best);
    }
    return game;
  });
}

/**
 * Builds rounds greedily until every pair has met, or `maxRounds` is reached.
 */
function greedyRounds(
  playerCount: number,
  playersPerGame: number,
  random: Random,
  maxRounds: number,
  stopWhenCovered: boolean,
): RoundGroups[] {
  const sizes = groupSizes(playerCount, playersPerGame);
  const met = new Int32Array(playerCount * playerCount);
  let uncovered = (playerCount * (playerCount - 1)) / 2;
  const rounds: RoundGroups[] = [];
  while (rounds.length < maxRounds && !(stopWhenCovered && uncovered === 0)) {
    const round = greedyRound(playerCount, sizes, met, random);
    uncovered -= addRound(met, playerCount, round);
    rounds.push(round);
  }
  return rounds;
}

/**
 * Looks for `roundCount` rounds in which every pair meets, by local search:
 * start from random rounds, then keep swapping two contestants between games
 * of one round whenever that doesn't leave more pairs unmet.
 *
 * @returns the rounds, or null if none were found within the search's budget
 */
function searchCovering(
  playerCount: number,
  playersPerGame: number,
  roundCount: number,
  random: Random,
  iterations: number,
): RoundGroups[] | null {
  const n = playerCount;
  const sizes = groupSizes(n, playersPerGame);
  if (sizes.length < 2) return null;
  const rounds: RoundGroups[] = range(roundCount).map(() => {
    const order = shuffled(range(n), random);
    let next = 0;
    return sizes.map((size) => order.slice(next, (next += size)));
  });
  const met = meetingTable(n, rounds);
  let uncovered = summarizePairings(n, rounds).uncovered.length;

  for (let step = 0; step < iterations && uncovered > 0; step += 1) {
    const round = rounds[Math.floor(random() * roundCount)];
    const gameA = Math.floor(random() * round.length);
    let gameB = Math.floor(random() * (round.length - 1));
    if (gameB >= gameA) gameB += 1;
    const seatA = Math.floor(random() * round[gameA].length);
    const seatB = Math.floor(random() * round[gameB].length);
    const a = round[gameA][seatA];
    const b = round[gameB][seatB];

    // How many more pairs would be unmet after swapping a and b
    let change = 0;
    for (const x of round[gameA]) {
      if (x === a) continue;
      if (met[a * n + x] === 1) change += 1;
      if (met[b * n + x] === 0) change -= 1;
    }
    for (const y of round[gameB]) {
      if (y === b) continue;
      if (met[b * n + y] === 1) change += 1;
      if (met[a * n + y] === 0) change -= 1;
    }
    // Rarely accept a worse swap, so the search doesn't get stuck
    if (change > 0 && random() >= 0.001) continue;

    for (const x of round[gameA]) {
      if (x === a) continue;
      met[a * n + x] -= 1;
      met[x * n + a] -= 1;
      met[b * n + x] += 1;
      met[x * n + b] += 1;
    }
    for (const y of round[gameB]) {
      if (y === b) continue;
      met[b * n + y] -= 1;
      met[y * n + b] -= 1;
      met[a * n + y] += 1;
      met[y * n + a] += 1;
    }
    round[gameA][seatA] = b;
    round[gameB][seatB] = a;
    uncovered += change;
  }
  return uncovered === 0 ? rounds : null;
}

/**
 * Lower bounds on the rounds a round robin needs, where every pair of
 * contestants must share a game.
 * - `simple`: each round, a contestant meets at most playersPerGame - 1 others,
 *   so they need ceil((playerCount - 1) / (playersPerGame - 1)) rounds
 * - `tight`: the same, using the largest game a round actually has, and also
 *   counting how many pairs a round's games can cover in total
 *
 * @param playerCount - How many contestants there are
 * @param playersPerGame - Seats in each game
 * @returns both bounds (0 for fewer than 2 contestants)
 */
export function roundRobinLowerBound(
  playerCount: number,
  playersPerGame: number,
): { simple: number; tight: number } {
  if (playerCount < 2) return { simple: 0, tight: 0 };
  const sizes = groupSizes(playerCount, playersPerGame);
  const pairsPerRound = sizes.reduce((sum, size) => sum + (size * (size - 1)) / 2, 0);
  return {
    simple: Math.ceil((playerCount - 1) / (playersPerGame - 1)),
    tight: Math.max(
      Math.ceil((playerCount - 1) / (sizes[0] - 1)),
      Math.ceil((playerCount * (playerCount - 1)) / 2 / pairsPerRound),
    ),
  };
}

/** The search's own seeds: round counts must not depend on a tournament's seed */
const STRUCTURE_SEED = 0x5eed;
const EXTENSION_SEED = 0xe7e4d;
/** Above this many contestants, skip the local search (no tournament round count is near) */
const LOCAL_SEARCH_MAX_PLAYERS = 40;
const LOCAL_SEARCH_ITERATIONS = 60_000;
const LOCAL_SEARCH_ATTEMPTS = 4;

const roundRobinCache = new Map<string, RoundGroups[]>();

/**
 * The shortest round robin schedule found for a number of contestants,
 * before shuffling who is who. It doesn't depend on any tournament's seed, so
 * the number of rounds a round robin needs is always the same.
 *
 * Greedy schedules from several fixed seeds are tried, keeping the shortest
 * (then the one where no pair meets too often), and then a local search looks
 * for a schedule with fewer rounds, down to the lower bound.
 */
function roundRobinStructure(playerCount: number, playersPerGame: number): RoundGroups[] {
  const key = `${playerCount}/${playersPerGame}`;
  const cached = roundRobinCache.get(key);
  if (cached) return cached;

  const restarts = playerCount <= LOCAL_SEARCH_MAX_PLAYERS ? 32 : 4;
  let best: RoundGroups[] | null = null;
  let bestMax = Infinity;
  for (let restart = 0; restart < restarts; restart += 1) {
    const rounds = greedyRounds(
      playerCount,
      playersPerGame,
      seededRandom(STRUCTURE_SEED + restart),
      playerCount * playerCount,
      true,
    );
    const { maxMeetings } = summarizePairings(playerCount, rounds);
    if (
      !best ||
      rounds.length < best.length ||
      (rounds.length === best.length && maxMeetings < bestMax)
    ) {
      best = rounds;
      bestMax = maxMeetings;
    }
  }
  let structure = best!;

  if (playerCount <= LOCAL_SEARCH_MAX_PLAYERS) {
    const { tight } = roundRobinLowerBound(playerCount, playersPerGame);
    for (let target = structure.length - 1; target >= tight; target -= 1) {
      let found: RoundGroups[] | null = null;
      for (let attempt = 0; attempt < LOCAL_SEARCH_ATTEMPTS && !found; attempt += 1) {
        found = searchCovering(
          playerCount,
          playersPerGame,
          target,
          seededRandom(STRUCTURE_SEED + 1000 * target + attempt),
          LOCAL_SEARCH_ITERATIONS,
        );
      }
      if (!found) break;
      structure = found;
    }
  }

  roundRobinCache.set(key, structure);
  return structure;
}

/**
 * Gives every structural position a slot, shuffled by the tournament's seed,
 * so the same seed always seats the same players together. Each game lists
 * its slots in order.
 */
function relabel(rounds: RoundGroups[], playerCount: number, seed: number): RoundGroups[] {
  const slotOf = shuffled(range(playerCount), seededRandom(seed));
  return rounds.map((round) =>
    round.map((game) => game.map((position) => slotOf[position]).sort((a, b) => a - b)),
  );
}

/**
 * The fewest rounds the round robin scheduler needs for every pair of
 * contestants to share a game. At least `roundRobinLowerBound`, and sometimes
 * more: a perfect schedule doesn't exist for every number of contestants.
 *
 * @param playerCount - How many contestants there are (at least 2)
 * @param playersPerGame - Seats in each game
 * @returns the number of rounds
 */
export function roundRobinRoundCount(playerCount: number, playersPerGame: number): number {
  if (playerCount < 2) throw new Error("A round robin needs at least 2 players");
  return roundRobinStructure(playerCount, playersPerGame).length;
}

/**
 * A round robin schedule: every pair of contestants shares at least one game.
 * Rounds beyond the fewest needed spread out repeat meetings as evenly as
 * possible.
 *
 * @param playerCount - How many contestants there are (at least 2)
 * @param playersPerGame - Seats in each game
 * @param seed - Shuffles who plays whom
 * @param roundCount - How many rounds to schedule; at least
 *   `roundRobinRoundCount` (the default)
 * @returns each round's games
 * @throws if there are too few contestants or rounds
 */
export function scheduleRoundRobin(
  playerCount: number,
  playersPerGame: number,
  seed: number,
  roundCount: number = roundRobinRoundCount(playerCount, playersPerGame),
): RoundGroups[] {
  const structure = roundRobinStructure(playerCount, playersPerGame);
  if (roundCount < structure.length) {
    throw new Error(
      `A round robin for ${playerCount} players needs at least ${structure.length} rounds`,
    );
  }
  const rounds = structure.map((round) => round.map((game) => [...game]));
  const met = meetingTable(playerCount, rounds);
  const sizes = groupSizes(playerCount, playersPerGame);
  const random = seededRandom(EXTENSION_SEED);
  while (rounds.length < roundCount) {
    const round = greedyRound(playerCount, sizes, met, random);
    addRound(met, playerCount, round);
    rounds.push(round);
  }
  return relabel(rounds, playerCount, seed);
}

const partialCache = new Map<string, RoundGroups[]>();

/**
 * A partial round robin schedule: `rotations` rounds, in each of which every
 * contestant plays exactly one game. Contestants meet as many different
 * opponents as possible, and nobody meets anyone twice until they must.
 * Rotations must be fewer than a full round robin needs
 * (`roundRobinRoundCount`), or it would be a full round robin.
 *
 * @param playerCount - How many contestants there are
 * @param playersPerGame - Seats in each game
 * @param rotations - How many rotations (rounds)
 * @param seed - Shuffles who plays whom
 * @returns each round's games
 */
export function schedulePartialRoundRobin(
  playerCount: number,
  playersPerGame: number,
  rotations: number,
  seed: number,
): RoundGroups[] {
  const key = `${playerCount}/${playersPerGame}/${rotations}`;
  let structure = partialCache.get(key);
  if (!structure) {
    let bestCovered = -1;
    let bestMax = Infinity;
    // Candidates: greedy schedules from fixed seeds, and the start of the full
    // round robin (so a partial one never spreads players less than that)
    const candidates = [
      ...range(32).map((restart) =>
        greedyRounds(
          playerCount,
          playersPerGame,
          seededRandom(STRUCTURE_SEED + restart),
          rotations,
          false,
        ),
      ),
      ...(rotations <= roundRobinRoundCount(playerCount, playersPerGame)
        ? [roundRobinStructure(playerCount, playersPerGame).slice(0, rotations)]
        : []),
    ];
    for (const rounds of candidates) {
      const { covered, maxMeetings } = summarizePairings(playerCount, rounds);
      if (covered > bestCovered || (covered === bestCovered && maxMeetings < bestMax)) {
        structure = rounds;
        bestCovered = covered;
        bestMax = maxMeetings;
      }
    }
    partialCache.set(key, structure!);
  }
  return relabel(structure!, playerCount, seed);
}

/*** BRACKET ***/

/**
 * How many contestants each game of a bracket round seats. Usually the same as
 * any round (`groupSizes`), but if every game would advance everyone in it
 * (which happens with small games, such as 4 contestants in 3-player games:
 * 2 + 2), games are filled up instead (3 + 1), so someone is knocked out.
 *
 * @param playerCount - Contestants in the round
 * @param playersPerGame - Seats in each game (at least 3)
 * @returns each game's number of contestants
 */
export function bracketGroupSizes(playerCount: number, playersPerGame: number): number[] {
  const balanced = groupSizes(playerCount, playersPerGame);
  if (balanced.length <= 1) return balanced;
  const advancing = balanced.reduce((sum, size) => sum + Math.min(ADVANCE_PER_GAME, size), 0);
  if (advancing < playerCount) return balanced;
  const full = Math.floor(playerCount / playersPerGame);
  const rest = playerCount - full * playersPerGame;
  return [...Array<number>(full).fill(playersPerGame), ...(rest > 0 ? [rest] : [])];
}

/**
 * How many rounds a bracket takes to get down to one winner: each round, the
 * contestants are split into games (see `bracketGroupSizes`) and the top two of each
 * advance, until the contestants left fit in one game, which is the final.
 * Worked out by playing the reduction through, since uneven games change it.
 *
 * Fewer contestants never need more rounds, so a bracket where some games
 * advance fewer than two (because bots never advance) ends no later than this.
 *
 * @param playerCount - How many contestants start the bracket
 * @param playersPerGame - Seats in each game
 * @returns the number of rounds (0 with nobody, 1 if everyone fits in the final)
 */
export function bracketRoundCount(playerCount: number, playersPerGame: number): number {
  if (playerCount <= 0) return 0;
  if (playersPerGame <= ADVANCE_PER_GAME) {
    throw new Error(`A bracket needs games of more than ${ADVANCE_PER_GAME} players`);
  }
  let remaining = playerCount;
  let rounds = 1;
  while (remaining > playersPerGame) {
    remaining = bracketGroupSizes(remaining, playersPerGame).reduce(
      (sum, size) => sum + Math.min(ADVANCE_PER_GAME, size),
      0,
    );
    rounds += 1;
  }
  return rounds;
}

/**
 * How many contestants advance from a combination's round robin into its
 * bracket: the top half, rounded down to a bracket that fills its games
 * (playersPerGame × a power of 2: 4, 8, 16, ... for 4-player games), and at
 * least one game's worth.
 *
 * @param playerCount - How many contestants play the round robin (more than
 *   one game's worth)
 * @param playersPerGame - Seats in each game
 * @returns how many advance
 */
export function combinationAdvancerCount(playerCount: number, playersPerGame: number): number {
  let advancing = playersPerGame;
  while (advancing * 2 <= playerCount / 2) advancing *= 2;
  return advancing;
}

/*** ROUND COUNTS ***/

/**
 * Format-specific settings.
 * - `rotations`: for a partial round robin, how many rotations it has
 */
export interface FormatOptions {
  rotations?: number;
}

/**
 * The rounds a format needs.
 * - `minimum`: the fewest rounds it can have
 * - `exact`: whether it must have exactly `minimum` rounds (a bracket and a
 *   partial round robin can't use extra rounds; a round robin, and a
 *   combination's round robin part, can)
 * - `roundRobinMinimum`: the round robin rounds it needs (0 for a bracket)
 * - `bracketRounds`: the bracket rounds it has (0 for a round robin)
 */
export interface RoundCountRule {
  minimum: number;
  exact: boolean;
  roundRobinMinimum: number;
  bracketRounds: number;
}

const formatNames: Record<TournamentFormat, string> = {
  roundRobin: "A round robin",
  partialRoundRobin: "A partial round robin",
  bracket: "A bracket",
  combination: "A round robin then bracket",
};

const rounds = (count: number) => `${count} round${count === 1 ? "" : "s"}`;

/**
 * The rounds a format needs for a number of contestants.
 *
 * @param format - The tournament's format
 * @param playerCount - How many contestants there are
 * @param playersPerGame - Seats in each game
 * @param options - Format-specific settings
 * @returns the rule
 * @throws with a message to show if the format can't work with these players
 *   or settings
 */
export function getRoundCountRule(
  format: TournamentFormat,
  playerCount: number,
  playersPerGame: number,
  options: FormatOptions = {},
): RoundCountRule {
  const name = formatNames[format];
  if (playerCount < 2) throw new Error(`${name} needs at least 2 players`);
  if (playersPerGame < 2) throw new Error("Games need at least 2 players");
  if (
    format !== "roundRobin" &&
    format !== "partialRoundRobin" &&
    playersPerGame <= ADVANCE_PER_GAME
  ) {
    throw new Error(`${name} needs games of more than ${ADVANCE_PER_GAME} players`);
  }

  if (format === "roundRobin") {
    const minimum = roundRobinRoundCount(playerCount, playersPerGame);
    return { minimum, exact: false, roundRobinMinimum: minimum, bracketRounds: 0 };
  }

  if (format === "bracket") {
    const minimum = bracketRoundCount(playerCount, playersPerGame);
    return { minimum, exact: true, roundRobinMinimum: 0, bracketRounds: minimum };
  }

  if (playerCount <= playersPerGame) {
    throw new Error(
      `${name} needs more than ${playersPerGame} players: ${playerCount} players all play each other in one game`,
    );
  }

  if (format === "partialRoundRobin") {
    const { rotations } = options;
    if (rotations === undefined) {
      throw new Error("Choose how many rotations the partial round robin has");
    }
    const full = roundRobinRoundCount(playerCount, playersPerGame);
    if (rotations >= full) {
      throw new Error(
        `A partial round robin needs fewer rotations than a full round robin, which takes ${rounds(full)} for ${playerCount} players`,
      );
    }
    return { minimum: rotations, exact: true, roundRobinMinimum: rotations, bracketRounds: 0 };
  }

  // A combination: a round robin, then a bracket for the round robin's best
  const roundRobinMinimum = roundRobinRoundCount(playerCount, playersPerGame);
  const bracketRounds = bracketRoundCount(
    combinationAdvancerCount(playerCount, playersPerGame),
    playersPerGame,
  );
  return {
    minimum: roundRobinMinimum + bracketRounds,
    exact: false,
    roundRobinMinimum,
    bracketRounds,
  };
}

/**
 * The fewest rounds a format needs for a number of contestants.
 * - Round robin: the rounds the scheduler needs for every pair to share a
 *   game (at least `roundRobinLowerBound`)
 * - Partial round robin: the number of rotations
 * - Bracket: the rounds needed to get down to one winner (`bracketRoundCount`)
 * - Combination: the round robin's minimum plus the bracket rounds for the
 *   contestants who advance (`combinationAdvancerCount`)
 *
 * @param format - The tournament's format
 * @param playerCount - How many contestants there are
 * @param playersPerGame - Seats in each game
 * @param options - Format-specific settings
 * @returns the number of rounds
 * @throws with a message to show if the format can't work with these players
 *   or settings
 */
export function getMinimumRoundCount(
  format: TournamentFormat,
  playerCount: number,
  playersPerGame: number,
  options: FormatOptions = {},
): number {
  return getRoundCountRule(format, playerCount, playersPerGame, options).minimum;
}

/**
 * Says what's wrong with a tournament's round count for its format, if
 * anything.
 *
 * @param format - The tournament's format
 * @param playerCount - How many contestants there are
 * @param playersPerGame - Seats in each game
 * @param roundCount - The tournament's round count
 * @param options - Format-specific settings
 * @returns the problem to show, or null if the round count works
 */
export function roundCountError(
  format: TournamentFormat,
  playerCount: number,
  playersPerGame: number,
  roundCount: number,
  options: FormatOptions = {},
): string | null {
  let rule: RoundCountRule;
  try {
    rule = getRoundCountRule(format, playerCount, playersPerGame, options);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const chose = `(you chose ${roundCount})`;
  const name = formatNames[format];

  if (rule.exact && roundCount !== rule.minimum) {
    return format === "partialRoundRobin"
      ? `A partial round robin with ${options.rotations} rotation${options.rotations === 1 ? "" : "s"} takes exactly ${rounds(rule.minimum)} ${chose}`
      : `${name} for ${playerCount} players in ${playersPerGame}-player games takes exactly ${rounds(rule.minimum)} ${chose}`;
  }
  if (roundCount < rule.minimum) {
    const split =
      format === "combination"
        ? `: ${rule.roundRobinMinimum} of round robin and ${rule.bracketRounds} of bracket`
        : "";
    return `${name} for ${playerCount} players in ${playersPerGame}-player games needs at least ${rounds(rule.minimum)}${split} ${chose}`;
  }
  return null;
}

/*** RESULTS AND STANDINGS ***/

/**
 * One seat's final score in a game, before ranking.
 * - `slot`: the contestant in the seat, or null for a seat filler
 */
export interface SeatScore {
  slot: number | null;
  stars: number;
  coins: number;
  minigamesWon: number;
}

/**
 * Ranks a game's seats the way the board game does: more stars first, then
 * more coins. Seats with equal stars and coins share a rank (1, 1, 3).
 *
 * @param seats - Every seat's score
 * @returns the placements, best first (ties keep seat order)
 */
export function rankSeats(seats: SeatScore[]): TournamentPlacement[] {
  const ordered = [...seats].sort((a, b) => b.stars - a.stars || b.coins - a.coins);
  return ordered.map((seat) => ({
    ...seat,
    rank:
      1 +
      ordered.filter(
        (other) =>
          other.stars > seat.stars || (other.stars === seat.stars && other.coins > seat.coins),
      ).length,
  }));
}

/**
 * The points a placement earns: 3 for first, 2 for second, 1 for third and 0
 * for fourth in a 4-seat game. Every game has the same number of seats (seat
 * fillers take a place too), so every game is scored alike. Tied seats share
 * the better rank, so they all get its points.
 *
 * @param rank - The seat's rank in its game
 * @param seatCount - Seats in the game
 * @returns the points
 */
export function placementPoints(rank: number, seatCount: number): number {
  return Math.max(0, seatCount - rank);
}

/**
 * One contestant's totals across the games of a schedule (see
 * `TournamentFormatStanding`).
 */
export interface SlotTotals {
  slot: number;
  points: number;
  stars: number;
  coins: number;
  minigamesWon: number;
  gamesPlayed: number;
  roundReached: number;
}

/**
 * Adds up each contestant's points and scores from every game with a result.
 *
 * @param slotCount - How many slots there are
 * @param scheduledRounds - The rounds to count
 * @param seatCount - Seats in each game
 * @returns each slot's totals, by slot number
 */
export function tallyRounds(
  slotCount: number,
  scheduledRounds: TournamentScheduledRound[],
  seatCount: number,
): SlotTotals[] {
  const totals: SlotTotals[] = range(slotCount).map((slot) => ({
    slot,
    points: 0,
    stars: 0,
    coins: 0,
    minigamesWon: 0,
    gamesPlayed: 0,
    roundReached: 0,
  }));
  let bracketRound = 0;
  for (const round of scheduledRounds) {
    if (round.phase === "bracket") bracketRound += 1;
    for (const game of round.games) {
      if (round.phase === "bracket") {
        for (const slot of game.slots) totals[slot].roundReached = bracketRound;
      }
      for (const placement of game.result?.placements ?? []) {
        if (placement.slot === null) continue;
        const total = totals[placement.slot];
        total.points += placementPoints(placement.rank, seatCount);
        total.stars += placement.stars;
        total.coins += placement.coins;
        total.minigamesWon += placement.minigamesWon;
        total.gamesPlayed += 1;
      }
    }
  }
  return totals;
}

/**
 * Compares two contestants' totals: more points first, then more stars, more
 * coins, and more mini-games won.
 */
export function compareTotals(a: SlotTotals, b: SlotTotals): number {
  return (
    b.points - a.points || b.stars - a.stars || b.coins - a.coins || b.minigamesWon - a.minigamesWon
  );
}

/**
 * The order that settles ties nothing else can: a seeded shuffle of the
 * slots, so no slot number is favoured.
 *
 * @param slotCount - How many slots there are
 * @param seed - The schedule's seed
 * @returns each slot's position in the order (lower goes first)
 */
export function tieBreakOrder(slotCount: number, seed: number): number[] {
  const order = shuffled(range(slotCount), seededRandom(seed ^ 0x71e5));
  const position: number[] = [];
  order.forEach((slot, index) => (position[slot] = index));
  return position;
}

/**
 * Orders a schedule's standings: the winner (if there is one) first, then
 * whoever reached a later bracket round, then by `compareTotals`.
 * Contestants equal on all of those share a rank; their order comes from
 * `tieBreakOrder`.
 *
 * @param totals - Each slot's totals
 * @param tieOrder - From `tieBreakOrder`
 * @param winner - The winning slot, if there is one
 * @returns the totals, best first, each with its rank
 */
export function rankScheduleStandings(
  totals: SlotTotals[],
  tieOrder: number[],
  winner?: number | null,
): (SlotTotals & { rank: number })[] {
  const compare = (a: SlotTotals, b: SlotTotals) =>
    Number(b.slot === winner) - Number(a.slot === winner) ||
    b.roundReached - a.roundReached ||
    compareTotals(a, b);
  const ordered = [...totals].sort((a, b) => compare(a, b) || tieOrder[a.slot] - tieOrder[b.slot]);
  return ordered.map((total) => ({
    ...total,
    rank: 1 + ordered.filter((other) => compare(other, total) < 0).length,
  }));
}

/*** ADVANCEMENT ***/

/**
 * Who advances from one bracket game: the top two of its contestants, never
 * bots. A tie for a place is settled by mini-games won in that game, then
 * tournament points, then `tieBreakOrder`. A game with fewer than two players
 * (as opposed to bots) advances fewer.
 *
 * @param game - The game, with its result
 * @param isBot - Whether a bot holds a slot
 * @param totals - Each slot's tournament totals
 * @param tieOrder - From `tieBreakOrder`
 * @returns the advancing slots, best first
 * @throws if the game has no result
 */
export function gameAdvancers(
  game: TournamentScheduledGame,
  isBot: (slot: number) => boolean,
  totals: SlotTotals[],
  tieOrder: number[],
): number[] {
  if (!game.result) throw new Error("The game has no result yet");
  return game.result.placements
    .filter((placement): placement is TournamentPlacement & { slot: number } => {
      return placement.slot !== null && !isBot(placement.slot);
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.minigamesWon - a.minigamesWon ||
        totals[b.slot].points - totals[a.slot].points ||
        tieOrder[a.slot] - tieOrder[b.slot],
    )
    .slice(0, ADVANCE_PER_GAME)
    .map(({ slot }) => slot);
}

/**
 * Deals contestants into games snake-style (1, 2, 3, 3, 2, 1, ...), so the
 * strongest are spread across games.
 */
function snakeDeal<T>(items: T[], sizes: number[]): T[][] {
  const games: T[][] = sizes.map(() => []);
  const forward = range(sizes.length);
  const backward = forward.toReversed();
  let next = 0;
  for (let pass = 0; next < items.length; pass += 1) {
    for (const game of pass % 2 === 0 ? forward : backward) {
      if (next < items.length && games[game].length < sizes[game]) {
        games[game].push(items[next]);
        next += 1;
      }
    }
  }
  return games;
}

/**
 * A contestant advancing to a bracket round.
 * - `slot`: the contestant
 * - `place`: 1 if they won their game, 2 if they came second
 * - `fromGame`: the game they advanced from
 */
export interface Advancer {
  slot: number;
  place: number;
  fromGame: number;
}

/**
 * Splits the contestants advancing from a bracket round into the next round's
 * games. Game winners are dealt first, then runners-up, each in order of
 * tournament points (then stars, coins, and `tieBreakOrder`), snake-style
 * across the games. Then two contestants who just advanced from the same game
 * are swapped apart, where possible, so they don't meet again immediately.
 *
 * @param advancers - Who advanced, and from where
 * @param playersPerGame - Seats in each game
 * @param totals - Each slot's tournament totals
 * @param tieOrder - From `tieBreakOrder`
 * @returns the next round's games
 */
export function groupBracketRound(
  advancers: Advancer[],
  playersPerGame: number,
  totals: SlotTotals[],
  tieOrder: number[],
): RoundGroups {
  const ordered = [...advancers].sort(
    (a, b) =>
      a.place - b.place ||
      compareTotals(totals[a.slot], totals[b.slot]) ||
      tieOrder[a.slot] - tieOrder[b.slot],
  );
  const games = snakeDeal(ordered, bracketGroupSizes(ordered.length, playersPerGame));

  const clashes = (game: Advancer[], player: Advancer) =>
    game.some((other) => other !== player && other.fromGame === player.fromGame);
  for (const game of games) {
    for (let seat = 0; seat < game.length; seat += 1) {
      const player = game[seat];
      if (!clashes(game, player)) continue;
      // Swap with someone elsewhere, preferring someone with the same place
      const candidates = games
        .flatMap((other, otherIndex) =>
          other === game ? [] : other.map((swap, swapSeat) => ({ otherIndex, swap, swapSeat })),
        )
        .sort(
          (a, b) => Number(a.swap.place !== player.place) - Number(b.swap.place !== player.place),
        );
      for (const { otherIndex, swap, swapSeat } of candidates) {
        const other = games[otherIndex];
        const here = game.map((p, i) => (i === seat ? swap : p));
        const there = other.map((p, i) => (i === swapSeat ? player : p));
        if (!clashes(here, swap) && !clashes(there, player)) {
          game[seat] = swap;
          other[swapSeat] = player;
          break;
        }
      }
    }
  }
  return games.map((game) => game.map(({ slot }) => slot).sort((a, b) => a - b));
}

/**
 * The contestants who advance from a combination's round robin into its
 * bracket: the best by round robin standings (see `compareTotals`, then
 * `tieBreakOrder`), never bots.
 *
 * @param roundRobinTotals - Each slot's totals from the round robin rounds
 * @param isBot - Whether a bot holds a slot
 * @param count - How many advance (see `combinationAdvancerCount`)
 * @param tieOrder - From `tieBreakOrder`
 * @returns the advancing slots, best first (fewer if there aren't enough players)
 */
export function combinationEntrants(
  roundRobinTotals: SlotTotals[],
  isBot: (slot: number) => boolean,
  count: number,
  tieOrder: number[],
): number[] {
  return roundRobinTotals
    .filter(({ slot }) => !isBot(slot))
    .sort((a, b) => compareTotals(a, b) || tieOrder[a.slot] - tieOrder[b.slot])
    .slice(0, count)
    .map(({ slot }) => slot);
}

/*** SCHEDULES ***/

/**
 * A new schedule's rounds.
 * - `rounds`: the rounds made up front: every round robin round, or a
 *   bracket's first round; the first is active and the rest pending
 * - `roundRobinRounds`, `bracketRounds`: how many rounds of each kind it has
 */
export interface InitialSchedule {
  rounds: TournamentScheduledRound[];
  roundRobinRounds: number;
  bracketRounds: number;
}

/**
 * Makes a new tournament schedule.
 *
 * @param format - The tournament's format
 * @param playerCount - How many contestants (slots) there are
 * @param playersPerGame - Seats in each game
 * @param roundCount - The tournament's round count
 * @param options - Format-specific settings
 * @param seed - Shuffles who plays whom
 * @returns the schedule's rounds
 * @throws with a message to show if the round count doesn't suit the format
 */
export function buildSchedule(
  format: TournamentFormat,
  playerCount: number,
  playersPerGame: number,
  roundCount: number,
  options: FormatOptions,
  seed: number,
): InitialSchedule {
  const problem = roundCountError(format, playerCount, playersPerGame, roundCount, options);
  if (problem) throw new Error(problem);
  const rule = getRoundCountRule(format, playerCount, playersPerGame, options);

  const toRounds = (groups: RoundGroups[], phase: TournamentScheduledRound["phase"]) =>
    groups.map(
      (round, index): TournamentScheduledRound => ({
        round: index + 1,
        phase,
        status: index === 0 ? "active" : "pending",
        games: round.map((slots) => ({ slots })),
      }),
    );

  if (format === "bracket") {
    const order = shuffled(range(playerCount), seededRandom(seed));
    const games = snakeDeal(order, bracketGroupSizes(playerCount, playersPerGame)).map((game) =>
      game.sort((a, b) => a - b),
    );
    return { rounds: toRounds([games], "bracket"), roundRobinRounds: 0, bracketRounds: roundCount };
  }

  if (format === "partialRoundRobin") {
    return {
      rounds: toRounds(
        schedulePartialRoundRobin(playerCount, playersPerGame, roundCount, seed),
        "roundRobin",
      ),
      roundRobinRounds: roundCount,
      bracketRounds: 0,
    };
  }

  // The round robin takes every round a combination's bracket doesn't need
  const roundRobinRounds = roundCount - rule.bracketRounds;
  return {
    rounds: toRounds(
      scheduleRoundRobin(playerCount, playersPerGame, seed, roundRobinRounds),
      "roundRobin",
    ),
    roundRobinRounds,
    bracketRounds: rule.bracketRounds,
  };
}

/** The schedule's current standings, best first */
export function scheduleStandings(
  schedule: TournamentScheduleRecord,
): (SlotTotals & { rank: number })[] {
  return rankScheduleStandings(
    tallyRounds(schedule.slots.length, schedule.rounds, schedule.playersPerGame),
    tieBreakOrder(schedule.slots.length, schedule.seed),
    schedule.winner,
  );
}

/**
 * Finds a round and one of its games in a schedule.
 *
 * @throws if there is no such round or game
 */
function findGame(schedule: TournamentScheduleRecord, round: number, game: number) {
  const found = schedule.rounds.find((r) => r.round === round);
  if (!found) throw new Error(`There is no round ${round}`);
  if (!found.games[game]) throw new Error(`Round ${round} has no game ${game}`);
  return found;
}

/** A copy of a schedule with one game changed */
function withGame(
  schedule: TournamentScheduleRecord,
  round: number,
  game: number,
  change: Partial<TournamentScheduledGame>,
): TournamentScheduleRecord {
  return {
    ...schedule,
    rounds: schedule.rounds.map((r) =>
      r.round !== round
        ? r
        : { ...r, games: r.games.map((g, i) => (i === game ? { ...g, ...change } : g)) },
    ),
  };
}

/**
 * Checks that a game's seats are exactly its contestants plus seat fillers.
 *
 * @throws if they aren't
 */
function checkSeats(
  schedule: TournamentScheduleRecord,
  scheduled: TournamentScheduledGame,
  seats: SeatScore[],
) {
  if (seats.length !== schedule.playersPerGame) {
    throw new Error(`A game has ${schedule.playersPerGame} seats, but ${seats.length} were given`);
  }
  const given = seats.flatMap(({ slot }) => (slot === null ? [] : [slot])).sort((a, b) => a - b);
  const expected = [...scheduled.slots].sort((a, b) => a - b);
  if (given.length !== expected.length || given.some((slot, i) => slot !== expected[i])) {
    throw new Error(
      `The game's contestants are slots ${expected.join(", ")}, and every other seat is a bot`,
    );
  }
}

/** Whether two results are the same */
function sameResult(a: TournamentGameResult, b: TournamentGameResult): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Records how a game of the active round ended. Recording the same result
 * twice changes nothing.
 *
 * @param schedule - The schedule
 * @param round - The round's number
 * @param game - The game's place in the round
 * @param seats - Every seat's final score
 * @param status - Whether the game finished, or was abandoned
 * @returns the updated schedule
 * @throws if the round isn't being played, the seats don't match the game, or
 *   the game already has a different result
 */
export function withGameResult(
  schedule: TournamentScheduleRecord,
  round: number,
  game: number,
  seats: SeatScore[],
  status: TournamentGameResult["status"] = "completed",
): TournamentScheduleRecord {
  const found = findGame(schedule, round, game);
  if (found.status !== "active") throw new Error(`Round ${round} isn't being played`);
  const scheduled = found.games[game];
  checkSeats(schedule, scheduled, seats);
  const result: TournamentGameResult = { status, placements: rankSeats(seats) };
  if (scheduled.result) {
    if (sameResult(scheduled.result, result)) return schedule;
    throw new Error(`Game ${game} of round ${round} already has a result`);
  }
  return withGame(schedule, round, game, { result });
}

/**
 * Links a game of the schedule to the board game being played for it.
 *
 * @returns the updated schedule
 * @throws if the round isn't being played
 */
export function withLinkedGame(
  schedule: TournamentScheduleRecord,
  round: number,
  game: number,
  gameId: string,
): TournamentScheduleRecord {
  const found = findGame(schedule, round, game);
  if (found.status !== "active") throw new Error(`Round ${round} isn't being played`);
  return withGame(schedule, round, game, { gameId });
}

/**
 * Ends a game that won't finish. Its result comes from the score it had (or,
 * for a game that never got going, every seat tied with nothing), and is
 * marked `abandoned`.
 *
 * @param schedule - The schedule
 * @param round - The round's number
 * @param game - The game's place in the round
 * @param seats - Every seat's score so far, or null if there is none
 * @returns the updated schedule
 * @throws if the round isn't being played or the game already has a result
 */
export function withAbandonedGame(
  schedule: TournamentScheduleRecord,
  round: number,
  game: number,
  seats: SeatScore[] | null,
): TournamentScheduleRecord {
  const found = findGame(schedule, round, game);
  if (found.games[game].result) {
    throw new Error(`Game ${game} of round ${round} already has a result`);
  }
  const { slots } = found.games[game];
  const scores =
    seats ??
    [...slots, ...Array<null>(schedule.playersPerGame - slots.length).fill(null)].map(
      (slot): SeatScore => ({ slot, stars: 0, coins: 0, minigamesWon: 0 }),
    );
  return withGameResult(schedule, round, game, scores, "abandoned");
}

/**
 * Hands a contestant's slot to someone else: a replacement player, or (with
 * null) a bot. They keep the slot's games and standing, from the next game
 * that hasn't started.
 *
 * @param schedule - The schedule
 * @param userId - The player leaving
 * @param replacement - The player taking over, or null for a bot
 * @returns the updated schedule (unchanged if the player has no slot)
 */
export function withSlotHolder(
  schedule: TournamentScheduleRecord,
  userId: string,
  replacement: string | null,
): TournamentScheduleRecord {
  if (!schedule.slots.includes(userId)) return schedule;
  return {
    ...schedule,
    slots: schedule.slots.map((holder) => (holder === userId ? replacement : holder)),
  };
}

/**
 * Completes the active round, once every game has a result, and moves the
 * tournament on:
 * - to the next round robin round, if there is one;
 * - after a combination's round robin, to the first bracket round, made of
 *   the round robin's best players (see `combinationEntrants`);
 * - after a bracket round, to the next bracket round, made of each game's top
 *   two players (see `gameAdvancers` and `groupBracketRound`);
 * - otherwise, to the end of the tournament, with a winner: the final's
 *   winner, or the best player in a round robin's standings.
 *
 * @param schedule - The schedule
 * @param round - The round's number
 * @param now - The current time
 * @returns the updated schedule
 * @throws if the round isn't being played, or a game has no result
 */
export function completeRound(
  schedule: TournamentScheduleRecord,
  round: number,
  now: Date,
): TournamentScheduleRecord {
  const current = schedule.rounds.find((r) => r.round === round);
  if (!current) throw new Error(`There is no round ${round}`);
  if (current.status === "pending") throw new Error(`Round ${round} hasn't started`);
  if (current.status === "complete") throw new Error(`Round ${round} is already complete`);
  const unfinished = current.games.flatMap((game, index) => (game.result ? [] : [index]));
  if (unfinished.length > 0) {
    throw new Error(
      `Round ${round} still has ${unfinished.length === 1 ? "a game" : "games"} without a result (game ${unfinished.join(", ")})`,
    );
  }

  const roundsSoFar = schedule.rounds.map((r) =>
    r.round === round ? { ...r, status: "complete" as const } : r,
  );
  const slotCount = schedule.slots.length;
  const isBot = (slot: number) => schedule.slots[slot] === null;
  const tieOrder = tieBreakOrder(slotCount, schedule.seed);
  const totals = tallyRounds(slotCount, roundsSoFar, schedule.playersPerGame);

  const finish = (winner: number | null): TournamentScheduleRecord => ({
    ...schedule,
    rounds: roundsSoFar,
    winner,
    completedAt: now.toISOString(),
  });
  const startBracketRound = (
    games: RoundGroups,
    extra: Partial<TournamentScheduleRecord> = {},
  ) => ({
    ...schedule,
    ...extra,
    rounds: [
      ...roundsSoFar,
      {
        round: roundsSoFar.length + 1,
        phase: "bracket" as const,
        status: "active" as const,
        games: games.map((slots) => ({ slots })),
      },
    ],
  });

  if (current.phase === "roundRobin") {
    const next = roundsSoFar.find((r) => r.status === "pending");
    if (next) {
      return {
        ...schedule,
        rounds: roundsSoFar.map((r) => (r === next ? { ...r, status: "active" as const } : r)),
      };
    }
    if (schedule.format !== "combination") {
      const best = rankScheduleStandings(totals, tieOrder).find(({ slot }) => !isBot(slot));
      return finish(best?.slot ?? null);
    }
    // The round robin is over: its best players go into the bracket
    const entrants = combinationEntrants(
      totals,
      isBot,
      combinationAdvancerCount(slotCount, schedule.playersPerGame),
      tieOrder,
    );
    if (entrants.length <= 1) return { ...finish(entrants[0] ?? null), bracketEntrants: entrants };
    return startBracketRound(
      snakeDeal(entrants, bracketGroupSizes(entrants.length, schedule.playersPerGame)).map((game) =>
        game.sort((a, b) => a - b),
      ),
      { bracketEntrants: entrants },
    );
  }

  // A bracket round: a single game is the final
  if (current.games.length === 1) {
    return finish(gameAdvancers(current.games[0], isBot, totals, tieOrder)[0] ?? null);
  }
  const advancers = current.games.flatMap((game, fromGame) =>
    gameAdvancers(game, isBot, totals, tieOrder).map((slot, index) => ({
      slot,
      place: index + 1,
      fromGame,
    })),
  );
  if (advancers.length <= 1) return finish(advancers[0]?.slot ?? null);
  return startBracketRound(groupBracketRound(advancers, schedule.playersPerGame, totals, tieOrder));
}

/*** PROGRESSION ***/

/**
 * How contestants move through a schedule, for showing its rounds: who
 * advances from each bracket game with a result, and the bracket rounds still
 * to be made. Both follow `completeRound`'s own rules, so they never disagree
 * with what happens when a round is completed.
 *
 * - Who advances from a game comes from `gameAdvancers`, with the totals as
 *   they were when its round was played (later rounds can't change it).
 * - Each bracket round still to come seats the contestants advancing from the
 *   round before (`bracketGroupSizes`), until a round with a single game, the
 *   final. A combination's first bracket round seats the round robin's
 *   advancers (`combinationAdvancerCount`, never more than there are
 *   players). A round with fewer than two contestants is never made.
 *
 * @param schedule - The schedule
 * @returns its progression
 */
export function scheduleProgression(
  schedule: TournamentScheduleRecord,
): TournamentScheduleProgression {
  const slotCount = schedule.slots.length;
  const { playersPerGame } = schedule;
  const isBot = (slot: number) => schedule.slots[slot] === null;
  const tieOrder = tieBreakOrder(slotCount, schedule.seed);

  const advancing = schedule.rounds.flatMap((round, index) => {
    if (round.phase !== "bracket") return [];
    const totals = tallyRounds(slotCount, schedule.rounds.slice(0, index + 1), playersPerGame);
    return round.games.flatMap((game, gameIndex) =>
      game.result
        ? [
            {
              round: round.round,
              game: gameIndex,
              slots: gameAdvancers(game, isBot, totals, tieOrder),
            },
          ]
        : [],
    );
  });

  const bracketEntrantCount =
    schedule.format === "combination"
      ? combinationAdvancerCount(slotCount, playersPerGame)
      : undefined;

  // How many contestants enter the next bracket round to be made, if there is one
  const last = schedule.rounds.at(-1);
  let entering = 0;
  if (schedule.completedAt === undefined && last) {
    if (last.phase === "bracket") {
      entering =
        last.games.length === 1
          ? 0
          : last.games.reduce(
              (sum, game) =>
                sum + Math.min(ADVANCE_PER_GAME, game.slots.filter((s) => !isBot(s)).length),
              0,
            );
    } else if (bracketEntrantCount !== undefined) {
      const players = range(slotCount).filter((slot) => !isBot(slot)).length;
      entering = Math.min(bracketEntrantCount, players);
    }
  }

  const upcomingRounds: TournamentUpcomingRound[] = [];
  for (let round = (last?.round ?? 0) + 1; entering > 1; round += 1) {
    const gameSizes = bracketGroupSizes(entering, playersPerGame);
    upcomingRounds.push({ round, phase: "bracket", gameSizes });
    if (gameSizes.length === 1) break;
    entering = gameSizes.reduce((sum, size) => sum + Math.min(ADVANCE_PER_GAME, size), 0);
  }

  return {
    advancing,
    upcomingRounds,
    ...(bracketEntrantCount !== undefined ? { bracketEntrantCount } : {}),
  };
}
