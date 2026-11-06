import { useState } from "react";
import type { SafeUserInfo } from "@gamenite/shared";
import { getUsersByUsername } from "../services/userService.ts";

/**
 * Custom hook to manage a search box that looks up players by username.
 * @returns an object containing:
 * - query, setQuery: The text in the search box
 * - results: The players found by the last search
 * - err: An error message if the last search found no one
 * - search: Looks up the username in the search box
 * - clear: Empties the search box and the results
 */
export default function usePlayerSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SafeUserInfo[]>([]);
  const [err, setErr] = useState<string | null>(null);

  /**
   * Looks up the username in the search box.
   * @returns the players found, which is empty if there are none
   */
  const search = async (): Promise<SafeUserInfo[]> => {
    const username = query.trim();
    if (username === "") return [];
    try {
      const users = await getUsersByUsername([username]);
      setResults(users);
      setErr(null);
      return users;
    } catch {
      setResults([]);
      setErr(`No player found with username "${username}"`);
      return [];
    }
  };

  const clear = () => {
    setQuery("");
    setResults([]);
    setErr(null);
  };

  return { query, setQuery, results, err, search, clear };
}
