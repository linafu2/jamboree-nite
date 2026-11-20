import PlayerResults from "../components/PlayerResults.tsx";
import TournamentInvitePicker from "../components/TournamentInvitePicker.tsx";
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

export default function NewTournament() {
  const form = useNewTournamentForm();
  const { settings, coHostSearch } = form;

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

          <TournamentInvitePicker picker={form.picker} />
          <p className="smallAndGray">
            Invited friends and groups get a link in your chats when you create the tournament.
          </p>

          <DescriptionFields form={settings} />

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
