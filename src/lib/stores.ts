import { CHECKED_HOURS, EXTRA_STORES, type CheckedHours } from "@/data/checked-stores";
import floridaZips from "@/data/florida-zips.json";
import mapData from "@/data/stores.json";
import { db } from "@/lib/db";
import type { StoreSearch } from "@/lib/store-search";

export type Chain = "walmart" | "aldi" | "publix" | "sprouts";

export type MappedStore = {
  id: string;
  chain: Chain;
  name: string;
  street: string | null;
  city: string | null;
  zip: string | null;
  latitude: number;
  longitude: number;
  website: string | null;
};

export type NearbyStore = {
  id: string;
  chain: Chain;
  name: string;
  address: string;
  /** Straight-line miles. */
  distance: number;
  /** The store's own page, or the chain's store finder. */
  website: string;
  hours: CheckedHours | null;
};

export type NearbyStores = { stores: NearbyStore[]; total: number };

type Point = { latitude: number; longitude: number };

const STORE_FINDERS: Record<Chain, string> = {
  walmart: "https://www.walmart.com/store-finder",
  aldi: "https://stores.aldi.us/",
  publix: "https://www.publix.com/locations",
  sprouts: "https://www.sprouts.com/stores/",
};

/** The date the store list was downloaded. */
export const STORES_UPDATED_ON = mapData.updatedOn;

const MAX_STORES = 30;
const EARTH_RADIUS_MILES = 3958.8;

/** Straight-line miles between two points. */
export function milesBetween(a: Point, b: Point) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

const mapped = mapData.stores as MappedStore[];
export const ALL_STORES: MappedStore[] = [
  ...mapped,
  // Skip an added store once the map has it too.
  ...EXTRA_STORES.filter((extra) => !mapped.some((store) => store.chain === extra.chain && milesBetween(store, extra) < 0.1)),
];

/** The middle of a ZIP code's area, or a message saying why there is none. */
export function findZip(zip: string): Point | { error: string } {
  const point = Object.hasOwn(floridaZips, zip) ? (floridaZips as unknown as Record<string, [number, number]>)[zip] : null;
  if (point) return { latitude: point[0], longitude: point[1] };
  const inFlorida = /^3(?:[23]|4[124679])/.test(zip);
  return {
    error: inFlorida
      ? "We don't have that ZIP code. PO box ZIP codes aren't covered, so try a nearby one."
      : "Store search only covers Florida for now. Enter a Florida ZIP code.",
  };
}

/** The closest stores first. `total` counts every store in range, even past the limit. */
export function findStores(from: Point, miles: number): NearbyStores {
  const inRange = ALL_STORES.map((store) => ({ store, distance: milesBetween(from, store) }))
    .filter(({ distance }) => distance <= miles)
    .sort((a, b) => a.distance - b.distance);
  const stores = inRange.slice(0, MAX_STORES).map(({ store, distance }) => ({
    id: store.id,
    chain: store.chain,
    name: store.name,
    address: [store.street, store.city, store.zip && `FL ${store.zip}`].filter(Boolean).join(", "),
    distance,
    website: store.website ?? STORE_FINDERS[store.chain],
    hours: CHECKED_HOURS[store.id] ?? null,
  }));
  return { stores, total: inRange.length };
}

export function searchStores(search: StoreSearch): NearbyStores | { error: string } {
  const from = "zip" in search ? findZip(search.zip) : search;
  return "error" in from ? from : findStores(from, search.miles);
}

/** The user's remembered ZIP code and distance, or null. */
export async function getSavedSearch(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { storeZip: true, storeMiles: true } });
  return user?.storeZip && user.storeMiles ? { zip: user.storeZip, miles: user.storeMiles } : null;
}

export async function saveSearch(userId: string, zip: string, miles: number) {
  await db.user.update({ where: { id: userId }, data: { storeZip: zip, storeMiles: miles } });
}

export async function forgetSearch(userId: string) {
  await db.user.update({ where: { id: userId }, data: { storeZip: null, storeMiles: null } });
}
