import { useContext, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { presenceStatus, type ConversationSummary, type PresenceInfo } from "@gamenite/shared";
import ChatPanel from "./ChatPanel.tsx";
import useAuth from "../hooks/useAuth.ts";
import useFriends from "../hooks/useFriends.ts";
import useMarkChatRead from "../hooks/useMarkChatRead.ts";
import { addGroupMember, leaveGroup, removeGroupMember } from "../services/groupServices.ts";
import InviteToTournament from "./InviteToTournament.tsx";
import PresenceStatus from "./PresenceStatus.tsx";
import { TimeContext } from "../contexts/TimeContext.tsx";

interface GroupChatProps {
  group: ConversationSummary;
  presence: Map<string, PresenceInfo>;
  onChange: () => Promise<void>;
}

/**
 * An open group chat: its name and members with their online status, the
 * owner's member controls, a Leave button, and the chat itself.
 */
export default function GroupChat({ group, presence, onChange }: GroupChatProps) {
  const auth = useAuth();
  const navigate = useNavigate();
  const now = useContext(TimeContext);
  const { info } = useFriends();
  const [showMembers, setShowMembers] = useState(false);
  const [toAdd, setToAdd] = useState("");
  const [error, setError] = useState<string | null>(null);
  useMarkChatRead(group.chatId);

  // Friends who aren't in the group yet, for the owner's Add menu
  const memberNames = new Set(group.members.map((m) => m.username));
  const addable = info?.friends.filter((f) => !memberNames.has(f.username)) ?? [];

  // The other members who are online right now; the header also counts this
  // player, since they're here
  const othersOnline = group.members.filter((m) => {
    const memberPresence = presence.get(m.username);
    return memberPresence !== undefined && presenceStatus(memberPresence, now) === "online";
  });

  /** Runs a group action, then reloads the list or shows the error */
  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      await onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }

  const handleLeave = async () => {
    if (!window.confirm(`Leave ${group.title}?`)) return;
    await run(() => leaveGroup(auth, group.chatId));
    await navigate("/chats");
  };

  return (
    <section className="openChat" aria-label={`Group chat ${group.title}`}>
      <div className="openChatHeader">
        <Link to="/chats" className="backToList">
          ←
        </Link>
        <div className="groupHeaderText">
          <span className="openChatName">{group.title}</span>
          <button className="groupMembersToggle" onClick={() => setShowMembers(!showMembers)}>
            {group.members.length + 1} members · {othersOnline.length + 1} online
          </button>
        </div>
        <InviteToTournament
          chatId={group.chatId}
          audience={{ kind: "group", chatId: group.chatId }}
          members={group.members}
        />
        <button className="chatHeaderButton danger" onClick={() => void handleLeave()}>
          Leave
        </button>
      </div>

      {error && <p className="chatError">{error}</p>}

      {showMembers && (
        <div className="groupMembers">
          <ul className="groupMemberList">
            <li>You{group.isOwner && <span className="ownerTag">owner</span>}</li>
            {group.members.map((member) => (
              <li key={member.username}>
                <div className="groupMemberName">
                  <Link to={`/profile/${member.username}`}>{member.display}</Link>
                  <PresenceStatus presence={presence.get(member.username)} />
                </div>
                {group.isOwner && (
                  <button
                    className="chatHeaderButton"
                    onClick={() =>
                      void run(() => removeGroupMember(auth, group.chatId, member.username))
                    }
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>

          {group.isOwner && (
            <div className="groupAdd">
              <select
                value={toAdd}
                onChange={(e) => setToAdd(e.target.value)}
                aria-label="Friend to add"
              >
                <option value="">Add a friend...</option>
                {addable.map((friend) => (
                  <option key={friend.username} value={friend.username}>
                    {friend.display}
                  </option>
                ))}
              </select>
              <button
                className="chatHeaderButton primary"
                disabled={toAdd === ""}
                onClick={() => {
                  void run(() => addGroupMember(auth, group.chatId, toAdd));
                  setToAdd("");
                }}
              >
                Add
              </button>
            </div>
          )}
        </div>
      )}

      <ChatPanel key={group.chatId} chatId={group.chatId} showJoins={false} />
    </section>
  );
}
