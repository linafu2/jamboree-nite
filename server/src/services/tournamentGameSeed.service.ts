/*
 * Example games for a tournament, for developing and demonstrating the live
 * lobby's tournament and leaderboard previews before tournaments launch their
 * own games. Used by `server/src/seedTournamentGames.ts`.
 *
 * The games are real Jamboree games, seated with the tournament's contestants
 * and bots and linked to the tournament, played by Jamboree's rules (rolls,
 * blue and red spaces, buying stars, mini-game rewards) without anyone
 * clicking. They are stored without a finish time, so the server never
 * records them in players' activity history or achievements.
 */
import { randomUUID } from "node:crypto";
import {
  BOARD_GAME_DIE_SIDES,
  BOARD_GAME_MINIGAME_REWARD,
  BOARD_GAME_PLAYER_COUNT,
  BOARD_GAME_STAR_COST,
  type BoardGameLobbyConfig,
  type BoardGameLogEntry,
  type BoardGameMiniGameKind,
  type BoardGameState,
  scheduledMiniGameRound,
  tournamentMiniGame,
} from "@gamenite/shared";
import { jamboreeLogic, startFinale } from "../games/jamboree.ts";
import { GameRepo, TournamentRepo } from "../repository.ts";
import { createChat } from "./chat.service.ts";

/** Whether seeded games are still being played, or have finished */
export type SeedMode = "ongoing" | "concluded";

const MINIGAME_KINDS: BoardGameMiniGameKind[] = ["digging", "fishing", "lumber-tumble"];

/** A whole number from 0 up to (but not including) `below` */
const randomBelow = (random: () => number, below: number) =>
  Math.min(Math.floor(random() * below), below - 1);

/**
 * Plays one game round by Jamboree's rules: each seat rolls and moves, gains
 * 3 coins on a blue space or loses up to 3 on a red one, and buys the star if
 * it lands on it with enough coins (the star then moves). Then a mini-game:
 * one seat wins, or two tie, and each winner gets the mini-game reward. A
 * game played for a tournament round plays the mini-game its level mix
 * gives; any other game plays a random one.
 *
 * @param state - The game before the round
 * @param random - Where randomness comes from
 * @returns the game after the round, on the next round's first turn
 */
export function playRound(state: BoardGameState, random: () => number = Math.random) {
  const players = state.players.map((player) => ({ ...player }));
  const log: BoardGameLogEntry[] = [...state.activityLog];
  let starSpaceIndex = state.starSpaceIndex;
  const { round } = state;

  for (const playerIndex of state.turnOrder) {
    const player = players[playerIndex];
    const roll = 1 + randomBelow(random, BOARD_GAME_DIE_SIDES);
    const position = (player.position + roll) % state.spaces.length;
    log.push({ round, playerIndex, type: "roll", value: roll });
    log.push({ round, playerIndex, type: "move", from: player.position, to: position });
    player.position = position;

    const change = state.spaces[position].kind === "blue" ? 3 : -Math.min(3, player.coins);
    if (change !== 0) {
      player.coins += change;
      log.push({
        round,
        playerIndex,
        type: "coins",
        change,
        reason: change > 0 ? "blue-space" : "red-space",
      });
    }

    if (position === starSpaceIndex && player.coins >= BOARD_GAME_STAR_COST) {
      player.coins -= BOARD_GAME_STAR_COST;
      player.stars += 1;
      log.push({
        round,
        playerIndex,
        type: "coins",
        change: -BOARD_GAME_STAR_COST,
        reason: "star-purchase",
      });
      log.push({ round, playerIndex, type: "star", change: 1, reason: "purchase" });
      const others = state.spaces.filter(({ index }) => index !== starSpaceIndex);
      starSpaceIndex = others[randomBelow(random, others.length)].index;
    }
  }

  // The mini-game: usually one winner, sometimes a tie between two seats
  const kind = state.tournament
    ? tournamentMiniGame(state.tournament, state.totalRounds, round)
    : MINIGAME_KINDS[randomBelow(random, MINIGAME_KINDS.length)];
  const first = randomBelow(random, players.length);
  const second = (first + 1 + randomBelow(random, players.length - 1)) % players.length;
  const winners = random() < 0.2 ? [first, second] : [first];
  players.forEach((player, playerIndex) => {
    const won = winners.includes(playerIndex);
    const result = won ? (winners.length > 1 ? "tie" : "win") : "loss";
    log.push({ round, playerIndex, type: "minigame", kind, result });
    if (won) {
      player.coins += BOARD_GAME_MINIGAME_REWARD;
      log.push({
        round,
        playerIndex,
        type: "coins",
        change: BOARD_GAME_MINIGAME_REWARD,
        reason: "minigame",
      });
    }
  });

  return {
    ...state,
    phase: "turn",
    round: round + 1,
    currentPlayerIndex: state.turnOrder[0],
    players,
    starSpaceIndex,
    lastRoll: null,
    miniGame: null,
    activityLog: log,
  } satisfies BoardGameState;
}

/**
 * Ends a game the way Jamboree does, with the finale's ceremony already
 * played through to the podium, so each bonus winner has their bonus star
 */
export function finishGame(state: BoardGameState): BoardGameState {
  const ended = startFinale({ ...state, round: state.totalRounds });
  const finale = ended.finale!;
  return {
    ...ended,
    players: ended.players.map((player, index) => ({
      ...player,
      stars: player.stars + finale.bonuses.filter(({ winners }) => winners.includes(index)).length,
    })),
    finale: { ...finale, stage: "podium" },
  };
}

/**
 * Plays a game from its first round to the end, by Jamboree's rules (see
 * `playRound`), with its finale's ceremony already played through
 *
 * @param state - A game that has just started
 * @param random - Where randomness comes from
 * @returns the finished game
 */
export function playOutGame(
  state: BoardGameState,
  random: () => number = Math.random,
): BoardGameState {
  let played = state;
  while (played.round <= played.totalRounds) played = playRound(played, random);
  return finishGame(played);
}

/**
 * Splits the tournament's contestants into games of four, as evenly as
 * possible, with bots in the remaining seats. There are enough games for the
 * tournament's contestants and bots, and at least one.
 *
 * @param humanIds - The contestants' user ids
 * @param botCount - How many AI bots the tournament has
 * @returns the user ids seated in each game
 */
export function groupSeats(humanIds: string[], botCount: number): string[][] {
  const gameCount = Math.max(1, Math.ceil((humanIds.length + botCount) / BOARD_GAME_PLAYER_COUNT));
  const games: string[][] = Array.from({ length: gameCount }, () => []);
  humanIds.forEach((userId, index) => games[index % gameCount].push(userId));
  return games;
}

/**
 * Creates a tournament's example games: one Jamboree game per four of its
 * contestants and bots, linked to it, either partway through or finished.
 * If the tournament's schedule has a round being played, the games are
 * played for that round, so their mini-games follow its level mix.
 *
 * @param tournamentId - The tournament
 * @param mode - Whether the games are still being played, or have finished
 * @param now - When the games are created
 * @param random - Where randomness comes from
 * @returns the new games' ids
 * @throws if there is no such tournament
 */
export async function seedTournamentGames(
  tournamentId: string,
  mode: SeedMode,
  now: Date = new Date(),
  random: () => number = Math.random,
): Promise<string[]> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error(`Tournament ${tournamentId} not found`);
  const humans = tournament.participants
    .filter(({ status }) => status === "accepted")
    .map(({ userId }) => userId);

  const { schedule } = tournament;
  const activeRound = schedule?.rounds.find(({ status }) => status === "active");

  const gameIds: string[] = [];
  for (const [index, seated] of groupSeats(humans, tournament.botCount ?? 0).entries()) {
    const lobby: BoardGameLobbyConfig = {
      rounds: tournament.gameRoundCount,
      boardLayoutId: "classic",
      characterIds: [null, null, null, null],
      botCount: BOARD_GAME_PLAYER_COUNT - Math.max(1, seated.length),
      ...(schedule && activeRound
        ? { tournament: scheduledMiniGameRound(schedule, activeRound.round, index) }
        : {}),
    };
    // Jamboree needs at least one person; an all-bot game seats a bot there instead
    const allBots = seated.length === 0;
    let state = jamboreeLogic.start(
      allBots ? 1 : seated.length,
      lobby,
      allBots ? [`bot:${randomUUID()}`] : seated,
    );
    if (allBots) state.players[0].isBot = true;

    const rounds =
      mode === "concluded"
        ? state.totalRounds
        : 1 + randomBelow(random, Math.max(1, state.totalRounds - 1));
    for (let round = 0; round < rounds; round += 1) state = playRound(state, random);
    if (mode === "concluded") state = finishGame(state);

    // Each game is a moment apart, so they keep their order
    const createdAt = new Date(now.getTime() + index).toISOString();
    const chat = await createChat(now);
    gameIds.push(
      await GameRepo.add({
        type: "jamboree",
        state,
        boardGameLobby: lobby,
        done: mode === "concluded",
        chat: chat.chatId,
        players: seated,
        createdAt,
        startedAt: createdAt,
        createdBy: tournament.host,
        tournamentId,
      }),
    );
  }
  return gameIds;
}

/**
 * Deletes every game linked to a tournament
 *
 * @param tournamentId - The tournament
 * @returns how many games were deleted
 */
export async function clearTournamentGames(tournamentId: string): Promise<number> {
  const gameIds = await GameRepo.getAllKeys();
  const games = await GameRepo.getMany(gameIds);
  const linked = gameIds.filter((_, index) => games[index].tournamentId === tournamentId);
  for (const gameId of linked) await GameRepo.delete(gameId);
  return linked.length;
}
