import { z } from "zod";
import { ACHIEVEMENT_CATALOG } from "./achievement.catalog.ts";
import { type AchievementStatus, type EligibleCustomization } from "./achievement.types.ts";
import { type ActivityInfo } from "./activity.types.ts";
import { type StatisticsInfo } from "./statistics.types.ts";
import { type SafeUserInfo } from "./user.types.ts";
import { type LevelInfo } from "./xp.types.ts";

export const MAX_BIO_LENGTH = 300;
export const MAX_AVATAR_URL_LENGTH = 2048;
/** The most achievements a profile can feature in its showcase, so it stays a short list of highlights */
export const MAX_SHOWCASED_ACHIEVEMENTS = 3;

/**
 * The profile themes a player can choose from. Having no theme is the default look.
 * Each one is a whole aesthetic: it changes the profile's fonts, surfaces, borders, glow,
 * buttons, and charts, not only its colors.
 */
export const PROFILE_THEMES = [
  "neon",
  "kawaii",
  "sketchbook",
  "arcade",
  "cottagecore",
  "academia",
] as const;
export type ProfileTheme = (typeof PROFILE_THEMES)[number];

/** The banners a player can choose from. Having no banner is the default look. */
export const PROFILE_BANNERS = ["stars", "waves", "pines", "dunes", "synthwave", "clouds"] as const;
export type ProfileBanner = (typeof PROFILE_BANNERS)[number];

/** The decorative elements a player can show on their profile. Having none is the default look. */
export const PROFILE_DECORATIONS = [
  "confetti",
  "sparkles",
  "snowfall",
  "bubbles",
  "hearts",
  "petals",
] as const;
export type ProfileDecoration = (typeof PROFILE_DECORATIONS)[number];

/**
 * The most decorations a profile can show at once, so a profile never gets too busy. A
 * decoration also has to be unlocked: each one is the reward for an achievement.
 */
export const MAX_PROFILE_DECORATIONS = 2;

/** The most badges a profile can show next to the display name */
export const MAX_PROFILE_BADGES = 3;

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
 * - `statistics`: their statistics summary (its `xp` is their total XP)
 * - `level`: their level and progress toward the next one, from their total XP
 * - `achievements`: the full catalog with their progress on each
 * - `eligible`: the titles, badges, and showcase items their unlocked achievements
 * let them show. `details.customization` never contains anything that is not in here
 * - `recentActivity`: their most recently completed activities, newest first
 */
export interface ProfileInfo {
  user: SafeUserInfo;
  details: ProfileDetails;
  statistics: StatisticsInfo;
  level: LevelInfo;
  achievements: AchievementStatus[];
  eligible: EligibleCustomization;
  recentActivity: ActivityInfo[];
}

/*** TYPES USED IN THE PROFILE API ***/

/**
 * Characters that cannot be seen, or that change how the text around them is shown,
 * so a bio never keeps them: control characters, zero-width spaces, word joiners,
 * byte order marks, and the characters that force text to run right to left, or hide
 * the direction of other text. The zero-width joiner that glues emoji together is not here,
 * because removing it would break those emojis
 */
const hiddenCharacters = /[\p{Cc}\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu;

/**
 * Cleans up a bio before it is checked or saved: line endings become `\n`, tabs
 * become spaces, hidden characters are removed, more than one blank line in a
 * row becomes one, and whitespace at either end is dropped. A bio of only
 * whitespace therefore becomes the empty bio.
 *
 * @param bio - What the player typed
 * @returns the bio to keep
 */
export function normalizeBio(bio: string): string {
  return bio
    .replace(/\r\n?/g, "\n")
    .replace(hiddenCharacters, (character) =>
      character === "\n" ? "\n" : character === "\t" ? " " : "",
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Counts a bio the way a person would: an emoji is one character, not the two
 * that `bio.length` counts.
 *
 * @param bio - Any text
 * @returns how many characters (code points) the text has
 */
export function bioLength(bio: string): number {
  return Array.from(bio).length;
}

/**
 * A bio as it will be saved: cleaned up with `normalizeBio`, and at most
 * `MAX_BIO_LENGTH` characters as counted by `bioLength`. The empty bio is allowed.
 */
export const zBio = z
  .string()
  .transform(normalizeBio)
  .refine((bio) => bioLength(bio) <= MAX_BIO_LENGTH, {
    message: `Bios can be at most ${MAX_BIO_LENGTH} characters`,
  });

/**
 * A link to an avatar image: a web link (`http` or `https`) with no spaces
 * around it, no username or password in it, and at most `MAX_AVATAR_URL_LENGTH`
 * characters. Any host is allowed, including `localhost`.
 */
export const zAvatarUrl = z
  .string()
  .trim()
  .pipe(
    z
      .url({
        protocol: /^https?$/,
        error: "The avatar must be a link starting with http:// or https://",
      })
      .max(MAX_AVATAR_URL_LENGTH, { error: "The avatar link is too long" }),
  )
  .refine((link) => !/^https?:\/\/[^/?#]*@/i.test(link), {
    message: "The avatar link can't contain a username or password",
  });

/**
 * The decorations to show, as they will be saved: each one is a known decoration, a
 * repeated one is dropped, and there are at most `MAX_PROFILE_DECORATIONS`. The empty
 * list removes every decoration.
 */
export const zDecorations = z
  .array(z.enum(PROFILE_DECORATIONS, { error: "Unknown decoration" }))
  .transform((decorations) => [...new Set(decorations)])
  .refine((decorations) => decorations.length <= MAX_PROFILE_DECORATIONS, {
    message: `Choose at most ${MAX_PROFILE_DECORATIONS} decorations`,
  });

/**
 * The achievements to feature in the showcase, as they will be saved: each is an achievement
 * that exists, a repeated one is dropped, and there are at most `MAX_SHOWCASED_ACHIEVEMENTS`.
 * The order is the order they are shown in. The empty list removes the showcase. Whether the
 * player has unlocked them is checked by the server, since it depends on their progress.
 */
export const zShowcase = z
  .array(z.string())
  .transform((ids) => [...new Set(ids)])
  .refine(
    (ids) => ids.every((id) => ACHIEVEMENT_CATALOG.some((achievement) => achievement.id === id)),
    {
      message: "Unknown achievement",
    },
  )
  .refine((ids) => ids.length <= MAX_SHOWCASED_ACHIEVEMENTS, {
    message: `Choose at most ${MAX_SHOWCASED_ACHIEVEMENTS} achievements to showcase`,
  });

/**
 * A title to show next to the display name, as it will be saved: one that some achievement
 * rewards. Whether the player has unlocked it is checked by the server.
 */
export const zTitle = z
  .string()
  .refine((title) => ACHIEVEMENT_CATALOG.some(({ reward }) => reward?.title === title), {
    message: "Unknown title",
  });

/**
 * The badges to show next to the display name, as they will be saved: each is a badge some
 * achievement rewards, a repeated one is dropped, and there are at most `MAX_PROFILE_BADGES`.
 * The empty list removes every badge. Whether the player has unlocked them is checked by the
 * server.
 */
export const zBadges = z
  .array(z.string())
  .transform((badges) => [...new Set(badges)])
  .refine(
    (badges) =>
      badges.every((badge) => ACHIEVEMENT_CATALOG.some(({ reward }) => reward?.badge === badge)),
    { message: "Unknown badge" },
  )
  .refine((badges) => badges.length <= MAX_PROFILE_BADGES, {
    message: `Choose at most ${MAX_PROFILE_BADGES} badges`,
  });

/**
 * Represents allowed updates to a profile. Absent fields are left unchanged,
 * a `null` avatar removes the avatar, a `null` theme goes back to the default
 * theme, a `null` banner removes the banner, and a `null` title removes the title.
 * `decorations` replaces the whole list of decorations, `badges` replaces the whole list
 * of badges, and `showcase` replaces the whole showcase, in the order given. Fields that
 * are not listed are rejected, so a misspelled field is an error instead of being ignored.
 * The display name is changed with `UserUpdateRequest`.
 */
export type ProfileUpdateRequest = z.infer<typeof zProfileUpdateRequest>;
export const zProfileUpdateRequest = z.strictObject({
  bio: zBio.optional(),
  avatar: zAvatarUrl.nullable().optional(),
  theme: z.enum(PROFILE_THEMES, { error: "Unknown theme" }).nullable().optional(),
  banner: z.enum(PROFILE_BANNERS, { error: "Unknown banner" }).nullable().optional(),
  decorations: zDecorations.optional(),
  showcase: zShowcase.optional(),
  title: zTitle.nullable().optional(),
  badges: zBadges.optional(),
});

/**
 * Picks the message to show for a rejected profile update: the message of the
 * first rule it broke, such as "Bios can be at most 300 characters". Problems
 * with the shape of the request itself (missing credentials, a number where
 * text belongs) get a general message.
 *
 * @param error - The failure from parsing `zProfileUpdateRequest`, alone or
 *   inside `withAuth`
 * @returns a message that can be shown to the player
 */
export function describeProfileUpdateError(error: z.ZodError): string {
  const issue = error.issues.find(
    ({ code, path }) => code !== "invalid_type" && path[0] !== "auth",
  );
  return issue?.message ?? "Poorly-formed request";
}
