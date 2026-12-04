import "./TournamentRounds.css";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import type {
  TournamentGamePreview,
  TournamentInfo,
  TournamentScheduleInfo,
} from "@gamenite/shared";
import ConfirmDialog from "./ConfirmDialog.tsx";
import useAuth from "../hooks/useAuth.ts";
import {
  abandonTournamentGame,
  completeTournamentRound,
  startTournamentSchedule,
} from "../services/tournamentService.ts";
import {
  type GamePlace,
  placeName,
  type RoundColumn,
  type RoundGame,
  type RoundPosition,
  roundElementId,
  tournamentRoundsView,
} from "../util/tournamentRounds.ts";

/** How the format moves players on, in a sentence */
function formatSummary(schedule: TournamentScheduleInfo): string {
  switch (schedule.format) {
    case "bracket":
      return "Bracket: the top two players in each game advance to the next round.";
    case "combination":
      return `Round robin, then bracket: the top ${schedule.progression?.bracketEntrantCount ?? "players"} of the round robin advance to the bracket, where the top two in each game advance.`;
    default:
      return "Round robin: everyone plays every round, and the standings decide the winner.";
  }
}

const phaseNames: Record<RoundColumn["phase"], string> = {
  roundRobin: "Round robin",
  bracket: "Bracket",
};

const roundStatusNames: Record<RoundColumn["status"], string> = {
  active: "In progress",
  complete: "Complete",
  pending: "Coming up",
  upcoming: "Coming up",
};

const gameStatusNames: Record<RoundGame["status"], string> = {
  waiting: "Waiting",
  playing: "Playing",
  finished: "Finished",
};

/** One position in a game: a contestant, a bot, or an empty seat */
function Position({ position }: { position: RoundPosition }) {
  if (position.kind === "empty") {
    return (
      <li className="roundPosition is-empty" aria-label="Empty position">
        <span aria-hidden="true">Empty position</span>
      </li>
    );
  }
  if (position.kind === "seatFiller") {
    return (
      <li className="roundPosition is-filler">
        <span className="roundPositionName">
          <span aria-hidden="true">🤖 </span>Bot <span className="smallAndGray">fills seat</span>
        </span>
      </li>
    );
  }

  const classes = [
    "roundPosition",
    `is-${position.outcome}`,
    position.isYou ? "is-you" : "",
    position.kind === "bot" ? "is-bot" : "",
  ].join(" ");
  return (
    <li className={classes}>
      <span className="roundPositionName">
        {position.user ? (
          <>
            {position.user.display} <span className="smallAndGray">@{position.user.username}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">🤖 </span>Bot {position.botNumber}{" "}
            <span className="smallAndGray">AI contestant</span>
          </>
        )}
        {position.isYou && <span className="roundYou">You</span>}
      </span>
      {position.from && (
        <span className="roundPositionNote smallAndGray">from {placeName(position.from)}</span>
      )}
      {position.outcome === "advances" && (
        <span className="roundOutcome is-advances">
          <span aria-hidden="true">↗ </span>Advances
          {position.next && <> to {placeName(position.next)}</>}
        </span>
      )}
      {position.outcome === "eliminated" && (
        <span className="roundOutcome is-eliminated">
          <span aria-hidden="true">✕ </span>Eliminated
        </span>
      )}
      {position.outcome === "winner" && (
        <span className="roundOutcome is-winner">
          <span aria-hidden="true">🏆 </span>Winner
        </span>
      )}
    </li>
  );
}

/** One game's card, with its positions, a link to its board game, and (for organizers) Abandon */
function GameCard({
  game,
  live,
  onAbandon,
}: {
  game: RoundGame;
  live: TournamentGamePreview | undefined;
  onAbandon: ((game: RoundGame) => void) | null;
}) {
  const headingId = `${roundElementId(game.place.round, game.place.game)}-heading`;
  const yours = game.positions.some((p) => "isYou" in p && p.isYou);
  const status =
    game.status === "playing" && live && !live.done
      ? `Playing · board round ${live.round} of ${live.totalRounds}`
      : gameStatusNames[game.status];
  return (
    <article
      id={roundElementId(game.place.round, game.place.game)}
      className={`roundGame${yours ? " is-yours" : ""}`}
      aria-labelledby={headingId}
      tabIndex={-1}
    >
      <h4 id={headingId}>
        Game {game.place.game + 1} <span className="smallAndGray">{status}</span>
      </h4>
      <ol className="roundPositions" aria-label={`Positions in ${placeName(game.place)}`}>
        {game.positions.map((position, index) => (
          <Position key={index} position={position} />
        ))}
      </ol>
      {(game.gameId || (onAbandon && game.status === "playing")) && (
        <div className="roundGameActions">
          {game.gameId && (
            <NavLink
              className="roundGameLink"
              to={`/game/${game.gameId}`}
              aria-label={`${yours && game.status !== "finished" ? "Play your game" : "Watch"}: ${placeName(game.place)}`}
            >
              {yours && game.status !== "finished" ? "Play your game" : "Watch game"}
            </NavLink>
          )}
          {onAbandon && game.status === "playing" && (
            <button
              type="button"
              className="roundsLink roundAbandon"
              aria-label={`Abandon ${placeName(game.place)}`}
              onClick={() => onAbandon(game)}
            >
              Abandon
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * The tournament preview's rounds: each round of the tournament as a column,
 * with a card for each of its board games and who plays in each position.
 * Rounds still to come show empty positions, which fill in as players
 * advance. Players who advance are marked with where they go next, and
 * players knocked out are marked as eliminated. The round being played, and
 * the current user's position, are highlighted.
 *
 * [Next] takes the user to the round being played, and to their own game in
 * it if they're playing.
 *
 * Each game links to its board game. The tournament's host and cohost can
 * also start the tournament, abandon a game that won't finish, and complete a
 * round once every game in it has a result.
 *
 * @param schedule - The tournament's schedule, or null if it hasn't started
 * @param username - The current user
 * @param games - The live previews of the tournament's board games
 * @param organizer - For the host or cohost: the tournament, and what to do
 *   with it once one of their actions changes it; null for anyone else
 */
export default function TournamentRounds({
  schedule,
  username,
  games,
  organizer = null,
}: {
  schedule: TournamentScheduleInfo | null;
  username: string;
  games: TournamentGamePreview[];
  organizer?: { tournamentId: string; onUpdate: (tournament: TournamentInfo) => void } | null;
}) {
  const auth = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [abandoning, setAbandoning] = useState<RoundGame | null>(null);

  /** Runs one of an organizer's actions, showing any error it gives */
  const act = (action: () => Promise<TournamentInfo>) => {
    if (!organizer) return;
    setBusy(true);
    setError(null);
    action()
      .then(organizer.onUpdate)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const errorMessage = error && (
    <p className="error-message" role="alert">
      {error}
    </p>
  );

  if (!schedule) {
    return (
      <div className="tournamentRounds">
        <div className="roundsToolbar">
          <button type="button" className="narrow" disabled aria-describedby="rounds-not-started">
            Next
          </button>
          {organizer && (
            <button
              type="button"
              className="primary narrow"
              disabled={busy}
              onClick={() => act(() => startTournamentSchedule(auth, organizer.tournamentId))}
            >
              Start tournament
            </button>
          )}
          <p id="rounds-not-started" className="smallAndGray">
            {organizer
              ? "Rounds begin when you start the tournament. Starting it makes the first round's board games."
              : "Rounds begin when the host starts the tournament."}
          </p>
        </div>
        {errorMessage}
      </div>
    );
  }

  const view = tournamentRoundsView(schedule, username);
  const liveGames = new Map(games.map((game) => [game.gameId, game]));

  /** Scrolls to a round or game, and moves focus there */
  const goTo = (round: number, game?: number) => {
    const target = document.getElementById(roundElementId(round, game));
    if (!target) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "nearest",
      inline: "start",
    });
    target.focus({ preventScroll: true });
  };

  const next = () => {
    const finalRound = view.rounds.filter(({ status }) => status !== "upcoming").at(-1)?.round;
    if (view.currentRound === null) {
      setNotice("The tournament is over.");
      if (finalRound !== undefined) goTo(finalRound);
    } else if (view.yourGame) {
      setNotice(`Your game: ${placeName(view.yourGame)}.`);
      goTo(view.yourGame.round, view.yourGame.game);
    } else if (view.eliminatedIn) {
      setNotice(
        `You were eliminated in Round ${view.eliminatedIn.round}. Round ${view.currentRound} is being played.`,
      );
      goTo(view.currentRound);
    } else {
      setNotice(
        view.isContestant
          ? `Round ${view.currentRound} is being played.`
          : `Round ${view.currentRound} is being played. You aren't playing in this tournament.`,
      );
      goTo(view.currentRound);
    }
  };

  const eliminatedGame: GamePlace | null = view.eliminatedIn;
  const entrants = schedule.progression?.bracketEntrantCount;
  const yourGameId = view.yourGame
    ? (schedule.rounds.find(({ round }) => round === view.yourGame!.round)?.games[
        view.yourGame.game
      ]?.gameId ?? null)
    : null;
  // A round whose games all have results, which an organizer can complete
  const current = schedule.rounds.find(({ status }) => status === "active");
  const completable = current?.games.every(({ result }) => result !== undefined) ?? false;

  return (
    <div className="tournamentRounds">
      <div className="roundsToolbar">
        <button
          type="button"
          className="primary narrow"
          onClick={next}
          aria-label={
            view.currentRound === null
              ? "Next: go to the final round"
              : view.yourGame
                ? "Next: go to your game in the current round"
                : "Next: go to the current round"
          }
        >
          Next
        </button>
        {organizer && current && completable && (
          <button
            type="button"
            className="primary narrow"
            disabled={busy}
            onClick={() =>
              act(() => completeTournamentRound(auth, organizer.tournamentId, current.round))
            }
          >
            Complete round {current.round}
          </button>
        )}
        <p className="smallAndGray">{formatSummary(schedule)}</p>
      </div>
      {errorMessage}
      <p className="roundsNotice" role="status">
        {notice}
        {notice && view.yourGame && yourGameId && (
          <>
            {" "}
            <NavLink className="roundsLink" to={`/game/${yourGameId}`}>
              Open your game
            </NavLink>
          </>
        )}
        {notice && eliminatedGame && (
          <>
            {" "}
            <button
              type="button"
              className="roundsLink"
              onClick={() => goTo(eliminatedGame.round, eliminatedGame.game)}
            >
              See your last game
            </button>
          </>
        )}
      </p>
      <div className="roundsScroller" role="region" aria-label="Tournament rounds" tabIndex={0}>
        {view.rounds.map((round) => {
          const headingId = `${roundElementId(round.round)}-heading`;
          const current = round.round === view.currentRound;
          const firstBracket =
            schedule.format === "combination" &&
            round.phase === "bracket" &&
            round.round === schedule.roundRobinRounds + 1;
          return (
            <section
              key={round.round}
              id={roundElementId(round.round)}
              className={`roundColumn is-${round.status}${current ? " is-current" : ""}`}
              aria-labelledby={headingId}
              aria-current={current ? "step" : undefined}
              tabIndex={-1}
            >
              <h3 id={headingId}>
                Round {round.round} <span className="roundPhase">{phaseNames[round.phase]}</span>
              </h3>
              <p className="roundStatus">{roundStatusNames[round.status]}</p>
              {firstBracket && entrants !== undefined && (
                <p className="smallAndGray roundNote">
                  Top {entrants} of the round robin advance here.
                </p>
              )}
              {round.games.map((game) => (
                <GameCard
                  key={game.place.game}
                  game={game}
                  live={game.gameId ? liveGames.get(game.gameId) : undefined}
                  onAbandon={organizer && !busy ? setAbandoning : null}
                />
              ))}
            </section>
          );
        })}
      </div>
      {organizer && (
        <ConfirmDialog
          open={abandoning !== null}
          message={
            abandoning
              ? `Abandon ${placeName(abandoning.place)}? It ends now, with the score it has.`
              : ""
          }
          confirmLabel="Abandon game"
          onConfirm={() => {
            const game = abandoning!;
            setAbandoning(null);
            act(() =>
              abandonTournamentGame(
                auth,
                organizer.tournamentId,
                game.place.round,
                game.place.game,
              ),
            );
          }}
          onCancel={() => setAbandoning(null)}
        />
      )}
    </div>
  );
}
