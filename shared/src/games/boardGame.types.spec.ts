import { describe, expect, it } from "vitest";
import { boardGameShortestDistance } from "./boardGame.types.ts";

describe("boardGameShortestDistance", () => {
  it("is zero from a space to itself", () => {
    expect(boardGameShortestDistance(5, 5, 24)).toBe(0);
  });

  it("counts the way that doesn't wrap, when it is shorter", () => {
    expect(boardGameShortestDistance(2, 5, 24)).toBe(3);
    expect(boardGameShortestDistance(5, 2, 24)).toBe(3);
  });

  it("goes around the end of the board when that is shorter", () => {
    expect(boardGameShortestDistance(1, 22, 24)).toBe(3);
    expect(boardGameShortestDistance(23, 0, 24)).toBe(1);
  });

  it("is half the board for opposite spaces", () => {
    expect(boardGameShortestDistance(0, 12, 24)).toBe(12);
  });

  it("rejects a board with no spaces, or a fractional size", () => {
    expect(() => boardGameShortestDistance(0, 0, 0)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(0, 0, 2.5)).toThrow("invalid board positions");
  });

  it("rejects spaces that are not on the board", () => {
    expect(() => boardGameShortestDistance(-1, 3, 24)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(24, 3, 24)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(1.5, 3, 24)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(3, -1, 24)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(3, 24, 24)).toThrow("invalid board positions");
    expect(() => boardGameShortestDistance(3, 1.5, 24)).toThrow("invalid board positions");
  });
});
