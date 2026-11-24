import "./Profile.css";
import type { AchievementStatus } from "@gamenite/shared";
import useTimeSince from "../hooks/useTimeSince.ts";

/**
 * The achievements a player has chosen to feature, in the order they chose, with the date
 * each was unlocked. An achievement that is not unlocked, or that this version of the app
 * does not know, is left out. Nothing is shown at all if there is nothing to feature.
 */
export default function AchievementShowcase({
  achievements,
  chosen,
}: {
  achievements: AchievementStatus[];
  chosen: string[];
}) {
  const timeSince = useTimeSince();
  const featured = chosen.flatMap((id) => {
    const found = achievements.find(({ definition }) => definition.id === id);
    return found && found.progress.unlockedAt !== null ? [found] : [];
  });
  if (featured.length === 0) return null;

  return (
    <section aria-labelledby="showcase-heading" className="spacedSection">
      <h3 id="showcase-heading">Showcase</h3>
      <ul className="showcaseGrid plainList" aria-label="Featured achievements">
        {featured.map(({ definition, progress }) => (
          <li className="showcaseTile" key={definition.id}>
            <span className="showcaseIcon" aria-hidden="true">
              {definition.icon}
            </span>
            <strong>{definition.name}</strong>
            <span className="smallAndGray">{definition.description}</span>
            <span
              className="smallAndGray"
              title={progress.unlockedAt ? new Date(progress.unlockedAt).toLocaleString() : ""}
            >
              Unlocked {progress.unlockedAt && timeSince(progress.unlockedAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
