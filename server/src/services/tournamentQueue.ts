/**
 * Changes to a tournament's participants are read-then-write updates of one
 * stored record, and the database has no transactions. To keep two changes
 * from overwriting each other (for example, two hosts electing different
 * replacements for the same spot at once), every change to a tournament runs
 * through this queue, one at a time per tournament. This holds within one
 * server process, which is how the app runs.
 *
 * Only the outermost caller (a route or the server's timer) should queue;
 * services never queue themselves, so queued work never waits on itself.
 */

const queues = new Map<string, Promise<void>>();

/**
 * Runs a change to a tournament once every earlier change to it has finished.
 *
 * @param tournamentId - The tournament being changed
 * @param change - The change to make
 * @returns what the change returns
 */
export async function serializeTournament<T>(
  tournamentId: string,
  change: () => Promise<T>,
): Promise<T> {
  const previous = queues.get(tournamentId);
  // Assigned right away: a Promise's executor runs synchronously
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(tournamentId, current);
  try {
    if (previous) await previous;
    return await change();
  } finally {
    release();
    if (queues.get(tournamentId) === current) queues.delete(tournamentId);
  }
}
