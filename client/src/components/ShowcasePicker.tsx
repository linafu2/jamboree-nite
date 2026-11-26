import "./Appearance.css";
import { useId } from "react";
import { MAX_SHOWCASED_ACHIEVEMENTS, type AchievementStatus } from "@gamenite/shared";

interface ShowcasePickerProps {
  achievements: AchievementStatus[];
  /** The ids of the chosen achievements, in the order they will be shown */
  chosen: string[];
  onChange: (chosen: string[]) => void;
}

/**
 * Lets the player choose which of their unlocked achievements to feature on their profile,
 * and in what order. Every achievement is listed, but one that is not unlocked yet is
 * disabled and says what it takes to unlock it. At most `MAX_SHOWCASED_ACHIEVEMENTS` can be
 * chosen, and the chosen ones can be moved up and down.
 */
export default function ShowcasePicker({ achievements, chosen, onChange }: ShowcasePickerProps) {
  const group = useId();
  const full = chosen.length >= MAX_SHOWCASED_ACHIEVEMENTS;
  const unlockedCount = achievements.filter(({ progress }) => progress.unlockedAt !== null).length;
  const nameOf = (id: string) =>
    achievements.find(({ definition }) => definition.id === id)?.definition.name ?? id;

  const toggle = (id: string) =>
    onChange(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);
  const move = (index: number, by: -1 | 1) => {
    const next = [...chosen];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  return (
    <fieldset className="optionGroup">
      <legend>Achievement showcase</legend>
      <div className="smallAndGray" role="status">
        {chosen.length} of {MAX_SHOWCASED_ACHIEVEMENTS} selected · {unlockedCount} of{" "}
        {achievements.length} unlocked
        {full && ". Turn one off to choose another."}
      </div>
      <ul className="plainList showcaseChoices">
        {achievements.map(({ definition, progress }) => {
          const unlocked = progress.unlockedAt !== null;
          const isChosen = unlocked && chosen.includes(definition.id);
          const id = `${group}-${definition.id}`;
          return (
            <li
              key={definition.id}
              className={`showcaseChoice${isChosen ? " chosen" : ""}${unlocked ? "" : " locked"}`}
            >
              <input
                id={id}
                type="checkbox"
                checked={isChosen}
                disabled={!unlocked || (full && !isChosen)}
                aria-describedby={`${id}-info`}
                onChange={() => toggle(definition.id)}
              />
              <label htmlFor={id}>
                <span className="showcaseIcon" aria-hidden="true">
                  {unlocked ? definition.icon : "🔒"}
                </span>
                <span className="optionName">{definition.name}</span>
              </label>
              <span id={`${id}-info`} className="smallAndGray">
                {unlocked
                  ? definition.description
                  : `Locked. ${definition.description} (${Math.min(progress.progress, definition.condition.target)}/${definition.condition.target})`}
              </span>
            </li>
          );
        })}
      </ul>

      {chosen.length > 0 && (
        <>
          <div className="optionName">Order on your profile</div>
          <ol className="showcaseOrder">
            {chosen.map((id, index) => (
              <li key={id}>
                <span>{nameOf(id)}</span>
                <span className="showcaseMoves">
                  <button
                    type="button"
                    className="secondary narrow"
                    aria-label={`Move ${nameOf(id)} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="secondary narrow"
                    aria-label={`Move ${nameOf(id)} down`}
                    disabled={index === chosen.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </fieldset>
  );
}
