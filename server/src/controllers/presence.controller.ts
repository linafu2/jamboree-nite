import { type PresenceInfo, withAuth } from "@gamenite/shared";
import { z } from "zod";
import { type RestAPI, type SocketAPI } from "../types.ts";
import { checkAuth, enforceAuth } from "../services/auth.service.ts";
import { logSocketError } from "./socket.controller.ts";
import {
  getChatPresence,
  getFriendPresence,
  markActive,
  removeSocket,
} from "../services/presence.service.ts";


/**
 * Handle a socket message saying the user is active on this page
 */
export const socketActive: SocketAPI = (socket) => async (body) => {
  try {
    const { auth } = withAuth(z.null()).parse(body);
    const user = await enforceAuth(auth);
    await markActive(socket.id, user.userId, new Date());
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket message saying the user logged out on this page, so it no
 * longer counts as connected
 */
export const socketLeave: SocketAPI = (socket) => () => {
  removeSocket(socket.id);
  return Promise.resolve();
};

/**
 * Retrieves the presence of each of the logged-in user's friends.
 * @param req request containing the user's credentials
 * @param res response, either returning each friend's presence or an error
 */
export const postFriendPresence: RestAPI<PresenceInfo[]> = async (req, res) => {
  const body = withAuth(z.object({})).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  res.send(await getFriendPresence(user.userId));
};

/**
 * Retrieves the presence of everyone the logged-in user shares a chat with.
 * @param req request containing the user's credentials
 * @param res response, either returning each person's presence or an error
 */
export const postChatPresence: RestAPI<PresenceInfo[]> = async (req, res) => {
  const body = withAuth(z.object({})).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  res.send(await getChatPresence(user.userId));
};
