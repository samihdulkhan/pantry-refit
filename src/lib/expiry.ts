// Dates here are plain "YYYY-MM-DD" text, so a time zone can never shift them by a day.

// Florida first. Change this to a user setting when the app covers other areas.
const TIME_ZONE = "America/New_York";
const SOON_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function today(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days until an item expires: 0 on its expiry date, below 0 once it has expired. */
export function daysLeft(expiresOn: string, currentDate: string) {
  return (Date.parse(expiresOn) - Date.parse(currentDate)) / DAY_MS;
}

/** Days left in plain words, such as "2 days left" or "Expired 1 day ago". */
export function daysLeftText(days: number) {
  if (days === 0) return "Expires today";
  const count = `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}`;
  return days < 0 ? `Expired ${count} ago` : `${count} left`;
}

/** An item is still good on its expiry date, and expired the day after. */
export function expiryStatus(expiresOn: string | null, currentDate: string): "expired" | "soon" | null {
  if (expiresOn === null) return null;
  const days = daysLeft(expiresOn, currentDate);
  if (days < 0) return "expired";
  return days <= SOON_DAYS ? "soon" : null;
}

export function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(Date.parse(date));
}
