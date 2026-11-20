import {
  type TournamentInfo,
  type TournamentInviteInfo,
  withAuth,
  zTournamentCreatePayload,
  zTournamentInviteAction,
  zTournamentInviteCreatePayload,
  zTournamentSettings,
} from "@gamenite/shared";
import { z } from "zod";
import {
  createTournament,
  deleteTournament,
  getTournamentById,
  getTournaments,
  updateTournament,
} from "../services/tournament.service.ts";
import {
  checkTournamentInvite,
  createTournamentInvite,
  joinWithTournamentInvite,
} from "../services/tournamentInvite.service.ts";
import { checkAuth } from "../services/auth.service.ts";
import { createInviteNotifications } from "../services/notification.service.ts";
import { sendNotifications } from "../realtime.ts";
import { type RestAPI, type UserWithId } from "../types.ts";

/**
 * Notifies the players a new invite is for. This never throws: the invite
 * has already been made, so a problem with notifications is only logged.
 *
 * @param sender - The host or cohost who sent the invite
 * @param invite - The invite that was just created
 */
async function notifyInvitedPlayers(sender: UserWithId, invite: TournamentInviteInfo) {
  try {
    sendNotifications(await createInviteNotifications(sender, invite.inviteId, new Date()));
  } catch (error) {
    // eslint-disable-next-line no-console
    console.log(`ERR! couldn't send invite notifications: ${String(error)}`);
  }
}

/**
 * Handle POST requests to `/api/tournament/create` by creating a tournament
 * hosted by the user who made the POST request.
 */
export const postCreate: RestAPI<TournamentInfo> = async (req, res) => {
  const body = withAuth(zTournamentCreatePayload).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    res.send(await createTournament(user, body.data.payload, new Date()));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle GET requests to `/api/tournament/:id`. Returns either 404 or a
 * tournament info object.
 */
export const getById: RestAPI<TournamentInfo, { id: string }> = async (req, res) => {
  const tournament = await getTournamentById(req.params.id);
  if (!tournament) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }

  res.send(tournament);
};

/**
 * Handle POST requests to `/api/tournament/:id/edit` by changing the
 * tournament's settings. Only the host or cohost can do this, and only before
 * the tournament starts.
 */
export const postByIdEdit: RestAPI<TournamentInfo, { id: string }> = async (req, res) => {
  const body = withAuth(zTournamentSettings).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    const tournament = await updateTournament(user, req.params.id, body.data.payload, new Date());
    if (!tournament) {
      res.status(404).send({ error: "Tournament not found" });
      return;
    }
    res.send(tournament);
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle POST requests to `/api/tournament/:id/delete` by deleting the
 * tournament and its invite links. Only the host or cohost can do this.
 */
export const postByIdDelete: RestAPI<{ tournamentId: string }, { id: string }> = async (
  req,
  res,
) => {
  const body = withAuth(z.object({})).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    if (!(await deleteTournament(user, req.params.id))) {
      res.status(404).send({ error: "Tournament not found" });
      return;
    }
    res.send({ tournamentId: req.params.id });
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle GET requests to `/api/tournament/list` by returning information about
 * all tournaments, sorted in reverse chronological order by creation.
 */
export const getList: RestAPI<TournamentInfo[]> = async (req, res) => {
  res.send(await getTournaments());
};

/**
 * Handle POST requests to `/api/tournament/invite/create` by creating an
 * invite link for one user or a group chat. Only the tournament's host or
 * cohost can do this.
 */
export const postInviteCreate: RestAPI<TournamentInviteInfo> = async (req, res) => {
  const body = withAuth(zTournamentInviteCreatePayload).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const { tournamentId, audience } = body.data.payload;
  try {
    const invite = await createTournamentInvite(user, tournamentId, audience, new Date());
    await notifyInvitedPlayers(user, invite);
    res.send(invite);
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle POST requests to `/api/tournament/invite/check` by checking whether
 * an invite link works for the user. Returns the tournament if it does, or
 * the reason it doesn't.
 */
export const postInviteCheck: RestAPI<TournamentInfo> = async (req, res) => {
  const body = withAuth(zTournamentInviteAction).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    res.send(await checkTournamentInvite(body.data.payload.inviteId, user, new Date()));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Handle POST requests to `/api/tournament/invite/join` by using an invite
 * link to join the tournament, or its waitlist if it is full.
 */
export const postInviteJoin: RestAPI<TournamentInfo> = async (req, res) => {
  const body = withAuth(zTournamentInviteAction).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    res.send(await joinWithTournamentInvite(body.data.payload.inviteId, user, new Date()));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};
