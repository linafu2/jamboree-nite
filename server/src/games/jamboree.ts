import {
  BOARD_GAME_PLAYER_COUNT,
  BOARD_GAME_STARTING_COINS,
  type BoardGameCharacterId,
  type BoardGameSpace,
  type BoardGameState,
  type BoardGameView,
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
  "star",
  "blue",
  "red",
  "blue",
  "blue",
  "blue",
  "star",
  "red",
  "blue",
  "blue",
  "blue",
  "red",
  "star",
  "blue",
  "blue",
  "red",
  "blue",
  "blue",
  "star",
];

export const jamboreeLogic: GameLogic<BoardGameState, BoardGameView> = {
  minPlayers: BOARD_GAME_PLAYER_COUNT,
  maxPlayers: BOARD_GAME_PLAYER_COUNT,
  autoStartWhenFull: false,
  hostOnlyStart: true,
  start: (numPlayers, configuration, playerIds = []) => {
    const lobby = zBoardGameLobbyConfig.parse(configuration);
    if (numPlayers !== BOARD_GAME_PLAYER_COUNT || playerIds.length !== BOARD_GAME_PLAYER_COUNT) {
      throw new Error("Jamboree requires exactly four players");
    }

    const spaces: BoardGameSpace[] = SPACE_KINDS.map((kind, index) => ({ index, kind }));
    return {
      phase: "turn",
      round: 1,
      totalRounds: lobby.rounds,
      turnOrder: [0, 1, 2, 3],
      currentPlayerIndex: 0,
      playerIds,
      players: playerIds.map((_, index) => ({
        characterId: lobby.characterIds[index] ?? DEFAULT_CHARACTERS[index],
        position: 0,
        coins: BOARD_GAME_STARTING_COINS,
        stars: 0,
        isBot: false,
      })),
      spaces,
      starSpaceIndex: 5,
      lastRoll: null,
      miniGame: null,
      activityLog: [],
    };
  },
  update: () => null,
  isDone: ({ phase }) => phase === "finished",
  viewAs: ({ playerIds: _playerIds, ...view }) => view,
  tagView: (view) => ({ type: "jamboree", view }),
};

export const jamboreeGameService = new GameService<BoardGameState, BoardGameView>(jamboreeLogic);
