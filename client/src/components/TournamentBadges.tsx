import { NavLink } from "react-router-dom";
import type { ProfileTournamentBadge } from "../types/awardCeremony.ts";

/**
 * The tournament badges in a profile's achievements section, styled like the
 * unlocked achievements. Each says which tournament it came from, and links
 * to that tournament's award ceremony. Shows nothing without badges.
 *
 * @param badges - The badges, each with its tournament
 */
export default function TournamentBadges({ badges }: { badges: ProfileTournamentBadge[] }) {
  if (badges.length === 0) return null;
  return (
    <div className="tightSection">
      <h4 id="tournament-badges-heading">Tournament badges</h4>
      <ul className="plainList" aria-labelledby="tournament-badges-heading">
        {badges.map((badge) => (
          <li className="achievement unlocked" key={`${badge.tournamentId}:${badge.badgeId}`}>
            <span className="achievementIcon" role="img" aria-label={`${badge.name} badge`}>
              {badge.icon}
            </span>
            <div className="tightSection">
              <div>
                <strong>{badge.name}</strong> <span className="unlockedTag">Earned</span>
              </div>
              <div className="smallAndGray">{badge.description}</div>
              <div className="smallAndGray">
                From{" "}
                <NavLink to={`/tournament/${badge.tournamentId}/ceremony`}>
                  {badge.tournamentName}
                </NavLink>{" "}
                · {new Date(badge.date).toLocaleDateString()}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
