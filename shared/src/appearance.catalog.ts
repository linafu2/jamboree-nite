import {
  PROFILE_BANNERS,
  PROFILE_DECORATIONS,
  PROFILE_THEMES,
  type ProfileBanner,
  type ProfileDecoration,
  type ProfileTheme,
} from "./profile.types.ts";

/**
 * One choice in the profile appearance picker, as shown to the player.
 * - `id`: what is saved on the profile
 * - `name`: the short name shown on the option
 * - `description`: one line saying what the option looks like
 */
export interface AppearanceOption<Id extends string> {
  id: Id;
  name: string;
  description: string;
}

const themeInfo: { [theme in ProfileTheme]: Omit<AppearanceOption<theme>, "id"> } = {
  neon: { name: "Neon", description: "Glowing pink and cyan on black, in a mono font" },
  kawaii: { name: "Kawaii", description: "Soft pink polka dots, round corners, and hearts" },
  sketchbook: {
    name: "Sketchbook",
    description: "Lined notebook paper, blue ink, and a highlighter",
  },
  arcade: { name: "Arcade", description: "Chunky pixel borders and bright yellow on navy" },
  cottagecore: {
    name: "Cottagecore",
    description: "Sage gingham, cream and terracotta, with a storybook serif",
  },
  academia: {
    name: "Dark Academia",
    description: "Candlelit brown wood, gold trim, and a classic serif in small caps",
  },
};

const bannerInfo: { [banner in ProfileBanner]: Omit<AppearanceOption<banner>, "id"> } = {
  stars: { name: "Star banner", description: "A night sky full of stars" },
  waves: { name: "Waves", description: "Rolling blue water" },
  pines: { name: "Pines", description: "A ridge of green pine trees" },
  dunes: { name: "Dunes", description: "Golden sand dunes" },
  synthwave: { name: "Synthwave", description: "A neon sunset over a glowing grid" },
  clouds: { name: "Clouds", description: "Fluffy white clouds in a pastel sky" },
};

const decorationInfo: {
  [decoration in ProfileDecoration]: Omit<AppearanceOption<decoration>, "id"> & { icon: string };
} = {
  confetti: { name: "Confetti", description: "Colorful paper falls over your profile", icon: "🎉" },
  sparkles: { name: "Sparkles", description: "Little stars twinkle on and off", icon: "✨" },
  snowfall: { name: "Snowfall", description: "Soft snowflakes drift down", icon: "❄️" },
  bubbles: { name: "Bubbles", description: "Bubbles float up from the bottom", icon: "🫧" },
  hearts: { name: "Hearts", description: "Little hearts float up and sway", icon: "💖" },
  petals: { name: "Petals", description: "Cherry blossom petals drift down", icon: "🌸" },
};

/** Every theme a player can choose, in the order they are listed */
export const PROFILE_THEME_OPTIONS: AppearanceOption<ProfileTheme>[] = PROFILE_THEMES.map((id) => ({
  id,
  ...themeInfo[id],
}));

/** Every banner a player can choose, in the order they are listed */
export const PROFILE_BANNER_OPTIONS: AppearanceOption<ProfileBanner>[] = PROFILE_BANNERS.map(
  (id) => ({ id, ...bannerInfo[id] }),
);

/** Every decoration a player can choose, in the order they are listed, with an icon for each */
export const PROFILE_DECORATION_OPTIONS: (AppearanceOption<ProfileDecoration> & {
  icon: string;
})[] = PROFILE_DECORATIONS.map((id) => ({ id, ...decorationInfo[id] }));
