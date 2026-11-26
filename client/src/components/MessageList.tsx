import "./MessageList.css";
import useLoginContext from "../hooks/useLoginContext.ts";
import type { ChatMessage } from "../util/types.ts";
import { useEffect, useRef, useState } from "react";
import {
  REACTION_EMOJIS,
  type MessageInfo,
  type ReactionEmoji,
  type TournamentSpotOffer,
} from "@gamenite/shared";
import useAuth from "../hooks/useAuth.ts";
import { expressInterestInSpot } from "../services/tournamentService.ts";
import useMessageTime from "../hooks/useMessageTime.ts";
import { Link } from "react-router-dom";
import { findInviteId } from "../util/inviteLinks.ts";

interface MessageListProps {
  messages: ChatMessage[];
  friendReadCount?: number;
  onReact?: (messageId: string, emoji: ReactionEmoji) => void;
}

/**
 * An automated offer of a tournament spot: the message, and for the
 * waitlisted player it's for, an "I'm interested" button.
 */
function SpotOffer({ text, spot }: { text: string; spot: TournamentSpotOffer }) {
  const auth = useAuth();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const forMe = spot.forUsername === auth.username;

  const sayInterested = () => {
    expressInterestInSpot(auth, spot.tournamentId, spot.requestId)
      .then(() => setResult({ ok: true, text: "The hosts can see you're interested." }))
      .catch((err: unknown) =>
        setResult({ ok: false, text: err instanceof Error ? err.message : String(err) }),
      );
  };

  return (
    <div className="chatContent inviteCard">
      <div>{text}</div>
      {forMe && !result?.ok && (
        <button
          type="button"
          className="primary narrow spotOfferButton"
          aria-label="I'm interested in this tournament spot"
          onClick={sayInterested}
        >
          I'm interested
        </button>
      )}
      {result && (
        <div className={result.ok ? "smallAndGray" : "chatError"} role="status">
          {result.text}
        </div>
      )}
      <Link className="inviteCardLink" to={`/tournament/${spot.tournamentId}`}>
        View the tournament →
      </Link>
    </div>
  );
}

/**
 * A message's text: a tournament spot offer, an invite card if it contains a
 * tournament invite link, or plain text.
 */
function MessageContent({ message }: { message: MessageInfo }) {
  const { text, tournamentSpot } = message;
  if (tournamentSpot) return <SpotOffer text={text} spot={tournamentSpot} />;
  const inviteId = findInviteId(text);
  if (!inviteId) return <div className="chatContent">{text}</div>;

  return (
    <div className="chatContent inviteCard">
      <div>{text.replace(/https?:\/\/\S+/, "").trim()}</div>
      <Link className="inviteCardLink" to={`/tournament/invite/${inviteId}`}>
        View tournament invite →
      </Link>
    </div>
  );
}

/**
 * A message's reactions: a chip for each emoji with how many reacted, and a
 * button that opens the emoji to pick from. Clicking a chip adds or removes
 * the user's own reaction, which is highlighted.
 */
function Reactions({
  message,
  onReact,
}: {
  message: MessageInfo;
  onReact: (emoji: ReactionEmoji) => void;
}) {
  const { user } = useLoginContext();
  const [picking, setPicking] = useState(false);
  const reactions = message.reactions ?? [];

  return (
    <div className="chatReactions">
      {reactions.map(({ emoji, users }) => {
        const mine = users.some(({ username }) => username === user.username);
        const names = users
          .map(({ username, display }) => (username === user.username ? "You" : display))
          .join(", ");
        return (
          <button
            key={emoji}
            type="button"
            className={`reactionChip${mine ? " mine" : ""}`}
            aria-pressed={mine}
            aria-label={`${emoji} ${users.length}: ${names}`}
            title={names}
            onClick={() => onReact(emoji)}
          >
            {emoji} {users.length}
          </button>
        );
      })}
      <button
        type="button"
        className="reactionAdd"
        aria-label="Add a reaction"
        aria-expanded={picking}
        onClick={() => setPicking(!picking)}
      >
        ☺+
      </button>
      {picking && (
        <div className="reactionPicker" role="group" aria-label="Pick a reaction">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`React with ${emoji}`}
              onClick={() => {
                onReact(emoji);
                setPicking(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MessageList({ messages, friendReadCount, onReact }: MessageListProps) {
  const { user } = useLoginContext();
  const chatWindowRef = useRef<HTMLDivElement | null>(null);
  const messageTime = useMessageTime();

  let lastMineIndex = -1;
  for (let i = messages.length - 1; i >= 0; i = i - 1) {
    const message = messages[i];
    if (!("meta" in message) && message.createdBy.username === user.username) {
      lastMineIndex = i;
      break;
    }
  }

  useEffect(() => {
    if (!chatWindowRef.current) return;
    chatWindowRef.current.scrollTop = chatWindowRef.current.scrollHeight;
  }, [messages.length]);

  return (
    <div className="chatWindow" ref={chatWindowRef}>
      <div className="chatScroller">
        {messages.map((message, index) => {
          if ("meta" in message) {
            return (
              <div key={message.messageId} className="chatMeta">
                {user.username === message.user.username ? "you" : message.user.display}{" "}
                {message.meta}
                {" chat "}
                {messageTime(message.dateTime)}
              </div>
            );
          }
          if (user.username === message.createdBy.username) {
            return (
              <div key={message.messageId} className="chatMe">
                <div className="chatSender">
                  {message.automated && <span className="chatAutomated">Automated · </span>}
                  {messageTime(message.createdAt)}
                </div>
                <MessageContent message={message} />
                {onReact && (
                  <Reactions
                    message={message}
                    onReact={(emoji) => onReact(message.messageId, emoji)}
                  />
                )}
                {friendReadCount !== undefined && index === lastMineIndex && (
                  <div className="chatStatus">{friendReadCount > index ? "Read" : "Sent"}</div>
                )}
              </div>
            );
          }
          return (
            <div key={message.messageId} className="chatOther">
              <div className="chatSender">
                {message.createdBy.display}
                {message.automated && <span className="chatAutomated"> · Automated</span>}{" "}
                {messageTime(message.createdAt)}
              </div>
              <MessageContent message={message} />
              {onReact && (
                <Reactions
                  message={message}
                  onReact={(emoji) => onReact(message.messageId, emoji)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
