import { describe, expect, it } from "vitest";
import type { TournamentFormat, TournamentScheduleInfo } from "@gamenite/shared";
import {
  placeName,
  type RoundPosition,
  roundElementId,
  tournamentRoundsView,
} from "../../client/src/util/tournamentRounds.ts";
import {
  buildSchedule,
  completeRound,
  getMinimumRoundCount,
  scheduleProgression,
  type SeatScore,
  withGameResult,
} from "../src/services/tournamentFormat.ts";
import { type TournamentScheduleRecord } from "../src/models.ts";

/*
 * The client's layout of a tournament's rounds (`client/src/util/tournamentRounds.ts`),
 * checked against schedules made and played by the server's own scheduling.
 */

const NOW = new Date("2026-12-03T12:00:00Z");

/** A schedule whose players are "u0", "u1", ..., except the slots in `bots` */
function newSchedule(
  format: TournamentFormat,
  playerCount: number,
  bots: number[] = [],
  roundCount = getMinimumRoundCount(format, playerCount, 4),
): TournamentScheduleRecord {
  return {
    format,
    seed: 42,
    playersPerGame: 4,
    slots: [...Array(playerCount).keys()].map((slot) => (bots.includes(slot) ? null : `u${slot}`)),
    ...buildSchedule(format, playerCount, 4, roundCount, {}, 42),
    startedAt: NOW.toISOString(),
  };
}

/** The schedule as the server sends it: each slot's holder, and the progression */
function info(
  schedule: TournamentScheduleRecord,
  { progression = true }: { progression?: boolean } = {},
): TournamentScheduleInfo {
  return {
    format: schedule.format,
    seed: schedule.seed,
    playersPerGame: schedule.playersPerGame,
    slots: schedule.slots.map((userId, slot) => ({
      slot,
      user: userId === null ? null : { username: userId, display: `User ${slot}`, createdAt: NOW },
    })),
    roundRobinRounds: schedule.roundRobinRounds,
    bracketRounds: schedule.bracketRounds,
    rounds: schedule.rounds,
    ...(schedule.bracketEntrants ? { bracketEntrants: schedule.bracketEntrants } : {}),
    standings: [],
    done: schedule.completedAt !== undefined,
    ...(schedule.winner !== undefined ? { winner: schedule.winner } : {}),
    ...(progression ? { progression: scheduleProgression(schedule) } : {}),
  };
}

/** Records every game of the active round: slot s scores s stars, so higher slots win */
function reportRound(schedule: TournamentScheduleRecord): TournamentScheduleRecord {
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  let updated = schedule;
  active.games.forEach(({ slots }, game) => {
    const seats: SeatScore[] = [
      ...slots.map((slot) => ({ slot, stars: slot, coins: 0, minigamesWon: 0 })),
      ...Array.from({ length: 4 - slots.length }, () => ({
        slot: null,
        stars: 0,
        coins: 0,
        minigamesWon: 0,
      })),
    ];
    updated = withGameResult(updated, active.round, game, seats);
  });
  return updated;
}

/** Records and completes the active round */
function playRound(schedule: TournamentScheduleRecord): TournamentScheduleRecord {
  const active = schedule.rounds.find(({ status }) => status === "active")!;
  return completeRound(reportRound(schedule), active.round, NOW);
}

type Seated = Extract<RoundPosition, { slot: number }>;
const seated = (position: RoundPosition): position is Seated => "slot" in position;

/** Every seated position in a round, by slot */
function positionsOf(view: ReturnType<typeof tournamentRoundsView>, round: number) {
  const column = view.rounds.find((r) => r.round === round)!;
  return new Map(
    column.games.flatMap(({ positions }) => positions.filter(seated).map((p) => [p.slot, p])),
  );
}

describe("tournamentRoundsView", () => {
  it("seats a new bracket's players, with empty positions in the rounds to come", () => {
    const schedule = newSchedule("bracket", 8, [4, 5, 6, 7]);
    const view = tournamentRoundsView(info(schedule), "u2");

    expect(view.rounds.map(({ round, status }) => [round, status])).toEqual([
      [1, "active"],
      [2, "upcoming"],
    ]);
    // Every made game seats exactly its scheduled slots, in order
    view.rounds[0].games.forEach((game, index) => {
      expect(game.status).toBe("playing");
      expect(game.positions.filter(seated).map(({ slot }) => slot)).toEqual(
        schedule.rounds[0].games[index].slots,
      );
    });
    const final = view.rounds[1].games;
    expect(final).toHaveLength(1);
    expect(final[0].status).toBe("waiting");
    expect(final[0].positions.every(({ kind }) => kind === "empty")).toBe(true);

    // People, bots, and the current user
    const first = positionsOf(view, 1);
    expect(first.get(2)).toMatchObject({ kind: "player", isYou: true, outcome: "playing" });
    expect(first.get(0)).toMatchObject({ kind: "player", isYou: false, botNumber: null });
    expect(first.get(4)).toMatchObject({ kind: "bot", user: null, botNumber: 1 });
    expect(first.get(7)).toMatchObject({ kind: "bot", botNumber: 4 });
    expect(view.currentRound).toBe(1);
    expect(view.yourGame).toEqual({
      round: 1,
      game: schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(2)),
    });
    expect(view.isContestant).toBe(true);
    expect(view.eliminatedIn).toBeNull();
  });

  it("fills a game's other seats with bots", () => {
    // 6 contestants play two games of 3, each with a seat filler
    const view = tournamentRoundsView(info(newSchedule("roundRobin", 6)), "u0");
    for (const game of view.rounds[0].games) {
      expect(game.positions.map(({ kind }) => kind)).toEqual([
        "player",
        "player",
        "player",
        "seatFiller",
      ]);
    }
    // A round that hasn't started yet is waiting
    expect(view.rounds[1].games[0].status).toBe("waiting");
  });

  it("marks who advances and who is eliminated once a game has a result", () => {
    const schedule = reportRound(newSchedule("bracket", 8, [4, 5, 6, 7]));
    const view = tournamentRoundsView(info(schedule), "u0");
    const advancing = scheduleProgression(schedule).advancing.flatMap(({ slots }) => slots);

    expect(view.rounds[0].games.every(({ status }) => status === "finished")).toBe(true);
    for (const [slot, position] of positionsOf(view, 1)) {
      expect(position.outcome).toBe(advancing.includes(slot) ? "advances" : "eliminated");
      // The next round isn't made until this one is completed
      expect(position.next).toBeNull();
    }
    // Bots never advance
    expect(positionsOf(view, 1).get(4)?.outcome).toBe("eliminated");
  });

  it("says where advancers go, and where they came from, once the round is completed", () => {
    const schedule = playRound(newSchedule("bracket", 16));
    const view = tournamentRoundsView(info(schedule), "u15");
    const secondRound = schedule.rounds[1];

    for (const [slot, position] of positionsOf(view, 1)) {
      const nextGame = secondRound.games.findIndex(({ slots }) => slots.includes(slot));
      if (nextGame < 0) {
        expect(position).toMatchObject({ outcome: "eliminated", next: null });
      } else {
        expect(position).toMatchObject({ outcome: "advances", next: { round: 2, game: nextGame } });
        const from = schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(slot));
        expect(positionsOf(view, 2).get(slot)?.from).toEqual({ round: 1, game: from });
      }
    }
    // The first round's players came from nowhere in particular
    for (const position of positionsOf(view, 1).values()) expect(position.from).toBeNull();
    expect(view.currentRound).toBe(2);
    expect(view.rounds.map(({ status }) => status)).toEqual(["complete", "active", "upcoming"]);
  });

  it("tells a knocked-out player where they were eliminated", () => {
    const schedule = playRound(newSchedule("bracket", 16));
    // Slot 0 scores least, so is knocked out in round 1
    const view = tournamentRoundsView(info(schedule), "u0");
    const game = schedule.rounds[0].games.findIndex(({ slots }) => slots.includes(0));
    expect(view.yourGame).toBeNull();
    expect(view.eliminatedIn).toEqual({ round: 1, game });
    expect(view.isContestant).toBe(true);
  });

  it("crowns the winner of a finished bracket", () => {
    let schedule = newSchedule("bracket", 8);
    while (!schedule.completedAt) schedule = playRound(schedule);
    const view = tournamentRoundsView(info(schedule), `u${schedule.winner}`);
    const final = positionsOf(view, schedule.rounds.length);
    expect(final.get(schedule.winner!)).toMatchObject({ outcome: "winner", isYou: true });
    expect(
      [...final.values()].filter(({ outcome }) => outcome === "eliminated").length,
    ).toBeGreaterThan(0);
    expect(view.currentRound).toBeNull();
    expect(view.yourGame).toBeNull();
    expect(view.eliminatedIn).toBeNull();
    expect(view.rounds.some(({ status }) => status === "upcoming")).toBe(false);
  });

  it("has nobody advance or get eliminated in a round robin, and crowns its winner", () => {
    let schedule = playRound(newSchedule("roundRobin", 8, [], 3));
    let view = tournamentRoundsView(info(schedule), "u1");
    for (const round of view.rounds) {
      for (const position of positionsOf(view, round.round).values()) {
        expect(position).toMatchObject({ outcome: "playing", next: null, from: null });
      }
    }
    expect(view.rounds).toHaveLength(3);

    while (!schedule.completedAt) schedule = playRound(schedule);
    view = tournamentRoundsView(info(schedule), "u1");
    const outcomes = [...positionsOf(view, 3).values()].map(({ outcome }) => outcome);
    expect(outcomes.filter((outcome) => outcome === "winner")).toHaveLength(1);
  });

  it("sends a combination's round robin entrants into the bracket", () => {
    let schedule = newSchedule("combination", 16, [12, 13, 14, 15]);
    let view = tournamentRoundsView(info(schedule), "u3");
    const firstBracket = schedule.roundRobinRounds + 1;
    // Before the round robin ends, the bracket's positions are empty
    const bracket = view.rounds.find(({ round }) => round === firstBracket)!;
    expect(bracket).toMatchObject({ phase: "bracket", status: "upcoming" });
    expect(bracket.games.flatMap(({ positions }) => positions).every((p) => !seated(p))).toBe(true);

    for (let round = 0; round < schedule.roundRobinRounds; round += 1) {
      schedule = playRound(schedule);
    }
    view = tournamentRoundsView(info(schedule), "u3");
    const entrants = schedule.bracketEntrants!;
    const lastRoundRobin = positionsOf(view, schedule.roundRobinRounds);
    for (const [slot, position] of lastRoundRobin) {
      if (entrants.includes(slot)) {
        expect(position.outcome).toBe("advances");
        expect(position.next?.round).toBe(firstBracket);
        expect(positionsOf(view, firstBracket).get(slot)?.from?.round).toBe(
          schedule.roundRobinRounds,
        );
      } else {
        expect(position).toMatchObject({ outcome: "eliminated", next: null });
      }
    }
    // Earlier round robin rounds don't say who advances
    for (const position of positionsOf(view, 1).values()) expect(position.outcome).toBe("playing");
    // Slot 3 scores too little to make the bracket
    expect(entrants).not.toContain(3);
    expect(view.eliminatedIn?.round).toBe(schedule.roundRobinRounds);
  });

  it("fills seats with bots in a round to come that has fewer players than seats", () => {
    // Only 3 of the 16 are players, so the bracket's one game seats 3 and a bot
    const schedule = newSchedule("combination", 16, [...Array(13).keys()]);
    const view = tournamentRoundsView(info(schedule), "u13");
    const bracket = view.rounds.find(({ status }) => status === "upcoming")!;
    expect(bracket.games[0].positions.map(({ kind }) => kind)).toEqual([
      "empty",
      "empty",
      "empty",
      "seatFiller",
    ]);
  });

  it("places someone who isn't a contestant nowhere", () => {
    const view = tournamentRoundsView(info(newSchedule("bracket", 8)), "spectator");
    expect(view).toMatchObject({
      yourGame: null,
      eliminatedIn: null,
      isContestant: false,
      currentRound: 1,
    });
    for (const position of positionsOf(view, 1).values()) expect(position.isYou).toBe(false);
  });

  it("still shows the rounds from a server that doesn't send the progression", () => {
    const schedule = reportRound(newSchedule("bracket", 8));
    const view = tournamentRoundsView(info(schedule, { progression: false }), "u0");
    // Without it, nobody is known to advance, and no rounds are known to come
    expect(view.rounds).toHaveLength(1);
    for (const position of positionsOf(view, 1).values()) expect(position.outcome).toBe("playing");
  });
});

describe("placeName and roundElementId", () => {
  it("names a game for people, from 1", () => {
    expect(placeName({ round: 2, game: 0 })).toBe("Round 2, Game 1");
  });

  it("gives rounds and games their own element ids", () => {
    expect(roundElementId(3)).toBe("tournament-round-3");
    expect(roundElementId(3, 1)).toBe("tournament-round-3-game-1");
  });
});
