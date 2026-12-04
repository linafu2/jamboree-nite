import { Link, NavLink, useLocation, useParams } from "react-router-dom";
import useDirectChat from "../hooks/useDirectChat.ts";
import ChatPanel from "../components/ChatPanel.tsx";
import useConversations from "../hooks/useConversations.ts";
import "./Chats.css";
import useMarkChatRead from "../hooks/useMarkChatRead.ts";
import NewGroupForm from "../components/NewGroupForm.tsx";
import GroupChat from "../components/GroupChats.tsx";
import useMessageTime from "../hooks/useMessageTime.ts";
import InviteToTournament from "../components/InviteToTournament.tsx";
import { findInviteId } from "../util/inviteLinks.ts";
import type { PresenceInfo } from "@gamenite/shared";
import useChatPresence from "../hooks/useChatPresence.ts";
import PresenceStatus from "../components/PresenceStatus.tsx";

/**
 * A conversation's round avatar: the first letter of its name, with a status
 * dot when it's a direct chat.
 */
function ConversationAvatar({ name, presence }: { name: string; presence?: PresenceInfo }) {
  return (
    <div className="conversationAvatar">
      <span aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
      <PresenceStatus presence={presence} dotOnly />
    </div>
  );
}

/**
 * The open conversation on the right side of the chats page.
 */
function OpenChat({ username, presence }: { username: string; presence?: PresenceInfo }) {
  const { chatId, friendReadCount, error } = useDirectChat(username);

  useMarkChatRead(chatId);

  return (
    <section className="openChat" aria-label={`Chat with ${username}`}>
      <div className="openChatHeader">
        <Link to="/chats" className="backToList">
          ←
        </Link>
        <div className="openChatHeaderText">
          <Link to={`/profile/${username}`} className="openChatName">
            {username}
          </Link>
          <PresenceStatus presence={presence} />
        </div>
        {chatId && <InviteToTournament chatId={chatId} audience={{ kind: "user", username }} />}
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
  const messageTime = useMessageTime();
  const { username, chatId } = useParams<{ username?: string; chatId?: string }>();
  const isNewGroup = useLocation().pathname === "/chats/new-group";
  const { conversations, error, reload } = useConversations(username ?? chatId);
  const openGroup = conversations?.find((c) => c.kind === "group" && c.chatId === chatId);
  const hasOpen = Boolean(username || chatId || isNewGroup);

  // Reload statuses as soon as someone joins or leaves one of the player's chats
  const memberNames = conversations?.flatMap(({ members }) => members.map((m) => m.username));
  const presence = useChatPresence([...new Set(memberNames)].sort().join(","));

  const isListed = conversations?.some(
    ({ kind, members }) => kind === "direct" && members[0]?.username === username,
  );

  return (
    <div className={`chatsPage ${hasOpen ? "hasOpenChat" : ""}`}>
      <aside className="conversationList" aria-label="Conversations">
        <div className="conversationListHeader">
          <h2>Chats</h2>
          <div className="newChatLinks">
            <Link to="/friends" className="newChatLink">
              + New Chat
            </Link>
            <Link to="/chats/new-group" className="newChatLink">
              + New Group
            </Link>
          </div>
        </div>

        {error && <p className="chatError">{error}</p>}
        {!error && !conversations && <p className="chatPlaceholder">Loading...</p>}
        {!error && conversations?.length === 0 && !hasOpen && (
          <p className="chatPlaceholder">
            No conversations yet. Message a friend from the <Link to="/friends">Friends</Link> page.
          </p>
        )}

        <ul className="conversationItems">
          {username && conversations && !isListed && (
            <li>
              <NavLink to={`/chats/${username}`} className="conversationItem selected">
                <ConversationAvatar name={username} presence={presence.get(username)} />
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

            // Direct chats show the friend's status on their avatar
            const friendPresence =
              kind === "direct" && members[0] ? presence.get(members[0].username) : undefined;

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
                  <ConversationAvatar name={title} presence={friendPresence} />
                  <div className="conversationText">
                    <div className="conversationTop">
                      <span className="conversationName">{title}</span>
                      {lastMessage && (
                        <span className="conversationTime">
                          {messageTime(lastMessage.createdAt)}
                        </span>
                      )}
                      {unread > 0 && <span className="unreadDot" aria-label={`${unread} unread`} />}
                    </div>
                    <div className="conversationPreview">
                      {!lastMessage
                        ? "No messages yet"
                        : findInviteId(lastMessage.text)
                          ? `${prefix}🏆 Tournament invite`
                          : `${prefix}${lastMessage.text}`}
                    </div>
                  </div>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </aside>

      {isNewGroup ? (
        <NewGroupForm onCreated={reload} />
      ) : chatId ? (
        openGroup ? (
          <GroupChat key={chatId} group={openGroup} presence={presence} onChange={reload} />
        ) : (
          <section className="openChat emptyChat">
            <p className="chatPlaceholder">
              {conversations ? "This group doesn't exist or you're no longer in it." : "Loading..."}
            </p>
          </section>
        )
      ) : username ? (
        <OpenChat key={username} username={username} presence={presence.get(username)} />
      ) : (
        <section className="openChat emptyChat">
          <p className="chatPlaceholder">Select a conversation to start chatting.</p>
        </section>
      )}
    </div>
  );
}
