import "./TournamentChat.css";
import { useEffect, useState } from "react";
import type { TournamentChatInfo } from "@gamenite/shared";
import ChatPanel from "./ChatPanel.tsx";
import useAuth from "../hooks/useAuth.ts";
import useLoginContext from "../hooks/useLoginContext.ts";
import { getTournamentChat } from "../services/tournamentService.ts";

/**
 * A tournament's live lobby chat, for anyone who isn't banned from the
 * tournament. Banned words are hidden in messages and count against whoever
 * says them; once a user reaches the tournament's banned word limit, they can
 * still read the chat but can no longer send messages.
 *
 * @param tournamentId - The tournament
 */
export default function TournamentChat({ tournamentId }: { tournamentId: string }) {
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

  // The server says when a message changes the user's standing in the chat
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
                current.chatBanned ? (
                  <p className="smallAndGray tournamentChatBanned" role="status">
                    You have been banned from chat
                  </p>
                ) : undefined
              }
            />
          </div>
          {!current.chatBanned && current.bannedWordLimit !== undefined && current.strikes > 0 && (
            <p className="smallAndGray" role="status">
              Banned words used: {current.strikes}/{current.bannedWordLimit}
            </p>
          )}
        </>
      )}
    </section>
  );
}
