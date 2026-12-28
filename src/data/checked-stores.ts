import type { MappedStore } from "@/lib/stores";

// Stores around Poinciana and Kissimmee, checked by hand on the chain's own website.
// Only add hours you have seen on that website, with the date you saw them.

/** Stores missing from the map data. */
export const EXTRA_STORES: MappedStore[] = [
  {
    id: "extra/sprouts-poinciana",
    chain: "sprouts",
    name: "Sprouts Farmers Market",
    street: "4730 Marigold Avenue",
    city: "Kissimmee",
    zip: "34758",
    latitude: 28.14511,
    longitude: -81.47305,
    website: "https://www.sprouts.com/store/fl/kissimmee/marigold-ave/",
  },
];

export type CheckedHours = { hours: string; source: string; checkedOn: string };

const publix = (number: number, hours: string): CheckedHours => ({ hours, source: `https://www.publix.com/locations/${number}`, checkedOn: "2026-12-28" });

/** Regular hours by store ID. Stores that are not here show no hours. */
export const CHECKED_HOURS: Record<string, CheckedHours> = {
  "extra/sprouts-poinciana": { hours: "7am to 10pm daily", source: "https://www.sprouts.com/store/fl/kissimmee/marigold-ave/", checkedOn: "2026-12-28" },
  "node/2661568713": publix(758, "7am to 10pm daily"),
  "node/5503724440": publix(1181, "7am to 10pm daily"),
  "node/266689990": publix(1179, "7am to 10pm daily"),
  "node/3155977011": publix(707, "7am to 10pm daily"),
  "node/7432012414": publix(1194, "7am to 10pm daily"),
  "node/5127542108": publix(1607, "7am to 11pm daily"),
  "node/3155764482": publix(1408, "7am to 10pm daily"),
  "way/794597762": publix(1502, "7am to 10pm daily"),
  "way/311065852": publix(1431, "7am to 11pm daily"),
  "way/194671126": publix(551, "7am to 11pm daily"),
  "node/2653875052": publix(1195, "7am to 10pm daily"),
  "way/780447601": publix(1686, "7am to 10pm daily"),
  "node/4322548270": publix(235, "7am to 10pm daily"),
};
