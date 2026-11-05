import {
  withAuth,
  zProfileUpdateRequest,
  type ProfileDetails,
  type ProfileInfo,
} from "@gamenite/shared";
import { checkAuth } from "../services/auth.service.ts";
import { getProfileInfo, updateProfile } from "../services/profile.service.ts";
import { type RestAPI } from "../types.ts";

/**
 * Retrieves everything shown on a user's profile page.
 * @param req The request containing the username as a route parameter.
 * @param res The response, either returning the profile (200) or an error.
 */
export const getByUsername: RestAPI<ProfileInfo, { username: string }> = async (req, res) => {
  const profile = await getProfileInfo(req.params.username);
  if (!profile) {
    res.status(404).send({ error: "User not found" });
    return;
  }
  res.send(profile);
};

/**
 * Updates a user's bio and avatar.
 * @param req A request containing the user's credentials and the updates
 * @param res The response, either returning the updated details or an error
 */
export const postByUsername: RestAPI<ProfileDetails, { username: string }> = async (req, res) => {
  const body = withAuth(zProfileUpdateRequest).safeParse(req.body);
  if (!body.success) {
    res.status(400).send({ error: "Poorly-formed request" });
    return;
  }

  const user = await checkAuth(body.data.auth);
  if (!user || user.username !== req.params.username) {
    res.status(403).send({ error: "Invalid credentials" });
    return;
  }

  res.send(await updateProfile(req.params.username, body.data.payload));
};
