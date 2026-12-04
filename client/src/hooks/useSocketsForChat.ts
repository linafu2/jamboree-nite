import { useEffect, useRef, useState } from "react";
import useLoginContext from "./useLoginContext.ts";
import type {
  ChatInfo,
  ChatMessageUpdatedPayload,
  ChatNewMessagePayload,
  ChatUserJoinedPayload,
  ReactionEmoji,
} from "@gamenite/shared";
import type { ChatMessage } from "../util/types.ts";
import useAuth from "./useAuth.ts";

/**
 * Custom hook to manage the socket connection for a chat.
 * @throws if outside a LoginContext
 * @returns an object containing
 * - `messages`: The current list of messages in the chat.
 * - `handleMessageCreation`: Sends a new message to the chat
 * - `handleReaction`: Adds or removes the user's reaction on a message
 */

export default function useSocketsForChat(chatId: string, showJoins = true) {
  const auth = useAuth();
  const { user, socket } = useLoginContext();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const joinedChats = useRef(new Set<string>());
  const leaveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const joinedChatsInEffect = joinedChats.current;
    const leaveTimersInEffect = leaveTimers.current;
    const pendingLeave = leaveTimersInEffect.get(chatId);
    if (pendingLeave !== undefined) {
      clearTimeout(pendingLeave);
      leaveTimersInEffect.delete(chatId);
    }

    const handleChatJoined = (chat: ChatInfo) => {
      if (chat.chatId !== chatId) return;
      socket.off("chatJoined", handleChatJoined);

      setMessages(
        showJoins
          ? [
              ...chat.messages,
              { messageId: `meta${Math.random()}`, meta: "entered", user, dateTime: new Date() },
            ]
          : chat.messages,
      );
      socket.on("chatNewMessage", handleNewMessage);
      socket.on("chatMessageUpdated", handleMessageUpdated);
      if (showJoins) socket.on("chatUserJoined", handleUserJoined);
    };

    const handleNewMessage = (payload: ChatNewMessagePayload) => {
      if (payload.chatId === chatId) {
        setMessages((oldMessages) => {
          if (!oldMessages) return null;
          return [...oldMessages, payload.message];
        });
      }
    };

    // A message changed (such as a new reaction), so swap in the new version
    const handleMessageUpdated = (payload: ChatMessageUpdatedPayload) => {
      if (payload.chatId !== chatId) return;
      setMessages((oldMessages) => {
        if (!oldMessages) return null;
        return oldMessages.map((message) =>
          message.messageId === payload.message.messageId ? payload.message : message,
        );
      });
    };

    const handleUserJoined = (payload: ChatUserJoinedPayload) => {
      if (payload.chatId === chatId)
        setMessages((oldMessages) => {
          if (!oldMessages) return null;
          return [
            ...oldMessages,
            {
              messageId: `meta${Math.random()}`,
              meta: "entered",
              user: payload.user,
              dateTime: new Date(),
            },
          ];
        });
    };

    const shouldJoin = !joinedChatsInEffect.has(chatId);
    if (shouldJoin) joinedChatsInEffect.add(chatId);
    socket.on("chatJoined", handleChatJoined);
    if (shouldJoin) socket.emit("chatJoin", { auth, payload: chatId });

    return () => {
      socket.off("chatNewMessage", handleNewMessage);
      socket.off("chatMessageUpdated", handleMessageUpdated);
      socket.off("chatUserJoined", handleUserJoined);
      socket.off("chatJoined", handleChatJoined);

      const leaveTimer = setTimeout(() => {
        leaveTimersInEffect.delete(chatId);
        if (!joinedChatsInEffect.delete(chatId)) return;
        socket.emit("chatLeave", { auth, payload: chatId });
      }, 0);
      leaveTimersInEffect.set(chatId, leaveTimer);
    };
  }, [socket, auth, chatId, user, showJoins]);

  function handleMessageCreation(text: string) {
    socket.emit("chatSendMessage", { auth, payload: { chatId, text } });
  }

  function handleReaction(messageId: string, emoji: ReactionEmoji) {
    socket.emit("chatReact", { auth, payload: { chatId, messageId, emoji } });
  }

  return { messages, handleMessageCreation, handleReaction };
}
