/**
 * Sites PantryRefit never imports from, such as ones whose terms forbid it.
 * "example.com" also blocks "www.example.com".
 */
export const BLOCKED_SITES: string[] = [];

export function isBlockedSite(hostname: string, sites = BLOCKED_SITES) {
  return sites.some((site) => hostname === site || hostname.endsWith(`.${site}`));
}
