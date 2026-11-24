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
  title,
  description,
  preview,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  checked: boolean;
  disabled?: boolean;
  title: string;
  description: string;
  preview: ReactNode;
  onChange: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <label className={`optionCard${checked ? " chosen" : ""}${disabled ? " unavailable" : ""}`}>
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

interface DecorationGroupProps {
  legend: string;
  chosen: ProfileDecoration[];
  options: (AppearanceOption<ProfileDecoration> & { icon: string })[];
  onChange: (chosen: ProfileDecoration[]) => void;
}

/**
 * Lets the player turn decorations on and off, up to `MAX_PROFILE_DECORATIONS` at once.
 * When the limit is reached, the others can't be turned on until one is turned off.
 */
export function DecorationGroup({ legend, chosen, options, onChange }: DecorationGroupProps) {
  const group = useId();
  const full = chosen.length >= MAX_PROFILE_DECORATIONS;
  const toggle = (id: ProfileDecoration) =>
    onChange(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id]);

  return (
    <fieldset className="optionGroup">
      <legend>{legend}</legend>
      <div className="smallAndGray" role="status">
        {chosen.length} of {MAX_PROFILE_DECORATIONS} selected
        {full && ". Turn one off to choose another."}
      </div>
      <div className="optionGrid">
        {options.map(({ id, name, description, icon }) => (
          <OptionCard
            key={id}
            type="checkbox"
            name={group}
            checked={chosen.includes(id)}
            disabled={full && !chosen.includes(id)}
            title={name}
            description={description}
            preview={
              <span className="optionPreview iconPreview" aria-hidden="true">
                {icon}
              </span>
            }
            onChange={() => toggle(id)}
          />
        ))}
      </div>
    </fieldset>
  );
}
