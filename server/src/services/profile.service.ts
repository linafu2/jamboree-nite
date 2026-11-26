import { z } from "zod";
import {
  PROFILE_THEMES,
  levelFromXp,
  zAvatarUrl,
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
import { eligibleCustomization, limitToEligible } from "./customization.service.ts";
import { byCompletionTime, computeStatistics } from "./statistics.service.ts";
import { populateSafeUserInfo } from "./user.service.ts";
import { getTotalXp } from "./xp.service.ts";

/** How many activities are shown in the profile's recent activity section */
const RECENT_ACTIVITY_COUNT = 5;

/**
 * How a stored profile is read back. Anything missing or of the wrong type,
 * such as a profile saved by an older version of the app, is replaced by its
 * default instead of reaching the profile page, so one damaged field never
 * breaks the whole profile.
 */
const zStoredProfile = z.object({
  bio: z.string().catch(""),
  avatar: zAvatarUrl.optional().catch(undefined),
  customization: zProfileCustomization.catch(() => zProfileCustomization.parse({})),
});

/**
 * Retrieves a user's bio, avatar, and customization. A user who has never
 * edited their profile has an empty bio, no avatar, and default customization.
 * Damaged parts of a stored profile read as their defaults, and so does a theme that is no
 * longer offered (this version of the app has fewer themes than an older one did).
 *
 * @param userId - Valid user id
 * @returns the profile details
 */
export async function getProfileDetails(userId: string): Promise<ProfileDetails> {
  const record = await ProfileRepo.find(userId);
  if (!record) return { bio: "", customization: zProfileCustomization.parse({}) };
  const { bio, avatar, customization } = zStoredProfile.parse(record);
  if (customization.theme !== undefined && !PROFILE_THEMES.some((t) => t === customization.theme)) {
    delete customization.theme;
  }
  return { bio, ...(avatar === undefined ? {} : { avatar }), customization };
}

/** The latest profile change of each user that is being saved or waiting to be */
const pendingSaves = new Map<string, Promise<unknown>>();

/**
 * Runs a change to one user's stored profile only after every earlier change
 * to it has finished. A change reads the profile, then writes it back, so two
 * at once would both start from the same old profile and the later write
 * would erase the earlier one. Changes to different users do not wait for
 * each other. This protects a single server process, which is how the app runs.
 *
 * @param userId - Valid user id
 * @param change - The read-and-write to run
 * @returns whatever `change` returns, or its error
 */
function inTurn<T>(userId: string, change: () => Promise<T>): Promise<T> {
  const result = (pendingSaves.get(userId) ?? Promise.resolve()).then(change);
  const finished = result.then(
    () => undefined,
    () => undefined,
  );
  pendingSaves.set(userId, finished);
  void finished.then(() => {
    if (pendingSaves.get(userId) === finished) pendingSaves.delete(userId);
  });
  return result;
}

/**
 * Collects everything shown on a user's profile page. The statistics, achievements, and eligible
 * customization all come from the same activities, so a finished game changes all three together.
 * Their total XP comes from the XP they were awarded, and their level from that XP.
 * The customization only contains items the player's unlocked achievements allow.
 *
 * @param username -  A username, which may or may not exist
 * @returns the profile, or null if there is no such user
 */
export async function getProfileInfo(username: string): Promise<ProfileInfo | null> {
  const user = await getUserByUsername(username);
  if (!user) return null;

  const activities = await getActivities(user.userId);
  const achievements = evaluateAchievements(activities, await getRecordedProgress(user.userId));
  const eligible = eligibleCustomization(achievements);
  const details = await getProfileDetails(user.userId);
  const xp = await getTotalXp(user.userId);

  return {
    user: await populateSafeUserInfo(user.userId),
    details: { ...details, customization: limitToEligible(details.customization, eligible) },
    statistics: { ...computeStatistics(activities), xp },
    level: levelFromXp(xp),
    achievements,
    eligible,
    recentActivity: [...activities]
      .sort(byCompletionTime)
      .reverse()
      .slice(0, RECENT_ACTIVITY_COUNT),
  };
}

/**
 * Finds the first decoration in a list that a player has not unlocked yet.
 *
 * @param username - A valid username
 * @param decorations - The decorations the player wants to show
 * @returns the id of the first decoration whose achievement is still locked, or null if every
 * one is unlocked (or the list is empty)
 * @throws if the username does not exist
 */
export async function findLockedDecoration(
  username: string,
  decorations: string[],
): Promise<string | null> {
  const { decorations: unlocked } = await eligibleFor(username);
  return decorations.find((decoration) => !unlocked.includes(decoration)) ?? null;
}

/**
 * Finds the first achievement in a list that a player has not unlocked yet, so it can't be
 * featured in their showcase.
 *
 * @param username - A valid username
 * @param achievementIds - The achievements the player wants to show
 * @returns the id of the first achievement that is still locked, or null if every one is
 * unlocked (or the list is empty)
 * @throws if the username does not exist
 */
export async function findLockedShowcase(
  username: string,
  achievementIds: string[],
): Promise<string | null> {
  const { showcase: unlocked } = await eligibleFor(username);
  return achievementIds.find((id) => !unlocked.includes(id)) ?? null;
}

/**
 * Checks whether a player has unlocked a title, so it can be shown next to their name.
 * @param username - A valid username
 * @param title - The title they want to show
 * @returns the title if it is still locked, or null if they have unlocked it
 */
export async function findLockedTitle(username: string, title: string): Promise<string | null> {
  const { titles: unlocked } = await eligibleFor(username);
  return unlocked.includes(title) ? null : title;
}

/**
 * Finds the first badge in a list that a player has not unlocked yet.
 * @param username - A valid username
 * @param badges - The badges they want to show
 * @returns the first locked badge, or null if they have unlocked all of them
 */
export async function findLockedBadge(username: string, badges: string[]): Promise<string | null> {
  const { badges: unlocked } = await eligibleFor(username);
  return badges.find((badge) => !unlocked.includes(badge)) ?? null;
}

/** What a player's unlocked achievements let them show on their profile */
async function eligibleFor(username: string) {
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`No user ${username}`);
  const achievements = evaluateAchievements(
    await getActivities(user.userId),
    await getRecordedProgress(user.userId),
  );
  return eligibleCustomization(achievements);
}

/**
 * Updates a user's bio, avatar, appearance (theme, banner, and decorations), title, badges,
 * and achievement showcase. Changing the theme counts toward the Customizer achievement,
 * which unlocks the first time it happens. Nothing else does.
 *
 * @param username - A valid username
 * @param updates - The fields to change; absent fields are kept, a null avatar
 * removes the avatar, a null theme goes back to the default theme, a null banner removes
 * the banner, a null title removes the title, and the decorations, badges, and showcase
 * each replace the whole list, in the order given
 * @returns the updated profile details
 * @throws if the username does not exist
 */
export async function updateProfile(
  username: string,
  { bio, avatar, theme, banner, decorations, showcase, title, badges }: ProfileUpdateRequest,
): Promise<ProfileDetails> {
  const user = await getUserByUsername(username);
  if (!user) throw new Error(`No user ${username}`);

  return inTurn(user.userId, async () => {
    const details = await getProfileDetails(user.userId);
    const newAvatar = avatar === undefined ? details.avatar : (avatar ?? undefined);
    const newTheme = theme === undefined ? details.customization.theme : (theme ?? undefined);
    const newBanner = banner === undefined ? details.customization.banner : (banner ?? undefined);
    const customization = { ...details.customization };
    if (newTheme === undefined) delete customization.theme;
    else customization.theme = newTheme;
    if (newBanner === undefined) delete customization.banner;
    else customization.banner = newBanner;
    if (decorations !== undefined) customization.decorations = decorations;
    if (showcase !== undefined) customization.showcase = showcase;
    if (title === null) delete customization.title;
    else if (title !== undefined) customization.title = title;
    if (badges !== undefined) customization.badges = badges;

    await ProfileRepo.set(user.userId, {
      bio: bio ?? details.bio,
      ...(newAvatar === undefined ? {} : { avatar: newAvatar }),
      customization,
    });
    if (newTheme !== details.customization.theme) {
      await incrementAchievementProgress(user.userId, "customizer");
    }
    return getProfileDetails(user.userId);
  });
}
