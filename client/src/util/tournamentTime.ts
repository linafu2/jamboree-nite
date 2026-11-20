import { TIME_ZONES } from "./consts.ts";

/** Pads a number to two digits */
const pad = (n: number) => n.toString().padStart(2, "0");

/**
 * Formats a date as the value of a `datetime-local` input, in the browser's time zone.
 */
function toDateTimeLocal(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * The earliest time a new tournament can be scheduled: the start of tomorrow.
 */
export function earliestTournamentTime(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return toDateTimeLocal(tomorrow);
}

/**
 * The wall-clock parts of a moment, as seen in a time zone.
 */
function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: part("year"),
    month: part("month"),
    day: part("day"),
    hour: part("hour"),
    minute: part("minute"),
  };
}

/**
 * Converts a wall-clock time in a time zone to the moment it refers to.
 * @param local - a `datetime-local` value such as "2026-11-02T18:30"
 * @param timeZone - an IANA time zone name such as "America/New_York"
 */
export function zonedTimeToDate(local: string, timeZone: string): Date {
  const asUtc = new Date(`${local}:00Z`);
  const { year, month, day, hour, minute } = zonedParts(asUtc, timeZone);
  const shown = Date.UTC(year, month - 1, day, hour, minute);
  // `shown - asUtc` is the zone's offset from UTC at that moment
  return new Date(2 * asUtc.getTime() - shown);
}

/**
 * Converts a moment to the wall-clock time it is in a time zone, the reverse
 * of `zonedTimeToDate`.
 * @param date - the moment
 * @param timeZone - an IANA time zone name such as "America/New_York"
 * @returns a `datetime-local` value such as "2026-11-02T18:30"
 */
export function dateToZonedTime(date: Date, timeZone: string): string {
  const { year, month, day, hour, minute } = zonedParts(date, timeZone);
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

const BROWSER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The browser's time zone, if it is one of the choices, or "" otherwise.
 */
export function defaultTimeZone(): string {
  return TIME_ZONES.some(({ value }) => value === BROWSER_TIME_ZONE) ? BROWSER_TIME_ZONE : "";
}
