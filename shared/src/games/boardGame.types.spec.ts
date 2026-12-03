import { describe, expect, it } from "vitest";
import { BOARD_GAME_SPACE_COUNT, boardGameShortestDistance } from "./boardGame.types.ts";

describe("boardGameShortestDistance", () => {
  it.each([
    [0, 0, 0],
    [0, 5, 5],
    [5, 0, 5],
    [0, 12, 12],
    [0, 13, 11],
    [2, 22, 4],
    [23, 0, 1],
  ])("goes from %s to %s in %s spaces, either way round the board", (from, to, distance) => {
    expect(boardGameShortestDistance(from, to, BOARD_GAME_SPACE_COUNT)).toBe(distance);
  });

  it("is the same in both directions", () => {
    for (let from = 0; from < BOARD_GAME_SPACE_COUNT; from += 1) {
      for (let to = 0; to < BOARD_GAME_SPACE_COUNT; to += 1) {
        expect(boardGameShortestDistance(from, to, BOARD_GAME_SPACE_COUNT)).toBe(
          boardGameShortestDistance(to, from, BOARD_GAME_SPACE_COUNT),
        );
      }
    }
  });

  it.each([
    ["a fractional board size", 0, 1, 2.5],
    ["an empty board", 0, 0, 0],
    ["a negative board size", 0, 0, -4],
    ["a fractional start", 1.5, 2, 24],
    ["a negative start", -1, 2, 24],
    ["a start off the board", 24, 2, 24],
    ["a fractional end", 1, 2.5, 24],
    ["a negative end", 1, -2, 24],
    ["an end off the board", 1, 24, 24],
  ])("rejects %s", (_, from, to, spaceCount) => {
    expect(() => boardGameShortestDistance(from, to, spaceCount)).toThrow(
      "Cannot calculate distance for invalid board positions",
    );
  });
});
