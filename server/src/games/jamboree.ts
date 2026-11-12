import { randomUUID } from "node:crypto";
import {
  BOARD_GAME_PLAYER_COUNT,
  BOARD_GAME_STARTING_COINS,
  BOARD_GAME_STAR_COST,
  BOARD_GAME_DIE_SIDES,
  type BoardGameCharacterId,
  type BoardGameLogEntry,
  type BoardGameSpace,
  type BoardGameState,
  type BoardGameView,
  zBoardGameAction,
  zBoardGameLobbyConfig,
} from "@gamenite/shared";
import { GameService } from "./gameServiceManager.ts";
import type { GameLogic } from "./gameLogic.ts";

const DEFAULT_CHARACTERS: BoardGameCharacterId[] = ["mario", "luigi", "peach", "toad"];
const SPACE_KINDS: BoardGameSpace["kind"][] = [
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
];

function randomStarSpace(excluding?: number) {
  const choices = SPACE_KINDS.flatMap((_, index) => (index === excluding ? [] : [index]));
  if (choices.length === 0) throw new Error("No available star spaces");
  const choiceIndex = Math.min(Math.floor(Math.random() * choices.length), choices.length - 1);
  return choices[choiceIndex];
}

function nextTurn(state: BoardGameState, playerIndex: number) {
  const turnOrderIndex = state.turnOrder.indexOf(playerIndex);
  if (turnOrderIndex < 0) return null;

  const nextTurnIndex = turnOrderIndex + 1;
  if (nextTurnIndex === state.turnOrder.length) {
    return { phase: "minigame" as const, currentPlayerIndex: playerIndex };
  }

  const nextPlayerIndex = state.turnOrder[nextTurnIndex];
  if (nextPlayerIndex === undefined) return null;
  return { phase: "turn" as const, currentPlayerIndex: nextPlayerIndex };
}

export const jamboreeLogic: GameLogic<BoardGameState, BoardGameView> = {
  minPlayers: BOARD_GAME_PLAYER_COUNT,
  maxPlayers: BOARD_GAME_PLAYER_COUNT,
  seatCount: (humanPlayerCount, configuration) =>
    humanPlayerCount + zBoardGameLobbyConfig.parse(configuration).botCount,
  autoStartWhenFull: false,
  hostOnlyStart: true,
  start: (numPlayers, configuration, playerIds = []) => {
    const lobby = zBoardGameLobbyConfig.parse(configuration);
    if (
      numPlayers < 1 ||
      playerIds.length !== numPlayers ||
      numPlayers + lobby.botCount !== BOARD_GAME_PLAYER_COUNT
    ) {
      throw new Error("Jamboree requires exactly four players");
    }

    const spaces: BoardGameSpace[] = SPACE_KINDS.map((kind, index) => ({ index, kind }));
    const botPlayerIds = Array.from({ length: lobby.botCount }, () => `bot:${randomUUID()}`);
    const seatIds = [...playerIds, ...botPlayerIds];
    return {
      phase: "turn",
      round: 1,
      totalRounds: lobby.rounds,
      turnOrder: [0, 1, 2, 3],
      currentPlayerIndex: 0,
      playerIds: seatIds,
      players: seatIds.map((_, index) => ({
        characterId: lobby.characterIds[index] ?? DEFAULT_CHARACTERS[index],
        position: 0,
        coins: BOARD_GAME_STARTING_COINS,
        stars: 0,
        isBot: index >= numPlayers,
      })),
      spaces,
      starSpaceIndex: randomStarSpace(),
      lastRoll: null,
      miniGame: null,
      activityLog: [],
    };
  },
  update: (state, payload, playerIndex) => {
    const action = zBoardGameAction.safeParse(payload);
    if (!action.success || playerIndex !== state.currentPlayerIndex) return null;

    const player = state.players[playerIndex];
    if (!player) return null;

    if (action.data.type === "roll") {
      if (state.phase !== "turn") return null;

      const roll = Math.floor(Math.random() * BOARD_GAME_DIE_SIDES) + 1;
      const position = (player.position + roll) % state.spaces.length;
      const space = state.spaces[position];
      if (!space) return null;

      const coinChange =
        space.kind === "blue" ? 3 : space.kind === "red" ? -Math.min(3, player.coins) : 0;
      const updatedPlayer = {
        ...player,
        position,
        coins: player.coins + coinChange,
      };
      const entries: BoardGameLogEntry[] = [
        { round: state.round, playerIndex, type: "roll", value: roll },
        {
          round: state.round,
          playerIndex,
          type: "move",
          from: player.position,
          to: position,
        },
      ];
      if (coinChange !== 0) {
        entries.push({
          round: state.round,
          playerIndex,
          type: "coins",
          change: coinChange,
          reason: space.kind === "blue" ? "blue-space" : "red-space",
        });
      }

      const landedOnStar = space.index === state.starSpaceIndex;
      const turn = landedOnStar ? null : nextTurn(state, playerIndex);
      if (!landedOnStar && !turn) return null;

      return {
        ...state,
        phase: landedOnStar ? "star-choice" : turn!.phase,
        currentPlayerIndex: landedOnStar ? playerIndex : turn!.currentPlayerIndex,
        players: state.players.map((existingPlayer, index) =>
          index === playerIndex ? updatedPlayer : existingPlayer,
        ),
        lastRoll: roll,
        activityLog: [...state.activityLog, ...entries],
      };
    }

    if (action.data.type !== "buyStar" || state.phase !== "star-choice") return null;
    if (player.position !== state.starSpaceIndex) return null;
    if (action.data.purchase && player.coins < BOARD_GAME_STAR_COST) return null;

    const turn = nextTurn(state, playerIndex);
    if (!turn) return null;
    const activityLog = [...state.activityLog];
    let updatedPlayer = player;
    let starSpaceIndex = state.starSpaceIndex;
    if (action.data.purchase) {
      updatedPlayer = {
        ...player,
        coins: player.coins - BOARD_GAME_STAR_COST,
        stars: player.stars + 1,
      };
      starSpaceIndex = randomStarSpace(state.starSpaceIndex);
      activityLog.push(
        {
          round: state.round,
          playerIndex,
          type: "coins",
          change: -BOARD_GAME_STAR_COST,
          reason: "star-purchase",
        },
        { round: state.round, playerIndex, type: "star", change: 1, reason: "purchase" },
      );
    }

    return {
      ...state,
      ...turn,
      players: state.players.map((existingPlayer, index) =>
        index === playerIndex ? updatedPlayer : existingPlayer,
      ),
      starSpaceIndex,
      activityLog,
    };
  },
  isDone: ({ phase }) => phase === "finished",
  viewAs: ({ playerIds: _playerIds, ...view }) => view,
  tagView: (view) => ({ type: "jamboree", view }),
};

export const jamboreeGameService = new GameService<BoardGameState, BoardGameView>(jamboreeLogic);
