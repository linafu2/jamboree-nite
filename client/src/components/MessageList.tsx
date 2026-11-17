import "./MessageList.css";
import useLoginContext from "../hooks/useLoginContext.ts";
import type { ChatMessage } from "../util/types.ts";
import { useEffect, useRef } from "react";
import useMessageTime from "../hooks/useMessageTime.ts";

interface MessageListProps {
  messages: ChatMessage[];
  friendReadCount?: number;
}

export default function MessageList({ messages, friendReadCount }: MessageListProps) {
  const { user } = useLoginContext();
  const chatWindowRef = useRef<HTMLDivElement | null>(null);
  const messageTime = useMessageTime();

  let lastMineIndex = -1;
  for (let i = messages.length - 1; i >= 0; i = i - 1) {
    const message = messages[i];
    if (!("meta" in message) && message.createdBy.username === user.username) {
      lastMineIndex = i;
      break;
    }
  }

  useEffect(() => {
    if (!chatWindowRef.current) return;
    chatWindowRef.current.scrollTop = chatWindowRef.current.scrollHeight;
  }, [messages]);

  return (
    <div className="chatWindow" ref={chatWindowRef}>
      <div className="chatScroller">
        {messages.map((message, index) => {
          if ("meta" in message) {
            return (
              <div key={message.messageId} className="chatMeta">
                {user.username === message.user.username ? "you" : message.user.display}{" "}
                {message.meta}
                {" chat "}
                {messageTime(message.dateTime)}
              </div>
            );
          }
          if (user.username === message.createdBy.username) {
            return (
              <div key={message.messageId} className="chatMe">
                <div className="chatSender">{messageTime(message.createdAt)}</div>
                <div className="chatContent">{message.text}</div>
                {friendReadCount !== undefined && index === lastMineIndex && (
                  <div className="chatStatus">{friendReadCount > index ? "Read" : "Sent"}</div>
                )}
              </div>
            );
          }
          return (
            <div key={message.messageId} className="chatOther">
              <div className="chatSender">
                {message.createdBy.display} {messageTime(message.createdAt)}
              </div>
              <div className="chatContent">{message.text}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
