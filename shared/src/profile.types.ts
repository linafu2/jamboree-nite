import { z } from "zod";

export const MAX_BIO_LENGTH = 300;
export const MAX_SHOWCASED_ACHIEVEMENTS = 5;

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
