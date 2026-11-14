import { useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuth from "../hooks/useAuth.ts";
import useFriends from "../hooks/useFriends.ts";
import { createGroup } from "../services/groupServices.ts";

/**
 * A form for creating a group chat: a name and the friends to add.
 */
export default function NewGroupForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const { info } = useFriends();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const toggle = (username: string) => {
    const next = new Set(selected);
    if (next.has(username)) next.delete(username);
    else next.add(username);
    setSelected(next);
  };

  const canCreate = name.trim() !== "" && selected.size > 0;

  const handleCreate = async () => {
    try {
      const chatId = await createGroup(auth, name.trim(), [...selected]);
      await onCreated();
      await navigate(`/chats/group/${chatId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  };

  return (
    <section className="openChat newGroup" aria-label="New group">
      <div className="openChatHeader">
        <span className="openChatName">New group</span>
      </div>

      <div className="newGroupBody">
        {error && <p className="chatError">{error}</p>}

        <label className="newGroupLabel">
          Group name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            placeholder="Friday game night"
          />
        </label>

        <fieldset className="newGroupFriends">
          <legend>Add friends</legend>
          {!info && <p className="chatPlaceholder">Loading friends...</p>}
          {info?.friends.length === 0 && (
            <p className="chatPlaceholder">Add some friends first to start a group.</p>
          )}
          {info?.friends.map((friend) => (
            <label key={friend.username} className="newGroupFriend">
              <input
                type="checkbox"
                checked={selected.has(friend.username)}
                onChange={() => toggle(friend.username)}
              />
              {friend.display} <span className="conversationUsername">@{friend.username}</span>
            </label>
          ))}
        </fieldset>

        <button
          className="chatHeaderButton primary"
          disabled={!canCreate}
          onClick={() => void handleCreate()}
        >
          Create group
        </button>
      </div>
    </section>
  );
}
