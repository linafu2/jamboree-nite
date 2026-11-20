import { randomUUID } from "node:crypto";
import {
  BOARD_GAME_PLAYER_COUNT,
  DUMMY_JAMBOREE_STARTING_COINS,
  type DummyJamboreePlayer,
  type DummyJamboreeState,
  type DummyJamboreeView,
  zBoardGameLobbyConfig,
  zDummyJamboreeMove,
} from "@gamenite/shared";
import { GameService } from "./gameServiceManager.ts";
import type { GameLogic } from "./gameLogic.ts";

/** Most stars a seat can gain in one game round */
const MAX_STARS_PER_ROUND = 1;
/** Most coins a seat can gain in one game round */
const MAX_COINS_PER_ROUND = 10;

function randomInt(max: number) {
  return Math.floor(Math.random() * (max + 1));
}

/**
 * Plays one game round: every seat, human or bot, gains 0 to
 * `MAX_STARS_PER_ROUND` stars and 0 to `MAX_COINS_PER_ROUND` coins.
 */
function playRound(state: DummyJamboreeState): DummyJamboreeState {
  const players: DummyJamboreePlayer[] = state.players.map((player) => ({
    ...player,
    stars: player.stars + randomInt(MAX_STARS_PER_ROUND),
    coins: player.coins + randomInt(MAX_COINS_PER_ROUND),
  }));
  const round = state.round + 1;
  return {
    ...state,
    players,
    round,
    phase: round > state.totalRounds ? "finished" : "playing",
  };
}

/**
 * The rules of the dummy Jamboree game (see `jamboreeDummy.types.ts`). Seating
 * and starting work exactly like Jamboree: four seats counting bots, the same
 * lobby config, and only the host can start. Unlike Jamboree it has no turns:
 * any seated human can move at any time until the game is finished.
 *
 * It deliberately has no `results`, so dummy games never show up in activity
 * history, statistics, or achievements.
 */
export const jamboreeDummyLogic: GameLogic<DummyJamboreeState, DummyJamboreeView> = {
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
      throw new Error("Dummy Jamboree requires exactly four players");
    }
    const botIds = Array.from({ length: lobby.botCount }, () => `bot:${randomUUID()}`);
    const seatIds = [...playerIds, ...botIds];
    return {
      phase: "playing",
      round: 1,
      totalRounds: lobby.rounds,
      playerIds: seatIds,
      players: seatIds.map((_, index) => ({
        stars: 0,
        coins: DUMMY_JAMBOREE_STARTING_COINS,
        isBot: index >= numPlayers,
      })),
    };
  },
  update: (state, payload, playerIndex) => {
    const move = zDummyJamboreeMove.safeParse(payload);
    if (!move.success) return null;
    if (state.phase === "finished") return null;
    // Only humans send moves; bot seats never act
    if (!state.players[playerIndex] || state.players[playerIndex].isBot) return null;

    switch (move.data.type) {
      case "playRound":
        return playRound(state);
      case "finish": {
        let next = state;
        while (next.phase !== "finished") next = playRound(next);
        return next;
      }
      case "setScore": {
        const { seat, stars, coins } = move.data;
        if (!state.players[seat]) return null;
        return {
          ...state,
          players: state.players.map((player, index) =>
            index === seat ? { ...player, stars, coins } : player,
          ),
        };
      }
    }
  },
  isDone: ({ phase }) => phase === "finished",
  viewAs: ({ playerIds: _playerIds, ...view }) => view,
  tagView: (view) => ({ type: "jamboreeDummy", view }),
};

export const jamboreeDummyGameService = new GameService<DummyJamboreeState, DummyJamboreeView>(
  jamboreeDummyLogic,
);
