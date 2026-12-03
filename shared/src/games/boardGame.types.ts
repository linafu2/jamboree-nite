import { z } from "zod";
import { type MiniGameTournamentRound, zMiniGameTournamentRound } from "./miniGameLevels.ts";

export const BOARD_GAME_PLAYER_COUNT = 4 as const;
export const BOARD_GAME_STARTING_COINS = 10 as const;
export const BOARD_GAME_STAR_COST = 20 as const;
export const BOARD_GAME_MINIGAME_REWARD = 10 as const;
export const BOARD_GAME_SPACE_COUNT = 24 as const;
export const BOARD_GAME_DIE_SIDES = 10 as const;
export const BOARD_GAME_ROLL_ANIMATION_MS = 2500 as const;
export const BOARD_GAME_BOT_CHOICE_DELAY_MS = 4500 as const;
export const BOARD_GAME_BOT_ACTION_DELAY_MS = 1500 as const;
export const BOARD_GAME_DIRECTION_REVEAL_MS = 1500 as const;
export const BOARD_GAME_MOVEMENT_STEP_MS = 220 as const;
export const BOARD_GAME_LANDING_DELAY_MS = 4000 as const;
export const BOARD_GAME_STAR_PURCHASE_ANIMATION_MS = 3600 as const;
export const BOARD_GAME_MINIGAME_TUTORIAL_SECONDS = 5 as const;
export const BOARD_GAME_MINIGAME_DURATION_SECONDS = 15 as const;
export const BOARD_GAME_LUMBER_WAVE_MS = 3000 as const;
export const BOARD_GAME_LUMBER_MOVE_STEP = 5 as const;
export const BOARD_GAME_LUMBER_PLAYER_GAP = 15 as const;
export const BOARD_GAME_LUMBER_LOG_RADIUS = 23 as const;
export const BOARD_GAME_LUMBER_X_MIN = 35 as const;
export const BOARD_GAME_LUMBER_X_MAX = 85 as const;
export const BOARD_GAME_LUMBER_LOG_START_X = 400 as const;
export const BOARD_GAME_LUMBER_LOG_END_X = 18 as const;
export const BOARD_GAME_LUMBER_HIT_WIDTH = 17 as const;
export const BOARD_GAME_FISH_VALUES = [1, 2, 4] as const;
export const BOARD_GAME_FISH_BITE_WINDOWS_MS = [1500, 1000, 600] as const;
export const BOARD_GAME_FISH_REEL_GRACE_MS = 350 as const;
export const BOARD_GAME_FISH_TYPES = [0, 1, 2, 0, 1, 2] as const;

export function boardGameShortestDistance(from: number, to: number, spaceCount: number): number {
  if (
    !Number.isInteger(spaceCount) ||
    spaceCount <= 0 ||
    !Number.isInteger(from) ||
    from < 0 ||
    from >= spaceCount ||
    !Number.isInteger(to) ||
    to < 0 ||
    to >= spaceCount
  ) {
    throw new Error("Cannot calculate distance for invalid board positions");
  }
  const distance = Math.abs(to - from);
  return Math.min(distance, spaceCount - distance);
}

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
  "movement-choice",
  "landing",
  "star-choice",
  "star-purchase",
  "minigame",
  "minigame-results",
  "finished",
]);
export type BoardGamePhase = z.infer<typeof zBoardGamePhase>;

export const zBoardGameSpaceKind = z.enum(["blue", "red"]);
export type BoardGameSpaceKind = z.infer<typeof zBoardGameSpaceKind>;

export const zBoardGameCharacterId = z.enum([
  "mario",
  "luigi",
  "peach",
  "daisy",
  "wario",
  "waluigi",
  "yoshi",
  "rosalina",
  "donkey-kong",
  "toad",
  "toadette",
  "bowser",
  "monty-mole",
  "boo",
]);
export type BoardGameCharacterId = z.infer<typeof zBoardGameCharacterId>;
export const boardGameCharacterLabels: Record<BoardGameCharacterId, string> = {
  mario: "Mario",
  luigi: "Luigi",
  peach: "Princess Peach",
  daisy: "Princess Daisy",
  wario: "Wario",
  waluigi: "Waluigi",
  yoshi: "Yoshi",
  rosalina: "Rosalina",
  "donkey-kong": "Donkey Kong",
  toad: "Toad",
  toadette: "Toadette",
  bowser: "Bowser",
  "monty-mole": "Monty Mole",
  boo: "Boo",
};

/**
 * A board game's settings in its lobby. `tournament` is only set for a board
 * game played for a tournament round: its mini-games then get harder as the
 * tournament goes on (see `miniGameLevels.ts`). Without it, mini-games are
 * picked at random, as they always have been.
 */
export const zBoardGameLobbyConfig = zBoardGameSetup.extend({
  characterIds: z.array(zBoardGameCharacterId.nullable()).length(BOARD_GAME_PLAYER_COUNT),
  botCount: zBoardGameBotCount,
  tournament: zMiniGameTournamentRound.optional(),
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

export type BoardGameBonusCategory = "minigame" | "rich" | "eventful" | "sightseer" | "slowpoke";
export type BoardGameFinaleStage = "pre-bonus" | "bonus-1" | "bonus-2" | "standings" | "podium";
export interface BoardGameMatchStats {
  minigamesWon: number;
  spacesTraveled: number;
  blueLandings: number;
  redLandings: number;
  peakCoins: number;
}
export interface BoardGameFinale {
  stage: BoardGameFinaleStage;
  basePlayers: { stars: number; coins: number }[];
  stats: BoardGameMatchStats[];
  bonuses: { category: BoardGameBonusCategory; winners: number[] }[];
}

export interface BoardGameMiniGameState {
  kind: BoardGameMiniGameKind;
  round: number;
  startedAt: number;
  scores: number[];
  completed: boolean[];
  ready: boolean[];
  hazardLane: number | null;
  botTargetScores?: number[];
  fishingBots?: ({ nextActionAt: number } | null)[];
  fishing?: {
    casts: ({ fish: number; biteAt: number; expiresAt: number } | null)[];
    feedback: ({ fish: number; caught: boolean; at: number; reason?: "occupied" } | null)[];
  };
  lumber?: {
    positions: number[];
    horizontalPositions?: number[];
    lastUpdateAt?: number;
    lanes?: number[];
    alive: boolean[];
    wave: number;
    botsMoved: boolean;
    botStep?: number;
  };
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
  selectedDirection?: -1 | 1 | null;
  directionSelectedAt?: number;
  landingStartedAt?: number;
  starPurchaseStartedAt?: number;
  miniGame: BoardGameMiniGameState | null;
  activityLog: BoardGameLogEntry[];
  finale?: BoardGameFinale;
  /** For a board game played for a tournament round: which round, for its mini-games */
  tournament?: MiniGameTournamentRound;
}

/** What players see of a board game: not who is who, upcoming bot moves, or the mini-game seed */
export type BoardGameView = Omit<BoardGameState, "playerIds" | "miniGame" | "tournament"> & {
  miniGame: Omit<BoardGameMiniGameState, "botTargetScores" | "fishingBots"> | null;
};

export const zBoardGameAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("selectCharacter"), characterId: zBoardGameCharacterId }),
  z.object({ type: z.literal("setRounds"), rounds: zBoardGameRoundCount }),
  z.object({ type: z.literal("roll") }),
  z.object({ type: z.literal("finishLanding") }),
  z.object({ type: z.literal("finishDirection") }),
  z.object({ type: z.literal("finishStarPurchase") }),
  z.object({
    type: z.literal("botSelectDirection"),
    direction: z.union([z.literal(-1), z.literal(1)]),
  }),
  z.object({
    type: z.literal("chooseDirection"),
    direction: z.union([z.literal(-1), z.literal(1)]),
  }),
  z.object({ type: z.literal("buyStar"), purchase: z.boolean() }),
  z.object({ type: z.literal("digClick") }),
  z.object({
    type: z.literal("fishingCast"),
    fish: z.int().gte(0).lt(BOARD_GAME_FISH_TYPES.length),
    round: z.int().positive(),
  }),
  z.object({ type: z.literal("fishingReel"), round: z.int().positive() }),
  z.object({
    type: z.literal("lumberMove"),
    direction: z.union([z.literal(-1), z.literal(1)]),
    axis: z.enum(["horizontal", "vertical"]).optional(),
    round: z.int().positive(),
  }),
  z.object({ type: z.literal("minigameTick"), round: z.int().positive() }),
  z.object({ type: z.literal("minigameFinish") }),
  z.object({ type: z.literal("minigameContinue") }),
  z.object({
    type: z.literal("finaleAdvance"),
    stage: z.enum(["pre-bonus", "bonus-1", "bonus-2", "standings"]),
  }),
]);
export type BoardGameAction = z.infer<typeof zBoardGameAction>;
