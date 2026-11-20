import type {
  ActivityContribution,
  ActivityOutcome,
  GameKey,
  OutcomeCounts,
} from "@gamenite/shared";
import { gameNames } from "./consts.ts";

/** "1st", "2nd", "3rd", "4th", "11th", "22nd", ... */
export function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** Wins as a percentage of games played, or null if none were played */
export function winRate({ played, wins }: OutcomeCounts): number | null {
  return played === 0 ? null : (100 * wins) / played;
}

/**
 * Short sentences about what an activity did, like extending a win streak
 * or reaching a new best.
 * @param contribution - How the activity changed the player's statistics
 * @param game - Which game was played
 * @param outcome - How the game ended for the player
 * @returns the sentences, most important first
 */
export function highlights(
  { gamePosition, before, after }: ActivityContribution,
  game: GameKey,
  outcome: ActivityOutcome,
): string[] {
  const notes: string[] = [];
  if (gamePosition === 1) notes.push(`Your first ${gameNames[game]} game!`);

  if (outcome === "win") {
    if (after.bestWinStreak > before.bestWinStreak && after.bestWinStreak > 1) {
      notes.push(`New best win streak: ${after.bestWinStreak} in a row!`);
    } else if (after.currentWinStreak > 1) {
      notes.push(`Extended your win streak to ${after.currentWinStreak}.`);
    } else {
      notes.push("Started a new win streak.");
    }
  } else if (before.currentWinStreak > 1) {
    notes.push(`Ended a ${before.currentWinStreak}-game win streak.`);
  }

  const rateBefore = winRate(before.overall);
  const rateAfter = winRate(after.overall);
  if (
    rateBefore !== null &&
    rateAfter !== null &&
    Math.round(rateAfter) !== Math.round(rateBefore)
  ) {
    const direction = rateAfter > rateBefore ? "Raised" : "Lowered";
    notes.push(
      `${direction} your win rate from ${Math.round(rateBefore)}% to ${Math.round(rateAfter)}%.`,
    );
  }
  return notes;
}
