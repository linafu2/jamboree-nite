import { describe, expect, it } from "vitest";
import { type TournamentFormat } from "@gamenite/shared";
import {
  ADVANCE_PER_GAME,
  bracketGroupSizes,
  bracketRoundCount,
  buildSchedule,
  combinationAdvancerCount,
  completeRound,
  type FormatOptions,
  gameAdvancers,
  getMinimumRoundCount,
  groupBracketRound,
  groupSizes,
  rankSeats,
  roundCountError,
  roundRobinLowerBound,
  roundRobinRoundCount,
  type RoundGroups,
  scheduleProgression,
  scheduleRoundRobin,
  schedulePartialRoundRobin,
  scheduleStandings,
  type SeatScore,
  seededRandom,
  summarizePairings,
  tallyRounds,
  tieBreakOrder,
  withAbandonedGame,
  withGameResult,
  withSlotHolder,
} from "../../src/services/tournamentFormat.ts";
import { type TournamentScheduleRecord } from "../../src/models.ts";

const NOW = new Date("2026-11-20T12:00:00Z");

/** Every slot plays exactly once in each round, in games no bigger than allowed */
function expectValidRounds(rounds: RoundGroups[], playerCount: number, playersPerGame: number) {
  for (const round of rounds) {
    expect(round.flat().sort((a, b) => a - b)).toEqual([...Array(playerCount).keys()]);
    expect(round.map((game) => game.length)).toEqual(groupSizes(playerCount, playersPerGame));
  }
}

/**
 * A new schedule for `playerCount` contestants; the slots listed in `bots`
 * are held by bots, and the rest by players "u0", "u1", ...
 */
function newSchedule(
  format: TournamentFormat,
  playerCount: number,
  roundCount: number,
  {
    options = {},
    seed = 42,
    bots = [],
  }: { options?: FormatOptions; seed?: number; bots?: number[] } = {},
): TournamentScheduleRecord {
  return {
    format,
    seed,
    playersPerGame: 4,
    slots: [...Array(playerCount).keys()].map((slot) => (bots.includes(slot) ? null : `u${slot}`)),
    ...buildSchedule(format, playerCount, 4, roundCount, options, seed),
    startedAt: NOW.toISOString(),
  };
}

/** Every seat of a game, with scores from `score` (seat fillers score nothing) */
function seatsOf(
  schedule: TournamentScheduleRecord,
  slots: number[],
  score: (slot: number) => Partial<SeatScore>,
): SeatScore[] {
  return [
    ...slots.map((slot) => ({ slot, stars: 0, coins: 0, minigamesWon: 0, ...score(slot) })),
    ...Array<null>(schedule.playersPerGame - slots.length)
      .fill(null)
      .map(() => ({ slot: null, stars: 0, coins: 0, minigamesWon: 0 })),
  ];
}

/** Records every game of the active round with scores from `score`, then completes it */
function playActiveRound(
  schedule: TournamentScheduleRecord,
  score: (slot: number) => Partial<SeatScore>,
): TournamentScheduleRecord {
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  let updated = schedule;
  active.games.forEach((game, index) => {
    updated = withGameResult(updated, active.round, index, seatsOf(updated, game.slots, score));
  });
  return completeRound(updated, active.round, NOW);
}

/** Plays every round until the tournament ends */
function playOut(
  schedule: TournamentScheduleRecord,
  score: (slot: number) => Partial<SeatScore>,
): TournamentScheduleRecord {
  let updated = schedule;
  for (let guard = 0; !updated.completedAt && guard < 20; guard += 1) {
    updated = playActiveRound(updated, score);
  }
  return updated;
}

/** Higher slots score more: slot s gets s stars */
const bySlot = (slot: number) => ({ stars: slot });

describe("groupSizes", () => {
  it("uses as few games as fit everyone, with sizes differing by at most one", () => {
    expect(groupSizes(0, 4)).toEqual([]);
    expect(groupSizes(3, 4)).toEqual([3]);
    expect(groupSizes(5, 4)).toEqual([3, 2]);
    expect(groupSizes(8, 4)).toEqual([4, 4]);
    expect(groupSizes(10, 4)).toEqual([4, 3, 3]);
    expect(groupSizes(13, 4)).toEqual([4, 3, 3, 3]);
  });
});

describe("Round robin", () => {
  const cases = [3, 4].flatMap((playersPerGame) =>
    [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 20, 24].map((playerCount) => ({
      playerCount,
      playersPerGame,
    })),
  );

  it.each(cases)(
    "covers every pair for $playerCount players in $playersPerGame-player games",
    ({ playerCount, playersPerGame }) => {
      const rounds = scheduleRoundRobin(playerCount, playersPerGame, 7);
      expectValidRounds(rounds, playerCount, playersPerGame);
      expect(summarizePairings(playerCount, rounds).uncovered).toEqual([]);

      // The achieved round count is reported, and never beats the lower bounds
      const achieved = roundRobinRoundCount(playerCount, playersPerGame);
      const { simple, tight } = roundRobinLowerBound(playerCount, playersPerGame);
      expect(rounds).toHaveLength(achieved);
      expect(simple).toBe(Math.ceil((playerCount - 1) / (playersPerGame - 1)));
      expect(tight).toBeGreaterThanOrEqual(simple);
      expect(achieved).toBeGreaterThanOrEqual(tight);
    },
  );

  it("reports the rounds it needs for 4-player games", () => {
    const achieved = Object.fromEntries(
      [2, 4, 5, 6, 7, 8, 9, 10, 12, 13, 16, 20, 24].map((n) => [n, roundRobinRoundCount(n, 4)]),
    );
    expect(achieved).toEqual({
      2: 1,
      4: 1,
      5: 3,
      6: 4,
      7: 3,
      8: 3,
      9: 4,
      10: 4,
      12: 5,
      13: 6,
      16: 5,
      20: 9,
      24: 11,
    });
  });

  it("reaches the lower bound where a perfect schedule is known", () => {
    // 16 players in 4-player games: 5 rounds in which nobody meets twice
    const rounds = scheduleRoundRobin(16, 4, 1);
    expect(rounds).toHaveLength(5);
    expect(summarizePairings(16, rounds).repeats).toBe(0);
    expect(roundRobinRoundCount(8, 4)).toBe(roundRobinLowerBound(8, 4).tight);
    // 5 players play 3 + 2, so only 4 pairs meet a round: 3 rounds for 10 pairs
    expect(roundRobinRoundCount(5, 4)).toBe(roundRobinLowerBound(5, 4).tight);
  });

  it("spreads repeat meetings evenly across extra rounds", () => {
    const rounds = scheduleRoundRobin(8, 4, 3, 6);
    expect(rounds).toHaveLength(6);
    expectValidRounds(rounds, 8, 4);
    const summary = summarizePairings(8, rounds);
    expect(summary.uncovered).toEqual([]);
    expect(summary.maxMeetings).toBeLessThanOrEqual(3);
  });

  it("refuses fewer rounds than it needs", () => {
    expect(() => scheduleRoundRobin(12, 4, 1, 4)).toThrow("needs at least 5 rounds");
    expect(() => roundRobinRoundCount(1, 4)).toThrow("at least 2 players");
  });

  it("gives the same schedule for the same seed, and a different one for another", () => {
    expect(scheduleRoundRobin(10, 4, 99)).toEqual(scheduleRoundRobin(10, 4, 99));
    expect(scheduleRoundRobin(10, 4, 99)).not.toEqual(scheduleRoundRobin(10, 4, 100));
    // The seed only changes who is who, never how many rounds there are
    expect(scheduleRoundRobin(10, 4, 100)).toHaveLength(scheduleRoundRobin(10, 4, 99).length);
  });

  it("accumulates standings over every round", () => {
    let schedule = newSchedule("roundRobin", 8, 3);
    schedule = playActiveRound(schedule, bySlot);
    expect(schedule.rounds.map(({ status }) => status)).toEqual(["complete", "active", "pending"]);
    schedule = playOut(schedule, bySlot);

    const standings = scheduleStandings(schedule);
    expect(standings.every(({ gamesPlayed }) => gamesPlayed === 3)).toBe(true);
    // Slot 7 always has the most stars, so wins every game: 3 points each
    expect(standings[0]).toMatchObject({ slot: 7, points: 9, rank: 1 });
    expect(schedule.winner).toBe(7);
    expect(schedule.completedAt).toBe(NOW.toISOString());
  });
});

describe("Partial round robin", () => {
  it.each([
    { playerCount: 8, rotations: 2 },
    { playerCount: 10, rotations: 3 },
    { playerCount: 12, rotations: 2 },
    { playerCount: 16, rotations: 4 },
    { playerCount: 20, rotations: 4 },
  ])("plays $rotations rotations for $playerCount players", ({ playerCount, rotations }) => {
    const rounds = schedulePartialRoundRobin(playerCount, 4, rotations, 5);
    expect(rounds).toHaveLength(rotations);
    expectValidRounds(rounds, playerCount, 4);
  });

  it("avoids repeat pairings until they can't be avoided", () => {
    // 16 players can play 4 rotations of 4-player games without meeting twice
    expect(summarizePairings(16, schedulePartialRoundRobin(16, 4, 4, 1)).repeats).toBe(0);
    // In a second rotation, 8 players in two games must repeat 2 pairs per
    // game, and 12 players in three games 1 pair per game; no more
    expect(summarizePairings(8, schedulePartialRoundRobin(8, 4, 2, 1)).repeats).toBe(4);
    expect(summarizePairings(12, schedulePartialRoundRobin(12, 4, 2, 1)).repeats).toBe(3);
  });

  it("spreads opponents at least as well as the start of a full round robin", () => {
    for (const [playerCount, rotations] of [
      [10, 3],
      [12, 4],
      [20, 5],
    ]) {
      const partial = summarizePairings(
        playerCount,
        schedulePartialRoundRobin(playerCount, 4, rotations, 2),
      );
      const full = summarizePairings(
        playerCount,
        scheduleRoundRobin(playerCount, 4, 2).slice(0, rotations),
      );
      expect(partial.covered).toBeGreaterThanOrEqual(full.covered);
    }
  });

  it("is deterministic for a seed", () => {
    expect(schedulePartialRoundRobin(12, 4, 3, 8)).toEqual(schedulePartialRoundRobin(12, 4, 3, 8));
    expect(schedulePartialRoundRobin(12, 4, 3, 8)).not.toEqual(
      schedulePartialRoundRobin(12, 4, 3, 9),
    );
  });

  it("ends after its rotations, with standings like a round robin", () => {
    const schedule = playOut(
      newSchedule("partialRoundRobin", 12, 2, { options: { rotations: 2 } }),
      bySlot,
    );
    expect(schedule.rounds).toHaveLength(2);
    expect(scheduleStandings(schedule).every(({ gamesPlayed }) => gamesPlayed === 2)).toBe(true);
    expect(schedule.winner).toBe(11);
  });
});

describe("Bracket", () => {
  it("counts the rounds by playing the reduction through", () => {
    const counts = Object.fromEntries(
      [1, 2, 4, 5, 8, 9, 12, 16, 17, 32, 33, 100].map((n) => [n, bracketRoundCount(n, 4)]),
    );
    expect(counts).toEqual({
      1: 1,
      2: 1,
      4: 1,
      5: 2,
      8: 2,
      9: 3,
      12: 3,
      16: 3,
      17: 4,
      32: 4,
      33: 5,
      100: 6,
    });
  });

  it("never needs more rounds for fewer players", () => {
    for (const playersPerGame of [3, 4, 5]) {
      for (let n = 2; n <= 100; n += 1) {
        expect(bracketRoundCount(n - 1, playersPerGame)).toBeLessThanOrEqual(
          bracketRoundCount(n, playersPerGame),
        );
      }
    }
  });

  it("always knocks someone out, even when even games wouldn't", () => {
    // 4 players in 3-player games would play 2 + 2 and everyone would advance
    expect(bracketGroupSizes(4, 3)).toEqual([3, 1]);
    expect(bracketRoundCount(4, 3)).toBe(2);
    expect(bracketGroupSizes(10, 4)).toEqual([4, 3, 3]);
    expect(() => bracketRoundCount(4, 2)).toThrow("more than 2 players");
  });

  it.each([5, 8, 9, 12, 16, 17, 23, 32])(
    "advances exactly two per game until one of %i players wins",
    (playerCount) => {
      let schedule = newSchedule("bracket", playerCount, bracketRoundCount(playerCount, 4));
      let field = playerCount;
      while (!schedule.completedAt) {
        const active = schedule.rounds.at(-1)!;
        expect(active.games.map(({ slots }) => slots.length)).toEqual(bracketGroupSizes(field, 4));
        schedule = playActiveRound(schedule, bySlot);
        if (schedule.completedAt) break;
        const next = schedule.rounds.at(-1)!;
        expect(next.games.flatMap(({ slots }) => slots)).toHaveLength(
          active.games.length * ADVANCE_PER_GAME,
        );
        field = active.games.length * ADVANCE_PER_GAME;
      }
      expect(schedule.rounds).toHaveLength(bracketRoundCount(playerCount, 4));
      // Higher slots always score more, so the top slot wins
      expect(schedule.winner).toBe(playerCount - 1);
      expect(scheduleStandings(schedule)[0]).toMatchObject({ slot: playerCount - 1, rank: 1 });
    },
  );

  it("keeps players who advanced from the same game apart", () => {
    let schedule = newSchedule("bracket", 16, 3);
    const first = schedule.rounds[0];
    schedule = playActiveRound(schedule, bySlot);
    const fromGame = new Map(
      first.games.flatMap(({ slots }, game) => slots.map((slot) => [slot, game])),
    );
    for (const { slots } of schedule.rounds[1].games) {
      const origins = slots.map((slot) => fromGame.get(slot));
      expect(new Set(origins).size).toBe(origins.length);
    }
  });

  it("deals winners and runners-up so they are spread across games", () => {
    const totals = tallyRounds(8, [], 4);
    const tieOrder = tieBreakOrder(8, 1);
    const games = groupBracketRound(
      [
        { slot: 0, place: 1, fromGame: 0 },
        { slot: 1, place: 2, fromGame: 0 },
        { slot: 2, place: 1, fromGame: 1 },
        { slot: 3, place: 2, fromGame: 1 },
        { slot: 4, place: 1, fromGame: 2 },
        { slot: 5, place: 2, fromGame: 2 },
        { slot: 6, place: 1, fromGame: 3 },
        { slot: 7, place: 2, fromGame: 3 },
      ],
      4,
      totals,
      tieOrder,
    );
    for (const game of games) {
      expect(game.filter((slot) => slot % 2 === 0)).toHaveLength(2); // two winners
      expect(new Set(game.map((slot) => Math.floor(slot / 2))).size).toBe(4); // no rematches
    }
  });

  it("is deterministic for a seed", () => {
    const play = (seed: number) => playOut(newSchedule("bracket", 16, 3, { seed }), bySlot);
    expect(play(3)).toEqual(play(3));
    expect(play(3).rounds[0]).not.toEqual(play(4).rounds[0]);
  });
});

describe("Combination", () => {
  it("advances the top half, rounded down to a full bracket, and at least one game's worth", () => {
    const advancing = Object.fromEntries(
      [5, 8, 12, 15, 16, 20, 32, 100].map((n) => [n, combinationAdvancerCount(n, 4)]),
    );
    expect(advancing).toEqual({ 5: 4, 8: 4, 12: 4, 15: 4, 16: 8, 20: 8, 32: 16, 100: 32 });
  });

  it("switches to the bracket once the round robin's rounds are done", () => {
    // 8 players: 3 round robin rounds, then a final for the top 4
    let schedule = newSchedule("combination", 8, 4);
    expect(schedule).toMatchObject({ roundRobinRounds: 3, bracketRounds: 1 });
    expect(schedule.rounds.map(({ phase }) => phase)).toEqual(Array(3).fill("roundRobin"));

    for (let round = 1; round <= 3; round += 1) schedule = playActiveRound(schedule, bySlot);
    const final = schedule.rounds[3];
    expect(final).toMatchObject({ round: 4, phase: "bracket", status: "active" });

    // The top 4 of the round robin standings advance
    const roundRobinTop = scheduleStandings(schedule)
      .slice(0, 4)
      .map(({ slot }) => slot);
    expect(schedule.bracketEntrants).toEqual(roundRobinTop);
    expect(final.games[0].slots).toEqual([...roundRobinTop].sort((a, b) => a - b));

    schedule = playActiveRound(schedule, bySlot);
    expect(schedule.winner).toBe(7);
    expect(schedule.rounds).toHaveLength(4);
  });

  it("gives extra rounds to the round robin, never the bracket", () => {
    const schedule = newSchedule("combination", 8, 6);
    expect(schedule).toMatchObject({ roundRobinRounds: 5, bracketRounds: 1 });
    expect(schedule.rounds).toHaveLength(5);
  });

  it("seeds the bracket by round robin standings, spreading the best apart", () => {
    // 16 players: 5 round robin rounds, then 8 advance to a 2-round bracket
    let schedule = newSchedule("combination", 16, 7);
    for (let round = 1; round <= 5; round += 1) schedule = playActiveRound(schedule, bySlot);
    const [best, second] = schedule.bracketEntrants!;
    const games = schedule.rounds[5].games.map(({ slots }) => slots);
    expect(games).toHaveLength(2);
    expect(games.findIndex((slots) => slots.includes(best))).not.toBe(
      games.findIndex((slots) => slots.includes(second)),
    );
    expect(playOut(schedule, bySlot).rounds).toHaveLength(7);
  });
});

describe("Minimum round count", () => {
  it.each([
    { format: "roundRobin", players: 4, expected: 1 },
    { format: "roundRobin", players: 8, expected: 3 },
    { format: "roundRobin", players: 12, expected: 5 },
    { format: "roundRobin", players: 16, expected: 5 },
    { format: "partialRoundRobin", players: 12, expected: 2, rotations: 2 },
    { format: "bracket", players: 4, expected: 1 },
    { format: "bracket", players: 8, expected: 2 },
    { format: "bracket", players: 16, expected: 3 },
    { format: "bracket", players: 100, expected: 6 },
    { format: "combination", players: 8, expected: 4 },
    { format: "combination", players: 12, expected: 6 },
    { format: "combination", players: 16, expected: 7 },
  ] as const)(
    "$format for $players players in 4-player games is $expected",
    ({ format, players, expected, ...options }) => {
      expect(getMinimumRoundCount(format, players, 4, options)).toBe(expected);
    },
  );

  it("works for other game sizes", () => {
    expect(getMinimumRoundCount("roundRobin", 9, 3)).toBe(4);
    expect(getMinimumRoundCount("bracket", 9, 3)).toBe(4);
    expect(getMinimumRoundCount("bracket", 16, 5)).toBe(3);
    expect(getMinimumRoundCount("combination", 9, 3)).toBe(5);
  });

  it("explains a round count that is too low", () => {
    expect(roundCountError("roundRobin", 12, 4, 3)).toBe(
      "A round robin for 12 players in 4-player games needs at least 5 rounds (you chose 3)",
    );
    expect(roundCountError("combination", 12, 4, 4)).toBe(
      "A round robin then bracket for 12 players in 4-player games needs at least 6 rounds: 5 of round robin and 1 of bracket (you chose 4)",
    );
    expect(roundCountError("roundRobin", 12, 4, 5)).toBeNull();
    expect(roundCountError("roundRobin", 12, 4, 10)).toBeNull();
    expect(roundCountError("combination", 12, 4, 10)).toBeNull();
  });

  it("doesn't allow rounds beyond the minimum for a bracket or a partial round robin", () => {
    expect(roundCountError("bracket", 16, 4, 4)).toBe(
      "A bracket for 16 players in 4-player games takes exactly 3 rounds (you chose 4)",
    );
    expect(roundCountError("bracket", 16, 4, 2)).toContain("takes exactly 3 rounds");
    expect(roundCountError("bracket", 16, 4, 3)).toBeNull();
    expect(roundCountError("partialRoundRobin", 12, 4, 3, { rotations: 2 })).toBe(
      "A partial round robin with 2 rotations takes exactly 2 rounds (you chose 3)",
    );
    expect(roundCountError("partialRoundRobin", 12, 4, 2, { rotations: 2 })).toBeNull();
  });

  it("explains settings that can't work", () => {
    expect(roundCountError("partialRoundRobin", 12, 4, 2)).toBe(
      "Choose how many rotations the partial round robin has",
    );
    expect(roundCountError("partialRoundRobin", 12, 4, 5, { rotations: 5 })).toBe(
      "A partial round robin needs fewer rotations than a full round robin, which takes 5 rounds for 12 players",
    );
  });
});

describe("Edge cases", () => {
  it("rejects too few players for a format", () => {
    expect(roundCountError("roundRobin", 1, 4, 1)).toBe("A round robin needs at least 2 players");
    expect(roundCountError("bracket", 1, 4, 1)).toBe("A bracket needs at least 2 players");
    expect(roundCountError("partialRoundRobin", 4, 4, 1, { rotations: 1 })).toBe(
      "A partial round robin needs more than 4 players: 4 players all play each other in one game",
    );
    expect(roundCountError("combination", 4, 4, 2)).toContain("needs more than 4 players");
    // A bracket that fits in one game is just its final
    expect(roundCountError("bracket", 3, 4, 1)).toBeNull();
    expect(playOut(newSchedule("bracket", 3, 1), bySlot).winner).toBe(2);
  });

  it("fills uneven games with bots that aren't contestants", () => {
    const schedule = newSchedule("bracket", 10, 3);
    expect(schedule.rounds[0].games.map(({ slots }) => slots.length)).toEqual([4, 3, 3]);
    const short = schedule.rounds[0].games[1];
    const seats = seatsOf(schedule, short.slots, bySlot);
    expect(seats.filter(({ slot }) => slot === null)).toHaveLength(1);
    // Seat fillers take a place, so every game scores 3, 2, 1, 0
    const recorded = withGameResult(schedule, 1, 1, seats);
    const points = scheduleStandings(recorded)
      .filter(({ gamesPlayed }) => gamesPlayed > 0)
      .map(({ points: p }) => p);
    expect(points).toEqual([3, 2, 1]);
  });

  it("never lets bots advance in a bracket", () => {
    // Slots 0-7; slots 6 and 7 are bots, and score the most
    let schedule = newSchedule("bracket", 8, 2, { bots: [6, 7] });
    schedule = playActiveRound(schedule, bySlot);
    const final = schedule.rounds[1].games[0].slots;
    expect(final).not.toContain(6);
    expect(final).not.toContain(7);
    expect(final).toHaveLength(4);
    schedule = playActiveRound(schedule, bySlot);
    expect(schedule.winner).toBe(5);
  });

  it("advances fewer from a game with fewer than two players", () => {
    // In a game with one player and three bots, only the player advances
    let schedule = newSchedule("bracket", 8, 2, { bots: [] });
    const [game] = schedule.rounds[0].games;
    const bots = game.slots.slice(1);
    schedule = { ...schedule, slots: schedule.slots.map((h, s) => (bots.includes(s) ? null : h)) };
    schedule = playActiveRound(schedule, bySlot);
    expect(schedule.rounds[1].games.flatMap(({ slots }) => slots)).toHaveLength(3);
  });

  it("never names a bot the winner, or puts one into a combination's bracket", () => {
    const allBots = newSchedule("bracket", 4, 1, { bots: [0, 1, 2, 3] });
    expect(playOut(allBots, bySlot).winner).toBeNull();

    let combination = newSchedule("combination", 8, 4, { bots: [7] });
    for (let round = 1; round <= 3; round += 1) combination = playActiveRound(combination, bySlot);
    expect(combination.bracketEntrants).toHaveLength(4);
    expect(combination.bracketEntrants).not.toContain(7);
    // Bots still appear in the standings
    expect(scheduleStandings(combination).map(({ slot }) => slot)).toContain(7);
  });

  it("settles a tie for second by mini-games won, then tournament points", () => {
    const schedule = newSchedule("bracket", 8, 2);
    const [game] = schedule.rounds[0].games;
    const [a, b, c, d] = game.slots;
    const tie = (minigames: Record<number, number>) =>
      seatsOf(schedule, game.slots, (slot) => ({
        stars: slot === a ? 5 : slot === d ? 0 : 3,
        coins: 10,
        minigamesWon: minigames[slot] ?? 0,
      }));
    const totals = tallyRounds(8, [], 4);
    const order = tieBreakOrder(8, schedule.seed);
    const isBot = () => false;

    // b and c tie for second on stars and coins; c won more mini-games
    let recorded = withGameResult(schedule, 1, 0, tie({ [c]: 2, [b]: 1 }));
    expect(rankSeats(tie({})).filter(({ rank }) => rank === 2)).toHaveLength(2);
    expect(gameAdvancers(recorded.rounds[0].games[0], isBot, totals, order)).toEqual([a, c]);

    // Equal mini-games too: more tournament points goes through
    recorded = withGameResult(schedule, 1, 0, tie({}));
    const withPoints = totals.map((total) => (total.slot === b ? { ...total, points: 5 } : total));
    expect(gameAdvancers(recorded.rounds[0].games[0], isBot, withPoints, order)).toEqual([a, b]);

    // Equal everything: the seeded tie-break order decides, the same way every time
    const advanced = gameAdvancers(recorded.rounds[0].games[0], isBot, totals, order);
    expect(advanced).toHaveLength(2);
    expect(advanced[1]).toBe(order[b] < order[c] ? b : c);
  });

  it("settles a tie at a combination's cutoff by standings, then the seeded order", () => {
    // Everyone ties every game: who advances comes only from the seeded order
    let schedule = newSchedule("combination", 8, 4, { seed: 11 });
    for (let round = 1; round <= 3; round += 1) schedule = playActiveRound(schedule, () => ({}));
    const order = tieBreakOrder(8, 11);
    const expected = [...Array(8).keys()].sort((a, b) => order[a] - order[b]).slice(0, 4);
    expect(schedule.bracketEntrants).toEqual(expected);
  });

  it("hands a leaving player's slot to their replacement, or to a bot", () => {
    let schedule = playActiveRound(newSchedule("roundRobin", 8, 3), bySlot);
    const pointsBefore = scheduleStandings(schedule).find(({ slot }) => slot === 3)!.points;

    schedule = withSlotHolder(schedule, "u3", "newcomer");
    expect(schedule.slots[3]).toBe("newcomer");
    expect(scheduleStandings(schedule).find(({ slot }) => slot === 3)!.points).toBe(pointsBefore);

    schedule = withSlotHolder(schedule, "u5", null);
    expect(schedule.slots[5]).toBeNull();
    expect(withSlotHolder(schedule, "nobody", "x")).toBe(schedule);
  });

  it("won't complete a round until every game has a result", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    expect(() => completeRound(schedule, 1, NOW)).toThrow(
      "Round 1 still has games without a result (game 0, 1)",
    );
    const one = withGameResult(
      schedule,
      1,
      0,
      seatsOf(schedule, schedule.rounds[0].games[0].slots, bySlot),
    );
    expect(() => completeRound(one, 1, NOW)).toThrow("still has a game without a result (game 1)");
  });

  it("lets an organizer abandon a game that won't finish", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    const abandoned = withAbandonedGame(schedule, 1, 1, null);
    const { result } = abandoned.rounds[0].games[1];
    expect(result?.status).toBe("abandoned");
    // With no score to go on, every seat ties for first
    expect(result?.placements.every(({ rank }) => rank === 1)).toBe(true);
    expect(() => withAbandonedGame(abandoned, 1, 1, null)).toThrow("already has a result");
  });

  it("records a result once, and won't let it change", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    const { slots } = schedule.rounds[0].games[0];
    const recorded = withGameResult(schedule, 1, 0, seatsOf(schedule, slots, bySlot));
    expect(withGameResult(recorded, 1, 0, seatsOf(schedule, slots, bySlot))).toBe(recorded);
    expect(() =>
      withGameResult(
        recorded,
        1,
        0,
        seatsOf(schedule, slots, (slot) => ({ stars: 9 - slot })),
      ),
    ).toThrow("already has a result");
  });

  it("checks that a result's seats match the game", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    const { slots } = schedule.rounds[0].games[0];
    const other = schedule.rounds[0].games[1].slots;
    expect(() => withGameResult(schedule, 1, 0, seatsOf(schedule, other, bySlot))).toThrow(
      "The game's contestants are slots",
    );
    expect(() => withGameResult(schedule, 1, 0, seatsOf(schedule, slots, bySlot).slice(1))).toThrow(
      "A game has 4 seats, but 3 were given",
    );
    expect(() => withGameResult(schedule, 2, 0, seatsOf(schedule, slots, bySlot))).toThrow(
      "Round 2 isn't being played",
    );
    expect(() => withGameResult(schedule, 9, 0, [])).toThrow("There is no round 9");
  });

  it("completes each round only once, in order", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    const done = playActiveRound(schedule, bySlot);
    expect(() => completeRound(done, 1, NOW)).toThrow("Round 1 is already complete");
    expect(() => completeRound(done, 3, NOW)).toThrow("Round 3 hasn't started");
  });
});

describe("seededRandom", () => {
  it("gives the same numbers for the same seed", () => {
    const a = seededRandom(5);
    const b = seededRandom(5);
    const numbers = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(numbers);
    expect(numbers.every((n) => n >= 0 && n < 1)).toBe(true);
  });
});

describe("scheduleProgression", () => {
  /** Random scores, the same for the same seed */
  const randomScores = (seed: number) => {
    const random = seededRandom(seed);
    return () => ({
      stars: Math.floor(random() * 4),
      coins: Math.floor(random() * 30),
      minigamesWon: Math.floor(random() * 3),
    });
  };

  /** Each round's game sizes, as the rounds were made */
  const shapes = (rounds: TournamentScheduleRecord["rounds"]) =>
    rounds.map(({ round, games }) => ({ round, gameSizes: games.map((g) => g.slots.length) }));

  /**
   * Plays a tournament through, checking at every step that the progression
   * predicted what completing each round did
   */
  function checkPlayedOut(
    format: TournamentFormat,
    playerCount: number,
    bots: number[],
    seed: number,
  ) {
    const roundCount = getMinimumRoundCount(format, playerCount, 4);
    let schedule = newSchedule(format, playerCount, roundCount, { bots, seed });
    const score = randomScores(seed);
    for (let guard = 0; !schedule.completedAt && guard < 20; guard += 1) {
      const predicted = scheduleProgression(schedule).upcomingRounds;
      const active = schedule.rounds.find(({ status }) => status === "active")!;
      active.games.forEach((game, index) => {
        schedule = withGameResult(
          schedule,
          active.round,
          index,
          seatsOf(schedule, game.slots, score),
        );
      });
      const advancing = scheduleProgression(schedule).advancing.filter(
        ({ round }) => round === active.round,
      );
      const made = schedule.rounds.length;
      schedule = completeRound(schedule, active.round, NOW);

      // Every game of a bracket round with a result says who advances...
      if (active.phase === "bracket") {
        expect(advancing.map(({ game }) => game)).toEqual(active.games.map((_, i) => i));
        const next = schedule.rounds.find(({ round }) => round === active.round + 1);
        if (next) {
          // ...and exactly they make up the next round
          const advanced = advancing.flatMap(({ slots }) => slots).sort((a, b) => a - b);
          expect(next.games.flatMap(({ slots }) => slots).sort((a, b) => a - b)).toEqual(advanced);
        } else if (active.games.length === 1) {
          // ...or, in the final, the first of them wins
          expect(schedule.winner).toBe(advancing[0]?.slots[0] ?? null);
        }
      }
      // The next round made is the one predicted
      const newRounds = schedule.rounds.slice(made);
      expect(shapes(newRounds)).toEqual(
        predicted.slice(0, newRounds.length).map(({ round, gameSizes }) => ({ round, gameSizes })),
      );
    }
    expect(schedule.completedAt).toBeDefined();
    // Once it's over, nothing is still to come, and who advanced doesn't change
    const final = scheduleProgression(schedule);
    expect(final.upcomingRounds).toEqual([]);
    return { schedule, final };
  }

  it.each([
    ["bracket", 5, []],
    ["bracket", 8, []],
    ["bracket", 13, [2, 7]],
    ["bracket", 16, []],
    ["bracket", 24, [0, 1, 2]],
    ["combination", 9, []],
    ["combination", 16, [3]],
    ["combination", 17, []],
    ["combination", 24, [5, 6, 7, 8]],
  ] as const)(
    "predicts a %s of %s contestants (bots in %j) round by round",
    (format, count, bots) => {
      for (const seed of [1, 2, 3]) checkPlayedOut(format, count, [...bots], seed);
    },
  );

  it("predicts every bracket round from the start", () => {
    const schedule = newSchedule("bracket", 16, getMinimumRoundCount("bracket", 16, 4));
    expect(scheduleProgression(schedule)).toEqual({
      advancing: [],
      upcomingRounds: [
        { round: 2, phase: "bracket", gameSizes: [4, 4] },
        { round: 3, phase: "bracket", gameSizes: [4] },
      ],
    });
  });

  it("sends a combination's round robin advancers into its first bracket round", () => {
    const schedule = newSchedule("combination", 16, getMinimumRoundCount("combination", 16, 4));
    const progression = scheduleProgression(schedule);
    expect(progression.bracketEntrantCount).toBe(combinationAdvancerCount(16, 4));
    expect(progression.upcomingRounds[0]).toEqual({
      round: schedule.roundRobinRounds + 1,
      phase: "bracket",
      gameSizes: bracketGroupSizes(combinationAdvancerCount(16, 4), 4),
    });
    const { schedule: played } = checkPlayedOut("combination", 16, [], 4);
    expect(played.bracketEntrants).toHaveLength(progression.bracketEntrantCount!);
  });

  it("never seats more bracket entrants than there are players", () => {
    // 16 contestants send 8 into the bracket, but only 3 of them are players
    const bots = [...Array(13).keys()];
    const schedule = newSchedule("combination", 16, getMinimumRoundCount("combination", 16, 4), {
      bots,
    });
    expect(scheduleProgression(schedule).upcomingRounds).toEqual([
      { round: schedule.roundRobinRounds + 1, phase: "bracket", gameSizes: [3] },
    ]);
  });

  it("has nobody advance, and no rounds to come, in a round robin", () => {
    const schedule = newSchedule("roundRobin", 8, 3);
    expect(scheduleProgression(schedule)).toEqual({ advancing: [], upcomingRounds: [] });
    expect(scheduleProgression(playOut(schedule, bySlot))).toEqual({
      advancing: [],
      upcomingRounds: [],
    });
  });

  it("only says who advances from games with a result", () => {
    let schedule = newSchedule("bracket", 8, 2);
    const [first] = schedule.rounds[0].games;
    schedule = withGameResult(schedule, 1, 0, seatsOf(schedule, first.slots, bySlot));
    const { advancing } = scheduleProgression(schedule);
    expect(advancing).toEqual([
      { round: 1, game: 0, slots: [...first.slots].sort((a, b) => b - a).slice(0, 2) },
    ]);
  });

  it("has nothing to show for a schedule with no rounds", () => {
    const schedule = { ...newSchedule("combination", 16, 7), rounds: [] };
    expect(scheduleProgression(schedule)).toEqual({
      advancing: [],
      upcomingRounds: [],
      bracketEntrantCount: 8,
    });
  });

  it("keeps who advanced from earlier rounds as later rounds are played", () => {
    let schedule = newSchedule("bracket", 16, 3);
    schedule = playActiveRound(schedule, bySlot);
    const firstRound = scheduleProgression(schedule).advancing;
    schedule = playActiveRound(schedule, (slot) => ({ stars: 16 - slot }));
    expect(scheduleProgression(schedule).advancing.filter(({ round }) => round === 1)).toEqual(
      firstRound,
    );
  });
});
