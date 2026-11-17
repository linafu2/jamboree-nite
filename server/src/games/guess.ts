import {
  zGuessMove,
  type GuessView,
  type GuessState,
  type UnfinishedGuessView,
} from "@gamenite/shared";
import { GameService } from "./gameServiceManager.ts";
import { type GameLogic } from "./gameLogic.ts";

function allGuessed(guesses: (number | null)[]): guesses is number[] {
  return guesses.every((guess) => guess !== null);
}

export const guessLogic: GameLogic<GuessState, GuessView> = {
  minPlayers: 2,
  maxPlayers: null,
  start: (numPlayers) => ({
    secret: Math.round(Math.random() * 100) + 1,
    guesses: Array.from({ length: numPlayers }).map(() => null),
  }),
  update: ({ secret, guesses: oldGuesses }, payload, playerIndex) => {
    const move = zGuessMove.safeParse(payload);
    if (oldGuesses[playerIndex] !== null) return null;
    if (move.error) return null;
    const newGuesses = [...oldGuesses];
    newGuesses[playerIndex] = move.data;
    return {
      secret,
      guesses: newGuesses,
    };
  },
  isDone: ({ guesses }) => guesses.every((guess) => guess !== null),
  // The closest guess wins. Players tied for the closest draw; everyone else loses
  results: ({ secret, guesses }) => {
    if (!allGuessed(guesses)) return null;
    const offBy = guesses.map((guess) => Math.abs(guess - secret));
    const best = Math.min(...offBy);
    const winners = offBy.filter((distance) => distance === best).length;
    return offBy.map((distance) => ({
      outcome: distance !== best ? "loss" : winners === 1 ? "win" : "draw",
      metrics: { offBy: distance },
    }));
  },
  viewAs: ({ secret, guesses }, playerIndex) => {
    if (allGuessed(guesses)) {
      return { finished: true, secret, guesses };
    }
    // If the game is not done, we only show the player their own guess
    // everyone can see *who* has guessed
    const view: UnfinishedGuessView = {
      finished: false,
      guesses: guesses.map((value) => value !== null),
    };
    if (playerIndex !== -1 && guesses[playerIndex] !== null) {
      view.myGuess = guesses[playerIndex];
    }
    return view;
  },
  tagView: (view) => ({ type: "guess", view }),
};

export const guessGameService = new GameService<GuessState, GuessView>(guessLogic);
