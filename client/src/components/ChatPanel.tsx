import "./ChatPanel.css";
import type { ReactNode } from "react";
import MessageCreation from "./MessageCreation.tsx";
import MessageList from "./MessageList.tsx";
import useSocketsForChat from "../hooks/useSocketsForChat.ts";

interface ChatProps {
  chatId: string;
  showJoins?: boolean;
  friendReadCount?: number;
  /** Shown in place of the message box, for a user who can read but not send */
  readOnlyNotice?: ReactNode;
}

/**
 * A chat panel allows viewing and updating messages in live chat
 */
export default function ChatPanel({
  chatId,
  showJoins = true,
  friendReadCount,
  readOnlyNotice,
}: ChatProps) {
  const { messages, handleMessageCreation, handleReaction } = useSocketsForChat(chatId, showJoins);
  return (
    messages && (
      <div className="chatContainer">
        <MessageList
          messages={messages}
          friendReadCount={friendReadCount}
          onReact={handleReaction}
        />
        {readOnlyNotice ?? <MessageCreation handleMessageCreation={handleMessageCreation} />}
      </div>
    )
  );
}
