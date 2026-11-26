import "./ChatPanel.css";
import MessageCreation from "./MessageCreation.tsx";
import MessageList from "./MessageList.tsx";
import useSocketsForChat from "../hooks/useSocketsForChat.ts";

interface ChatProps {
  chatId: string;
  showJoins?: boolean;
  friendReadCount?: number;
}

export default function ChatPanel({ chatId, showJoins = true, friendReadCount }: ChatProps) {
  const { messages, handleMessageCreation, handleReaction } = useSocketsForChat(chatId, showJoins);
  return (
    messages && (
      <div className="chatContainer">
        <MessageList
          messages={messages}
          friendReadCount={friendReadCount}
          onReact={handleReaction}
        />
        <MessageCreation handleMessageCreation={handleMessageCreation} />
      </div>
    )
  );
}
