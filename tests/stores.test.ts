import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/stores/nearby/route";
import { DELETE } from "@/app/api/stores/saved-zip/route";
import { CHECKED_HOURS } from "@/data/checked-stores";
import { db } from "@/lib/db";
import { retailerSearchUrl } from "@/lib/retailer-links";
import { createRecipe } from "@/lib/recipes";
import { addRecipeToList, listSearchTerms, listShoppingItems, setItemChecked } from "@/lib/shopping-list";
import { ALL_STORES, findStores, findZip, getSavedSearch, milesBetween, type NearbyStores } from "@/lib/stores";
import { signUp } from "./helpers";

const DOMAINS = { walmart: "walmart.com", aldi: "aldi.us", publix: "publix.com", sprouts: "sprouts.com" };
const onChainSite = (chain: keyof typeof DOMAINS, link: string) => {
  const { protocol, hostname } = new URL(link);
  return protocol === "https:" && (hostname === DOMAINS[chain] || hostname.endsWith(`.${DOMAINS[chain]}`));
};
const POINCIANA = { latitude: 28.1466, longitude: -81.4502 };

function request(method: string, cookie: string, body?: unknown) {
  return new Request("http://localhost:3000/api/stores/nearby", {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const search = (body: unknown, cookie = "") => POST(request("POST", cookie, body));
const forget = (cookie = "") => DELETE(request("DELETE", cookie));

beforeEach(async () => {
  await db.user.deleteMany();
});
afterAll(() => db.$disconnect());

describe("searching by ZIP code", () => {
  it("lists the closest stores first, all within the distance", async () => {
    const ana = await signUp("ana");
    const response = await search({ zip: "34759", miles: 5 }, ana.cookie);
    expect(response.status).toBe(200);
    const { stores, total }: NearbyStores = await response.json();
    expect(total).toBe(stores.length);
    expect(stores.map((store) => store.address)).toEqual(expect.arrayContaining([
      "904 Cypress Parkway, Kissimmee, FL 34759",
      "864 Cypress Parkway, Kissimmee, FL 34759",
      "841 Cypress Parkway, Poinciana, FL 34759",
      "4730 Marigold Avenue, Kissimmee, FL 34758",
    ]));
    const distances = stores.map((store) => store.distance);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(Math.max(...distances)).toBeLessThanOrEqual(5);
  });

  it("finds more stores within a longer distance", () => {
    const zip = findZip("34758");
    if ("error" in zip) throw new Error(zip.error);
    expect(findStores(zip, 25).total).toBeGreaterThan(findStores(zip, 5).total);
  });

  it("works across Florida, and limits long lists to the closest 30", async () => {
    const ana = await signUp("ana");
    const { stores, total }: NearbyStores = await (await search({ zip: "33612", miles: 25 }, ana.cookie)).json();
    expect(stores).toHaveLength(30);
    expect(total).toBeGreaterThan(30);
  });

  it("explains ZIP codes it can't use, and doesn't save them", async () => {
    const ana = await signUp("ana");
    for (const [zip, message] of [["34799", "PO box"], ["10001", "only covers Florida"], ["00000", "only covers Florida"]]) {
      const response = await search({ zip, miles: 10 }, ana.cookie);
      expect(response.status).toBe(422);
      expect((await response.json()).error).toContain(message);
    }
    expect(await getSavedSearch(ana.id)).toBeNull();
  });

  it.each([
    ["a short ZIP", { zip: "3475", miles: 10 }],
    ["letters", { zip: "3475a", miles: 10 }],
    ["a number instead of text", { zip: 34759, miles: 10 }],
    ["no ZIP", { miles: 10 }],
    ["a distance that isn't offered", { zip: "34759", miles: 500 }],
    ["an impossible location", { latitude: 200, longitude: 0, miles: 10 }],
    ["both a ZIP and a location", { zip: "34759", ...POINCIANA, miles: 10 }],
    ["broken JSON", "{"],
  ])("rejects %s", async (_name, body) => {
    const ana = await signUp("ana");
    const response = await search(body, ana.cookie);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Enter a 5-digit ZIP code and choose a distance");
    expect(await getSavedSearch(ana.id)).toBeNull();
  });
});

describe("searching by location", () => {
  it("finds the closest stores and saves nothing about the location", async () => {
    const ana = await signUp("ana");
    const before = await db.user.findUnique({ where: { id: ana.id } });
    const { stores }: NearbyStores = await (await search({ ...POINCIANA, miles: 5 }, ana.cookie)).json();
    expect(stores[0].distance).toBeLessThan(0.5);
    expect(await db.user.findUnique({ where: { id: ana.id } })).toEqual(before);
  });

  it("returns an empty list when nothing is near", async () => {
    const ana = await signUp("ana");
    const response = await search({ latitude: 40.75, longitude: -73.99, miles: 25 }, ana.cookie);
    expect(await response.json()).toEqual({ stores: [], total: 0 });
  });

  it("measures straight-line miles", () => {
    // One degree of latitude is about 69.1 miles.
    expect(milesBetween({ latitude: 28, longitude: -81 }, { latitude: 29, longitude: -81 })).toBeCloseTo(69.1, 1);
    expect(milesBetween(POINCIANA, POINCIANA)).toBe(0);
  });
});

describe("remembered ZIP code", () => {
  it("remembers the last search until the user forgets it", async () => {
    const ana = await signUp("ana");
    await search({ zip: "34759", miles: 5 }, ana.cookie);
    await search({ zip: "34746", miles: 15 }, ana.cookie);
    expect(await getSavedSearch(ana.id)).toEqual({ zip: "34746", miles: 15 });
    expect((await forget(ana.cookie)).status).toBe(204);
    expect(await getSavedSearch(ana.id)).toBeNull();
  });

  it("belongs to one user, taken from the session and never the request", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await search({ zip: "34759", miles: 5 }, ana.cookie);
    expect(await getSavedSearch(ben.id)).toBeNull();
    await forget(ben.cookie);
    await search({ zip: "33612", miles: 10 }, ben.cookie);
    expect((await search({ zip: "33612", miles: 10, userId: ana.id }, ben.cookie)).status).toBe(400);
    expect(await getSavedSearch(ana.id)).toEqual({ zip: "34759", miles: 5 });
  });

  it("needs a signed-in user", async () => {
    expect((await search({ zip: "34759", miles: 5 })).status).toBe(401);
    expect((await forget()).status).toBe(401);
  });
});

describe("store data", () => {
  it("has every store once, inside Florida, linking only to its own chain", () => {
    expect(new Set(ALL_STORES.map((store) => store.id)).size).toBe(ALL_STORES.length);
    for (const store of ALL_STORES) {
      expect(store.latitude > 24.3 && store.latitude < 31.1 && store.longitude > -87.7 && store.longitude < -79.9, store.id).toBe(true);
      if (store.website) expect(onChainSite(store.chain, store.website), store.id).toBe(true);
    }
  });

  it("only has checked hours for real stores, each with the chain's own page and a date", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const [id, { hours, source, checkedOn }] of Object.entries(CHECKED_HOURS)) {
      const store = ALL_STORES.find((item) => item.id === id);
      expect(store, id).toBeDefined();
      expect(onChainSite(store!.chain, source), id).toBe(true);
      expect(hours).toMatch(/^\d/);
      expect(checkedOn).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(checkedOn <= today).toBe(true);
    }
  });

  it("shows no hours for a store that wasn't checked, and never mentions stock or prices", () => {
    const { stores } = findStores(POINCIANA, 25);
    for (const store of stores) {
      expect(store.hours).toEqual(CHECKED_HOURS[store.id] ?? null);
      expect(Object.keys(store).sort()).toEqual(["address", "chain", "distance", "hours", "id", "name", "website"]);
    }
    expect(stores.some((store) => store.hours === null)).toBe(true);
  });
});

describe("search links", () => {
  it.each(["walmart", "aldi", "publix", "sprouts"] as const)("opens %s's own search with the item safely encoded", (chain) => {
    const link = retailerSearchUrl(chain, "salt & pepper #1");
    expect(onChainSite(chain, link)).toBe(true);
    expect([...new URL(link).searchParams.values()]).toEqual(["salt & pepper #1"]);
    expect(new URL(link).hash).toBe("");
  });

  it("searches for the user's own unticked items, once each, without preparation words", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const names = ["Onions, finely chopped", "onion", "olive oil ($0.10)", "flour, gluten-free", "salt"];
    const { id } = await createRecipe(ana.id, { title: "Soup", servings: 1, steps: ["Cook"], ingredients: names.map((name) => ({ amount: "1", unit: "", name })) });
    await addRecipeToList(ana.id, id);
    const salt = (await listShoppingItems(ana.id)).find((item) => item.name === "salt")!;
    await setItemChecked(ana.id, salt.id, true);
    expect(await listSearchTerms(ana.id)).toEqual(["onion", "olive oil", "flour, gluten-free"]);
    expect(await listSearchTerms(ben.id)).toEqual([]);
  });
});
