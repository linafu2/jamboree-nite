import {
  zProfileCustomization,
  type ProfileDetails,
  type ProfileInfo,
  type ProfileUpdateRequest,
} from "@gamenite/shared";
import { ProfileRepo } from "../repository.ts";
import { getActivities } from "./activity.service.ts";
import {
  evaluateAchievements,
  getRecordedProgress,
  incrementAchievementProgress,
} from "./achievement.service.ts";
import { getUserByUsername } from "./auth.service.ts";
import { byCompletionTime, computeStatistics } from "./statistics.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";

/** How many activities are shown in the profile's recent activity section */
const RECENT_ACTIVITY_COUNT = 5;

/**
 * Retrieves a user's bio, avatar, and customization. A user who has never
 * edited their profile has an empty bio, no avatar, and default customization.
 *
 * @param userId - Valid user id
 * @returns the profile details
 */
export async function getProfileDetails(userId: string): Promise<ProfileDetails> {
  const record = await ProfileRepo.find(userId);
  if (!record) return { bio: "", customization: zProfileCustomization.parse({}) };
  return { bio: record.bio, avatar: record.avatar, customization: record.customization };
}

/**
 * Collects everything shown on a user's profile page.
 *
 * @param username - A username, which may or may not exist
 * @returns the profile, or null if there is no such user
 */
export async function getProfileInfo(username: string): Promise<ProfileInfo | null> {
  const user = await getUserByUsername(username);
  if (!user) return null;

  const activities = await getActivities(user.userId);
  return {
    user: await populateSafeUserInfo(user.userId),
    details: await getProfileDetails(user.userId),
    statistics: computeStatistics(activities),
    achievements: evaluateAchievements(activities, await getRecordedProgress(user.userId)),
    recentActivity: [...activities]
      .sort(byCompletionTime)
      .reverse()
      .slice(0, RECENT_ACTIVITY_COUNT),
  };
}

/**
 * Updates a user's bio, avatar, and theme. Changing the theme counts toward
 * the Customizer achievement, which unlocks the first time it happens.
 *
 * @param username - A valid username
 * @param updates - The fields to change; absent fields are kept, a null avatar
 * removes the avatar, and a null theme goes back to the default theme
 * @returns the updated profile details
 * @throws if the username does not exist
 */
export async function updateProfile(
  username: string,
  { bio, avatar, theme }: ProfileUpdateRequest,
): Promise<ProfileDetails> {
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`No user ${username}`);

  const details = await getProfileDetails(user.userId);
  const newAvatar = avatar === undefined ? details.avatar : (avatar ?? undefined);
  const newTheme = theme === undefined ? details.customization.theme : (theme ?? undefined);
  const customization = { ...details.customization };
  if (newTheme === undefined) delete customization.theme;
  else customization.theme = newTheme;

  await ProfileRepo.set(user.userId, {
    bio: bio ?? details.bio,
    ...(newAvatar === undefined ? {} : { avatar: newAvatar }),
    customization,
  });
  if (newTheme !== details.customization.theme) {
    await incrementAchievementProgress(user.userId, "customizer");
  }
  return getProfileDetails(user.userId);
}
