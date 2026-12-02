import "./TournamentChat.css";
import { useEffect, useState } from "react";
import type { TournamentChatInfo, TournamentInfo } from "@gamenite/shared";
import ChatPanel from "./ChatPanel.tsx";
import useAuth from "../hooks/useAuth.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import {
  banFromTournament,
  getTournamentChat,
  setTournamentChatMute,
} from "../services/tournamentService.ts";

/**
 * For the host and cohost: mute, unmute, or ban someone by username, and see
 * who is muted.
 *
 * @param chat - The chat, as the host or cohost sees it
 * @param onChat - Called with the chat after a mute or unmute
 * @param onTournament - Called with the tournament after a ban
 */
function ChatModeration({
  chat,
  onChat,
  onTournament,
}: {
  chat: TournamentChatInfo;
  onChat: (chat: TournamentChatInfo) => void;
  onTournament?: (tournament: TournamentInfo) => void;
}) {
  const auth = useAuth();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      setNotice({ error: false, text: await action() });
      setUsername("");
    } catch (err) {
      setNotice({ error: true, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const mute = (name: string, muted: boolean) =>
    run(async () => {
      onChat(await setTournamentChatMute(auth, chat.tournamentId, name, muted));
      return muted ? `${name} has been muted.` : `${name} has been unmuted.`;
    });

  const ban = (name: string) =>
    run(async () => {
      const tournament = await banFromTournament(auth, chat.tournamentId, name);
      onTournament?.(tournament);
      return `${name} has been banned from this tournament.`;
    });

  const target = username.trim().replace(/^@/, "");
  return (
    <div className="tournamentChatModeration" aria-label="Moderate chat" role="group">
      <h3>Moderate</h3>
      <div className="tournamentChatModerationRow">
        <input
          className="pillInput"
          aria-label="Username to mute or ban"
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button
          type="button"
          className="narrow"
          disabled={busy || target === ""}
          onClick={() => void mute(target, true)}
        >
          Mute
        </button>
        <button
          type="button"
          className="lobbyLeave narrow"
          disabled={busy || target === ""}
          onClick={() => void ban(target)}
        >
          Ban
        </button>
      </div>
      {notice && (
        <p
          className={notice.error ? "error-message" : "smallAndGray"}
          role={notice.error ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}
      {(chat.mutedUsers ?? []).length > 0 && (
        <>
          <p className="smallAndGray">Muted</p>
          <ul className="lobbyList">
            {chat.mutedUsers!.map((user) => (
              <li key={user.username}>
                <span>
                  {user.display} <span className="smallAndGray">@{user.username}</span>
                </span>
                <button
                  type="button"
                  className="narrow"
                  aria-label={`Unmute ${user.display}`}
                  disabled={busy}
                  onClick={() => void mute(user.username, false)}
                >
                  Unmute
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * A tournament's chat, in its waiting room and live lobby, for anyone who
 * isn't banned from the tournament. Banned words are hidden in messages and
 * count against whoever says them; once a user reaches the tournament's banned
 * word limit, they can still read the chat but can no longer send messages.
 * The host and cohost are never banned from it, and can mute or ban others.
 * A muted user can read the chat but not send messages.
 *
 * @param tournamentId - The tournament
 * @param onTournamentUpdate - Called with the tournament after a host bans someone
 */
export default function TournamentChat({
  tournamentId,
  onTournamentUpdate,
}: {
  tournamentId: string;
  onTournamentUpdate?: (tournament: TournamentInfo) => void;
}) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  // Each result remembers which tournament it is for, so a stale one is never shown
  const [chat, setChat] = useState<TournamentChatInfo | null>(null);
  const [failed, setFailed] = useState<{ tournamentId: string; error: string } | null>(null);

  useEffect(() => {
    let stale = false;
    getTournamentChat(auth, tournamentId)
      .then((info) => {
        if (!stale) setChat(info);
      })
      .catch((err: unknown) => {
        if (!stale)
          setFailed({ tournamentId, error: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      stale = true;
    };
  }, [auth, tournamentId]);

  // The server says when the user's standing in the chat changes, like being muted
  useEffect(() => {
    const handleUpdate = (info: TournamentChatInfo) => {
      if (info.tournamentId === tournamentId) setChat(info);
    };
    socket.on("tournamentChatUpdated", handleUpdate);
    return () => {
      socket.off("tournamentChatUpdated", handleUpdate);
    };
  }, [socket, tournamentId]);

  const current = chat?.tournamentId === tournamentId ? chat : null;
  const error = failed?.tournamentId === tournamentId ? failed.error : null;
  const readOnlyNotice = current?.chatBanned
    ? "You have been banned from chat"
    : current?.muted
      ? "You have been muted in chat"
      : null;

  return (
    <section className="lobbyCard" aria-labelledby="live-chat-heading">
      <h2 id="live-chat-heading">Chat</h2>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {!current && !error && <p className="smallAndGray">Loading chat…</p>}
      {current && (
        <>
          <div className="tournamentChat">
            <ChatPanel
              chatId={current.chatId}
              showJoins={false}
              readOnlyNotice={
                readOnlyNotice ? (
                  <p className="smallAndGray tournamentChatBanned" role="status">
                    {readOnlyNotice}
                  </p>
                ) : undefined
              }
            />
          </div>
          {!readOnlyNotice && current.strikes > 0 && (
            <p className="smallAndGray" role="status">
              {current.exempt || current.bannedWordLimit === undefined
                ? `Banned words used: ${current.strikes}`
                : `Banned words used: ${current.strikes}/${current.bannedWordLimit}`}
            </p>
          )}
          {current.exempt && (
            <ChatModeration chat={current} onChat={setChat} onTournament={onTournamentUpdate} />
          )}
        </>
      )}
    </section>
  );
}
