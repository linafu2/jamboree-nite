/*
 * Award ceremonies: what a finished tournament awards, from its schedule.
 *
 * - The standings are the tournament's official standings (see
 *   `officialStandings`), and the winner is the schedule's winner.
 * - Placement badges: the winner is Champion and second place Runner-up. In a
 *   format that ends with a bracket, everyone else who played in the final is
 *   a Finalist; in a round robin, third place gets Third place.
 * - Achievement badges: every achievement a contestant unlocked while the
 *   tournament was being played (from its start to its finish).
 *
 * Badges go to contestants, including AI bots, but only people's badges are
 * shown on profiles.
 */
import {
  ACHIEVEMENT_CATALOG,
  type AwardCeremony,
  type CeremonyBadge,
  type CeremonyPlayer,
  type ProfileTournamentBadge,
} from "@gamenite/shared";
import { type TournamentRecord, type TournamentScheduleRecord } from "../models.ts";
import { AchievementProgressRepo, TournamentRepo } from "../repository.ts";
import { progressKey } from "./achievement.service.ts";
import { scheduleStandings } from "./tournamentFormat.ts";
import { officialStandings } from "./tournamentGames.service.ts";

/** A tournament whose schedule has finished */
type FinishedTournament = TournamentRecord & {
  schedule: TournamentScheduleRecord & { completedAt: string };
};

/** Whether a tournament has finished: its schedule has started and ended */
export function isFinished(tournament: TournamentRecord): tournament is FinishedTournament {
  return tournament.schedule?.completedAt !== undefined;
}

/** A placement badge for a contestant */
function placementBadge(
  badgeId: string,
  icon: string,
  name: string,
  description: string,
  recipient: CeremonyPlayer,
): CeremonyBadge {
  return {
    badgeId: `placement:${badgeId}:${recipient.user?.username ?? recipient.name}`,
    kind: "placement",
    name,
    description,
    icon,
    recipient,
  };
}

/**
 * Every achievement a contestant unlocked while the tournament was played
 *
 * @param schedule - The finished schedule
 * @param recipients - Each person's user id, and who they are at the ceremony
 * @returns their achievement badges, in catalog order for each player
 */
async function achievementBadges(
  schedule: FinishedTournament["schedule"],
  recipients: Map<string, CeremonyPlayer>,
): Promise<CeremonyBadge[]> {
  const from = new Date(schedule.startedAt).getTime();
  const to = new Date(schedule.completedAt).getTime();
  // Only these players' records are needed, so look them up by key, all at once
  const wanted = [...recipients.keys()].flatMap((userId) =>
    ACHIEVEMENT_CATALOG.map((achievement) => ({ userId, achievement })),
  );
  const records = await Promise.all(
    wanted.map(({ userId, achievement }) =>
      AchievementProgressRepo.find(progressKey(achievement.id, userId)),
    ),
  );
  const badges: CeremonyBadge[] = [];
  wanted.forEach(({ userId, achievement }, index) => {
    const unlocked = records[index]?.unlockedAt;
    const at = unlocked ? new Date(unlocked).getTime() : NaN;
    if (!(at >= from && at <= to)) return;
    const recipient = recipients.get(userId)!;
    badges.push({
      badgeId: `achievement:${achievement.id}:${recipient.user!.username}`,
      kind: "achievement",
      achievementId: achievement.id,
      name: achievement.name,
      description: achievement.description,
      icon: achievement.icon,
      recipient,
    });
  });
  return badges;
}

/**
 * A finished tournament's award ceremony.
 *
 * @param tournamentId - The tournament
 * @param tournament - The tournament, which has finished
 * @returns the ceremony
 */
async function ceremonyOf(
  tournamentId: string,
  tournament: FinishedTournament,
): Promise<AwardCeremony> {
  const { schedule } = tournament;
  const standings = await officialStandings(schedule);
  const player = ({ user, name }: CeremonyPlayer): CeremonyPlayer => ({ user, name });
  // The official standings are in `scheduleStandings`' order, so each place's slot is known
  const slots = standings.length === 0 ? [] : scheduleStandings(schedule).map(({ slot }) => slot);
  const slotStandings = new Map(slots.map((slot, index) => [slot, standings[index]]));

  const winner =
    schedule.winner === undefined || schedule.winner === null
      ? null
      : (slotStandings.get(schedule.winner) ?? null);

  const badges: CeremonyBadge[] = [];
  if (winner) {
    badges.push(
      placementBadge("champion", "🥇", "Champion", "Won the tournament.", player(winner)),
    );
  }
  const others = standings.filter((standing) => standing !== winner);
  if (others[0]) {
    badges.push(
      placementBadge("runner-up", "🥈", "Runner-up", "Finished second.", player(others[0])),
    );
  }
  const finalRound = schedule.rounds.at(-1);
  if (finalRound?.phase === "bracket" && finalRound.games.length === 1) {
    for (const slot of finalRound.games[0].slots) {
      const finalist = slotStandings.get(slot);
      if (!finalist || finalist === winner || finalist === others[0]) continue;
      badges.push(
        placementBadge("finalist", "🥉", "Finalist", "Played in the final.", player(finalist)),
      );
    }
  } else if (others[1]) {
    badges.push(placementBadge("third", "🥉", "Third place", "Finished third.", player(others[1])));
  }

  const people = new Map<string, CeremonyPlayer>();
  standings.forEach((standing, index) => {
    const userId = schedule.slots[slots[index]];
    if (userId && standing.user) people.set(userId, player(standing));
  });
  badges.push(...(await achievementBadges(schedule, people)));

  return {
    tournamentId,
    tournamentName: tournament.tournamentName,
    date: new Date(schedule.completedAt),
    winner: winner ? player(winner) : null,
    standings,
    badges,
  };
}

/**
 * A tournament's award ceremony, once it has finished.
 *
 * @param tournamentId - Ostensible tournament id
 * @returns the ceremony
 * @throws if there is no such tournament, or it hasn't finished
 */
export async function getAwardCeremony(tournamentId: string): Promise<AwardCeremony> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament) throw new Error("Tournament not found");
  if (!isFinished(tournament)) throw new Error("This tournament hasn't finished yet");
  return ceremonyOf(tournamentId, tournament);
}

/**
 * Every tournament badge a player has earned, for their profile: their badges
 * from each finished tournament they played in, newest tournament first.
 *
 * @param username - The player
 * @returns their badges, each with the tournament it came from (none for a
 *   username nobody has)
 */
export async function getProfileTournamentBadges(
  username: string,
): Promise<ProfileTournamentBadge[]> {
  const keys = await TournamentRepo.getAllKeys();
  const tournaments = await TournamentRepo.getMany(keys);
  const ceremonies = await Promise.all(
    keys.flatMap((tournamentId, i) => {
      const tournament = tournaments[i];
      return isFinished(tournament) ? [ceremonyOf(tournamentId, tournament)] : [];
    }),
  );
  return ceremonies
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .flatMap((ceremony) =>
      ceremony.badges
        .filter(({ recipient }) => recipient.user?.username === username)
        .map((badge) => ({
          ...badge,
          tournamentId: ceremony.tournamentId,
          tournamentName: ceremony.tournamentName,
          date: ceremony.date,
        })),
    );
}
