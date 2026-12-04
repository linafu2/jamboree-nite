import "./TournamentPreview.css";
import { useCallback, useEffect, useState } from "react";
import type {
  TournamentGamePreview,
  TournamentGameSeat,
  TournamentInfo,
  TournamentScheduleInfo,
} from "@gamenite/shared";
import useLoginContext from "../hooks/useLoginContext.ts";
import { getTournamentGames } from "../services/tournamentService.ts";
import { jamboreeCharacterColors } from "../games/jamboreeCharacterColors.ts";
import { getSpaceGridPosition } from "../games/jamboreeBoardLayout.ts";
import TournamentRounds from "./TournamentRounds.tsx";

/** Token colors for seats without a character, in seat order */
const SEAT_COLORS = ["#a83228", "#267c36", "#ad4578", "#795033"];

/** The color of a seat's token on the board */
function seatColor(seat: TournamentGameSeat, index: number): string {
  return seat.characterId ? jamboreeCharacterColors[seat.characterId] : SEAT_COLORS[index];
}

/** The names of a game's seats: the player's name, or "Bot N" for AI bots */
function seatNames(seats: TournamentGameSeat[]): string[] {
  let bots = 0;
  return seats.map((seat) => (seat.user ? seat.user.display : `Bot ${++bots}`));
}

/**
 * A small map of a game's board, with a numbered token for each seat on the
 * space it is on. The seat list beside it says the same thing in words, so
 * screen readers skip the map.
 */
function BoardMap({ game }: { game: TournamentGamePreview }) {
  if (!game.spaces) return null;
  return (
    <div className="previewBoard" aria-hidden="true">
      {game.spaces.map((space) => {
        const occupants = game.seats.flatMap((seat, index) =>
          seat.position === space.index ? [index] : [],
        );
        return (
          <div
            key={space.index}
            className={`previewSpace previewSpace-${space.kind}`}
            style={getSpaceGridPosition(space.index)}
            title={`Space ${space.index + 1}`}
          >
            {space.index === game.starSpaceIndex && <span className="previewStar">★</span>}
            {occupants.map((index) => (
              <span
                key={index}
                className="previewToken"
                style={{ backgroundColor: seatColor(game.seats[index], index) }}
              >
                {index + 1}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** One tournament game: its board map, and each seat's place and score */
function GamePreview({ game, number }: { game: TournamentGamePreview; number: number }) {
  const names = seatNames(game.seats);
  const status = game.done ? "Finished" : `Round ${game.round} of ${game.totalRounds}`;
  const headingId = `preview-game-${game.gameId}`;
  return (
    <article className="previewGame" aria-labelledby={headingId}>
      <h3 id={headingId}>
        Game {number} <span className="smallAndGray">{status}</span>
      </h3>
      <BoardMap game={game} />
      <ol className="previewSeats" aria-label={`Players in game ${number}`}>
        {game.seats.map((seat, index) => (
          <li key={index}>
            <span
              className="previewToken"
              style={{ backgroundColor: seatColor(seat, index) }}
              aria-hidden="true"
            >
              {index + 1}
            </span>
            <span className="previewSeatName">
              {seat.user ? (
                <>
                  {names[index]} <span className="smallAndGray">@{seat.user.username}</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">🤖 </span>
                  {names[index]} <span className="smallAndGray">AI player</span>
                </>
              )}
            </span>
            <span className="previewSeatScore">
              {seat.position !== null && <span>Space {seat.position + 1}</span>}
              <span aria-label={`${seat.stars} stars`}>
                <span aria-hidden="true">★ {seat.stars}</span>
              </span>
              <span aria-label={`${seat.coins} coins`}>
                <span aria-hidden="true">● {seat.coins}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
    </article>
  );
}

/**
 * The live lobby's tournament preview: the tournament's rounds (see
 * `TournamentRounds`), and a live map of each board game being played in the
 * tournament, showing where each contestant is and their score. It updates
 * as the games are played and the rounds move on.
 *
 * @param tournamentId - The tournament
 * @param started - Whether the tournament's date has passed, so a tournament
 *   without games says they have concluded rather than that they will appear
 * @param schedule - The tournament's schedule, or null if it hasn't started;
 *   leave it out to show only the board games
 * @param onUpdate - For the host or cohost, what to do with the tournament
 *   once one of their actions on its rounds changes it; leave it out for
 *   anyone else
 */
export default function TournamentPreview({
  tournamentId,
  started,
  schedule,
  onUpdate,
}: {
  tournamentId: string;
  started: boolean;
  schedule?: TournamentScheduleInfo | null;
  onUpdate?: (tournament: TournamentInfo) => void;
}) {
  const { socket, user } = useLoginContext();
  // Each result remembers which tournament it is for, so a stale one is never shown
  const [loaded, setLoaded] = useState<{ id: string; games: TournamentGamePreview[] } | null>(null);
  const [failed, setFailed] = useState<{ id: string; error: string } | null>(null);

  /** Loads the games as they are now; each result is kept with its tournament's id */
  const load = useCallback(() => {
    getTournamentGames(tournamentId)
      .then((games) => setLoaded({ id: tournamentId, games }))
      .catch((err: unknown) =>
        setFailed({ id: tournamentId, error: err instanceof Error ? err.message : String(err) }),
      );
  }, [tournamentId]);

  useEffect(() => {
    load();
  }, [load]);

  // The live lobby already watches the tournament, so its games' updates arrive
  // here. After reconnecting, load them again in case an update was missed.
  useEffect(() => {
    const handleUpdate = (update: { tournamentId: string; game: TournamentGamePreview }) => {
      if (update.tournamentId !== tournamentId) return;
      setLoaded((current) => {
        const games = current?.id === tournamentId ? current.games : [];
        const known = games.some(({ gameId }) => gameId === update.game.gameId);
        return {
          id: tournamentId,
          games: known
            ? games.map((game) => (game.gameId === update.game.gameId ? update.game : game))
            : [...games, update.game],
        };
      });
    };
    socket.on("tournamentGameUpdated", handleUpdate);
    socket.on("connect", load);
    return () => {
      socket.off("tournamentGameUpdated", handleUpdate);
      socket.off("connect", load);
    };
  }, [socket, tournamentId, load]);

  const games = loaded?.id === tournamentId ? loaded.games : null;
  const error = failed?.id === tournamentId ? failed.error : null;

  return (
    <section className="lobbyCard tournamentPreview" aria-labelledby="tournament-preview-heading">
      <h2 id="tournament-preview-heading">Tournament preview</h2>
      {schedule !== undefined && (
        <>
          <TournamentRounds
            schedule={schedule}
            username={user.username}
            games={games ?? []}
            organizer={onUpdate ? { tournamentId, onUpdate } : null}
          />
          <h3 className="previewSubheading">Board games</h3>
        </>
      )}
      {error ? (
        <p className="error-message" role="alert">
          {error}
        </p>
      ) : games === null ? (
        <p className="smallAndGray">Loading games…</p>
      ) : games.length === 0 ? (
        <p className="smallAndGray">
          {started
            ? "Games have concluded."
            : "Games will appear here once the first round begins, with a live map of each board and where every contestant is."}
        </p>
      ) : (
        <div className="previewGames">
          {games.map((game, index) => (
            <GamePreview key={game.gameId} game={game} number={index + 1} />
          ))}
        </div>
      )}
    </section>
  );
}
