import type {
  SafeUserInfo,
  TournamentScheduleInfo,
  TournamentScheduledRound,
} from "@gamenite/shared";

/*
 * What the tournament preview's rounds show, read from a tournament's
 * schedule. Nothing here decides who plays whom or who advances: the server's
 * schedule (`rounds`, `bracketEntrants`, `winner`) and its progression
 * (`advancing`, `upcomingRounds`) already say so. This only lays it out as
 * rounds, games, and positions.
 */

/** A game's place in the schedule: its round's number, and its place in the round (from 0) */
export interface GamePlace {
  round: number;
  game: number;
}

/**
 * Where a contestant stands after a game:
 * - `playing`: still to finish (or a round robin game, where nobody advances)
 * - `advances`: goes on to the next round
 * - `eliminated`: out of the tournament
 * - `winner`: won the tournament
 */
export type PositionOutcome = "playing" | "advances" | "eliminated" | "winner";

/**
 * One position (seat) in a game:
 * - `empty`: nobody is in it yet
 * - `player`: a contestant held by a person
 * - `bot`: a contestant held by an AI bot (bots play, but never advance)
 * - `seatFiller`: an AI bot filling a seat that has no contestant
 */
export type RoundPosition =
  | { kind: "empty" }
  | { kind: "seatFiller" }
  | {
      kind: "player" | "bot";
      slot: number;
      user: SafeUserInfo | null;
      botNumber: number | null;
      isYou: boolean;
      outcome: PositionOutcome;
      /** Where they go next, once that round is made */
      next: GamePlace | null;
      /** Where they came from, for a round they advanced into */
      from: GamePlace | null;
    };

/** One game card */
export interface RoundGame {
  place: GamePlace;
  gameId: string | null;
  status: "waiting" | "playing" | "finished";
  positions: RoundPosition[];
}

/** One round's column */
export interface RoundColumn {
  round: number;
  phase: TournamentScheduledRound["phase"];
  status: TournamentScheduledRound["status"] | "upcoming";
  games: RoundGame[];
}

/** The rounds, and what the current user is doing in them */
export interface TournamentRoundsView {
  rounds: RoundColumn[];
  /** The round being played, or null if the tournament is over */
  currentRound: number | null;
  /** The current user's game in the current round, if they're playing in it */
  yourGame: GamePlace | null;
  /** If the current user was knocked out: the game they were knocked out in */
  eliminatedIn: GamePlace | null;
  /** Whether the current user holds a contestant slot */
  isContestant: boolean;
}

/** Where a slot plays in a round, if it does */
function findSlot(round: TournamentScheduledRound | undefined, slot: number): GamePlace | null {
  if (!round) return null;
  const game = round.games.findIndex(({ slots }) => slots.includes(slot));
  return game < 0 ? null : { round: round.round, game };
}

/**
 * Lays out a tournament's schedule as rounds of games with positions.
 *
 * @param schedule - The tournament's schedule, as the server sends it
 * @param username - The current user
 * @returns the rounds, played and still to come
 */
export function tournamentRoundsView(
  schedule: TournamentScheduleInfo,
  username: string,
): TournamentRoundsView {
  const { playersPerGame, rounds, progression } = schedule;
  const holder = (slot: number) => schedule.slots[slot]?.user ?? null;
  const yourSlot = schedule.slots.find(({ user }) => user?.username === username)?.slot ?? null;
  // Bots are numbered by slot, so a bot keeps its number from round to round
  const botSlots = schedule.slots.filter(({ user }) => user === null).map(({ slot }) => slot);
  const roundOf = (number: number) => rounds.find(({ round }) => round === number);
  const advancersOf = (place: GamePlace) =>
    progression?.advancing.find(({ round, game }) => round === place.round && game === place.game)
      ?.slots ?? null;
  const lastRoundRobin = rounds.filter(({ phase }) => phase === "roundRobin").at(-1)?.round;
  const finalRound = rounds.at(-1)?.round;

  /** Where a contestant stands after one of their games */
  const outcomeOf = (
    round: TournamentScheduledRound,
    place: GamePlace,
    slot: number,
    finished: boolean,
  ): PositionOutcome => {
    if (schedule.done && schedule.winner === slot && round.round === finalRound) return "winner";
    if (round.phase === "bracket") {
      const advancing = advancersOf(place);
      if (!finished || !advancing) return "playing";
      return advancing.includes(slot) ? "advances" : "eliminated";
    }
    // A combination's round robin sends its best into the bracket, once it's over
    if (round.round === lastRoundRobin && schedule.bracketEntrants) {
      return schedule.bracketEntrants.includes(slot) ? "advances" : "eliminated";
    }
    return "playing";
  };

  const contestant = (
    round: TournamentScheduledRound,
    place: GamePlace,
    slot: number,
    finished: boolean,
  ): RoundPosition => {
    const user = holder(slot);
    const outcome = outcomeOf(round, place, slot, finished);
    const previous = roundOf(round.round - 1);
    // Only someone who advanced into this round came from somewhere in particular
    const advancedIn =
      round.phase === "bracket" && previous !== undefined && previous.status === "complete";
    return {
      kind: user ? "player" : "bot",
      slot,
      user,
      botNumber: user ? null : botSlots.indexOf(slot) + 1,
      isYou: slot === yourSlot,
      outcome,
      next: outcome === "advances" ? findSlot(roundOf(round.round + 1), slot) : null,
      from: advancedIn ? findSlot(previous, slot) : null,
    };
  };

  const made: RoundColumn[] = rounds.map((round) => ({
    round: round.round,
    phase: round.phase,
    status: round.status,
    games: round.games.map((game, index): RoundGame => {
      const place = { round: round.round, game: index };
      const finished = game.result !== undefined;
      return {
        place,
        gameId: game.gameId ?? null,
        status: finished ? "finished" : round.status === "active" ? "playing" : "waiting",
        positions: [
          ...game.slots.map((slot) => contestant(round, place, slot, finished)),
          ...Array.from(
            { length: Math.max(0, playersPerGame - game.slots.length) },
            (): RoundPosition => ({ kind: "seatFiller" }),
          ),
        ],
      };
    }),
  }));

  const upcoming: RoundColumn[] = (progression?.upcomingRounds ?? []).map(
    ({ round, phase, gameSizes }) => ({
      round,
      phase,
      status: "upcoming",
      games: gameSizes.map((size, index) => ({
        place: { round, game: index },
        gameId: null,
        status: "waiting",
        positions: [
          ...Array.from({ length: size }, (): RoundPosition => ({ kind: "empty" })),
          ...Array.from(
            { length: Math.max(0, playersPerGame - size) },
            (): RoundPosition => ({ kind: "seatFiller" }),
          ),
        ],
      })),
    }),
  );

  const current = rounds.find(({ status }) => status === "active") ?? null;
  const yourGame = current && yourSlot !== null ? findSlot(current, yourSlot) : null;

  // Knocked out: their last game ended with them not advancing
  let eliminatedIn: GamePlace | null = null;
  if (yourSlot !== null && !yourGame) {
    const lastPlayed = [...made]
      .reverse()
      .flatMap(({ games }) => games)
      .find(({ positions }) => positions.some((p) => "slot" in p && p.slot === yourSlot));
    const position = lastPlayed?.positions.find((p) => "slot" in p && p.slot === yourSlot);
    if (lastPlayed && position && "outcome" in position && position.outcome === "eliminated") {
      eliminatedIn = lastPlayed.place;
    }
  }

  return {
    rounds: [...made, ...upcoming],
    currentRound: current?.round ?? null,
    yourGame,
    eliminatedIn,
    isContestant: yourSlot !== null,
  };
}

/** "Round 2, Game 1", for a game's place */
export function placeName({ round, game }: GamePlace): string {
  return `Round ${round}, Game ${game + 1}`;
}

/** The id of a round's or game's element, so [Next] can take the user there */
export function roundElementId(round: number, game?: number): string {
  return game === undefined
    ? `tournament-round-${round}`
    : `tournament-round-${round}-game-${game}`;
}
