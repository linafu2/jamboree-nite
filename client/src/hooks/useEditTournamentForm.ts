import { type SubmitEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { TournamentInfo } from "@gamenite/shared";
import useAuth from "./useAuth.ts";
import useTournamentSettings from "./useTournamentSettings.ts";
import { deleteTournament, editTournament } from "../services/tournamentService.ts";

/**
 * Custom hook to manage the edit tournament form, for the host or cohost
 * @param tournament - the tournament being edited; the fields start with its settings
 * @throws if outside a LoginContext
 * @returns an object containing the settings form (see `useTournamentSettings`),
 * the delete confirmation state, and the form handlers
 */
export default function useEditTournamentForm(tournament: TournamentInfo) {
  const auth = useAuth();
  const navigate = useNavigate();
  const settings = useTournamentSettings(tournament);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  /**
   * Handles submission of the form by saving the new settings
   */
  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const payload = settings.validate(false);
    if (typeof payload === "string") {
      setErr(payload);
      setNotice(null);
      return;
    }
    try {
      await editTournament(auth, tournament.tournamentId, payload);
      setErr(null);
      setNotice("Changes saved");
    } catch (error) {
      setErr(`${error}`);
      setNotice(null);
    }
  };

  /**
   * Deletes the tournament, once the user has confirmed, and goes back to the tournaments page
   */
  const handleDelete = async () => {
    setConfirmingDelete(false);
    try {
      await deleteTournament(auth, tournament.tournamentId);
      void navigate("/tournaments");
    } catch (error) {
      setErr(`${error}`);
      setNotice(null);
    }
  };

  return {
    settings,
    err,
    notice,
    confirmingDelete,
    askToDelete: () => setConfirmingDelete(true),
    cancelDelete: () => setConfirmingDelete(false),
    handleDelete,
    handleSubmit,
  };
}
