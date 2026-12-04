import { randomUUID } from "node:crypto";
import {
  BOARD_GAME_PLAYER_COUNT,
  BOARD_GAME_STARTING_COINS,
  BOARD_GAME_STAR_COST,
  BOARD_GAME_DIE_SIDES,
  BOARD_GAME_MINIGAME_TUTORIAL_SECONDS,
  BOARD_GAME_MINIGAME_DURATION_SECONDS,
  BOARD_GAME_MINIGAME_REWARD,
  BOARD_GAME_LUMBER_WAVE_MS,
  BOARD_GAME_LUMBER_MOVE_STEP,
  BOARD_GAME_LUMBER_PLAYER_GAP,
  BOARD_GAME_LUMBER_LOG_RADIUS,
  BOARD_GAME_LUMBER_X_MIN,
  BOARD_GAME_LUMBER_X_MAX,
  BOARD_GAME_LUMBER_LOG_START_X,
  BOARD_GAME_LUMBER_LOG_END_X,
  BOARD_GAME_LUMBER_HIT_WIDTH,
  BOARD_GAME_FISH_VALUES,
  BOARD_GAME_FISH_BITE_WINDOWS_MS,
  BOARD_GAME_FISH_REEL_GRACE_MS,
  BOARD_GAME_FISH_TYPES,
  boardGameShortestDistance,
  type BoardGameCharacterId,
  type BoardGameLogEntry,
  type BoardGameMiniGameKind,
  type BoardGameSpace,
  type BoardGameState,
  type BoardGameView,
  type BoardGameBonusCategory,
  type BoardGameFinale,
  type BoardGameMatchStats,
  zBoardGameAction,
  zBoardGameCharacterId,
  zBoardGameLobbyConfig,
  tournamentMiniGame,
} from "@gamenite/shared";
import { GameService } from "./gameServiceManager.ts";
import type { GameLogic } from "./gameLogic.ts";

const DEFAULT_CHARACTERS: BoardGameCharacterId[] = ["mario", "luigi", "peach", "toad"];
const MINIGAME_KINDS: BoardGameMiniGameKind[] = ["digging", "fishing", "lumber-tumble"];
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

function randomInt(max: number) {
  return Math.floor(Math.random() * max);
}

/**
 * The mini-game to play after this game round. A board game played for a
 * tournament round picks by level, harder as the tournament goes on (the
 * same each time for its seed); any other board game picks at random.
 */
function chooseMiniGame(state: BoardGameState): BoardGameMiniGameKind {
  if (state.tournament) return tournamentMiniGame(state.tournament, state.totalRounds, state.round);
  return MINIGAME_KINDS[randomInt(MINIGAME_KINDS.length)];
}

function startMiniGame(state: BoardGameState): BoardGameState {
  const kind = chooseMiniGame(state);
  const botScores = state.players.map((player) => {
    if (!player.isBot) return 0;
    if (kind === "digging") return randomInt(31) + 60;
    return 0;
  });
  const startedAt = Date.now();

  return {
    ...state,
    phase: "minigame",
    miniGame: {
      kind,
      round: state.round,
      startedAt,
      scores: state.players.map(() => 0),
      botTargetScores: botScores,
      completed: state.players.map((player) => player.isBot),
      ready: state.players.map((player) => player.isBot),
      hazardLane: kind === "lumber-tumble" ? 10 + randomInt(81) : null,
      ...(kind === "fishing" && {
        fishing: { casts: state.players.map(() => null), feedback: state.players.map(() => null) },
        fishingBots: state.players.map((player, index) =>
          player.isBot
            ? {
                nextActionAt: startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 + index * 250,
              }
            : null,
        ),
      }),
      ...(kind === "lumber-tumble" && {
        lumber: {
          positions: [20, 40, 60, 80],
          horizontalPositions: state.players.map(() => 60),
          alive: state.players.map(() => true),
          wave: 0,
          botsMoved: false,
        },
      }),
    },
  };
}

function finishMiniGame(state: BoardGameState): BoardGameState {
  const miniGame = state.miniGame!;
  const winners =
    miniGame.kind === "lumber-tumble"
      ? miniGame.lumber!.alive.flatMap((alive, index) => (alive ? [index] : []))
      : miniGame.scores.flatMap((score, index) =>
          score === Math.max(...miniGame.scores) ? [index] : [],
        );
  const players = state.players.map((player, index) =>
    winners.includes(index)
      ? { ...player, coins: player.coins + BOARD_GAME_MINIGAME_REWARD }
      : player,
  );
  const activityLog: BoardGameLogEntry[] = [...state.activityLog];
  for (let index = 0; index < state.players.length; index += 1) {
    activityLog.push({
      round: state.round,
      playerIndex: index,
      type: "minigame",
      kind: miniGame.kind,
      result: winners.includes(index) ? (winners.length > 1 ? "tie" : "win") : "loss",
    });
    if (winners.includes(index)) {
      activityLog.push({
        round: state.round,
        playerIndex: index,
        type: "coins",
        change: BOARD_GAME_MINIGAME_REWARD,
        reason: "minigame",
      });
    }
  }
  return {
    ...state,
    phase: "minigame-results",
    players,
    miniGame: { ...miniGame, completed: state.players.map(() => true) },
    activityLog,
  };
}

/**
 * Ends a game: works out each seat's match stats and picks the two bonus
 * categories, whose winners get a star each during the finale.
 */
export function startFinale(state: BoardGameState): BoardGameState {
  const stats: BoardGameMatchStats[] = state.players.map(() => ({
    minigamesWon: 0,
    spacesTraveled: 0,
    blueLandings: 0,
    redLandings: 0,
    peakCoins: BOARD_GAME_STARTING_COINS,
  }));
  const coins: number[] = state.players.map(() => BOARD_GAME_STARTING_COINS);
  for (const entry of state.activityLog) {
    const stat = stats[entry.playerIndex];
    if (!stat) continue;
    if (entry.type === "roll") stat.spacesTraveled += entry.value;
    if (entry.type === "move") {
      const space = state.spaces[entry.to];
      if (space?.kind === "blue") stat.blueLandings += 1;
      if (space?.kind === "red") stat.redLandings += 1;
    }
    if (entry.type === "minigame" && entry.result !== "loss") stat.minigamesWon += 1;
    if (entry.type === "coins") {
      coins[entry.playerIndex] += entry.change;
      stat.peakCoins = Math.max(stat.peakCoins, coins[entry.playerIndex]);
    }
  }
  const categories: BoardGameBonusCategory[] = [
    "minigame",
    "rich",
    "eventful",
    "sightseer",
    "slowpoke",
  ];
  const bonuses: BoardGameFinale["bonuses"] = [];
  for (let count = 0; count < 2; count += 1) {
    const [category] = categories.splice(randomInt(categories.length), 1);
    const values = stats.map((stat) => {
      switch (category) {
        case "minigame":
          return stat.minigamesWon;
        case "rich":
          return stat.peakCoins;
        case "eventful":
          return stat.redLandings;
        case "sightseer":
        case "slowpoke":
          return stat.spacesTraveled;
      }
    });
    const best = category === "slowpoke" ? Math.min(...values) : Math.max(...values);
    bonuses.push({
      category,
      winners: values.flatMap((value, index) => (value === best ? [index] : [])),
    });
  }
  return {
    ...state,
    phase: "finished",
    finale: {
      stage: "pre-bonus",
      basePlayers: state.players.map(({ stars, coins }) => ({ stars, coins })),
      stats,
      bonuses,
    },
  };
}

function moveLumberPlayer(
  lumber: NonNullable<NonNullable<BoardGameState["miniGame"]>["lumber"]>,
  index: number,
  direction: -1 | 1,
  axis: "horizontal" | "vertical" = "vertical",
) {
  const positions = [...lumber.positions];
  const horizontalPositions = [...(lumber.horizontalPositions ?? positions.map(() => 60))];
  const alive = [...lumber.alive];
  const along = axis === "vertical" ? positions : horizontalPositions;
  const across = axis === "vertical" ? horizontalPositions : positions;
  const move = (playerIndex: number, position: number): boolean => {
    if (
      axis === "horizontal" &&
      (position < BOARD_GAME_LUMBER_X_MIN || position > BOARD_GAME_LUMBER_X_MAX)
    )
      return false;
    along[playerIndex] = position;
    if (axis === "vertical" && (position < 0 || position > 100)) {
      alive[playerIndex] = false;
      return true;
    }
    const blockers = along
      .map((otherPosition, otherIndex) => ({ otherPosition, otherIndex }))
      .filter(
        ({ otherPosition, otherIndex }) =>
          otherIndex !== playerIndex &&
          alive[otherIndex] &&
          Math.abs(across[otherIndex] - across[playerIndex]) < BOARD_GAME_LUMBER_PLAYER_GAP &&
          (otherPosition - position) * direction >= 0 &&
          (otherPosition - position) * direction < BOARD_GAME_LUMBER_PLAYER_GAP,
      )
      .sort((a, b) => (a.otherPosition - b.otherPosition) * direction);
    for (const blocker of blockers) {
      if (
        !alive[blocker.otherIndex] ||
        (along[blocker.otherIndex] - position) * direction >= BOARD_GAME_LUMBER_PLAYER_GAP
      )
        continue;
      if (!move(blocker.otherIndex, position + direction * BOARD_GAME_LUMBER_PLAYER_GAP))
        return false;
    }
    return true;
  };
  if (!move(index, along[index] + direction * BOARD_GAME_LUMBER_MOVE_STEP)) return lumber;
  return { ...lumber, positions, horizontalPositions, alive };
}

type LumberState = NonNullable<NonNullable<BoardGameState["miniGame"]>["lumber"]>;
type LumberBotMove = { axis: "horizontal" | "vertical"; direction: -1 | 1 };
const LUMBER_BOT_INTERVAL_MS = 250;
const LUMBER_BOT_MOVES: LumberBotMove[] = [
  { axis: "vertical", direction: -1 },
  { axis: "vertical", direction: 1 },
  { axis: "horizontal", direction: -1 },
  { axis: "horizontal", direction: 1 },
];

function chooseLumberBotMove(lumber: LumberState, index: number, hazard: number, logX: number) {
  const score = (candidate: LumberState) => {
    if (!candidate.alive[index]) return -100_000;
    const xs = candidate.horizontalPositions ?? candidate.positions.map(() => 60);
    const threatened = (playerIndex: number) =>
      Math.abs(candidate.positions[playerIndex] - hazard) <= BOARD_GAME_LUMBER_LOG_RADIUS &&
      logX + BOARD_GAME_LUMBER_HIT_WIDTH >= xs[playerIndex];
    let value = threatened(index) ? -300 + Math.abs(candidate.positions[index] - hazard) * 4 : 0;
    let nearest = Infinity;
    for (let other = 0; other < candidate.alive.length; other += 1) {
      if (other === index) continue;
      if (!candidate.alive[other]) {
        if (lumber.alive[other]) value += 1000;
        continue;
      }
      if (threatened(other)) value += 90;
      value += Math.abs(candidate.positions[other] - 50) * 0.2;
      const attackY =
        candidate.positions[other] +
        (candidate.positions[other] < 50
          ? BOARD_GAME_LUMBER_PLAYER_GAP
          : -BOARD_GAME_LUMBER_PLAYER_GAP);
      nearest = Math.min(
        nearest,
        Math.abs(attackY - candidate.positions[index]) * 1.36 + Math.abs(xs[other] - xs[index]),
      );
    }
    return value - (Number.isFinite(nearest) ? nearest * 0.35 : 0);
  };
  const search = (candidate: LumberState, depth: number): number => {
    let best = score(candidate);
    if (depth === 0 || !candidate.alive[index]) return best;
    for (const move of LUMBER_BOT_MOVES) {
      const next = moveLumberPlayer(candidate, index, move.direction, move.axis);
      if (next === candidate) continue;
      best = Math.max(best, search(next, depth - 1) - 0.2);
    }
    return best;
  };
  let bestScore = score(lumber);
  let bestMove: LumberBotMove | null = null;
  for (const move of LUMBER_BOT_MOVES) {
    const next = moveLumberPlayer(lumber, index, move.direction, move.axis);
    if (next === lumber) continue;
    const value = search(next, 2) - 0.2;
    if (value > bestScore) {
      bestScore = value;
      bestMove = move;
    }
  }
  return bestMove;
}

function finishLumberIfLast(state: BoardGameState): BoardGameState {
  const game = state.miniGame!;
  const alive = game.lumber!.alive;
  if (alive.filter(Boolean).length > 1) return state;
  return finishMiniGame(state);
}

function advanceLumber(state: BoardGameState, now: number): BoardGameState {
  const game = state.miniGame!;
  const start = game.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000;
  if (now < start) return state;
  let lumber = game.lumber ?? {
    positions: [20, 40, 60, 80],
    alive: state.players.map(() => true),
    wave: 0,
    botsMoved: false,
  };
  const legacyLanes = !Array.isArray(lumber.positions) ? lumber.lanes : undefined;
  if (legacyLanes) {
    const order = legacyLanes
      .map((lane, index) => ({ lane, index }))
      .sort((a, b) => a.lane - b.lane);
    lumber = {
      ...lumber,
      positions: legacyLanes.map(
        (_, index) => 20 + order.findIndex((player) => player.index === index) * 20,
      ),
    };
  }
  const scores = game.lumber ? game.scores : state.players.map(() => 0);
  let hazardLane =
    legacyLanes && game.hazardLane !== null
      ? 10 + game.hazardLane * 40
      : (game.hazardLane ?? 10 + randomInt(81));
  const end = start + BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000;
  const effectiveNow = Math.min(now, end);

  while (start + lumber.wave * BOARD_GAME_LUMBER_WAVE_MS < end) {
    const waveStart = start + lumber.wave * BOARD_GAME_LUMBER_WAVE_MS;
    const logX = (at: number) => {
      const progress = Math.max(0, Math.min(1, (at - waveStart) / BOARD_GAME_LUMBER_WAVE_MS));
      return (
        BOARD_GAME_LUMBER_LOG_START_X +
        progress * (BOARD_GAME_LUMBER_LOG_END_X - BOARD_GAME_LUMBER_LOG_START_X)
      );
    };
    const detectHits = (until: number) => {
      const from = Math.max(waveStart, Math.min(until, lumber.lastUpdateAt ?? waveStart));
      const oldX = logX(from);
      const newX = logX(until);
      const horizontal = lumber.horizontalPositions ?? lumber.positions.map(() => 60);
      const alive = lumber.alive.map(
        (isAlive, index) =>
          isAlive &&
          !(
            Math.abs(lumber.positions[index] - hazardLane) <= BOARD_GAME_LUMBER_LOG_RADIUS &&
            horizontal[index] >= newX - BOARD_GAME_LUMBER_HIT_WIDTH &&
            horizontal[index] <= oldX + BOARD_GAME_LUMBER_HIT_WIDTH
          ),
      );
      lumber = { ...lumber, alive, horizontalPositions: horizontal, lastUpdateAt: until };
    };
    let botStep = lumber.botStep ?? (lumber.botsMoved ? 7 : 1);
    if (lumber.botStep === undefined && lumber.lastUpdateAt !== undefined) {
      botStep = Math.max(
        botStep,
        Math.floor((lumber.lastUpdateAt - waveStart) / LUMBER_BOT_INTERVAL_MS) + 1,
      );
    }
    while (
      botStep * LUMBER_BOT_INTERVAL_MS < BOARD_GAME_LUMBER_WAVE_MS &&
      waveStart + botStep * LUMBER_BOT_INTERVAL_MS <= effectiveNow
    ) {
      const botTime = waveStart + botStep * LUMBER_BOT_INTERVAL_MS;
      detectHits(botTime);
      const afterImpact = { ...state, miniGame: { ...game, scores, hazardLane, lumber } };
      if (lumber.alive.filter(Boolean).length <= 1) return finishLumberIfLast(afterImpact);
      for (let index = 0; index < state.players.length; index += 1) {
        if (!state.players[index]?.isBot || !lumber.alive[index]) continue;
        const move = chooseLumberBotMove(lumber, index, hazardLane, logX(botTime));
        if (move) lumber = moveLumberPlayer(lumber, index, move.direction, move.axis);
        detectHits(botTime);
        const afterMove = finishLumberIfLast({
          ...state,
          miniGame: { ...game, scores, hazardLane, lumber },
        });
        if (afterMove.phase !== "minigame") return afterMove;
      }
      botStep += 1;
      lumber = { ...lumber, botsMoved: true, botStep };
    }
    detectHits(Math.min(effectiveNow, waveStart + BOARD_GAME_LUMBER_WAVE_MS));
    const afterHits = { ...state, miniGame: { ...game, scores, hazardLane, lumber } };
    if (lumber.alive.filter(Boolean).length <= 1) return finishLumberIfLast(afterHits);
    if (effectiveNow < waveStart + BOARD_GAME_LUMBER_WAVE_MS) break;
    const alive = lumber.alive;
    lumber = {
      ...lumber,
      alive,
      wave: lumber.wave + 1,
      botsMoved: false,
      botStep: 1,
      lastUpdateAt: waveStart + BOARD_GAME_LUMBER_WAVE_MS,
    };
    const nextState = { ...state, miniGame: { ...game, scores, hazardLane, lumber } };
    if (alive.filter(Boolean).length <= 1) return finishLumberIfLast(nextState);
    if (waveStart + BOARD_GAME_LUMBER_WAVE_MS >= end) return finishMiniGame(nextState);
    hazardLane = 10 + randomInt(81);
  }
  return { ...state, miniGame: { ...game, scores, hazardLane, lumber } };
}

function updateBotScores(state: BoardGameState, now: number): BoardGameState {
  const miniGame = state.miniGame;
  if (!miniGame?.botTargetScores) return state;
  const playStartsAt = miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000;
  const progress = Math.max(
    0,
    Math.min(1, (now - playStartsAt) / (BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000)),
  );
  const scores = miniGame.scores.map((score, index) =>
    state.players[index]?.isBot
      ? Math.max(score, Math.floor((miniGame.botTargetScores?.[index] ?? 0) * progress))
      : score,
  );
  return { ...state, miniGame: { ...miniGame, scores } };
}

function makeFishingCast(fish: number, at: number) {
  const biteAt = at + 800 + randomInt(601);
  return {
    fish,
    biteAt,
    expiresAt: biteAt + BOARD_GAME_FISH_BITE_WINDOWS_MS[BOARD_GAME_FISH_TYPES[fish]],
  };
}

function fishingCatch(cast: { fish: number; biteAt: number; expiresAt: number }, at: number) {
  return at >= cast.biteAt && at < cast.expiresAt;
}

function fishReservedUntil(cast: { expiresAt: number }, isBot: boolean) {
  return cast.expiresAt + (isBot ? 0 : BOARD_GAME_FISH_REEL_GRACE_MS);
}

function advanceFishingBots(state: BoardGameState, now: number): BoardGameState {
  const game = state.miniGame!;
  const start = game.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000;
  if (now < start || !state.players.some((player) => player.isBot)) return state;
  const end = start + BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000;
  const fishing = game.fishing ?? {
    casts: state.players.map(() => null),
    feedback: state.players.map(() => null),
  };
  const casts = [...fishing.casts];
  const feedback = [...fishing.feedback];
  const scores = [...game.scores];
  const bots =
    game.fishingBots?.map((bot) => (bot ? { ...bot } : null)) ??
    state.players.map((player) => (player.isBot ? { nextActionAt: Math.max(start, now) } : null));

  while (true) {
    const index = bots.reduce((chosen, bot, playerIndex) => {
      if (
        !state.players[playerIndex]?.isBot ||
        !bot ||
        bot.nextActionAt > now ||
        bot.nextActionAt >= end
      )
        return chosen;
      return chosen === -1 || bot.nextActionAt < bots[chosen]!.nextActionAt ? playerIndex : chosen;
    }, -1);
    if (index === -1) break;
    const bot = bots[index]!;
    const at = bot.nextActionAt;
    const cast = casts[index];
    if (!cast) {
      const available = BOARD_GAME_FISH_TYPES.flatMap((_, fish) =>
        casts.some(
          (other, owner) =>
            other?.fish === fish && at < fishReservedUntil(other, state.players[owner].isBot),
        )
          ? []
          : [fish],
      );
      if (available.length === 0) {
        bot.nextActionAt = at + 250;
        continue;
      }
      const ranked = [...available].sort(
        (a, b) =>
          BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[b]] -
          BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[a]],
      );
      const totalWeight = ranked.reduce(
        (sum, fish) => sum + BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[fish]] ** 2,
        0,
      );
      let choice = randomInt(totalWeight);
      const fish = ranked.find((candidate) => {
        choice -= BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[candidate]] ** 2;
        return choice < 0;
      });
      if (fish === undefined) throw new Error("Could not select an available fishing target");
      const nextCast = makeFishingCast(fish, at);
      casts[index] = nextCast;
      bot.nextActionAt = nextCast.biteAt + 150 + randomInt(751);
    } else {
      const caught = fishingCatch(cast, at);
      if (caught) scores[index] += BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[cast.fish]];
      casts[index] = null;
      feedback[index] = { fish: cast.fish, caught, at };
      bot.nextActionAt = at + 1200 + randomInt(401);
    }
  }
  return {
    ...state,
    miniGame: { ...game, scores, fishing: { casts, feedback }, fishingBots: bots },
  };
}

function landingCoinChange(space: BoardGameSpace, coins: number) {
  return space.kind === "blue" ? 3 : -Math.min(3, coins);
}

export function chooseBotDirection(view: BoardGameView): -1 | 1 {
  const player = view.players[view.currentPlayerIndex];
  if (!player || view.lastRoll === null || view.spaces.length === 0)
    throw new Error("Cannot choose a bot direction without a player, roll, and board");

  const roll = view.lastRoll;
  const options = ([1, -1] as const).map((direction) => {
    const position = (player.position + direction * roll + view.spaces.length) % view.spaces.length;
    const space = view.spaces[position];
    if (!space) throw new Error(`Missing board space ${position}`);
    const coinChange = landingCoinChange(space, player.coins);
    return {
      direction,
      affordableStar:
        position === view.starSpaceIndex && player.coins + coinChange >= BOARD_GAME_STAR_COST,
      gainsCoins: coinChange > 0,
      distance: boardGameShortestDistance(position, view.starSpaceIndex, view.spaces.length),
    };
  });
  const [forward, backward] = options;
  if (forward.affordableStar !== backward.affordableStar) return forward.affordableStar ? 1 : -1;
  if (forward.gainsCoins !== backward.gainsCoins) return forward.gainsCoins ? 1 : -1;
  return forward.distance <= backward.distance ? 1 : -1;
}

function finishMovement(
  state: BoardGameState,
  playerIndex: number,
  direction: -1 | 1,
): BoardGameState | null {
  const player = state.players[playerIndex];
  const roll = state.lastRoll;
  if (!player || roll === null) return null;
  const position = (player.position + direction * roll + state.spaces.length) % state.spaces.length;
  const space = state.spaces[position];
  if (!space) return null;
  const coinChange = landingCoinChange(space, player.coins);
  const updatedPlayer = { ...player, position, coins: player.coins + coinChange };
  const entries: BoardGameLogEntry[] = [
    { round: state.round, playerIndex, type: "move", from: player.position, to: position },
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
  return {
    ...state,
    phase: "landing",
    landingStartedAt: Date.now(),
    selectedDirection: null,
    directionSelectedAt: undefined,
    players: state.players.map((existingPlayer, index) =>
      index === playerIndex ? updatedPlayer : existingPlayer,
    ),
    activityLog: [...state.activityLog, ...entries],
  };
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
    const selected = lobby.characterIds.filter((character) => character !== null);
    if (new Set(selected).size !== selected.length) {
      throw new Error("Jamboree characters must be unique");
    }
    const used = new Set(selected);
    const characters = lobby.characterIds.map((character, index) => {
      if (character !== null) return character;
      const preferred = DEFAULT_CHARACTERS[index];
      const available = !used.has(preferred)
        ? preferred
        : zBoardGameCharacterId.options.find((candidate) => !used.has(candidate));
      if (!available) throw new Error("Not enough available Jamboree characters");
      used.add(available);
      return available;
    });
    return {
      phase: "turn",
      round: 1,
      totalRounds: lobby.rounds,
      turnOrder: [0, 1, 2, 3],
      currentPlayerIndex: 0,
      playerIds: seatIds,
      players: seatIds.map((_, index) => ({
        characterId: characters[index],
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
      ...(lobby.tournament ? { tournament: lobby.tournament } : {}),
    };
  },
  update: (state, payload, playerIndex) => {
    const action = zBoardGameAction.safeParse(payload);
    if (!action.success) return null;

    const player = state.players[playerIndex];
    if (!player) return null;

    if (action.data.type === "finaleAdvance") {
      const finale = state.finale;
      if (state.phase !== "finished" || !finale || finale.stage !== action.data.stage) return null;
      const next = {
        "pre-bonus": "bonus-1",
        "bonus-1": "bonus-2",
        "bonus-2": "standings",
        standings: "podium",
      } as const;
      const stage = next[action.data.stage];
      const bonus =
        stage === "bonus-1"
          ? finale.bonuses[0]
          : stage === "bonus-2"
            ? finale.bonuses[1]
            : undefined;
      return {
        ...state,
        players: bonus
          ? state.players.map((existing, index) =>
              bonus.winners.includes(index) ? { ...existing, stars: existing.stars + 1 } : existing,
            )
          : state.players,
        finale: { ...finale, stage },
      };
    }
    if (action.data.type === "minigameTick") {
      if (action.data.round > state.round) return null;
      if (!state.miniGame || state.miniGame.round !== action.data.round) return state;
      if (state.phase === "minigame") {
        if (state.miniGame.kind === "lumber-tumble") return advanceLumber(state, Date.now());
        if (state.miniGame.kind === "fishing") return advanceFishingBots(state, Date.now());
        return updateBotScores(state, Date.now());
      }
      if (state.phase === "minigame-results" || state.phase === "finished") return state;
      return null;
    }

    if (action.data.type === "lumberMove") {
      const game = state.miniGame;
      if (
        state.phase !== "minigame" ||
        !game ||
        game.kind !== "lumber-tumble" ||
        action.data.round !== game.round ||
        player.isBot
      )
        return null;
      const now = Date.now();
      if (now < game.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000) return null;
      const advanced = advanceLumber(state, now);
      if (advanced.phase !== "minigame") return advanced;
      const updatedGame = advanced.miniGame!;
      const lumber = updatedGame.lumber!;
      if (!lumber.alive[playerIndex]) return advanced;
      const moved = moveLumberPlayer(lumber, playerIndex, action.data.direction, action.data.axis);
      const afterMove = finishLumberIfLast({
        ...advanced,
        miniGame: { ...updatedGame, lumber: moved },
      });
      return afterMove.phase === "minigame" ? advanceLumber(afterMove, now) : afterMove;
    }

    if (action.data.type === "fishingCast" || action.data.type === "fishingReel") {
      const miniGame = state.miniGame;
      const now = Date.now();
      const start = miniGame ? miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000 : 0;
      if (
        state.phase !== "minigame" ||
        !miniGame ||
        miniGame.kind !== "fishing" ||
        miniGame.round !== action.data.round ||
        player.isBot ||
        miniGame.completed[playerIndex] ||
        now < start ||
        now >= start + BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000
      )
        return null;

      const currentState = advanceFishingBots(state, now);
      const currentGame = currentState.miniGame!;
      const fishing = currentGame.fishing ?? {
        casts: state.players.map(() => null),
        feedback: state.players.map(() => null),
      };
      const casts = [...fishing.casts];
      const feedback = [...fishing.feedback];
      const active = casts[playerIndex];
      const scores = [...currentGame.scores];
      if (action.data.type === "fishingCast") {
        const fish = action.data.fish;
        if (active && now < active.expiresAt) return null;
        if (
          casts.some(
            (cast, index) =>
              index !== playerIndex &&
              cast !== null &&
              cast.fish === fish &&
              now < fishReservedUntil(cast, state.players[index].isBot),
          )
        ) {
          casts[playerIndex] = null;
          feedback[playerIndex] = { fish, caught: false, at: now, reason: "occupied" };
          return {
            ...currentState,
            miniGame: { ...currentGame, fishing: { casts, feedback } },
          };
        }
        casts[playerIndex] = makeFishingCast(fish, now);
        feedback[playerIndex] = null;
      } else {
        if (!active) return null;
        const caught = now >= active.biteAt && now < fishReservedUntil(active, false);
        if (caught)
          scores[playerIndex] += BOARD_GAME_FISH_VALUES[BOARD_GAME_FISH_TYPES[active.fish]];
        casts[playerIndex] = null;
        feedback[playerIndex] = { fish: active.fish, caught, at: now };
      }
      return {
        ...currentState,
        miniGame: { ...currentGame, scores, fishing: { casts, feedback } },
      };
    }

    if (action.data.type === "digClick") {
      const miniGame = state.miniGame;
      const playStartsAt = miniGame
        ? miniGame.startedAt + BOARD_GAME_MINIGAME_TUTORIAL_SECONDS * 1000
        : 0;
      const playEndsAt = playStartsAt + BOARD_GAME_MINIGAME_DURATION_SECONDS * 1000;
      if (
        state.phase !== "minigame" ||
        !miniGame ||
        miniGame.completed[playerIndex] ||
        Date.now() < playStartsAt ||
        Date.now() >= playEndsAt
      ) {
        return null;
      }

      if (miniGame.kind !== "digging") return null;
      const scores = [...miniGame.scores];
      const currentScore = scores[playerIndex] ?? 0;
      scores[playerIndex] = currentScore + 1;

      return {
        ...state,
        miniGame: { ...miniGame, scores },
      };
    }

    if (action.data.type === "minigameFinish") {
      const miniGame = state.miniGame;
      const playEndsAt = miniGame
        ? miniGame.startedAt +
          (BOARD_GAME_MINIGAME_TUTORIAL_SECONDS + BOARD_GAME_MINIGAME_DURATION_SECONDS) * 1000
        : 0;
      if (state.phase !== "minigame" || !miniGame || Date.now() < playEndsAt) return null;
      if (miniGame.kind === "lumber-tumble") return advanceLumber(state, Date.now());
      if (miniGame.kind === "fishing") return finishMiniGame(advanceFishingBots(state, playEndsAt));
      const finalMiniGame = updateBotScores(state, Date.now()).miniGame!;
      return finishMiniGame({ ...state, miniGame: finalMiniGame });
    }

    if (action.data.type === "minigameContinue") {
      const miniGame = state.miniGame;
      if (state.phase !== "minigame-results" || !miniGame || miniGame.ready[playerIndex]) {
        return null;
      }

      const ready = miniGame.ready.map((isReady, index) => isReady || index === playerIndex);
      if (!ready.every(Boolean)) {
        return { ...state, miniGame: { ...miniGame, ready } };
      }
      if (state.round >= state.totalRounds)
        return startFinale({ ...state, miniGame: { ...miniGame, ready } });

      return {
        ...state,
        phase: "turn",
        round: state.round + 1,
        currentPlayerIndex: state.turnOrder[0] ?? 0,
        miniGame: null,
      };
    }

    if (playerIndex !== state.currentPlayerIndex) return null;

    if (action.data.type === "roll") {
      if (state.phase !== "turn") return null;

      const roll = Math.floor(Math.random() * BOARD_GAME_DIE_SIDES) + 1;
      return {
        ...state,
        phase: "movement-choice",
        lastRoll: roll,
        selectedDirection: null,
        activityLog: [
          ...state.activityLog,
          { round: state.round, playerIndex, type: "roll", value: roll },
        ],
      };
    }

    if (action.data.type === "botSelectDirection") {
      if (
        state.phase !== "movement-choice" ||
        !player.isBot ||
        (state.selectedDirection !== undefined && state.selectedDirection !== null)
      )
        return null;
      return {
        ...state,
        selectedDirection: action.data.direction,
        directionSelectedAt: Date.now(),
      };
    }

    if (action.data.type === "chooseDirection") {
      if (
        state.phase !== "movement-choice" ||
        (state.selectedDirection !== null && state.selectedDirection !== undefined)
      )
        return null;
      return {
        ...state,
        selectedDirection: action.data.direction,
        directionSelectedAt: Date.now(),
      };
    }

    if (action.data.type === "finishDirection") {
      if (
        state.phase !== "movement-choice" ||
        state.selectedDirection === null ||
        state.selectedDirection === undefined
      )
        return null;
      return finishMovement(state, playerIndex, state.selectedDirection);
    }

    if (action.data.type === "finishLanding") {
      if (state.phase !== "landing") return null;
      if (player.position === state.starSpaceIndex)
        return { ...state, phase: "star-choice", landingStartedAt: undefined };
      const turn = nextTurn(state, playerIndex);
      if (!turn) return null;
      const updatedState = { ...state, ...turn, landingStartedAt: undefined };
      return turn.phase === "minigame" ? startMiniGame(updatedState) : updatedState;
    }

    if (action.data.type === "finishStarPurchase") {
      if (state.phase !== "star-purchase") return null;
      const turn = nextTurn(state, playerIndex);
      if (!turn) return null;
      const updatedState = { ...state, ...turn, starPurchaseStartedAt: undefined };
      return turn.phase === "minigame" ? startMiniGame(updatedState) : updatedState;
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

    const updatedState: BoardGameState = {
      ...state,
      ...(action.data.purchase
        ? { phase: "star-purchase" as const, starPurchaseStartedAt: Date.now() }
        : turn),
      players: state.players.map((existingPlayer, index) =>
        index === playerIndex ? updatedPlayer : existingPlayer,
      ),
      starSpaceIndex,
      activityLog,
    };
    return !action.data.purchase && turn.phase === "minigame"
      ? startMiniGame(updatedState)
      : updatedState;
  },
  isDone: ({ phase, finale }) => phase === "finished" && (!finale || finale.stage === "podium"),
  viewAs: ({ playerIds: _playerIds, tournament: _tournament, miniGame, ...view }) => {
    if (!miniGame) return { ...view, miniGame: null };
    const {
      botTargetScores: _botTargetScores,
      fishingBots: _fishingBots,
      ...publicMiniGame
    } = miniGame;
    return { ...view, miniGame: publicMiniGame };
  },
  tagView: (view) => ({ type: "jamboree", view }),
};

export const jamboreeGameService = new GameService<BoardGameState, BoardGameView>(jamboreeLogic);
