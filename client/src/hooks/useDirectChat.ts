import { useEffect, useState } from "react";
import useAuth from "./useAuth";
import { getDirectChat } from "../services/friendService";

/**
 * Custom hook to find the direct chat with a friend, creating it if needed.
 * @param username - The friend's username
 * @returns An object containing:
 *   - chatId: The id of the chat, or null while loading or if it failed
 *   - err: The current error message, if any
 */
export default function useDirectChat(username: string) {
  const auth = useAuth();
  const [chatId, setChatId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadChat = async () => {
      setError(null);
      setChatId(null);
      try {
        const id = await getDirectChat(auth, username);
        setChatId(id);
      } catch (err) {
        setError(`${err}`);
      }
    };
    void loadChat();
  }, [auth, username]);

  return { chatId, error };
}
