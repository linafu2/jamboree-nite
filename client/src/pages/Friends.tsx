import { useState } from "react";
import { Link } from "react-router-dom";
import useFriends from "../hooks/useFriends.ts";

type Tab = "friends" | "incoming" | "outgoing";

/**
 * The friends page: lets the player send friend requests, and switch the view between
 * their friends, incoming requests, and outgoing requests.
 */
export default function Friends() {
  const [username, setUsername] = useState<string>("");
  const [tab, setTab] = useState<Tab>("friends");
  const { info, err, handleSend, handleAccept, handleDecline, handleRevoke, handleRemove } =
    useFriends();

  if (!info) return err ? <p>{err}</p> : <p>Loading...</p>;

  return (
    <div>
      <h1>Friends</h1>
      {err && <p className="error">{err}</p>}

      <div className="addFriend">
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Enter a username"
        />
        <button
          disabled={username.trim() === ""}
          onClick={() => {
            void handleSend(username.trim());
            setUsername("");
          }}
        >
          Send request
        </button>
      </div>

      <div className="friendTabs">
        <button className={tab === "friends" ? "selected" : ""} onClick={() => setTab("friends")}>
          Friends ({info.friends.length})
        </button>
        <button className={tab === "incoming" ? "selected" : ""} onClick={() => setTab("incoming")}>
          Incoming ({info.incomingRequests.length})
        </button>
        <button className={tab === "outgoing" ? "selected" : ""} onClick={() => setTab("outgoing")}>
          Outgoing ({info.outgoingRequests.length})
        </button>
      </div>

      {tab === "friends" &&
        (info.friends.length === 0 ? (
          <p>No friends yet.</p>
        ) : (
          info.friends.map((friend) => (
            <div key={friend.username}>
              <Link to={`/profile/${friend.username}`}>{friend.display}</Link>
              <button onClick={() => void handleRemove(friend.username)}>Remove</button>
            </div>
          ))
        ))}

      {tab === "incoming" &&
        (info.incomingRequests.length === 0 ? (
          <p>No incoming requests.</p>
        ) : (
          info.incomingRequests.map((request) => (
            <div key={request.requestID}>
              <Link to={`/profile/${request.sentBy.username}`}>{request.sentBy.display}</Link>
              <button onClick={() => void handleAccept(request.requestID)}>Accept</button>
              <button onClick={() => void handleDecline(request.requestID)}>Decline</button>
            </div>
          ))
        ))}

      {tab === "outgoing" &&
        (info.outgoingRequests.length === 0 ? (
          <p>No outgoing requests.</p>
        ) : (
          info.outgoingRequests.map((request) => (
            <div key={request.requestID}>
              <Link to={`/profile/${request.sentTo.username}`}>{request.sentTo.display}</Link>
              <button onClick={() => void handleRevoke(request.requestID)}>Cancel</button>
            </div>
          ))
        ))}
    </div>
  );
}
