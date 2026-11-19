import type { KeyboardEvent, ReactNode } from "react";
import {
  type BoardGameRoundCount,
  MAX_BANNED_WORD_LIMIT,
  MAX_TOURNAMENT_CAPACITY,
  MAX_TOURNAMENT_ROUNDS,
  MIN_BANNED_WORD_LIMIT,
  MIN_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_ROUNDS,
} from "@gamenite/shared";
import { GAME_ROUND_CHOICES, type TournamentSettingsForm } from "../hooks/useTournamentSettings.ts";
import { TIME_ZONES } from "../util/consts.ts";
import { earliestTournamentTime } from "../util/tournamentTime.ts";
import "../pages/NewTournament.css";

/**
 * A labeled pair of Y/N radio buttons.
 */
export function YesNo({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <fieldset className="yesNo">
      <legend>{label}</legend>
      <label>
        Y
        <input type="radio" name={name} checked={value} onChange={() => onChange(true)} />
      </label>
      <label>
        N
        <input type="radio" name={name} checked={!value} onChange={() => onChange(false)} />
      </label>
    </fieldset>
  );
}

/**
 * Runs `action` when Enter is pressed, instead of submitting the form.
 */
export function onEnter(action: () => void) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    action();
  };
}

/**
 * A form field with a label above it.
 */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="tournamentField">
      <span>{label}</span>
      {children}
    </label>
  );
}

/**
 * The required tournament name field.
 */
export function NameField({ form }: { form: TournamentSettingsForm }) {
  return (
    <Field label="Tournament name:">
      <input
        className="pillInput"
        value={form.tournamentName}
        onChange={(e) => form.setTournamentName(e.target.value)}
        placeholder="Name your tournament…"
        required
      />
    </Field>
  );
}

/**
 * Banned words, rounds, and the tournament's date and time zone.
 * @param isNew - true for a new tournament, which can't be scheduled before tomorrow
 */
export function RuleFields({ form, isNew }: { form: TournamentSettingsForm; isNew: boolean }) {
  return (
    <>
      <Field label="Add banned words:">
        <input
          className="pillInput"
          value={form.bannedWordInput}
          onChange={(e) => form.setBannedWordInput(e.target.value)}
          onKeyDown={onEnter(form.addBannedWord)}
          placeholder="Type here…"
        />
      </Field>
      {form.bannedWords.length > 0 && (
        <ul className="tournamentList">
          {form.bannedWords.map((word) => (
            <li key={word}>
              {word}
              <button
                type="button"
                className="removeButton"
                aria-label={`Remove banned word ${word}`}
                onClick={() => form.removeBannedWord(word)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <Field label="Banned word limit:">
        <input
          className="pillInput small"
          type="number"
          min={MIN_BANNED_WORD_LIMIT}
          max={MAX_BANNED_WORD_LIMIT}
          step={1}
          value={form.bannedWordLimit}
          onChange={(e) => form.setBannedWordLimit(e.target.value)}
          placeholder={`${MIN_BANNED_WORD_LIMIT}-${MAX_BANNED_WORD_LIMIT}`}
        />
      </Field>

      <YesNo
        label="Kick out after limit?"
        name="kickOut"
        value={form.kickOut}
        onChange={form.setKickOut}
      />

      <Field label="Number of rounds:">
        <input
          className="pillInput small"
          type="number"
          min={MIN_TOURNAMENT_ROUNDS}
          max={MAX_TOURNAMENT_ROUNDS}
          step={1}
          value={form.roundCount}
          onChange={(e) => form.setRoundCount(e.target.value)}
          placeholder="#"
        />
      </Field>

      <Field label="Board game rounds per game:">
        <select
          className="pillInput small"
          value={form.gameRoundCount}
          onChange={(e) => form.setGameRoundCount(Number(e.target.value) as BoardGameRoundCount)}
        >
          {GAME_ROUND_CHOICES.map((rounds) => (
            <option key={rounds} value={rounds}>
              {rounds}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Select time:">
        <input
          className="pillInput"
          type="datetime-local"
          min={isNew ? earliestTournamentTime() : undefined}
          value={form.date}
          onChange={(e) => form.setDate(e.target.value)}
        />
      </Field>

      <Field label="Time zone:">
        <select
          className="pillInput"
          value={form.timeZone}
          onChange={(e) => form.setTimeZone(e.target.value)}
        >
          <option value="">Select a time zone (ET, PT, etc.)</option>
          {TIME_ZONES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

/**
 * Round robin, bracket, and capacity.
 */
export function FormatFields({ form }: { form: TournamentSettingsForm }) {
  return (
    <>
      <YesNo
        label="Round robin?"
        name="roundRobin"
        value={form.roundRobin}
        onChange={form.setRoundRobin}
      />
      <YesNo label="Bracket?" name="bracket" value={form.bracket} onChange={form.setBracket} />

      <Field label="Capacity:">
        <input
          className="pillInput small"
          type="number"
          min={MIN_TOURNAMENT_CAPACITY}
          max={MAX_TOURNAMENT_CAPACITY}
          step={1}
          value={form.capacity}
          onChange={(e) => form.setCapacity(e.target.value)}
          placeholder={`${MIN_TOURNAMENT_CAPACITY}-${MAX_TOURNAMENT_CAPACITY}`}
        />
      </Field>
    </>
  );
}

/**
 * The tournament's description and rules.
 */
export function DescriptionFields({ form }: { form: TournamentSettingsForm }) {
  return (
    <>
      <Field label="Tournament description:">
        <textarea
          value={form.description}
          onChange={(e) => form.setDescription(e.target.value)}
          placeholder="Type here…"
        />
      </Field>
      <Field label="Tournament rules:">
        <textarea
          value={form.rules}
          onChange={(e) => form.setRules(e.target.value)}
          placeholder="Type here…"
        />
      </Field>
    </>
  );
}
