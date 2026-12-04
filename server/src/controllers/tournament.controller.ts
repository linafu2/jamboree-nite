import {
  type AwardCeremony,
  type TournamentChatInfo,
  type TournamentGamePreview,
  type TournamentInfo,
  type TournamentInviteInfo,
  type TournamentLeaderboard,
  type TournamentScheduleInfo,
  withAuth,
  zTournamentCreatePayload,
  zTournamentGameAction,
  zTournamentGameResultPayload,
  zTournamentInviteAction,
  zTournamentInviteCreatePayload,
  zTournamentLeaveRequestAction,
  zTournamentParticipantDecision,
  zTournamentReplacementElection,
  zTournamentRoundAction,
  zTournamentScheduleStart,
  zTournamentSettings,
  zTournamentBan,
  zTournamentChatMute,
} from "@gamenite/shared";
import { z } from "zod";
import {
  getTournamentGamePreviews,
  getTournamentLeaderboard,
} from "../services/tournamentGames.service.ts";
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
  getInviteTournamentId,
  joinWithTournamentInvite,
} from "../services/tournamentInvite.service.ts";
import {
  cancelLeaveRequest,
  electReplacement,
  expressInterest,
  type LeaveOutcome,
  replaceWithBot,
  requestToLeave,
} from "../services/tournamentLeave.service.ts";
import { serializeTournament } from "../services/tournamentQueue.ts";
import { getAwardCeremony } from "../services/awardCeremony.service.ts";
import { getTournamentChat, setTournamentChatMute } from "../services/tournamentChat.service.ts";
import {
  abandonScheduledGame,
  completeScheduledRound,
  recordGameResult,
  startTournamentSchedule,
} from "../services/tournamentRound.service.ts";
import { checkAuth, enforceAuth } from "../services/auth.service.ts";
import {
  createInviteNotifications,
  createTournamentNotification,
} from "../services/notification.service.ts";
import {
  banParticipant,
  decideParticipant,
  hasUsableInvite,
  joinTournament,
  joinWaitlist,
  leaveTournament,
  requestToJoin,
} from "../services/tournamentLobby.service.ts";
import {
  sendNotifications,
  sendTournamentChatUpdate,
  sendTournamentLeaderboardUpdate,
  sendTournamentUpdate,
  tournamentRoom,
} from "../realtime.ts";
import { logSocketError } from "./socket.controller.ts";
import { fillDueLineups, fillLineupIfDue } from "../services/tournamentLineup.service.ts";
import { type RestAPI, type SocketAPI, type UserWithId } from "../types.ts";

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
  await fillLineupIfDue(req.params.id, new Date());
  const tournament = await getTournamentById(req.params.id);
  if (!tournament) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }

  res.send(tournament);
};

/**
 * Handle GET requests to `/api/tournament/:id/games`: the board games being
 * played as part of the tournament, for its live lobby's tournament preview.
 * Like the tournament itself, anyone can see them.
 */
export const getGames: RestAPI<TournamentGamePreview[], { id: string }> = async (req, res) => {
  const tournament = await getTournamentById(req.params.id);
  if (!tournament) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }
  res.send(await getTournamentGamePreviews(req.params.id));
};

/**
 * Handle GET requests to `/api/tournament/:id/leaderboard`: each player's
 * stars, coins, and mini-game wins across the tournament's games, ranked, for
 * its live lobby's leaderboard preview. Anyone can see it.
 */
export const getLeaderboard: RestAPI<TournamentLeaderboard, { id: string }> = async (req, res) => {
  const tournament = await getTournamentById(req.params.id);
  if (!tournament) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }
  res.send(await getTournamentLeaderboard(req.params.id));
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
    const tournament = await serializeTournament(req.params.id, () =>
      updateTournament(user, req.params.id, body.data.payload, new Date()),
    );
    if (!tournament) {
      res.status(404).send({ error: "Tournament not found" });
      return;
    }
    sendTournamentUpdate(tournament);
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
    if (!(await serializeTournament(req.params.id, () => deleteTournament(user, req.params.id)))) {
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
  await fillDueLineups(new Date());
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
    const invite = await serializeTournament(tournamentId, () =>
      createTournamentInvite(user, tournamentId, audience, new Date()),
    );
    await notifyInvitedPlayers(user, invite);
    // The invited players are now listed in the lobby
    const tournament = await getTournamentById(tournamentId);
    if (tournament) sendTournamentUpdate(tournament);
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
    const { inviteId } = body.data.payload;
    // An unknown invite still goes through `joinWithTournamentInvite`, which says so
    const tournamentId = (await getInviteTournamentId(inviteId)) ?? inviteId;
    const tournament = await serializeTournament(tournamentId, () =>
      joinWithTournamentInvite(inviteId, user, new Date()),
    );
    sendTournamentUpdate(tournament);
    res.send(tournament);
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Sends a 404 for a missing tournament and a 400 with the reason for any
 * other failure of a lobby action.
 */
function sendLobbyError<R>(res: Parameters<RestAPI<R>>[1], error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  res.status(message === "Tournament not found" ? 404 : 400).send({ error: message });
}

/**
 * Makes a handler for a player's lobby action: an authenticated POST to
 * `/api/tournament/:id/<action>` with an empty payload, answered with the
 * updated tournament.
 *
 * @param action - What to do for the user in the tournament
 */
function lobbyAction(
  action: (user: UserWithId, tournamentId: string, now: Date) => Promise<TournamentInfo>,
): RestAPI<TournamentInfo, { id: string }> {
  return async (req, res) => {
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
      await fillLineupIfDue(req.params.id, new Date());
      const tournament = await serializeTournament(req.params.id, () =>
        action(user, req.params.id, new Date()),
      );
      sendTournamentUpdate(tournament);
      res.send(tournament);
    } catch (error) {
      sendLobbyError(res, error);
    }
  };
}

/** Handle POST requests to `/api/tournament/:id/join`: join with an invite link from a chat */
export const postByIdJoin = lobbyAction(joinTournament);

/** Handle POST requests to `/api/tournament/:id/request`: ask the hosts to let you join */
export const postByIdRequest = lobbyAction(requestToJoin);

/** Handle POST requests to `/api/tournament/:id/waitlist`: join the waitlist */
export const postByIdWaitlist = lobbyAction(joinWaitlist);

/** Handle POST requests to `/api/tournament/:id/leave`: leave as a contestant or from the waitlist */
export const postByIdLeave = lobbyAction(leaveTournament);

/**
 * Handle POST requests to `/api/tournament/:id/invited` by saying whether the
 * user has an invite link they could use right now to join.
 */
export const postByIdInvited: RestAPI<{ hasInvite: boolean }, { id: string }> = async (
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

  await fillLineupIfDue(req.params.id, new Date());
  res.send({ hasInvite: await hasUsableInvite(user, req.params.id, new Date()) });
};

/**
 * Handle POST requests to `/api/tournament/:id/participant`: a host or cohost
 * accepts or removes a player on the waitlist, or accepts or turns down a
 * request to join. The player is notified. Only allowed before the
 * tournament starts.
 */
export const postByIdParticipant: RestAPI<TournamentInfo, { id: string }> = async (req, res) => {
  const body = withAuth(zTournamentParticipantDecision).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  let decided: Awaited<ReturnType<typeof decideParticipant>>;
  try {
    await fillLineupIfDue(req.params.id, new Date());
    decided = await serializeTournament(req.params.id, () =>
      decideParticipant(user, req.params.id, body.data.payload, new Date()),
    );
  } catch (error) {
    sendLobbyError(res, error);
    return;
  }

  // The decision is already saved, so a problem notifying the player is only logged
  try {
    const { playerId, notify } = decided;
    sendNotifications([
      await createTournamentNotification(user.userId, playerId, notify, req.params.id, new Date()),
    ]);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.log(`ERR! couldn't send lobby notification: ${String(error)}`);
  }
  sendTournamentUpdate(decided.tournament);
  res.send(decided.tournament);
};

/**
 * Makes a handler for an action on a tournament's leave requests: an
 * authenticated POST to `/api/tournament/:id/leave-request/...`, answered with
 * the updated tournament. The action is queued with every other change to the
 * tournament, so two hosts can't fill one spot at once.
 *
 * @param schema - What the payload must look like
 * @param action - What to do
 */
function leaveAction<P extends z.ZodType>(
  schema: P,
  action: (
    user: UserWithId,
    tournamentId: string,
    payload: z.infer<P>,
    now: Date,
  ) => Promise<LeaveOutcome>,
): RestAPI<LeaveOutcome, { id: string }> {
  return async (req, res) => {
    const body = withAuth(schema).safeParse(req.body);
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
      await fillLineupIfDue(req.params.id, new Date());
      const outcome = await serializeTournament(req.params.id, () =>
        action(user, req.params.id, (body.data as { payload: z.infer<P> }).payload, new Date()),
      );
      sendTournamentUpdate(outcome.tournament);
      res.send(outcome);
    } catch (error) {
      sendLobbyError(res, error);
    }
  };
}

/**
 * Handle POST requests to `/api/tournament/:id/leave-request`: a contestant
 * asks to leave after the lineup locked. A bot takes the spot at once if the
 * waitlist is empty.
 */
export const postLeaveRequest = leaveAction(z.object({}), (user, id, _payload, now) =>
  requestToLeave(user, id, now),
);

/** Handle POST requests to `/api/tournament/:id/leave-request/cancel`: the asker stays */
export const postLeaveRequestCancel = leaveAction(
  zTournamentLeaveRequestAction,
  cancelLeaveRequest,
);

/** Handle POST requests to `/api/tournament/:id/leave-request/interest`: a waitlisted player wants the spot */
export const postLeaveRequestInterest = leaveAction(zTournamentLeaveRequestAction, expressInterest);

/** Handle POST requests to `/api/tournament/:id/leave-request/elect`: a host picks the replacement */
export const postLeaveRequestElect = leaveAction(zTournamentReplacementElection, electReplacement);

/** Handle POST requests to `/api/tournament/:id/leave-request/bot`: a host gives the spot to a bot */
export const postLeaveRequestBot = leaveAction(zTournamentLeaveRequestAction, replaceWithBot);

/**
 * Makes a handler for an organizer's change to a tournament's schedule: an
 * authenticated POST to `/api/tournament/:id/schedule/<action>`, answered
 * with the updated tournament (which everyone watching the lobby also gets).
 * Changes run one at a time per tournament, so two requests can't complete
 * the same round or record the same game at once.
 *
 * @param schema - The request's payload
 * @param action - The change to make
 */
function scheduleAction<P extends z.ZodType>(
  schema: P,
  action: (
    user: UserWithId,
    tournamentId: string,
    payload: z.infer<P>,
    now: Date,
  ) => Promise<TournamentInfo>,
): RestAPI<TournamentInfo, { id: string }> {
  return async (req, res) => {
    const body = withAuth(schema).safeParse(req.body);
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
      await fillLineupIfDue(req.params.id, new Date());
      const tournament = await serializeTournament(req.params.id, () =>
        action(user, req.params.id, (body.data as { payload: z.infer<P> }).payload, new Date()),
      );
      sendTournamentUpdate(tournament);
      // Results change the official standings, and so the leaderboard
      sendTournamentLeaderboardUpdate(await getTournamentLeaderboard(req.params.id));
      res.send(tournament);
    } catch (error) {
      sendLobbyError(res, error);
    }
  };
}

/**
 * Handle POST requests to `/api/tournament/:id/schedule/start`: an organizer
 * starts the tournament's rounds, once its lineup is final.
 */
export const postScheduleStart = scheduleAction(zTournamentScheduleStart, startTournamentSchedule);

/**
 * Handle POST requests to `/api/tournament/:id/schedule/result`: an organizer
 * records how a game of the current round ended.
 */
export const postScheduleResult = scheduleAction(zTournamentGameResultPayload, recordGameResult);

/**
 * Handle POST requests to `/api/tournament/:id/schedule/abandon`: an organizer
 * ends a game of the current round that won't finish.
 */
export const postScheduleAbandon = scheduleAction(zTournamentGameAction, abandonScheduledGame);

/**
 * Handle POST requests to `/api/tournament/:id/schedule/complete-round`: an
 * organizer completes the current round, which starts the next one (or ends
 * the tournament).
 */
export const postScheduleCompleteRound = scheduleAction(
  zTournamentRoundAction,
  completeScheduledRound,
);

/**
 * Handle POST requests to `/api/tournament/:id/chat`: the tournament's live
 * lobby chat, as the user sees it (made the first time anyone asks). Anyone
 * but the tournament's banned players can use it.
 */
export const postChat: RestAPI<TournamentChatInfo, { id: string }> = async (req, res) => {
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
    res.send(await getTournamentChat(user, req.params.id, new Date()));
  } catch (error) {
    sendLobbyError(res, error);
  }
};

/**
 * Handle POST requests to `/api/tournament/:id/chat/mute`: the host or cohost
 * mutes or unmutes someone in the tournament's chat. The user is told right
 * away, and is sent a notification when they are muted. Answered with the
 * chat as the host or cohost sees it.
 */
export const postChatMute: RestAPI<TournamentChatInfo, { id: string }> = async (req, res) => {
  const body = withAuth(zTournamentChatMute).safeParse(req.body);
  if (body.error) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const { username, muted } = body.data.payload;
  let result: Awaited<ReturnType<typeof setTournamentChatMute>>;
  try {
    result = await setTournamentChatMute(user, req.params.id, username, muted, new Date());
  } catch (error) {
    sendLobbyError(res, error);
    return;
  }

  sendTournamentChatUpdate(result.userId, result.userInfo);
  // The mute is already saved, so a problem notifying the player is only logged
  if (muted && result.changed) {
    try {
      sendNotifications([
        await createTournamentNotification(
          user.userId,
          result.userId,
          "tournamentMuted",
          req.params.id,
          new Date(),
        ),
      ]);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.log(`ERR! couldn't send mute notification: ${String(error)}`);
    }
  }
  res.send(result.organizerInfo);
};

/**
 * Handle POST requests to `/api/tournament/:id/ban`: the host or cohost bans
 * someone from the tournament (see `banParticipant`). Answered with the
 * updated tournament, which everyone viewing it is also sent.
 */
export const postBan: RestAPI<TournamentInfo, { id: string }> = async (req, res) => {
  const body = withAuth(zTournamentBan).safeParse(req.body);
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
    await fillLineupIfDue(req.params.id, new Date());
    const tournament = await serializeTournament(req.params.id, () =>
      banParticipant(user, req.params.id, body.data.payload.username, new Date()),
    );
    sendTournamentUpdate(tournament);
    res.send(tournament);
  } catch (error) {
    sendLobbyError(res, error);
  }
};

/**
 * Handle GET requests to `/api/tournament/:id/schedule`: the tournament's
 * rounds and standings, once it has started. Anyone can see them.
 */
export const getSchedule: RestAPI<TournamentScheduleInfo, { id: string }> = async (req, res) => {
  const tournament = await getTournamentById(req.params.id);
  if (!tournament) {
    res.status(404).send({ error: "Tournament not found" });
    return;
  }
  if (!tournament.schedule) {
    res.status(404).send({ error: "This tournament hasn't started yet" });
    return;
  }
  res.send(tournament.schedule);
};

/**
 * Handle GET requests to `/api/tournament/:id/ceremony`: a finished
 * tournament's award ceremony (its winner, standings, and badges). Anyone can
 * see it.
 */
export const getCeremony: RestAPI<AwardCeremony, { id: string }> = async (req, res) => {
  try {
    res.send(await getAwardCeremony(req.params.id));
  } catch (error) {
    sendLobbyError(res, error);
  }
};

/**
 * Handle GET requests to `/api/tournament/invite/:inviteId/tournament` by
 * saying which tournament an invite link is for, so the invite page can send
 * people to the live lobby once the tournament has started.
 */
export const getInviteTournament: RestAPI<{ tournamentId: string }, { inviteId: string }> = async (
  req,
  res,
) => {
  const tournamentId = await getInviteTournamentId(req.params.inviteId);
  if (!tournamentId) {
    res.status(404).send({ error: "Invite link not found" });
    return;
  }
  res.send({ tournamentId });
};

/**
 * Handle the socket request sent when someone opens a tournament's lobby or
 * live lobby: they get every later change to the tournament
 * (`tournamentUpdated`) until they leave the page.
 */
export const socketWatch: SocketAPI = (socket) => async (body) => {
  try {
    const { auth, payload: tournamentId } = withAuth(z.string()).parse(body);
    await enforceAuth(auth);
    await socket.join(tournamentRoom(tournamentId));
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle the socket request sent when someone leaves a tournament's lobby or
 * live lobby page. Leaving a room needs no credentials, so it happens right
 * away: a page that unwatches and then watches again (as React does in
 * development) must end up watching, and an awaited check here could finish
 * after the watch's join.
 */
export const socketUnwatch: SocketAPI = (socket) => async (body) => {
  const parsed = z.object({ payload: z.string() }).safeParse(body);
  if (!parsed.success) {
    logSocketError(socket, parsed.error);
    return;
  }
  await socket.leave(tournamentRoom(parsed.data.payload));
};
