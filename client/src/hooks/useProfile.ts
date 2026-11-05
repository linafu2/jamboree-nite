import type { ErrorMsg, ProfileInfo } from "@gamenite/shared";
import { useEffect, useState } from "react";
import { getProfile } from "../services/profileService.ts";

/**
 * Custom hook to get a user's profile and decide on an appropriate message
 * if it is not available.
 * @param username - the user whose profile to load
 * @returns A message to display to the user (Loading... or an error message), or the profile
 */
export default function useProfile(username: string): { message: string } | ProfileInfo {
  const [result, setResult] = useState<{
    username: string;
    profile: ProfileInfo | ErrorMsg;
  } | null>(null);

  useEffect(() => {
    let stale = false;
    getProfile(username)
      .then((profile) => {
        if (!stale) setResult({ username, profile });
      })
      .catch((err) => {
        if (!stale) setResult({ username, profile: { error: `${err}` } });
      });
    return () => {
      stale = true;
    };
  }, [username]);

  if (!result || result.username !== username) return { message: "Loading..." };
  if ("error" in result.profile) return { message: `Error: ${result.profile.error}` };
  return result.profile;
}
