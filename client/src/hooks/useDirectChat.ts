import { useEffect, useState } from "react";
import useAuth from "./useAuth";
import { getDirectChat } from "../services/friendService";
import useLoginContext from "./useLoginContext";
import type { ChatReadUpdatePayload } from "@gamenite/shared";

/**
 * Custom hook to find the direct chat with a friend, creating it if needed.
 * @param username - The friend's username
 * @returns An object containing:
 *   - chatId: The id of the chat, or null while loading or if it failed
 *   - err: The current error message, if any
 */
export default function useDirectChat(username: string) {
  const auth = useAuth();
  const { socket } = useLoginContext();
  const [chatId, setChatId] = useState<string | null>(null);
  const [friendReadCount, setFriendReadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadChat = async () => {
      setError(null);
      setChatId(null);
      try {
        const result = await getDirectChat(auth, username);
        setChatId(result.chatId);
        setFriendReadCount(result.friendReadCount);
      } catch (err) {
        setError(`${err}`);
      }
    };
    void loadChat();
  }, [auth, username]);

  useEffect(() => {
    if (!chatId) return;
    const handleReadUpdate = (payload: ChatReadUpdatePayload) => {
      if (chatId === payload.chatId && username === payload.username) {
        setFriendReadCount(payload.readCount);
      }
    };
    socket.on("chatReadUpdate", handleReadUpdate);
    return () => {
      socket.off("chatReadUpdate", handleReadUpdate);
    };
  }, [chatId, username, socket]);
  return { chatId, friendReadCount, error };
}
