const MAX_IMPORTS = 10;
const WINDOW_MS = 10 * 60 * 1000;

// Kept in memory, so it resets on restart and counts per server.
const recent = new Map<string, number[]>();

/** Counts an import, and returns false if the user has made too many lately. */
export function allowImport(userId: string, now = Date.now()) {
  for (const [id, times] of recent) if (now - times[times.length - 1] >= WINDOW_MS) recent.delete(id);
  const times = (recent.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (times.length >= MAX_IMPORTS) return false;
  recent.set(userId, [...times, now]);
  return true;
}
