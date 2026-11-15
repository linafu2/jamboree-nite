import dayjs from "dayjs";

/**
 * Formats when a message was sent, in the viewer's own time zone:
 * "hour:minute AM/PM" for today, "Yesterday, hour:minute AM/PM", or "MM/DD/YYYY hour:minute AM/PM" for
 * older messages.
 * @param date - When the message was sent
 * @param now - The current time
 * @returns the formatted time
 */
export function formatTime(date: Date | string, now: Date): string {
  const sentDate = dayjs(date);
  const time = sentDate.format("h:mm A");
  console.log(sentDate);
  if (sentDate.isSame(dayjs(now), "day")) return time;
  if (sentDate.isBefore(dayjs(now).subtract(1, "day"))) return `Yesterday, ${time}`;
  return sentDate.format("MM/DD/YYYY h:mm A");
}
