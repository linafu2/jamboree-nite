import type { CeremonyPlayer, SafeUserInfo } from "@gamenite/shared";

// The ceremony's types are shared with the server, which makes the ceremony
export type {
  AwardCeremony,
  CeremonyBadge,
  CeremonyPlayer,
  CeremonyStanding,
  ProfileTournamentBadge,
} from "@gamenite/shared";

/**
 * Whether a ceremony player is a particular user.
 *
 * @param player - The player
 * @param user - The user, such as whoever is logged in
 */
export function isPlayer(player: CeremonyPlayer, user: SafeUserInfo): boolean {
  return player.user?.username === user.username;
}
