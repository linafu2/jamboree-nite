import {
  withAuth,
  zFriendRequestAction,
  zFriendUsernameRequest,
  type ConversationSummary,
  type FriendRequestInfo,
} from "@gamenite/shared";
import { z } from "zod";
import { checkAuth, getUserByUsername } from "../services/auth.service.ts";
import {
  acceptFriendRequest,
  declineFriendRequest,
  deleteFriend,
  getFriendInfo,
  revokeFriendRequest,
  sendFriendRequest,
} from "../services/friend.service.ts";
import { type RestAPI } from "../types.ts";
import {
  createPrivateChat,
  getConversations,
  getReadCount,
} from "../services/conversation.service.ts";

/**
 * Retrieves the logged-in user's friends and pending requests.
 * @param req request containing the user's credentials
 * @param res response, either returning the friend info or an error
 */
export const postInfo: RestAPI<FriendRequestInfo> = async (req, res) => {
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

  res.send(await getFriendInfo(user.userId));
};

/**
 * Sends a friend request from the logged-in user to another user.
 * @param req request containing the user's credentials and the username to add
 * @param res response, either returning the updated friend info or an error
 */
export const postRequest: RestAPI<FriendRequestInfo> = async (req, res) => {
  const body = withAuth(zFriendUsernameRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const target = await getUserByUsername(body.data.payload.username);
  if (!target) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    await sendFriendRequest(user.userId, target.userId);
    res.send(await getFriendInfo(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Accepts a friend request the logged-in user received.
 * @param req request containing the user's credentials and the request id
 * @param res response, either returning the updated friend info or an error
 */
export const postAccept: RestAPI<FriendRequestInfo> = async (req, res) => {
  const body = withAuth(zFriendRequestAction).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    await acceptFriendRequest(body.data.payload.requestID, user.userId);
    res.send(await getFriendInfo(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Declines a friend request the logged-in user received.
 * @param req request containing the user's credentials and the request id
 * @param res response, either returning the updated friend info or an error
 */
export const postDecline: RestAPI<FriendRequestInfo> = async (req, res) => {
  const body = withAuth(zFriendRequestAction).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    await declineFriendRequest(body.data.payload.requestID, user.userId);
    res.send(await getFriendInfo(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Cancels a friend request the logged-in user sent.
 * @param req request containing the user's credentials and the request id
 * @param res response, either returning the updated friend info or an error
 */
export const postRevoke: RestAPI<FriendRequestInfo> = async (req, res) => {
  const body = withAuth(zFriendRequestAction).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  try {
    await revokeFriendRequest(body.data.payload.requestID, user.userId);
    res.send(await getFriendInfo(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Removes a friend of the logged-in user.
 * @param req request containing the user's credentials and the friend's username
 * @param res response, either returning the updated friend info or an error
 */
export const postRemove: RestAPI<FriendRequestInfo> = async (req, res) => {
  const body = withAuth(zFriendUsernameRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const friend = await getUserByUsername(body.data.payload.username);
  if (!friend) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    await deleteFriend(user.userId, friend.userId);
    res.send(await getFriendInfo(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Gets the direct chat between the logged-in user and a friend.
 * @param req A request containing the user's credentials and the friend's username
 * @param res The response, either returning the chat id and how many of its
 * messages the friend has read, or an error
 */
export const postChat: RestAPI<{ chatId: string; friendReadCount: number }> = async (req, res) => {
  const body = withAuth(zFriendUsernameRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const friend = await getUserByUsername(body.data.payload.username);
  if (!friend) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    const chatId = await createPrivateChat(user.userId, friend.userId);
    const friendReadCount = await getReadCount(friend.userId, user.userId);
    res.send({ chatId, friendReadCount });
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Retrieves the logged-in user's conversations, most recent first.
 * @param req request containing the user's credentials
 * @param res response, either returning the conversations or an error
 */
export const postChats: RestAPI<ConversationSummary[]> = async (req, res) => {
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

  res.send(await getConversations(user.userId));
};
