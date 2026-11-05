import type {
  ErrorMsg,
  ProfileDetails,
  ProfileInfo,
  ProfileUpdateRequest,
  UserAuth,
} from "@gamenite/shared";
import { api } from "./api.ts";

const PROFILE_API_URL = `/api/profile`;

/**
 * Sends a GET request for everything shown on a user's profile page
 *
 * @param username - The username
 * @returns The profile, or an error message.
 */
export const getProfile = async (username: string): Promise<ProfileInfo> => {
  // Accept 404s so that "User not found" reaches the page as a message
  const res = await api.get<ProfileInfo | ErrorMsg>(`${PROFILE_API_URL}/${username}`, {
    validateStatus: (status) => status < 500,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};

/**
 * Sends a POST request to update the logged-in user's bio and avatar
 */
export const updateProfile = async (
  auth: UserAuth,
  updates: ProfileUpdateRequest,
): Promise<ProfileDetails> => {
  const res = await api.post<ProfileDetails | ErrorMsg>(`${PROFILE_API_URL}/${auth.username}`, {
    auth,
    payload: updates,
  });
  if ("error" in res.data) throw new Error(res.data.error);
  return res.data;
};
