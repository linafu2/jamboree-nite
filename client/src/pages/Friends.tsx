import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import useFriends from "../hooks/useFriends.ts";
import useFriendPresence from "../hooks/useFriendPresence.ts";
import PresenceStatus from "../components/PresenceStatus.tsx";
import type { PresenceInfo, SafeUserInfo } from "@gamenite/shared";
import "./Friends.css";


type Tab = "friends" | "incoming" | "outgoing";

/**
 * One player in a friends list: their avatar, names, online status (for
 * friends), and action buttons.
 */
function FriendRow({
  user,
  presence,
  children,
}: {
  user: SafeUserInfo;
  presence?: PresenceInfo;
  children: ReactNode;
}) {
  return (
    <li className="friendRow">
      <div className="friendAvatar" aria-hidden="true">
        {user.display.charAt(0).toUpperCase()}
      </div>
      <div className="friendName">
        <Link to={`/profile/${user.username}`}>{user.display}</Link>
        <span className="friendUsername">@{user.username}</span>
        {presence && <PresenceStatus presence={presence} />}
      </div>
      <div className="friendActions">{children}</div>
    </li>
  );
}

/**
 * The friends page: lets the player send friend requests, and switch the view between
 * their friends, incoming requests, and outgoing requests.
 */
export default function Friends() {
  const [username, setUsername] = useState<string>("");
  const [tab, setTab] = useState<Tab>("friends");
  const { info, err, handleSend, handleAccept, handleDecline, handleRevoke, handleRemove } =
    useFriends();
  const presence = useFriendPresence(info?.friends.length ?? 0);

  if (!info) return err ? <p>{err}</p> : <p>Loading...</p>;

  const sendRequest = () => {
    void handleSend(username.trim());
    setUsername("");
  };

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "friends", label: "Friends", count: info.friends.length },
    { key: "incoming", label: "Incoming", count: info.incomingRequests.length },
    { key: "outgoing", label: "Outgoing", count: info.outgoingRequests.length },
  ];

  return (
    <div className="friendsPage">
      <h1>Friends</h1>
      <p className="friendsSubtitle">
        Add players, answer requests, and keep up with your friends.
      </p>

      <div className="addFriend">
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && username.trim() !== "" && sendRequest()}
          placeholder="Add a friend by username"
          aria-label="Username to add"
        />
        <button
          className="friendButton primary"
          disabled={username.trim() === ""}
          onClick={sendRequest}
        >
          Send request
        </button>
      </div>

      {err && <p className="friendError">{err}</p>}

      <div className="friendTabs" role="tablist">
        {tabs.map(({ key, label, count }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "selected" : ""}
            onClick={() => setTab(key)}
          >
            {label}
            <span className={`tabCount ${key === "incoming" && count > 0 ? "highlight" : ""}`}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {tab === "friends" &&
        (info.friends.length === 0 ? (
          <p className="friendEmpty">No friends yet. Add someone by their username above!</p>
        ) : (
          <ul className="friendList">
            {info.friends.map((friend) => (
              <FriendRow
                key={friend.username}
                user={friend}
                presence={presence.get(friend.username)}
              >
                <button
                  className="friendButton danger"
                  onClick={() => void handleRemove(friend.username)}
                >
                  Remove
                </button>
                <Link className="friendButton" to={`/chats/${friend.username}`}>
                  Message
                </Link>
              </FriendRow>
            ))}
          </ul>
        ))}

      {tab === "incoming" &&
        (info.incomingRequests.length === 0 ? (
          <p className="friendEmpty">No incoming requests right now.</p>
        ) : (
          <ul className="friendList">
            {info.incomingRequests.map((request) => (
              <FriendRow key={request.requestID} user={request.sentBy}>
                <button
                  className="friendButton primary"
                  onClick={() => void handleAccept(request.requestID)}
                >
                  Accept
                </button>
                <button
                  className="friendButton"
                  onClick={() => void handleDecline(request.requestID)}
                >
                  Decline
                </button>
              </FriendRow>
            ))}
          </ul>
        ))}

      {tab === "outgoing" &&
        (info.outgoingRequests.length === 0 ? (
          <p className="friendEmpty">You haven't sent any pending requests.</p>
        ) : (
          <ul className="friendList">
            {info.outgoingRequests.map((request) => (
              <FriendRow key={request.requestID} user={request.sentTo}>
                <button
                  className="friendButton"
                  onClick={() => void handleRevoke(request.requestID)}
                >
                  Cancel
                </button>
              </FriendRow>
            ))}
          </ul>
        ))}
    </div>
  );
}
