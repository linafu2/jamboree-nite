import {
  withAuth,
  zCreateGroupRequest,
  zGroupMemberRequest,
  zGroupRequest,
  type ConversationSummary,
} from "@gamenite/shared";
import { notifyConversationChange } from "../realtime.ts";
import { checkAuth, getUserByUsername } from "../services/auth.service.ts";
import {
  addGroupMember,
  createGroupChat,
  getConversations,
  getGroupMemberIds,
  leaveGroup,
  removeGroupMember,
} from "../services/conversation.service.ts";
import { type RestAPI } from "../types.ts";

/**
 * Creates a group chat owned by the logged-in user.
 * @param req request containing the user's credentials, the group's name, and
 * the usernames of the players to add
 * @param res response, either returning the new group's chat id or an error
 */
export const postGroup: RestAPI<{ chatId: string }> = async (req, res) => {
  const body = withAuth(zCreateGroupRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const members = await Promise.all(
    body.data.payload.usernames.map((username) => getUserByUsername(username)),
  );
  if (members.some((member) => !member)) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    const chatId = await createGroupChat(
      user.userId,
      body.data.payload.name,
      members.map((member) => member!.userId),
    );
    notifyConversationChange(chatId, await getGroupMemberIds(chatId));
    res.send({ chatId });
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Adds a player to a group chat the logged-in user owns.
 * @param req request containing the user's credentials, the group's chat id,
 * and the username to add
 * @param res response, either returning the user's updated conversations or an error
 */
export const postGroupAdd: RestAPI<ConversationSummary[]> = async (req, res) => {
  const body = withAuth(zGroupMemberRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const member = await getUserByUsername(body.data.payload.username);
  if (!member) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    const { chatId } = body.data.payload;
    await addGroupMember(chatId, user.userId, member.userId);
    notifyConversationChange(chatId, await getGroupMemberIds(chatId));
    res.send(await getConversations(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Removes a player from a group chat the logged-in user owns.
 * @param req request containing the user's credentials, the group's chat id,
 * and the username to remove
 * @param res response, either returning the user's updated conversations or an error
 */
export const postGroupRemove: RestAPI<ConversationSummary[]> = async (req, res) => {
  const body = withAuth(zGroupMemberRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  const member = await getUserByUsername(body.data.payload.username);
  if (!member) {
    res.status(404).send({ error: "User not found" });
    return;
  }

  try {
    const { chatId } = body.data.payload;
    await removeGroupMember(chatId, user.userId, member.userId);
    notifyConversationChange(chatId, await getGroupMemberIds(chatId), [member.userId]);
    res.send(await getConversations(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};

/**
 * Leaves a group chat.
 * @param req request containing the user's credentials and the group's chat id
 * @param res response, either returning the user's updated conversations or an error
 */
export const postGroupLeave: RestAPI<ConversationSummary[]> = async (req, res) => {
  const body = withAuth(zGroupRequest).safeParse(req.body);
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
    const { chatId } = body.data.payload;
    await leaveGroup(chatId, user.userId);
    notifyConversationChange(chatId, await getGroupMemberIds(chatId), [user.userId]);
    res.send(await getConversations(user.userId));
  } catch (error) {
    res.status(400).send({ error: error instanceof Error ? error.message : "Request failed" });
  }
};
