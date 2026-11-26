/*
 * DUMMY DATA for the award ceremony, until the server can say which
 * tournaments have finished and what was awarded. Everything here is made
 * up; nothing is read from or written to the server.
 *
 * To connect the real API, change only `hooks/useAwardCeremony.ts`, then
 * delete this file.
 */
import { ACHIEVEMENT_CATALOG, type SafeUserInfo } from "@gamenite/shared";
import type {
  AwardCeremony,
  CeremonyBadge,
  CeremonyPlayer,
  CeremonyStanding,
  ProfileTournamentBadge,
} from "../types/awardCeremony.ts";

/**
 * Whether every tournament counts as finished, so the ceremony buttons show.
 * Only during development: production builds never show them.
 */
export const MOCK_TOURNAMENTS_FINISHED = import.meta.env.DEV;

/** The mock ceremony's own tournament, for the dev preview link and profile badges */
export const MOCK_CEREMONY_TOURNAMENT_ID = "mock-ceremony";

const MOCK_TOURNAMENT_NAME = "Autumn Jamboree Cup";
const mockDate = new Date("2026-11-14T19:00:00");

/**
 * Seeded development users who fill the other places (their profile links
 * work against the development database), with made-up display names
 */
const OTHER_PLAYERS: { username: string; display: string }[] = [
  { username: "user0", display: "Avery" },
  { username: "user1", display: "Blake" },
  { username: "user2", display: "Casey" },
  { username: "user3", display: "Devon" },
  { username: "user4", display: "Emery" },
  { username: "user5", display: "Finley" },
  { username: "user6", display: "Gray" },
];

/** Final scores, best first; `you` marks the current user's place, `bot` the AI bot's */
const RESULTS: { stars: number; coins: number; minigamesWon: number; you?: true; bot?: true }[] = [
  { stars: 14, coins: 210, minigamesWon: 9 },
  { stars: 12, coins: 180, minigamesWon: 7, you: true },
  { stars: 11, coins: 175, minigamesWon: 6 },
  { stars: 9, coins: 150, minigamesWon: 5 }, // tied for 4th...
  { stars: 9, coins: 150, minigamesWon: 4, bot: true }, // ...with the bot
  { stars: 7, coins: 120, minigamesWon: 3 },
  { stars: 6, coins: 98, minigamesWon: 2 },
  { stars: 4, coins: 77, minigamesWon: 1 },
];

/** An achievement from the catalog, as a badge for a player */
function achievementBadge(achievementId: string, recipient: CeremonyPlayer): CeremonyBadge {
  const definition = ACHIEVEMENT_CATALOG.find(({ id }) => id === achievementId);
  if (!definition) throw new Error(`No achievement ${achievementId}`);
  return {
    badgeId: `achievement:${achievementId}:${recipient.name}`,
    kind: "achievement",
    achievementId,
    name: definition.name,
    description: definition.description,
    icon: definition.icon,
    recipient,
  };
}

/** A placement badge for a player */
function placementBadge(
  badgeId: string,
  icon: string,
  name: string,
  description: string,
  recipient: CeremonyPlayer,
): CeremonyBadge {
  return { badgeId: `placement:${badgeId}`, kind: "placement", name, description, icon, recipient };
}

/**
 * The mock ceremony: 8 players, one of them an AI bot tied for 4th, with the
 * current user finishing second and earning two badges.
 *
 * @param tournamentId - The tournament the ceremony is for
 * @param currentUser - Whoever is logged in, who takes second place
 * @returns the ceremony
 */
export function awardCeremonyMock(tournamentId: string, currentUser: SafeUserInfo): AwardCeremony {
  const others = OTHER_PLAYERS.filter(({ username }) => username !== currentUser.username);
  let nextOther = 0;
  const standings: CeremonyStanding[] = RESULTS.map((result) => {
    const user: SafeUserInfo | null = result.you
      ? currentUser
      : result.bot
        ? null
        : { ...others[nextOther++], createdAt: new Date("2026-09-01") };
    return {
      user,
      name: user ? user.display : "Bot 1",
      stars: result.stars,
      coins: result.coins,
      minigamesWon: result.minigamesWon,
      gamesPlayed: 5,
      rank:
        1 +
        RESULTS.filter(
          (other) =>
            other.stars > result.stars ||
            (other.stars === result.stars && other.coins > result.coins),
        ).length,
    };
  });

  const [first, second, third, fourth, , , seventh] = standings;
  const badges: CeremonyBadge[] = [
    placementBadge("champion", "🥇", "Champion", "Won the tournament.", first),
    placementBadge("runner-up", "🥈", "Runner-up", "Finished second.", second),
    placementBadge("finalist-3", "🥉", "Finalist", "Played in the final.", third),
    placementBadge("finalist-4", "🥉", "Finalist", "Played in the final.", fourth),
    achievementBadge("winner", first),
    achievementBadge("hot-streak", second),
    achievementBadge("first-win", seventh),
  ];

  return {
    tournamentId,
    tournamentName: MOCK_TOURNAMENT_NAME,
    date: mockDate,
    winner: { user: first.user, name: first.name },
    standings,
    badges,
  };
}

/**
 * Development-only scenarios, picked with `?mock=` on the ceremony's URL, to
 * see (and test) the states a real API can be in.
 * - `loading`: never finishes loading
 * - `empty`: a tournament with no results
 * - `error`: fails to load
 */
export type MockScenario = "loading" | "empty" | "error";

/**
 * Loads the mock ceremony, the way the real API will load a ceremony.
 *
 * @param tournamentId - The tournament
 * @param currentUser - Whoever is logged in
 * @param scenario - A development scenario, if one was picked
 * @returns the ceremony
 */
export function loadAwardCeremonyMock(
  tournamentId: string,
  currentUser: SafeUserInfo,
  scenario: MockScenario | null,
): Promise<AwardCeremony> {
  if (scenario === "loading") return new Promise(() => {});
  if (scenario === "error") return Promise.reject(new Error("Couldn't load the award ceremony"));
  if (scenario === "empty") {
    return Promise.resolve({
      tournamentId,
      tournamentName: MOCK_TOURNAMENT_NAME,
      date: mockDate,
      winner: null,
      standings: [],
      badges: [],
    });
  }
  return Promise.resolve(awardCeremonyMock(tournamentId, currentUser));
}

/**
 * The current user's tournament badges from the mock ceremony, for their profile.
 *
 * @param currentUser - Whoever is logged in
 * @returns their badges, each with the tournament it came from
 */
export function profileTournamentBadgesMock(currentUser: SafeUserInfo): ProfileTournamentBadge[] {
  const ceremony = awardCeremonyMock(MOCK_CEREMONY_TOURNAMENT_ID, currentUser);
  return ceremony.badges
    .filter(({ recipient }) => recipient.user?.username === currentUser.username)
    .map((badge) => ({
      ...badge,
      tournamentId: ceremony.tournamentId,
      tournamentName: ceremony.tournamentName,
      date: ceremony.date,
    }));
}
