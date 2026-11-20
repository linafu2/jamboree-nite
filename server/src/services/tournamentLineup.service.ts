/* eslint no-console: "off" */

import { isLineupLocked } from "@gamenite/shared";
import { createTournamentNotification } from "./notification.service.ts";
import { acceptedCount, withFullFlag } from "./tournament.service.ts";
import { sendNotifications } from "../realtime.ts";
import { TournamentRepo } from "../repository.ts";

/*
 * When a tournament's lineup locks (`TOURNAMENT_LINEUP_LOCK_MINUTES` before it
 * starts), its open contestant spots are filled once: first by moving
 * waitlisted players in, in the order they joined the waitlist, then with AI
 * bots for any spots that are still open.
 *
 * There is no scheduler, so this happens whichever comes first: the server's
 * once-a-minute check (`fillDueLineups`, started in `server.ts`), or someone
 * loading the tournament (`fillLineupIfDue`, called by the tournament routes),
 * so nobody ever sees a lineup that should have been filled.
 */

/** Fills in progress, by tournament id, so a tournament is never filled twice at once */
const fillsInProgress = new Map<string, Promise<void>>();

/**
 * Fills a tournament's lineup if it has locked and hasn't been filled yet.
 * Waitlisted players who are moved in are notified. Safe to call any number
 * of times: a tournament is only ever filled once.
 *
 * @param tournamentId - Ostensible tournament id; a missing tournament is ignored
 * @param now - The current time
 */
export async function fillLineupIfDue(tournamentId: string, now: Date): Promise<void> {
  const inProgress = fillsInProgress.get(tournamentId);
  if (inProgress) return inProgress;
  const fill = fillLineup(tournamentId, now).finally(() => fillsInProgress.delete(tournamentId));
  fillsInProgress.set(tournamentId, fill);
  return fill;
}

async function fillLineup(tournamentId: string, now: Date): Promise<void> {
  const tournament = await TournamentRepo.find(tournamentId);
  if (!tournament || tournament.lineupFilledAt) return;
  if (!isLineupLocked(new Date(tournament.date), now)) return;

  // Move waitlisted players into the open spots, in the order they joined the waitlist
  let openSpots = Math.max(0, tournament.capacity - acceptedCount(tournament));
  const promoted: string[] = [];
  const participants = tournament.participants.map((participant) => {
    if (participant.status !== "waitlist" || openSpots === 0) return participant;
    openSpots -= 1;
    promoted.push(participant.userId);
    return { ...participant, status: "accepted" as const };
  });

  await TournamentRepo.set(
    tournamentId,
    withFullFlag({
      ...tournament,
      participants,
      botCount: openSpots, // AI bots take whatever spots are still open
      lineupFilledAt: now.toISOString(),
    }),
  );

  // The lineup is already saved, so a problem notifying players is only logged
  try {
    sendNotifications(
      await Promise.all(
        promoted.map((userId) =>
          createTournamentNotification(
            tournament.host,
            userId,
            "tournamentAccepted",
            tournamentId,
            now,
          ),
        ),
      ),
    );
  } catch (error) {
    console.log(`ERR! couldn't notify players moved off the waitlist: ${String(error)}`);
  }
}

/**
 * Fills the lineup of every tournament that has locked but hasn't been filled.
 *
 * @param now - The current time
 */
export async function fillDueLineups(now: Date): Promise<void> {
  const keys = await TournamentRepo.getAllKeys();
  const tournaments = await TournamentRepo.getMany(keys);
  // Most tournaments need nothing, so only load again the few that are due
  const due = keys.filter(
    (_, i) => !tournaments[i].lineupFilledAt && isLineupLocked(new Date(tournaments[i].date), now),
  );
  for (const tournamentId of due) {
    await fillLineupIfDue(tournamentId, now);
  }
}
