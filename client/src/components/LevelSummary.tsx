import "./Profile.css";
import type { LevelInfo } from "@gamenite/shared";

/**
 * The profile's level section: the player's level and total XP, and a progress bar
 * toward the next level. A player with no XP yet sees an empty bar and how to earn
 * some. The bar is a native progress element with a label and a text description, so
 * screen readers say, for example, "Progress to level 6: 190 of 200 XP".
 *
 * @param level - The player's level and progress, from their profile
 */
export default function LevelSummary({ level }: { level: LevelInfo }) {
  const { xp, level: current, xpIntoLevel, xpForNextLevel, xpToNextLevel } = level;
  const next = current + 1;
  return (
    <section aria-labelledby="level-heading" className="spacedSection levelSummary">
      <h3 id="level-heading">Level</h3>
      <div className="statTiles">
        <div className="statTile" role="group" aria-label="Level">
          <div className="statValue">{current}</div>
          <div className="smallAndGray">Level</div>
        </div>
        <div className="statTile" role="group" aria-label="Total XP">
          <div className="statValue">{xp.toLocaleString()}</div>
          <div className="smallAndGray">Total XP</div>
        </div>
      </div>
      <div className="tightSection">
        <progress
          className="levelBar"
          value={xpIntoLevel}
          max={xpForNextLevel}
          aria-label={`Progress to level ${next}`}
          aria-valuetext={`${xpIntoLevel} of ${xpForNextLevel} XP`}
        />
        <div className="smallAndGray">
          {xpIntoLevel} / {xpForNextLevel} XP · {xpToNextLevel} XP to level {next}
        </div>
      </div>
      {xp === 0 && <p>No XP yet. Finish a game to earn your first XP.</p>}
    </section>
  );
}
