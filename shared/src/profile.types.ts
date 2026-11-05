import { z } from "zod";
import { type AchievementStatus } from "./achievement.types.ts";
import { type ActivityInfo } from "./activity.types.ts";
import { type StatisticsInfo } from "./statistics.types.ts";
import { type SafeUserInfo } from "./user.types.ts";

export const MAX_BIO_LENGTH = 300;
export const MAX_AVATAR_URL_LENGTH = 2048;
export const MAX_SHOWCASED_ACHIEVEMENTS = 5;

/** The profile themes a player can choose from. Having no theme is the default look. */
export const PROFILE_THEMES = ["ocean", "forest", "sunset", "midnight"] as const;
export type ProfileTheme = (typeof PROFILE_THEMES)[number];

/**
 * Which items a player has chosen to show on their profile. Each item has to
 * be one the player has unlocked.
 * - `title`: title shown next to the display name
 * - `badges`: badge ids to show
 * - `showcase`: ids of achievements to feature at the top of the profile, in
 *   display order
 * - `theme`/`banner`: ids of the chosen appearance options, or absent for
 *   the default
 * - `decorations`: ids of decorative elements to show
 */
export type ProfileCustomization = z.infer<typeof zProfileCustomization>;
export const zProfileCustomization = z.object({
  title: z.string().optional(),
  badges: z.array(z.string()).default([]),
  showcase: z.array(z.string()).max(MAX_SHOWCASED_ACHIEVEMENTS).default([]),
  theme: z.string().optional(),
  banner: z.string().optional(),
  decorations: z.array(z.string()).default([]),
});

/**
 * Represents the editable part of a player's profile. The display name is
 * not here: it belongs to `SafeUserInfo`, where it must be unique.
 * - `bio`: a short description of themself
 * - `avatar`: where to load the avatar image from, or absent for the default
 * - `customization`: what they show on their profile
 */
export interface ProfileDetails {
  bio: string;
  avatar?: string;
  customization: ProfileCustomization;
}

/**
 * Everything shown on a player's profile page.
 * - `user`: who the profile belongs to
 * - `details`: their bio, avatar, and customization
 * - `statistics`: their statistics summary
 * - `achievements`: the full catalog with their progress on each
 * - `recentActivity`: their most recently completed activities, newest first
 */
export interface ProfileInfo {
  user: SafeUserInfo;
  details: ProfileDetails;
  statistics: StatisticsInfo;
  achievements: AchievementStatus[];
  recentActivity: ActivityInfo[];
}

/*** TYPES USED IN THE PROFILE API ***/

/**
 * Represents allowed updates to a profile. Absent fields are left unchanged,
 * a `null` avatar removes the avatar, and a `null` theme goes back to the
 * default theme. The display name is changed with `UserUpdateRequest`.
 */
export type ProfileUpdateRequest = z.infer<typeof zProfileUpdateRequest>;
export const zProfileUpdateRequest = z.object({
  bio: z.string().max(MAX_BIO_LENGTH).optional(),
  avatar: z
    .url({ protocol: /^https?$/ })
    .max(MAX_AVATAR_URL_LENGTH)
    .nullable()
    .optional(),
  theme: z.enum(PROFILE_THEMES).nullable().optional(),
});
