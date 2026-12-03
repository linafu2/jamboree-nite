/*
 * Seeded randomness, for anything that must be pure and deterministic: the
 * same seed always gives the same numbers, on the server and the client.
 */

/** A number from 0 (inclusive) up to 1 (exclusive) */
export type Random = () => number;

/**
 * A seeded random number generator (mulberry32): the same seed always gives
 * the same numbers.
 *
 * @param seed - Any 32-bit number
 * @returns a function giving the next number from 0 up to 1
 */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A shuffled copy of a list (Fisher-Yates).
 *
 * @param items - The list
 * @param random - Where randomness comes from
 * @returns the items in a random order
 */
export function shuffled<T>(items: readonly T[], random: Random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
