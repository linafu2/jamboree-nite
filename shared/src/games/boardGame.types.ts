import { z } from "zod";

export const BOARD_GAME_PLAYER_COUNT = 4 as const;
export const BOARD_GAME_STARTING_COINS = 10 as const;
export const BOARD_GAME_STAR_COST = 20 as const;
export const BOARD_GAME_MINIGAME_REWARD = 10 as const;
export const BOARD_GAME_SPACE_COUNT = 24 as const;
export const BOARD_GAME_DIE_SIDES = 10 as const;
export const BOARD_GAME_MINIGAME_TUTORIAL_SECONDS = 5 as const;
export const BOARD_GAME_MINIGAME_DURATION_SECONDS = 15 as const;

export const zBoardGameRoundCount = z.union([z.literal(5), z.literal(10), z.literal(15)]);
export type BoardGameRoundCount = z.infer<typeof zBoardGameRoundCount>;

export const zBoardGameBotCount = z.int().min(0).max(3).default(0);
export type BoardGameBotCount = z.infer<typeof zBoardGameBotCount>;

export const zBoardGamePosition = z.int().gte(0).lt(BOARD_GAME_SPACE_COUNT);
export type BoardGamePosition = z.infer<typeof zBoardGamePosition>;

export const zBoardGamePlayerIndex = z.int().gte(0).lt(BOARD_GAME_PLAYER_COUNT);
export type BoardGamePlayerIndex = z.infer<typeof zBoardGamePlayerIndex>;

export const zBoardGameDieRoll = z.int().gte(1).lte(BOARD_GAME_DIE_SIDES);
export type BoardGameDieRoll = z.infer<typeof zBoardGameDieRoll>;

export const zBoardGameSetup = z.object({
  rounds: zBoardGameRoundCount,
  boardLayoutId: z.string().min(1),
});

export const zBoardGamePhase = z.enum([
  "turn",
  "star-choice",
  "minigame",
  "minigame-results",
  "finished",
]);
export type BoardGamePhase = z.infer<typeof zBoardGamePhase>;

export const zBoardGameSpaceKind = z.enum(["blue", "red"]);
export type BoardGameSpaceKind = z.infer<typeof zBoardGameSpaceKind>;

export const zBoardGameCharacterId = z.enum(["mario", "luigi", "peach", "toad"]);
export type BoardGameCharacterId = z.infer<typeof zBoardGameCharacterId>;
export const boardGameCharacterLabels: Record<BoardGameCharacterId, string> = {
  mario: "Mario",
  luigi: "Luigi",
  peach: "Princess Peach",
  toad: "Toad",
};

export const zBoardGameLobbyConfig = zBoardGameSetup.extend({
  characterIds: z.array(zBoardGameCharacterId.nullable()).length(BOARD_GAME_PLAYER_COUNT),
  botCount: zBoardGameBotCount,
});
export type BoardGameLobbyConfig = z.infer<typeof zBoardGameLobbyConfig>;

export const zBoardGameMiniGameKind = z.enum(["digging", "fishing", "lumber-tumble"]);
export type BoardGameMiniGameKind = z.infer<typeof zBoardGameMiniGameKind>;

export type BoardGameSetup = z.infer<typeof zBoardGameSetup>;

export interface BoardGameSpace {
  index: BoardGamePosition;
  kind: BoardGameSpaceKind;
}

export interface BoardGamePlayerState {
  characterId: BoardGameCharacterId;
  position: BoardGamePosition;
  coins: number;
  stars: number;
  isBot: boolean;
}

export interface BoardGameMiniGameState {
  kind: BoardGameMiniGameKind;
  round: number;
  startedAt: number;
  scores: number[];
  completed: boolean[];
  ready: boolean[];
  hazardLane: number | null;
}

export type BoardGameLogEntry =
  | { round: number; playerIndex: BoardGamePlayerIndex; type: "roll"; value: BoardGameDieRoll }
  | {
      round: number;
      playerIndex: BoardGamePlayerIndex;
      type: "move";
      from: BoardGamePosition;
      to: BoardGamePosition;
    }
  | {
      round: number;
      playerIndex: BoardGamePlayerIndex;
      type: "coins";
      change: number;
      reason: "blue-space" | "red-space" | "star-purchase" | "minigame";
    }
  | {
      round: number;
      playerIndex: BoardGamePlayerIndex;
      type: "star";
      change: 1;
      reason: "purchase";
    }
  | {
      round: number;
      playerIndex: BoardGamePlayerIndex;
      type: "minigame";
      kind: BoardGameMiniGameKind;
      result: "win" | "tie" | "loss";
    };

export interface BoardGameState {
  phase: BoardGamePhase;
  round: number;
  totalRounds: BoardGameRoundCount;
  turnOrder: BoardGamePlayerIndex[];
  currentPlayerIndex: BoardGamePlayerIndex;
  playerIds: string[];
  players: BoardGamePlayerState[];
  spaces: BoardGameSpace[];
  starSpaceIndex: BoardGamePosition;
  lastRoll: BoardGameDieRoll | null;
  miniGame: BoardGameMiniGameState | null;
  activityLog: BoardGameLogEntry[];
}

export type BoardGameView = Omit<BoardGameState, "playerIds">;

export const zBoardGameAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("selectCharacter"), characterId: zBoardGameCharacterId }),
  z.object({ type: z.literal("setRounds"), rounds: zBoardGameRoundCount }),
  z.object({ type: z.literal("roll") }),
  z.object({ type: z.literal("buyStar"), purchase: z.boolean() }),
  z.object({ type: z.literal("digClick") }),
  z.object({ type: z.literal("fishingCast"), cast: z.int().gte(1).lte(3) }),
  z.object({ type: z.literal("lumberDodge"), lane: z.int().gte(0).lte(2) }),
  z.object({ type: z.literal("minigameFinish") }),
  z.object({ type: z.literal("minigameContinue") }),
]);
export type BoardGameAction = z.infer<typeof zBoardGameAction>;
