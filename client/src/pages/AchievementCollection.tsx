import "./AchievementCollection.css";
import { useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import dayjs from "dayjs";
import type { AchievementStatus } from "@gamenite/shared";
import useProfile from "../hooks/useProfile.ts";
import { progressUnit, rewardText } from "../util/achievementFormat.ts";
import { gameNames } from "../util/consts.ts";

type Filter = "all" | "unlocked" | "locked";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unlocked", label: "Unlocked" },
  { key: "locked", label: "Locked" },
];

/**
 * One achievement in the collection: its icon, name, whether and when it was
 * unlocked, what it takes to unlock it, the player's progress as numbers and
 * a bar, and what it rewards.
 */
function AchievementCard({ definition, progress }: AchievementStatus) {
  const unlocked = progress.unlockedAt !== null;
  const { target } = definition.condition;
  const shown = Math.min(progress.progress, target);
  const percent = Math.round((shown / target) * 100);
  const reward = rewardText(definition.reward);

  return (
    <li className={`collectionCard ${unlocked ? "unlocked" : "locked"}`}>
      <div className="collectionCardTop">
        <span className="collectionIcon" aria-hidden="true">
          {definition.icon}
          {!unlocked && <span className="collectionLock">🔒</span>}
        </span>
        <div>
          <h3 className="collectionName">{definition.name}</h3>
          {unlocked ? (
            <span className="collectionStatus unlocked">
              Unlocked {dayjs(progress.unlockedAt).format("MMM D, YYYY")}
            </span>
          ) : (
            <span className="collectionStatus locked">Locked</span>
          )}
        </div>
      </div>
      <p className="collectionRequirement">
        <span className="smallAndGray">Requirement:</span> {definition.description}
      </p>
      <progress
        value={shown}
        max={target}
        aria-label={`${definition.name} progress: ${shown} of ${target}`}
      />
      <div className="smallAndGray">
        {shown} / {target}{" "}
        {progressUnit(
          definition.condition,
          definition.condition.game && gameNames[definition.condition.game],
        )}{" "}
        · {percent}%
      </div>
      {reward && <div className="smallAndGray">Reward: {reward}</div>}
    </li>
  );
}

/**
 * A player's full achievement collection: every achievement in the catalog,
 * locked and unlocked, with its requirement and the player's progress toward
 * it. The player can show all of them, or only the unlocked or locked ones.
 */
export default function AchievementCollection() {
  const { username } = useParams();
  const [filter, setFilter] = useState<Filter>("all");

  // non-nullish assertion is okay here given that AchievementCollection is only
  // called in a route with `:username` on the path
  const profile = useProfile(username!);
  if ("message" in profile) return <div className="content">{profile.message}</div>;

  const { achievements } = profile;
  const unlockedCount = achievements.filter(({ progress }) => progress.unlockedAt !== null).length;
  const counts = {
    all: achievements.length,
    unlocked: unlockedCount,
    locked: achievements.length - unlockedCount,
  };
  const shown = achievements.filter(
    ({ progress }) =>
      filter === "all" || (filter === "unlocked") === (progress.unlockedAt !== null),
  );

  return (
    <div className="content" data-profile-theme={profile.details.customization.theme}>
      <section className="spacedSection">
        <h2>Achievements for {profile.user.display}</h2>
        <NavLink to={`/profile/${profile.user.username}`}>Back to profile</NavLink>
        <div className="collectionSummary">
          <progress
            value={unlockedCount}
            max={achievements.length}
            aria-label="Achievements unlocked"
          />
          <span>
            {unlockedCount} of {achievements.length} unlocked
          </span>
        </div>
      </section>

      <div className="collectionFilters" role="group" aria-label="Show achievements">
        {FILTERS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className={filter === key ? "selected" : ""}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="smallAndGray">
          {filter === "unlocked"
            ? "No achievements unlocked yet."
            : "Every achievement is unlocked!"}
        </p>
      ) : (
        <ul className="collectionGrid" aria-label="Achievement collection">
          {shown.map((status) => (
            <AchievementCard key={status.definition.id} {...status} />
          ))}
        </ul>
      )}
    </div>
  );
}
