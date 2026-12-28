// Downloads the Florida stores of our four chains from OpenStreetMap into src/data/stores.json.
// Run with `npm run stores:update`, then review the changes before committing.
import { writeFileSync } from "node:fs";

const QUERY = `[out:json][timeout:50];
area["ISO3166-2"="US-FL"][admin_level=4]->.fl;
nwr["shop"~"^(supermarket|department_store|grocery)$"]["name"~"walmart|aldi|publix|sprouts",i](area.fl);
out center tags;`;
const DOMAINS = { walmart: "walmart.com", aldi: "aldi.us", publix: "publix.com", sprouts: "sprouts.com" };

const response = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: { "User-Agent": "store-directory/1.0" },
  body: new URLSearchParams({ data: QUERY }),
  signal: AbortSignal.timeout(58_000),
});
if (!response.ok) throw new Error(`OpenStreetMap answered ${response.status}. Try again in a few minutes.`);
const { elements, osm3s } = await response.json();

/** Only keeps links to the chain's own website, because anyone can edit the map. */
function ownWebsite(chain, link) {
  if (!URL.canParse(link ?? "")) return null;
  const { protocol, hostname, pathname } = new URL(link);
  const own = hostname === DOMAINS[chain] || hostname.endsWith(`.${DOMAINS[chain]}`);
  return protocol === "https:" && own && pathname !== "/" ? link : null;
}

function displayName(chain, name) {
  if (chain === "walmart") return /neighborhood/i.test(name) ? "Walmart Neighborhood Market" : /super/i.test(name) ? "Walmart Supercenter" : "Walmart";
  return { aldi: "Aldi", publix: "Publix", sprouts: "Sprouts Farmers Market" }[chain];
}

const found = elements
  .filter(({ tags }) => !/distribution|construction|fuel|convenience/i.test(tags.name))
  .map(({ type, id, lat, lon, center, tags }) => {
    const chain = Object.keys(DOMAINS).find((key) => tags.name.toLowerCase().includes(key));
    const street = tags["addr:housenumber"] && tags["addr:street"] && `${tags["addr:housenumber"]} ${tags["addr:street"]}`;
    return {
      id: `${type}/${id}`,
      chain,
      name: displayName(chain, tags.name),
      street: street || null,
      city: tags["addr:city"] ?? null,
      zip: tags["addr:postcode"]?.slice(0, 5) ?? null,
      latitude: Number((lat ?? center.lat).toFixed(5)),
      longitude: Number((lon ?? center.lon).toFixed(5)),
      website: ownWebsite(chain, tags.website),
    };
  })
  // Stores with an address first, so they are the ones kept when a store is mapped twice.
  .sort((a, b) => Number(!a.street) - Number(!b.street) || a.id.localeCompare(b.id));

// 0.001 degrees is about 100 meters.
const near = (a, b) => a.chain === b.chain && Math.abs(a.latitude - b.latitude) < 0.001 && Math.abs(a.longitude - b.longitude) < 0.001;
const stores = found.filter((store, index) => !found.slice(0, index).some((other) => near(store, other))).sort((a, b) => a.id.localeCompare(b.id));
if (stores.length < 1000) throw new Error(`Only ${stores.length} stores came back, so the old list was kept.`);

const lines = stores.map((store) => `    ${JSON.stringify(store)}`).join(",\n");
writeFileSync("src/data/stores.json", `{\n  "updatedOn": "${osm3s.timestamp_osm_base.slice(0, 10)}",\n  "stores": [\n${lines}\n  ]\n}\n`);
console.log(`Saved ${stores.length} stores.`);
