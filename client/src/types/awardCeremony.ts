import type { SafeUserInfo, TournamentStanding } from "@gamenite/shared";

/**
 * A player at an award ceremony: a person, or an AI bot.
 * - `user`: the person, or null for an AI bot
 * - `name`: the person's display name, or "Bot N" for a bot
 */
export type CeremonyPlayer = Pick<TournamentStanding, "user" | "name">;

/**
 * One player's final standing, as the leaderboard gives it (see
 * `TournamentStanding`): totals across the tournament and a 1-based rank,
 * shared by tied players (1, 2, 3, 4, 4, 6).
 */
export type CeremonyStanding = TournamentStanding;

/**
 * A badge awarded at the end of a tournament.
 * - `badgeId`: identifies the badge within the ceremony
 * - `kind`: `placement` for where the player finished (champion, runner-up,
 *   finalist), or `achievement` for an achievement they unlocked during the
 *   tournament
 * - `achievementId`: for an achievement, its id in the achievement catalog
 * - `name`, `description`, `icon`: what to show (the icon is an emoji, like
 *   the achievement catalog's)
 * - `recipient`: who earned it
 */
export interface CeremonyBadge {
  badgeId: string;
  kind: "placement" | "achievement";
  achievementId?: string;
  name: string;
  description: string;
  icon: string;
  recipient: CeremonyPlayer;
}

/**
 * Everything an award ceremony shows for a finished tournament.
 * - `tournamentId`, `tournamentName`: the tournament
 * - `date`: when it was played
 * - `winner`: who won, or null if nobody did (for instance, no games were played)
 * - `standings`: every player, best first
 * - `badges`: every badge awarded, placements first
 */
export interface AwardCeremony {
  tournamentId: string;
  tournamentName: string;
  date: Date;
  winner: CeremonyPlayer | null;
  standings: CeremonyStanding[];
  badges: CeremonyBadge[];
}

/**
 * A tournament badge on its recipient's profile: the badge, and the
 * tournament it came from.
 */
export interface ProfileTournamentBadge extends CeremonyBadge {
  tournamentId: string;
  tournamentName: string;
  date: Date;
}

/**
 * Whether a ceremony player is a particular user.
 *
 * @param player - The player
 * @param user - The user, such as whoever is logged in
 */
export function isPlayer(player: CeremonyPlayer, user: SafeUserInfo): boolean {
  return player.user?.username === user.username;
}
