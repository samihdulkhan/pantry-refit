import { STARTER_INGREDIENTS, type StarterIngredient } from "@/data/ingredients";
import type { Ingredient } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ServiceError } from "@/lib/import/service";
import { nameKey, PREPARATION, productName } from "@/lib/matching";
import { fetchFoods, findFood, FOODS_PER_REQUEST, hasUsdaKey, type UsdaFood } from "@/lib/nutrition/usda";
import { unitFactor } from "@/lib/units";

// Finds each recipe ingredient in the shared Ingredient table. USDA is asked at most once about each one, and the answer is saved.

/** Why some lookups are still missing: no key, USDA didn't answer, or there were too many new names for one go. */
export type LookupProblem = "no-key" | "down" | "more" | null;

/** New names searched for in one go, so one long recipe can't use up USDA's hourly limit. */
const MAX_SEARCHES = 15;

const aliasList = (item: StarterIngredient) => item.aliases?.split(",").map((alias) => alias.trim()) ?? [];

const STARTERS = new Map<string, StarterIngredient>();
for (const item of STARTER_INGREDIENTS) for (const name of [item.name, ...aliasList(item)]) STARTERS.set(nameKey(name), item);

const SIZES = new Set(["small", "medium", "large", "jumbo", "ripe", "fresh"]);
// Notes after a comma that say nothing about which product it is.
const NOTES = [
  "optional", "at room temperature", "room temperature", "for serving", "for garnish", "for frying", "for greasing", "for dusting",
  "plus more", "plus more for serving", "plus more for garnish", "plus more for dusting", "plus more as needed", "plus more to taste", "or to taste",
];
const CUT = /^(?:cut|chopped|sliced|diced) in(?:to)? (?:[\d/-]+ ?|inch |bite |sized? |thin |thick |small |large )*(?:pieces|cubes|wedges|strips|slices|chunks|rounds|rings|florets|halves|half|quarters)$/;

/** The ingredient's name without notes, sizes or preparation words. Anything else is kept, because it may be a different product. */
export function plainName(name: string) {
  const kept = productName(name.replace(/\(optional\)/i, "")).split(",").map((part) => part.trim())
    .filter((part, index) => index === 0 || !(NOTES.includes(part.toLowerCase()) || CUT.test(part.toLowerCase())))
    .join(", ");
  let words = kept.split(" ");
  // "Fresh basil" is on the list by that name, so check before each word goes.
  while (words.length > 1 && !STARTERS.has(nameKey(words.join(" "))) && [PREPARATION, SIZES].some((set) => set.has(words[0].toLowerCase()))) words = words.slice(1);
  return words.join(" ");
}

export function starterFor(name: string) {
  return STARTERS.get(nameKey(name)) ?? STARTERS.get(nameKey(plainName(name))) ?? null;
}

/** Only short, plain names go to USDA. A line that was kept whole never does. */
function searchable(name: string) {
  return /^[a-z][a-z' -]*$/i.test(name) && name.length <= 40 && name.split(" ").length <= 4;
}

/** The parts of a row that come from the starter list. */
function starterData(item: StarterIngredient) {
  return {
    name: item.name,
    aliases: [...new Set(aliasList(item).map(nameKey))],
    category: item.category,
    fdcId: item.fdcId,
    gramsPerMl: item.cup ? item.cup / unitFactor("cup", "ml")! : null,
    gramsPerPiece: item.piece ?? null,
    allergens: item.contains ?? [],
    allergensVerified: !item.varies,
  };
}

/** Adds or updates starter rows, so a correction to the list always reaches the table. */
async function syncStarters(items: Map<string, StarterIngredient>, rows: Map<string, Ingredient>) {
  for (const [key, item] of items) {
    const data = starterData(item);
    const row = rows.get(key);
    if (row && (Object.keys(data) as (keyof typeof data)[]).every((field) => JSON.stringify(row[field]) === JSON.stringify(data[field]))) continue;
    // Another food's nutrients must not stay behind.
    const reset = row && row.fdcId !== data.fdcId ? { foodName: null, calories: null, protein: null, carbs: null, fat: null, lookedUpAt: null } : {};
    rows.set(key, await db.ingredient.upsert({ where: { key }, create: { key, ...data }, update: { ...data, ...reset } }));
  }
}

const answer = (food: UsdaFood | null | undefined) => ({ foodName: food?.foodName ?? null, ...food?.nutrients, lookedUpAt: new Date() });

/** Returns false when some names have to wait for next time. */
async function askUsda(starters: Ingredient[], names: Map<string, string>, rows: Map<string, Ingredient>) {
  for (let start = 0; start < starters.length; start += FOODS_PER_REQUEST) {
    const batch = starters.slice(start, start + FOODS_PER_REQUEST);
    const foods = await fetchFoods([...new Set(batch.map((row) => row.fdcId!))]);
    for (const row of batch) {
      const food = foods.find(({ fdcId }) => fdcId === row.fdcId);
      rows.set(row.key, await db.ingredient.update({ where: { key: row.key }, data: answer(food) }));
    }
  }
  const searches = [...names].slice(0, MAX_SEARCHES);
  const results = await Promise.allSettled(searches.map(async ([key, name]) => {
    const food = await findFood(name);
    // Its allergens are never guessed, so they stay unverified.
    const data = { name, fdcId: food?.fdcId, gramsPerMl: food?.gramsPerMl, gramsPerPiece: food?.gramsPerPiece, ...answer(food) };
    rows.set(key, await db.ingredient.upsert({ where: { key }, create: { key, ...data }, update: data }));
  }));
  // Keep every answer that did arrive before reporting a failure.
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  return searches.length === names.size;
}

/** One row per name, in the same order, or null for names that can't be looked up. */
export async function findIngredients(names: string[]): Promise<{ rows: (Ingredient | null)[]; problem: LookupProblem }> {
  const starters = new Map<string, StarterIngredient>();
  const others = new Map<string, string>();
  const keys = names.map((name) => {
    const starter = starterFor(name);
    const plain = starter?.name ?? plainName(name);
    const key = nameKey(plain);
    if (starter) starters.set(key, starter);
    else if (searchable(plain)) others.set(key, plain.toLowerCase());
    else return null;
    return key;
  });

  const saved = await db.ingredient.findMany({ where: { key: { in: [...starters.keys(), ...others.keys()] } } });
  const rows = new Map(saved.map((row) => [row.key, row]));
  await syncStarters(starters, rows);

  const waiting = [...starters.keys()].map((key) => rows.get(key)!).filter((row) => row.fdcId !== null && !row.lookedUpAt);
  for (const key of others.keys()) if (rows.get(key)?.lookedUpAt) others.delete(key);

  let problem: LookupProblem = null;
  if (waiting.length + others.size > 0) {
    if (!hasUsdaKey()) problem = "no-key";
    else {
      try {
        if (!(await askUsda(waiting, others, rows))) problem = "more";
      } catch (error) {
        if (!(error instanceof ServiceError)) throw error;
        problem = "down";
      }
    }
  }
  return { rows: keys.map((key) => (key ? rows.get(key) ?? null : null)), problem };
}
