import { withAuth, zNewMessageRequest, zReactionRequest } from "@gamenite/shared";
import { type SocketAPI } from "../types.ts";
import { z } from "zod";
import {
  addMessageToChat,
  enforceChatAccess,
  enforceMessageInChat,
  forceChatById,
  getChatMemberIds,
} from "../services/chat.service.ts";
import { populateSafeUserInfo } from "../services/user.service.ts";
import { createMessage, toggleReaction } from "../services/message.service.ts";
import { logSocketError } from "./socket.controller.ts";
import { enforceAuth } from "../services/auth.service.ts";
import { markChatRead } from "../services/conversation.service.ts";

/**
 * Handle a socket request to join a chat: send the connection the chat's
 * current contents and  signal to everyone in the chat that the user has
 * joined
 */
export const socketJoin: SocketAPI = (socket) => async (body) => {
  try {
    const { auth, payload: chatId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    await enforceChatAccess(chatId, user);
    const chat = await forceChatById(chatId, user);
    await socket.join(chatId);

    // Send a "successfully joined" message to the person who just joined
    socket.emit("chatJoined", chat);

    // Send a "user successfully joined" message to everyone else (does not go
    // to newly-joined user)
    socket
      .to(chatId)
      .emit("chatUserJoined", { chatId, user: await populateSafeUserInfo(user.userId) });
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket request to leave a chat: stop sending that socket messages
 * about the chat and send everyone else a message that they left.
 */
export const socketLeave: SocketAPI = (socket) => async (body) => {
  try {
    const { auth, payload: chatId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    if (!socket.rooms.has(chatId)) {
      throw new Error(`user ${user.username} left chat they weren't in`);
    }
    await socket.leave(chatId);
    socket
      .to(chatId)
      .emit("chatUserLeft", { chatId, user: await populateSafeUserInfo(user.userId) });
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket request to send a message to the chat: store the chat and
 * let everyone know about the new message.
 */
export const socketSendMessage: SocketAPI = (socket, io) => async (body) => {
  try {
    const {
      auth,
      payload: { chatId, text },
    } = withAuth(zNewMessageRequest).parse(body);
    const user = await enforceAuth(auth);
    await enforceChatAccess(chatId, user);
    const now = new Date();
    const message = await createMessage(user, text, now);
    await addMessageToChat(chatId, user, message.messageId);

    const members = await getChatMemberIds(chatId);
    if (members) await markChatRead(chatId, user.userId);

    // Send the message to everyone, including the sender
    io.to(chatId).emit("chatNewMessage", { chatId, message });

    for (const memberId of members ?? []) {
      io.to(`user:${memberId}`).emit("conversationUpdated", { chatId });
    }
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket request to receive updates about the user's private chats
 */
export const socketUserSubscribe: SocketAPI = (socket) => async (body) => {
  try {
    const { auth } = withAuth(z.null()).parse(body);
    const user = await enforceAuth(auth);
    await socket.join(`user:${user.userId}`);
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket request marking a private chat as read, and tell the
 * player's other open pages so their unread counts update.
 */
export const socketChatRead: SocketAPI = (socket, io) => async (body) => {
  try {
    const { auth, payload: chatId } = withAuth(z.string()).parse(body);
    const user = await enforceAuth(auth);
    await enforceChatAccess(chatId, user);
    const readCount = await markChatRead(chatId, user.userId);
    if (readCount === null) return;

    io.to(`user:${user.userId}`).emit("conversationUpdated", { chatId }); // update unread count
    io.to(chatId).emit("chatReadUpdate", { chatId, username: user.username, readCount });
  } catch (err) {
    logSocketError(socket, err);
  }
};

/**
 * Handle a socket request to add or remove the user's reaction on a message,
 * and send the updated message to everyone viewing the chat.
 */
export const socketReact: SocketAPI = (socket, io) => async (body) => {
  try {
    const {
      auth,
      payload: { chatId, messageId, emoji },
    } = withAuth(zReactionRequest).parse(body);
    const user = await enforceAuth(auth);
    await enforceChatAccess(chatId, user);
    await enforceMessageInChat(chatId, messageId);
    const message = await toggleReaction(messageId, user.userId, emoji);
    io.to(chatId).emit("chatMessageUpdated", { chatId, message });
  } catch (err) {
    logSocketError(socket, err);
  }
};