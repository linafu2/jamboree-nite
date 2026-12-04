import "./Profile.css";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { AchievementStatus } from "@gamenite/shared";

/**
 * The profile's achievements section: every achievement in the catalog, with
 * a progress bar toward each one and a tag on the ones that are unlocked.
 * With a `username`, it links to that player's full achievement collection.
 * Anything in `children` (such as tournament badges) follows the list.
 */
export default function AchievementSummary({
  achievements,
  username,
  children,
}: {
  achievements: AchievementStatus[];
  username?: string;
  children?: ReactNode;
}) {
  const unlockedCount = achievements.filter(({ progress }) => progress.unlockedAt !== null).length;
  return (
    <section aria-labelledby="achievements-heading" className="spacedSection">
      <h3 id="achievements-heading">Achievements</h3>
      <div className="smallAndGray">
        {unlockedCount} of {achievements.length} unlocked
      </div>
      <ul className="plainList" aria-label="Catalog achievements">
        {achievements.map(({ definition, progress }) => {
          const unlocked = progress.unlockedAt !== null;
          const { target } = definition.condition;
          const shown = Math.min(progress.progress, target);
          return (
            <li className={`achievement ${unlocked ? "unlocked" : "locked"}`} key={definition.id}>
              <span className="achievementIcon" aria-hidden="true">
                {definition.icon}
              </span>
              <div className="tightSection">
                <div>
                  <strong>{definition.name}</strong>{" "}
                  {unlocked && <span className="unlockedTag">Unlocked</span>}
                </div>
                <div className="smallAndGray">{definition.description}</div>
                <div>
                  <progress value={shown} max={target} aria-label={`${definition.name} progress`} />{" "}
                  <span className="smallAndGray">
                    {shown}/{target}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {username && <NavLink to={`/profile/${username}/achievements`}>View full collection</NavLink>}
      {children}
    </section>
  );
}
