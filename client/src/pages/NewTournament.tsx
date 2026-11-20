import type { KeyboardEvent, ReactNode } from "react";
import {
  MAX_BANNED_WORD_LIMIT,
  MAX_TOURNAMENT_ROUNDS,
  MIN_BANNED_WORD_LIMIT,
  MIN_TOURNAMENT_ROUNDS,
  MAX_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_CAPACITY,
  type SafeUserInfo,
} from "@gamenite/shared";
import useNewTournamentForm, { earliestTournamentTime } from "../hooks/useNewTournamentForm.ts";
import { TIME_ZONES } from "../util/consts.ts";
import "./NewTournament.css";

/**
 * A labeled pair of Y/N radio buttons.
 */
function YesNo({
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
 * A list of players found by a search, each with a button to pick them.
 */
function PlayerResults({
  users,
  action,
  onPick,
  isPicked = () => false,
}: {
  users: SafeUserInfo[];
  action: string;
  onPick: (user: SafeUserInfo) => void;
  isPicked?: (user: SafeUserInfo) => boolean;
}) {
  return (
    <ul className="playerResults">
      {users.map((user) => {
        const picked = isPicked(user);
        return (
          <li key={user.username}>
            <span>
              {user.display} <span className="smallAndGray">@{user.username}</span>
            </span>
            <button
              type="button"
              className="pillButton"
              disabled={picked}
              onClick={() => onPick(user)}
            >
              {picked ? "Invited ✓" : action}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Runs `action` when Enter is pressed, instead of submitting the form.
 */
function onEnter(action: () => void) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    action();
  };
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="tournamentField">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function NewTournament() {
  const form = useNewTournamentForm();
  const { coHostSearch, inviteSearch } = form;

  return (
    <form className="content newTournament" onSubmit={(e) => void form.handleSubmit(e)}>
      <h1>Host a Tournament</h1>

      <div className="tournamentColumns">
        <div className="spacedSection">
          <YesNo
            label="Cohost?"
            name="coHost"
            value={form.hasCoHost}
            onChange={form.handleHasCoHost}
          />
          {form.hasCoHost &&
            (form.coHost ? (
              <p className="chosenCoHost">
                Cohost: {form.coHost.display}{" "}
                <span className="smallAndGray">@{form.coHost.username}</span>
                <button
                  type="button"
                  className="removeButton"
                  aria-label="Remove cohost"
                  onClick={() => form.setCoHost(null)}
                >
                  ✕
                </button>
              </p>
            ) : (
              <>
                <input
                  className="pillInput"
                  value={coHostSearch.query}
                  onChange={(e) => coHostSearch.setQuery(e.target.value)}
                  onKeyDown={onEnter(() => void coHostSearch.search())}
                  placeholder="Search player…"
                  aria-label="Search for a cohost by username"
                />
                {coHostSearch.err && <p className="error-message">{coHostSearch.err}</p>}
                <PlayerResults
                  users={coHostSearch.results}
                  action="Choose"
                  onPick={form.chooseCoHost}
                />
              </>
            ))}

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

          <Field label="Select time:">
            <input
              className="pillInput"
              type="datetime-local"
              min={earliestTournamentTime()}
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
        </div>

        <div className="spacedSection">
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

          <div className="tournamentField">
            <span>Invite players:</span>
            <div className="inviteRow">
              <input
                className="pillInput"
                value={inviteSearch.query}
                onChange={(e) => inviteSearch.setQuery(e.target.value)}
                onKeyDown={onEnter(() => void inviteSearch.search())}
                placeholder="Invite by username"
                aria-label="Invite by username"
              />
              <button
                type="button"
                className={`pillButton ${form.showFriends ? "selected" : ""}`}
                aria-pressed={form.showFriends}
                onClick={() => void form.toggleFriends()}
              >
                Friends
              </button>
              <button
                type="button"
                className={`pillButton ${form.showGroups ? "selected" : ""}`}
                aria-pressed={form.showGroups}
                onClick={() => void form.toggleGroups()}
              >
                Groups
              </button>
              <button
                type="button"
                className="pillButton"
                onClick={() => void form.inviteByUsername()}
              >
                Invite
              </button>
            </div>
          </div>
          {inviteSearch.err && <p className="error-message">{inviteSearch.err}</p>}
          <PlayerResults
            users={inviteSearch.results}
            action="Invite"
            onPick={form.invite}
            isPicked={(user) => form.invited.some(({ username }) => username === user.username)}
          />

          {form.showFriends &&
            (form.friends === null ? (
              <p className="smallAndGray">Loading friends…</p>
            ) : form.friends.length === 0 ? (
              <p className="smallAndGray">You don't have any friends to invite yet.</p>
            ) : (
              <PlayerResults
                users={form.friends}
                action="Invite"
                onPick={form.invite}
                isPicked={(user) => form.invited.some(({ username }) => username === user.username)}
              />
            ))}

          {form.showGroups &&
            (form.groups === null ? (
              <p className="smallAndGray">Loading groups…</p>
            ) : form.groups.length === 0 ? (
              <p className="smallAndGray">You aren't in any group chats yet.</p>
            ) : (
              <ul className="playerResults">
                {form.groups.map((group) => {
                  const picked = form.invitedGroups.some(({ chatId }) => chatId === group.chatId);
                  return (
                    <li key={group.chatId}>
                      <span>
                        {group.title}{" "}
                        <span className="smallAndGray">{group.members.length + 1} members</span>
                      </span>
                      <button
                        type="button"
                        className="pillButton"
                        disabled={picked}
                        onClick={() => form.inviteGroup(group)}
                      >
                        {picked ? "Invited ✓" : "Invite"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ))}

          <div className="tournamentField">
            <span>Invited players:</span>
            {form.invited.length === 0 ? (
              <p className="smallAndGray">No players invited yet.</p>
            ) : (
              <ul className="tournamentList">
                {form.invited.map((user) => (
                  <li key={user.username}>
                    {user.display}
                    <span className="invitedCheck" aria-label="invited">
                      ✓
                    </span>
                    <button
                      type="button"
                      className="removeButton"
                      aria-label={`Uninvite ${user.display}`}
                      onClick={() => form.uninvite(user.username)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {form.invitedGroups.length > 0 && (
            <div className="tournamentField">
              <span>Invited groups:</span>
              <ul className="tournamentList">
                {form.invitedGroups.map((group) => (
                  <li key={group.chatId}>
                    {group.title}
                    <span className="invitedCheck" aria-label="invited">
                      ✓
                    </span>
                    <button
                      type="button"
                      className="removeButton"
                      aria-label={`Uninvite ${group.title}`}
                      onClick={() => form.uninviteGroup(group.chatId)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="smallAndGray">
            Invited friends and groups get a link in your chats when you create the tournament.
          </p>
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

          {form.err && <p className="error-message">{form.err}</p>}
          {form.notice && <p className="smallAndGray">{form.notice}</p>}
          <div>
            <button className="createTournament">Create Tournament</button>
          </div>
        </div>
      </div>
    </form>
  );
}
