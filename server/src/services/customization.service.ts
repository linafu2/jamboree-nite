import type {
  AchievementStatus,
  EligibleCustomization,
  ProfileCustomization,
} from "@gamenite/shared";

/**
 * Works out which profile items a player may show, from the achievements
 * they have unlocked: the title, badge, and decoration each one rewards, and the
 * achievement itself for the showcase.
 *
 * @param achievements - the player's status on every achievement
 * @returns the items the player is allowed to show, without repeats
 */
export function eligibleCustomization(achievements: AchievementStatus[]): EligibleCustomization {
  const unlocked = achievements.filter(({ progress }) => progress.unlockedAt !== null);
  const unique = (items: string[]) => [...new Set(items)];
  return {
    titles: unique(unlocked.flatMap(({ definition }) => definition.reward?.title ?? [])),
    badges: unique(unlocked.flatMap(({ definition }) => definition.reward?.badge ?? [])),
    showcase: unlocked.map(({ definition }) => definition.id),
    decorations: unique(unlocked.flatMap(({ definition }) => definition.reward?.decoration ?? [])),
  };
}

/**
 * Removes anything from a player's chosen customization that they are not eligible for,
 * so a profile never shows a title, badge, decoration, or achievement that has not been
 * unlocked. Themes and banners are open to everyone, so they are kept.
 * The order of what is kept is not changed.
 *
 * @param customization - what the player choose
 * @param eligible - what the player's achievements allow
 * @returns the customization that can shown
 */
export function limitToEligible(
  customization: ProfileCustomization,
  eligible: EligibleCustomization,
): ProfileCustomization {
  const { title, ...rest } = customization;
  return {
    ...rest,
    ...(title !== undefined && eligible.titles.includes(title) ? { title } : {}),
    badges: customization.badges.filter((badge) => eligible.badges.includes(badge)),
    showcase: customization.showcase.filter((id) => eligible.showcase.includes(id)),
    decorations: customization.decorations.filter((id) => eligible.decorations.includes(id)),
  };
}
