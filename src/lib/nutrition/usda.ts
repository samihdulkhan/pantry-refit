import { z } from "zod";
import { callService, ServiceError } from "@/lib/import/service";
import { nameKey } from "@/lib/matching";
import { unitFactor } from "@/lib/units";

// Looks up foods in USDA FoodData Central. Only SR Legacy is used: every food in it has all four values and household weights.

/** Per 100 g. */
export type Nutrients = { calories: number; protein: number; carbs: number; fat: number };
export type UsdaFood = { fdcId: number; foodName: string; nutrients: Nutrients | null };
export type FoundFood = UsdaFood & { gramsPerMl: number | null; gramsPerPiece: number | null };

export const FOODS_PER_REQUEST = 20;

const NUMBERS = { calories: "208", protein: "203", fat: "204", carbs: "205" } as const;
const grams = z.number().min(0);

const listSchema = z.array(z.object({
  fdcId: z.number(),
  description: z.string(),
  foodNutrients: z.array(z.object({ number: z.string(), amount: grams.optional() })),
}));
const searchSchema = z.object({ foods: z.array(z.object({ fdcId: z.number(), description: z.string() })) });
const foodSchema = z.object({
  fdcId: z.number(),
  description: z.string(),
  foodNutrients: z.array(z.object({ nutrient: z.object({ number: z.string() }), amount: grams.optional() })),
  foodPortions: z.array(z.object({ amount: z.number().positive(), modifier: z.string(), gramWeight: z.number().positive() }).partial()).default([]),
});

export function hasUsdaKey() {
  return Boolean(process.env.USDA_API_KEY);
}

async function ask<T>(schema: z.ZodType<T>, path: string, body?: unknown): Promise<T> {
  const address = process.env.USDA_API_URL ?? "https://api.nal.usda.gov";
  const response = await callService("USDA", `${address}/fdc/v1/${path}`, {
    timeoutMs: 10_000,
    // Keeps the key out of the address.
    headers: { "X-Api-Key": process.env.USDA_API_KEY ?? "", ...(body !== undefined && { "Content-Type": "application/json" }) },
    ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new ServiceError();
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ServiceError();
  return parsed.data;
}

/** All four values, or null. A food with one missing would make a total look lower than it is. */
function readNutrients(values: { number: string; amount?: number }[]): Nutrients | null {
  const find = (number: string) => values.find((value) => value.number === number)?.amount;
  const [calories, protein, carbs, fat] = [NUMBERS.calories, NUMBERS.protein, NUMBERS.carbs, NUMBERS.fat].map(find);
  if (calories === undefined || protein === undefined || carbs === undefined || fat === undefined) return null;
  return { calories, protein, carbs, fat };
}

/** Up to 20 foods by ID, in one request. USDA leaves out any it doesn't have. */
export async function fetchFoods(ids: number[]): Promise<UsdaFood[]> {
  const foods = await ask(listSchema, "foods", { fdcIds: ids, format: "abridged", nutrients: Object.values(NUMBERS).map(Number) });
  return foods.map(({ fdcId, description, foodNutrients }) => ({ fdcId, foodName: description, nutrients: readNutrients(foodNutrients) }));
}

// USDA puts the kind of food first, as in "Fish, swordfish, raw".
const KINDS = /^(?:fish|crustaceans|mollusks|nuts|seeds|spices),/i;
const NEUTRAL = new Set(["raw", "fresh", "all", "variety", "commercial", "year", "round", "average"]);

function words(text: string) {
  return new Set(nameKey(text.replaceAll(",", " ")).split(" ").filter((word) => word && !NEUTRAL.has(word)));
}

/**
 * True only when both names have exactly the same words, apart from ones like "raw".
 * USDA's own search order can't be used: its first result for "milk" is milk crackers.
 */
export function sameFood(name: string, description: string) {
  const wanted = words(name);
  const found = words(description.replace(/\([^)]*\)/g, " ").replace(KINDS, " "));
  return wanted.size > 0 && wanted.size === found.size && [...wanted].every((word) => found.has(word));
}

function gramsPerMl(portions: z.infer<typeof foodSchema>["foodPortions"]) {
  for (const unit of ["cup", "tbsp", "tsp"]) {
    for (const { amount, modifier, gramWeight } of portions) {
      if (amount && gramWeight && modifier && new RegExp(`^${unit}\\b`, "i").test(modifier)) return gramWeight / amount / unitFactor(unit, "ml")!;
    }
  }
  return null;
}

/** Finds a food by name, or null when USDA has no exact match. */
export async function findFood(name: string): Promise<FoundFood | null> {
  const { foods } = await ask(searchSchema, "foods/search", { query: name, dataType: ["SR Legacy"], requireAllWords: true, pageSize: 50 });
  const matches = foods.filter((food) => sameFood(name, food.description));
  // Recipes list raw ingredients.
  const match = matches.find((food) => /\braw\b/i.test(food.description)) ?? matches[0];
  if (!match) return null;

  const food = await ask(foodSchema, `food/${match.fdcId}?nutrients=${Object.values(NUMBERS).join(",")}`);
  const piece = food.foodPortions.find(({ amount, modifier }) => amount && /^(?:medium|fruit|piece|each)\b/i.test(modifier ?? ""));
  return {
    fdcId: food.fdcId,
    foodName: food.description,
    nutrients: readNutrients(food.foodNutrients.map(({ nutrient, amount }) => ({ number: nutrient.number, amount }))),
    gramsPerMl: gramsPerMl(food.foodPortions),
    gramsPerPiece: piece?.gramWeight && piece.amount ? piece.gramWeight / piece.amount : null,
  };
}
