import type { TournamentInfo } from "@gamenite/shared";
import { Navigate, NavLink, useParams } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog.tsx";
import {
  DescriptionFields,
  FormatFields,
  NameField,
  RuleFields,
} from "../components/TournamentFormFields.tsx";
import useAsyncData from "../hooks/useAsyncData.ts";
import useAuth from "../hooks/useAuth.ts";
import useEditTournamentForm from "../hooks/useEditTournamentForm.ts";
import { getTournamentById } from "../services/tournamentService.ts";
import { canEdit } from "../util/tournamentLinks.ts";
import "./NewTournament.css";

/**
 * The form for editing a loaded tournament's settings, or deleting it.
 */
function EditTournamentForm({ tournament }: { tournament: TournamentInfo }) {
  const form = useEditTournamentForm(tournament);
  const { settings } = form;

  return (
    <>
      <form className="content newTournament" onSubmit={(e) => void form.handleSubmit(e)}>
        <h1>Edit Tournament</h1>
        <p>
          <NavLink to={`/tournament/${tournament.tournamentId}`}>View the lobby</NavLink>
        </p>

        <NameField form={settings} />

        <div className="tournamentColumns">
          <div className="spacedSection">
            <RuleFields form={settings} isNew={false} />
          </div>

          <div className="spacedSection">
            <FormatFields form={settings} />
            <DescriptionFields form={settings} />

            {form.err && <p className="error-message">{form.err}</p>}
            {form.notice && <p className="smallAndGray">{form.notice}</p>}
            <div className="editTournamentButtons">
              <button className="createTournament">Save Changes</button>
              <button type="button" className="deleteTournament" onClick={form.askToDelete}>
                Delete Tournament
              </button>
            </div>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={form.confirmingDelete}
        message={`Are you sure you want to delete ${tournament.tournamentName}?`}
        confirmLabel="Delete"
        onConfirm={() => void form.handleDelete()}
        onCancel={form.cancelDelete}
      />
    </>
  );
}

/**
 * The edit tournament page, at `/tournament/:tournamentId/edit`. Only the host
 * or cohost can edit a tournament, and only before it starts; anyone else is
 * sent to the lobby.
 */
export default function EditTournament() {
  const { tournamentId } = useParams();
  const id = tournamentId ?? "";
  const auth = useAuth();
  const tournament = useAsyncData(id, () => getTournamentById(id));

  if ("message" in tournament) {
    return <div className="content">{tournament.message}</div>;
  }
  if (!canEdit(tournament, auth.username)) {
    return <Navigate to={`/tournament/${id}`} replace />;
  }
  return <EditTournamentForm tournament={tournament} />;
}
