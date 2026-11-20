import type { GameKey } from "@gamenite/shared";

export const gameNames: { [key in GameKey]: string } = {
  nim: "Nim",
  guess: "Number Guesser",
  jamboree: "Jamboree Board Game",
  jamboreeDummy: "Jamboree Dummy (dev)",
};

/** Games for development only, which production builds leave out of game menus */
const DEV_ONLY_GAMES: GameKey[] = ["jamboreeDummy"];

/**
 * The games to offer in menus (creating a game, filtering statistics and history):
 * every game in development, and every game except the development-only ones in
 * production.
 */
export const LISTED_GAMES: GameKey[] = (Object.keys(gameNames) as GameKey[]).filter(
  (game) => import.meta.env.DEV || !DEV_ONLY_GAMES.includes(game),
);

/** Games that are set up with the Jamboree lobby: four seats, game rounds, and bots */
export const BOARD_GAME_LOBBY_GAMES: GameKey[] = ["jamboree", "jamboreeDummy"];

/** Time zones a tournament host can choose from, as IANA time zone names. */
export const TIME_ZONES: { value: string; label: string }[] = [
  { value: "America/New_York", label: "Eastern (ET)" },
  { value: "America/Chicago", label: "Central (CT)" },
  { value: "America/Denver", label: "Mountain (MT)" },
  { value: "America/Phoenix", label: "Arizona (MST)" },
  { value: "America/Los_Angeles", label: "Pacific (PT)" },
  { value: "America/Anchorage", label: "Alaska (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii (HST)" },
  { value: "UTC", label: "Coordinated Universal Time (UTC)" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "Europe/Paris", label: "Central Europe (CET)" },
  { value: "Asia/Kolkata", label: "India (IST)" },
  { value: "Asia/Shanghai", label: "China (CST)" },
  { value: "Asia/Tokyo", label: "Japan (JST)" },
  { value: "Australia/Sydney", label: "Sydney (AET)" },
];
