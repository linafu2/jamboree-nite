import { type AchievementDefinition } from "./achievement.types.ts";

/**
 * The achievement catalog: every achievement a player can unlock. Each one
 * unlocks automatically, once, as soon as its condition is met.
 *
 * Progress toward `wins`, `played` and `bestWinStreak` is worked out from the
 * player's activities. Progress toward `friends`, `tournamentWins` and
 * `themeChanges` is recorded by the feature it belongs to, by calling
 * `recordAchievementProgress` or `incrementAchievementProgress` on the
 * server.
 *
 * To add an achievement, add one entry to the end of this list:
 * - `id`: a new, unique, lowercase-with-dashes name. Never change or reuse
 *   the id of an existing achievement, since stored progress refers to it.
 * - `name`, `description`, `icon`: what the player sees. The icon is an
 *   emoji.
 * - `condition`: the `metric` to measure, an optional `game` to measure
 *   within one game only, and the `target` the metric has to reach.
 * - `reward`: optionally, a `title`, `badge`, and/or `decoration` that the player can
 *   show on their profile once the achievement is unlocked. Each profile decoration is the
 *   reward of exactly one achievement.
 *
 * `achievement.catalog.spec.ts` checks that every entry follows these rules.
 */
export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: "first-win",
    name: "First Win",
    description: "Win 1 match.",
    icon: "🏅",
    condition: { metric: "wins", target: 1 },
    reward: { decoration: "confetti" },
  },
  {
    id: "hot-streak",
    name: "Hot Streak",
    description: "Win 3 matches in a row.",
    icon: "🔥",
    condition: { metric: "bestWinStreak", target: 3 },
    reward: { badge: "flame", decoration: "sparkles" },
  },
  {
    id: "veteran",
    name: "Veteran",
    description: "Complete 25 matches.",
    icon: "🛡️",
    condition: { metric: "played", target: 25 },
    reward: { title: "Veteran", decoration: "snowfall" },
  },
  {
    id: "social-butterfly",
    name: "Social Butterfly",
    description: "Add 5 friends.",
    icon: "🦋",
    condition: { metric: "friends", target: 5 },
    reward: { badge: "butterfly", decoration: "hearts" },
  },
  {
    id: "winner",
    name: "Winner",
    description: "Win 1 tournament.",
    icon: "🏆",
    condition: { metric: "tournamentWins", target: 1 },
    reward: { title: "Winner", badge: "trophy", decoration: "bubbles" },
  },
  {
    id: "customizer",
    name: "Customizer",
    description: "Change your profile theme for the first time.",
    icon: "🎨",
    condition: { metric: "themeChanges", target: 1 },
    reward: { decoration: "petals" },
  },
];
