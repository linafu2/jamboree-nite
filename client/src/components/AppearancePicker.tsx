import "./Appearance.css";
import { useId, type ReactNode } from "react";
import {
  MAX_PROFILE_DECORATIONS,
  type AppearanceOption,
  type ProfileDecoration,
} from "@gamenite/shared";

interface ChoiceGroupProps<Id extends string> {
  /** What is being chosen, like "Profile theme" */
  legend: string;
  /** The currently chosen option, or "" for the default */
  value: Id | "";
  /** What the default option is called and says, like "Default" */
  noneName: string;
  noneDescription: string;
  options: AppearanceOption<Id>[];
  onChange: (value: Id | "") => void;
  /** A small picture of an option, or of the default when the id is "" */
  preview: (id: Id | "") => ReactNode;
}

/** One card of a picker: a radio button or a checkbox, a picture, a name, and a description */
function OptionCard({
  type,
  name,
  checked,
  disabled = false,
  locked = false,
  title,
  description,
  preview,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  disabled?: boolean;
  /** Shown with a lock, for an option the player has not earned yet */
  locked?: boolean;
  title: string;
  description: string;
  preview: ReactNode;
  onChange: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <label
      className={`optionCard${checked ? " chosen" : ""}${disabled ? " unavailable" : ""}${locked ? " locked" : ""}`}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onChange={onChange}
      />
      {preview}
      <span className="optionText">
        <span id={titleId} className="optionName">
          {title}
        </span>
        <span id={descriptionId} className="optionDescription smallAndGray">
          {description}
        </span>
      </span>
    </label>
  );
}

/**
 * Lets the player pick one of several options, or the default. Every option is shown
 * at once, each with a picture and a description, so the player can compare them before
 * choosing. Used for themes and banners.
 */
export function ChoiceGroup<Id extends string>({
  legend,
  value,
  noneName,
  noneDescription,
  options,
  onChange,
  preview,
}: ChoiceGroupProps<Id>) {
  const group = useId();
  return (
    <fieldset className="optionGroup">
      <legend>{legend}</legend>
      <div className="optionGrid">
        <OptionCard
          type="radio"
          name={group}
          checked={value === ""}
          title={noneName}
          description={noneDescription}
          preview={preview("")}
          onChange={() => onChange("")}
        />
        {options.map(({ id, name, description }) => (
          <OptionCard
            key={id}
            type="radio"
            name={group}
            checked={value === id}
            title={name}
            description={description}
            preview={preview(id)}
            onChange={() => onChange(id)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** One earnable option in a picker (a decoration or a badge), and whether the player has earned it */
export type LockedChoice<Id extends string> = AppearanceOption<Id> & {
  icon: string;
  unlocked: boolean;
  /** What unlocks it, like "First Win: Win 1 match." */
  unlockedBy?: string;
};

/** One decoration in the picker, and whether the player has earned it */
export type DecorationChoice = LockedChoice<ProfileDecoration>;

interface DecorationGroupProps<Id extends string> {
  legend: string;
  chosen: Id[];
  options: LockedChoice<Id>[];
  onChange: (chosen: Id[]) => void;
  /** The most that can be turned on at once; decorations by default */
  max?: number;
}

/**
 * Lets the player turn earned options (decorations or badges) on and off, up to `max` at
 * once. An option that has not been unlocked yet is shown with a lock and what unlocks it,
 * and cannot be turned on. When the limit is reached, the others can't be turned on until
 * one is turned off.
 */
export function DecorationGroup<Id extends string>({
  legend,
  chosen,
  options,
  onChange,
  max = MAX_PROFILE_DECORATIONS,
}: DecorationGroupProps<Id>) {
  const group = useId();
  const full = chosen.length >= max;
  const unlockedCount = options.filter(({ unlocked }) => unlocked).length;
  const toggle = (id: Id) =>
    onChange(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

  return (
    <fieldset className="optionGroup">
      <legend>{legend}</legend>
      <div className="smallAndGray" role="status">
        {chosen.length} of {max} selected · {unlockedCount} of {options.length} unlocked
        {full && ". Turn one off to choose another."}
      </div>
      <div className="optionGrid">
        {options.map(({ id, name, description, icon, unlocked, unlockedBy }) => (
          <OptionCard
            key={id}
            type="checkbox"
            name={group}
            checked={unlocked && chosen.includes(id)}
            disabled={!unlocked || (full && !chosen.includes(id))}
            locked={!unlocked}
            title={name}
            description={
              unlocked
                ? description
                : unlockedBy
                  ? `Locked. Unlock it with ${unlockedBy}`
                  : "Locked."
            }
            preview={
              <span className="optionPreview iconPreview" aria-hidden="true">
                <span className="decorationIcon">{icon}</span>
                {!unlocked && <span className="lockIcon">🔒</span>}
              </span>
            }
            onChange={() => toggle(id)}
          />
        ))}
      </div>
    </fieldset>
  );
}
