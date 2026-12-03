import { expect, describe, it } from "vitest";
import { zGameCreatePayload, zGuessMove, zNimMove } from "./game.types.ts";

describe("zNimMove", () => {
  it("accepts valid inputs", () => {
    expect(zNimMove.safeParse(1)).toStrictEqual({ success: true, data: 1 });
    expect(zNimMove.safeParse(2)).toStrictEqual({ success: true, data: 2 });
    expect(zNimMove.safeParse(3)).toStrictEqual({ success: true, data: 3 });
  });

  it("rejects invalid inputs", () => {
    expect(zNimMove.safeParse(0)).toMatchObject({ success: false });
    expect(zNimMove.safeParse(4)).toMatchObject({ success: false });
    expect(zNimMove.safeParse(null)).toMatchObject({ success: false });
  });
});

describe("zGuessMove", () => {
  it("accepts valid inputs", () => {
    expect(zGuessMove.safeParse(1)).toStrictEqual({ success: true, data: 1 });
    expect(zGuessMove.safeParse(2)).toStrictEqual({ success: true, data: 2 });
    expect(zGuessMove.safeParse(17)).toStrictEqual({ success: true, data: 17 });
    expect(zGuessMove.safeParse(100)).toStrictEqual({ success: true, data: 100 });
  });

  it("rejects invalid inputs", () => {
    expect(zGuessMove.safeParse(0)).toMatchObject({ success: false });
    expect(zGuessMove.safeParse(101)).toMatchObject({ success: false });
    expect(zGuessMove.safeParse(-4)).toMatchObject({ success: false });
    expect(zGuessMove.safeParse(undefined)).toMatchObject({ success: false });
    expect(zGuessMove.safeParse("55")).toMatchObject({ success: false });
  });
});

describe("zGameCreatePayload", () => {
  const lobby = (characterIds: (string | null)[]) => ({
    type: "jamboree",
    lobby: { rounds: 5, boardLayoutId: "classic", characterIds, botCount: 0 },
  });

  it("accepts the simple games by name", () => {
    expect(zGameCreatePayload.safeParse("nim").success).toBe(true);
    expect(zGameCreatePayload.safeParse("guess").success).toBe(true);
  });

  it("rejects a game it doesn't know", () => {
    expect(zGameCreatePayload.safeParse("chess").success).toBe(false);
  });

  it("accepts a new Jamboree lobby where nobody has picked a character", () => {
    expect(zGameCreatePayload.safeParse(lobby([null, null, null, null])).success).toBe(true);
  });

  it("rejects a new Jamboree lobby where a character is already picked", () => {
    expect(zGameCreatePayload.safeParse(lobby(["mario", null, null, null])).success).toBe(false);
  });
});
