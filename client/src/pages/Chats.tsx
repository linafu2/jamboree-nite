import { Link, NavLink, useParams } from "react-router-dom";
import useDirectChat from "../hooks/useDirectChat";
import ChatPanel from "../components/ChatPanel";
import useTimeSince from "../hooks/useTimeSince.ts";
import useConversations from "../hooks/useConversations.ts";
import "./Chats.css";
import useAuth from "../hooks/useAuth.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import type { ChatNewMessagePayload } from "@gamenite/shared";
import { useEffect } from "react";

/**
 * The open conversation on the right side of the chats page.
 */
function OpenChat({ username }: { username: string }) {
  const { chatId, friendReadCount, error } = useDirectChat(username);
  const { socket } = useLoginContext();
  const auth = useAuth();

  useEffect(() => {
    if (!chatId) return;
    const markRead = () => socket.emit("chatRead", { auth, payload: chatId });
    const handleNewMessage = (payload: ChatNewMessagePayload) => {
      if (payload.chatId === chatId) markRead();
    };

    markRead();
    socket.on("chatNewMessage", handleNewMessage);
    return () => {
      socket.off("chatNewMessage", handleNewMessage);
    };
  }, [auth, chatId, socket]);

  return (
    <section className="openChat" aria-label={`Chat with ${username}`}>
      <div className="openChatHeader">
        <Link to="/chats" className="backToList">
          ←
        </Link>
        <Link to={`/profile/${username}`} className="openChatName">
          {username}
        </Link>
      </div>
      {error && <p className="chatError">{error}</p>}
      {!error && !chatId && <p className="chatPlaceholder">Loading...</p>}
      {chatId && (
        <ChatPanel
          key={chatId}
          chatId={chatId}
          showJoins={false}
          friendReadCount={friendReadCount}
        />
      )}
    </section>
  );
}

/**
 * The chats page: a list of the player's conversations on the left, and the
 * selected conversation on the right.
 */
export default function Chats() {
  const { username } = useParams() as { username?: string };
  const { conversations, error } = useConversations();
  const timeSince = useTimeSince();

  const isListed = conversations?.some(
    ({ kind, members }) => kind === "direct" && members[0]?.username === username,
  );

  return (
    <div className={`chatsPage ${username ? "hasOpenChat" : ""}`}>
      <aside className="conversationList" aria-label="Conversations">
        <div className="conversationListHeader">
          <h2>Chats</h2>
          <Link to="/friends" className="newChatLink">
            + New
          </Link>
        </div>

        {error && <p className="chatError">{error}</p>}
        {!error && !conversations && <p className="chatPlaceholder">Loading...</p>}
        {!error && conversations?.length === 0 && !username && (
          <p className="chatPlaceholder">
            No conversations yet. Message a friend from the <Link to="/friends">Friends</Link> page.
          </p>
        )}

        <ul className="conversationItems">
          {username && conversations && !isListed && (
            <li>
              <NavLink to={`/chats/${username}`} className="conversationItem selected">
                <div className="conversationAvatar" aria-hidden="true">
                  {username.charAt(0).toUpperCase()}
                </div>
                <div className="conversationText">
                  <span className="conversationName">{username}</span>
                  <div className="conversationPreview">New conversation</div>
                </div>
              </NavLink>
            </li>
          )}

          {conversations?.map(({ chatId, kind, title, members, lastMessage, unread }) => {
            // Direct chats open by the friend's username; groups by their chat id
            const to =
              kind === "group" ? `/chats/group/${chatId}` : `/chats/${members[0]?.username}`;

            // "You: " for your messages; the sender's name for others' messages in groups
            const prefix = !lastMessage
              ? ""
              : lastMessage.fromMe
                ? "You: "
                : kind === "group"
                  ? `${lastMessage.senderName}: `
                  : "";

            return (
              <li key={chatId}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    `conversationItem ${isActive ? "selected" : ""} ${unread > 0 ? "unread" : ""}`
                  }
                >
                  <div className="conversationAvatar" aria-hidden="true">
                    {title.charAt(0).toUpperCase()}
                  </div>
                  <div className="conversationText">
                    <div className="conversationTop">
                      <span className="conversationName">{title}</span>
                      {lastMessage && (
                        <span className="conversationTime">{timeSince(lastMessage.createdAt)}</span>
                      )}
                      {unread > 0 && <span className="unreadDot" aria-label={`${unread} unread`} />}
                    </div>
                    <div className="conversationPreview">
                      {lastMessage ? `${prefix}${lastMessage.text}` : "No messages yet"}
                    </div>
                  </div>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </aside>

      {username ? (
        <OpenChat key={username} username={username} />
      ) : (
        <section className="openChat emptyChat">
          <p className="chatPlaceholder">Select a conversation to start chatting.</p>
        </section>
      )}
    </div>
  );
}
