import { type ActivityOutcome, type TaggedGameView } from "@gamenite/shared";

/**
 * How a finished game went for one player
 *  - `outcome`: whether the player won, lost, or drew
 *  - `metrics`: numbers that describe the result (like how far off a guess was);
 *    every value must be finite
 */
export interface PlayerResult {
  outcome: ActivityOutcome;
  metrics: Record<string, number>;
}

/**
 * The description of a game's internal logic
 *
 *  - `minPlayers`: the game cannot start until at least this many players are
 *    present
 *  - `maxPlayers`: the game allows at most this many players (null to allow
 *    any number)
 *  - `start`: given the list of players, create a game state
 *  - `update`: updates the game state given a move by a player, or returns
 *    null if the move was not valid
 *  - `isDone`: checks if a state represents a completed game
 *  - `results`: for a finished state, how the game went for each player, in
 *    player order; null for an unfinished state. A game without this is never
 *    recorded in players' activity history
 *  - `viewAs`: creates the view of a game's state for a given player (-1 for
 *    watchers)
 *  - `tagView`: adds the correct game key to the game view
 */
export interface GameLogic<GameState, GameView> {
  minPlayers: number;
  maxPlayers: number | null;
  seatCount?: (humanPlayerCount: number, configuration?: unknown) => number;
  autoStartWhenFull?: boolean;
  hostOnlyStart?: boolean;
  start: (numPlayers: number, configuration?: unknown, playerIds?: string[]) => GameState;
  update: (state: GameState, movePayload: unknown, playerIndex: number) => GameState | null;
  isDone: (state: GameState) => boolean;
  results?: (state: GameState) => PlayerResult[] | null;
  viewAs: (state: GameState, playerIndex: number) => GameView;
  tagView: (view: GameView) => TaggedGameView;
}
