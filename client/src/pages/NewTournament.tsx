import type { SafeUserInfo } from "@gamenite/shared";
import {
  DescriptionFields,
  FormatFields,
  NameField,
  RuleFields,
  YesNo,
  onEnter,
} from "../components/TournamentFormFields.tsx";
import useNewTournamentForm from "../hooks/useNewTournamentForm.ts";
import "./NewTournament.css";

/**
 * A list of players found by a search, each with a button to pick them.
 */
function PlayerResults({
  users,
  action,
  onPick,
}: {
  users: SafeUserInfo[];
  action: string;
  onPick: (user: SafeUserInfo) => void;
}) {
  return (
    <ul className="playerResults">
      {users.map((user) => (
        <li key={user.username}>
          <span>
            {user.display} <span className="smallAndGray">@{user.username}</span>
          </span>
          <button type="button" className="pillButton" onClick={() => onPick(user)}>
            {action}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function NewTournament() {
  const form = useNewTournamentForm();
  const { settings, coHostSearch, inviteSearch } = form;

  return (
    <form className="content newTournament" onSubmit={(e) => void form.handleSubmit(e)}>
      <h1>Host a Tournament</h1>

      <NameField form={settings} />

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

          <RuleFields form={settings} isNew />
        </div>

        <div className="spacedSection">
          <FormatFields form={settings} />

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
                className="pillButton"
                onClick={() => void form.inviteByUsername()}
              >
                Invite
              </button>
            </div>
          </div>
          {inviteSearch.err && <p className="error-message">{inviteSearch.err}</p>}
          <PlayerResults users={inviteSearch.results} action="Invite" onPick={form.invite} />

          {form.showFriends &&
            (form.friends === null ? (
              <p className="smallAndGray">Loading friends…</p>
            ) : form.friends.length === 0 ? (
              <p className="smallAndGray">You don't have any friends to invite yet.</p>
            ) : (
              <PlayerResults users={form.friends} action="Invite" onPick={form.invite} />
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

          <DescriptionFields form={settings} />

          {form.err && <p className="error-message">{form.err}</p>}
          <div>
            <button className="createTournament">Create Tournament</button>
          </div>
        </div>
      </div>
    </form>
  );
}
