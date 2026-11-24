import "./AwardCeremony.css";
import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import useAwardCeremony from "../hooks/useAwardCeremony.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import { MOCK_CEREMONY_TOURNAMENT_ID } from "../mocks/awardCeremonyMock.ts";
import {
  type AwardCeremony as Ceremony,
  type CeremonyBadge,
  type CeremonyPlayer,
  type CeremonyStanding,
  isPlayer,
} from "../types/awardCeremony.ts";

/** How long the opening animation plays, unless it is skipped */
export const CEREMONY_ANIMATION_MS = 2000;

const PLACES = ["1st", "2nd", "3rd"];
const MEDALS = ["🥇", "🥈", "🥉"];

/** Whether the user has asked for less motion */
function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A player's name: a link to a person's profile, marked "(you)" for the
 * logged-in user, or a bot's name, clearly labelled as an AI bot.
 */
function PlayerName({ player }: { player: CeremonyPlayer }) {
  const { user } = useLoginContext();
  if (!player.user) {
    return (
      <span className="ceremonyBot">
        <span aria-hidden="true">🤖 </span>
        {player.name} <span className="ceremonyBotTag">AI bot</span>
      </span>
    );
  }
  return (
    <span>
      <NavLink to={`/profile/${player.user.username}`}>{player.name}</NavLink>
      {isPlayer(player, user) && <span className="ceremonyYou"> (you)</span>}
    </span>
  );
}

/** The winner, front and center */
function WinnerBanner({ ceremony, winner }: { ceremony: Ceremony; winner: CeremonyPlayer }) {
  const { user } = useLoginContext();
  const standing = ceremony.standings.find(
    (s) => s.name === winner.name && s.user?.username === winner.user?.username,
  );
  return (
    <section className="ceremonyWinner" aria-labelledby="ceremony-winner-heading">
      <span className="ceremonyTrophy" role="img" aria-label="Trophy">
        🏆
      </span>
      <h2 id="ceremony-winner-heading">{isPlayer(winner, user) ? "You won!" : "Champion"}</h2>
      <p className="ceremonyWinnerName">
        <PlayerName player={winner} />
      </p>
      {standing && (
        <p className="smallAndGray">
          {standing.stars} stars · {standing.coins} coins
        </p>
      )}
    </section>
  );
}

/** The top three (more, if there are ties), in order: first, second, third */
function Podium({ standings }: { standings: CeremonyStanding[] }) {
  const top = standings.filter(({ rank }) => rank <= 3);
  return (
    <section aria-labelledby="ceremony-podium-heading">
      <h2 id="ceremony-podium-heading">Podium</h2>
      <ol className="ceremonyPodium">
        {top.map((standing) => (
          <li
            key={`${standing.name}:${standing.user?.username}`}
            className={`ceremonyStep ceremonyStep${standing.rank}`}
          >
            <span
              className="ceremonyMedal"
              role="img"
              aria-label={`${PLACES[standing.rank - 1]} place`}
            >
              {MEDALS[standing.rank - 1]}
            </span>
            <span className="ceremonyStepName">
              <PlayerName player={standing} />
            </span>
            <span className="smallAndGray">{standing.stars} stars</span>
            <span className="ceremonyStepBlock" aria-hidden="true">
              {standing.rank}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Every player's final place and score */
function StandingsTable({ standings }: { standings: CeremonyStanding[] }) {
  const { user } = useLoginContext();
  const tied = (rank: number) => standings.filter((s) => s.rank === rank).length > 1;
  return (
    <section aria-labelledby="ceremony-standings-heading">
      <h2 id="ceremony-standings-heading">Final standings</h2>
      <div className="ceremonyTableWrap">
        <table className="ceremonyStandings" aria-labelledby="ceremony-standings-heading">
          <thead>
            <tr>
              <th scope="col">Place</th>
              <th scope="col">Player</th>
              <th scope="col">Stars</th>
              <th scope="col">Coins</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((standing) => (
              <tr
                key={`${standing.name}:${standing.user?.username}`}
                className={[
                  standing.rank <= 3 ? `ceremonyTop ceremonyTop${standing.rank}` : "",
                  isPlayer(standing, user) ? "ceremonyMine" : "",
                ].join(" ")}
              >
                <td>
                  {standing.rank}
                  {tied(standing.rank) && <span className="smallAndGray"> (tie)</span>}
                </td>
                <th scope="row">
                  <PlayerName player={standing} />
                </th>
                <td>{standing.stars}</td>
                <td>{standing.coins}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Every badge awarded, with the logged-in user's own highlighted */
function BadgeList({ badges }: { badges: CeremonyBadge[] }) {
  const { user } = useLoginContext();
  return (
    <section aria-labelledby="ceremony-badges-heading">
      <h2 id="ceremony-badges-heading">Badges awarded</h2>
      {badges.length === 0 ? (
        <p className="smallAndGray">No badges were awarded.</p>
      ) : (
        <ul className="ceremonyBadges">
          {badges.map((badge) => {
            const mine = isPlayer(badge.recipient, user);
            return (
              <li
                key={badge.badgeId}
                className={`ceremonyBadge${mine ? " ceremonyBadgeMine" : ""}`}
              >
                <span className="ceremonyBadgeIcon" role="img" aria-label={`${badge.name} badge`}>
                  {badge.icon}
                </span>
                <div className="tightSection">
                  <span className="ceremonyBadgeKind">
                    {badge.kind === "placement" ? "Placement" : "Achievement"}
                  </span>
                  <strong>{badge.name}</strong>
                  <span className="smallAndGray">{badge.description}</span>
                  <span>
                    Awarded to <PlayerName player={badge.recipient} />
                  </span>
                  {mine && <span className="ceremonyAdded">✓ Added to your profile</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The award ceremony at the end of a tournament: the winner, a podium for the
 * top three, the final standings, and every badge awarded. A short opening
 * animation plays unless the user prefers reduced motion, and can be skipped;
 * everything is on the page from the start, so nothing depends on it.
 */
export default function AwardCeremony() {
  const { tournamentId } = useParams();
  const { user } = useLoginContext();
  // tournamentId is always on this page's route
  const ceremony = useAwardCeremony(tournamentId!);
  const [animating, setAnimating] = useState(() => !prefersReducedMotion());

  useEffect(() => {
    if (!animating) return;
    const timer = setTimeout(() => setAnimating(false), CEREMONY_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [animating]);

  const backLink = (
    <p>
      {tournamentId !== MOCK_CEREMONY_TOURNAMENT_ID && (
        <>
          <NavLink to={`/tournament/${tournamentId}/live`}>Back to the live lobby</NavLink> ·{" "}
        </>
      )}
      <NavLink to="/tournaments">All tournaments</NavLink>
    </p>
  );

  if ("message" in ceremony) {
    const failed = ceremony.message.startsWith("Error");
    return (
      <div className="content">
        <h1>Award Ceremony</h1>
        <p role={failed ? "alert" : "status"} className={failed ? "error-message" : undefined}>
          {ceremony.message}
        </p>
        {backLink}
      </div>
    );
  }

  const date = new Date(ceremony.date).toLocaleDateString(undefined, { dateStyle: "long" });
  if (ceremony.standings.length === 0) {
    return (
      <div className="content">
        <h1>{ceremony.tournamentName}: Award Ceremony</h1>
        <p className="smallAndGray">{date}</p>
        <p role="status">
          There are no results yet. The ceremony will be ready once the tournament's games have
          finished.
        </p>
        {backLink}
      </div>
    );
  }

  const myBadges = ceremony.badges.filter(({ recipient }) => isPlayer(recipient, user));
  return (
    <div className={`content ceremony${animating ? " ceremonyAnimating" : ""}`}>
      <div className="ceremonyHeader">
        <div>
          <h1>{ceremony.tournamentName}: Award Ceremony</h1>
          <p className="smallAndGray">{date}</p>
        </div>
        {animating && (
          <button type="button" className="narrow" onClick={() => setAnimating(false)}>
            Skip animation
          </button>
        )}
      </div>

      {myBadges.length > 0 && (
        <p className="ceremonyMyBadges">
          You earned {myBadges.length} badge{myBadges.length === 1 ? "" : "s"}:{" "}
          {myBadges.map(({ name }) => name).join(", ")}. They've been added to your profile.
        </p>
      )}

      {ceremony.winner && <WinnerBanner ceremony={ceremony} winner={ceremony.winner} />}
      <Podium standings={ceremony.standings} />
      <StandingsTable standings={ceremony.standings} />
      <BadgeList badges={ceremony.badges} />
      {backLink}
    </div>
  );
}
