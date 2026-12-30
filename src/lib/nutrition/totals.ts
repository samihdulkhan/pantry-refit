import type { Ingredient } from "@/generated/prisma/client";
import { toGrams } from "@/lib/nutrition/grams";
import type { LookupProblem } from "@/lib/nutrition/ingredients";
import type { Nutrients } from "@/lib/nutrition/usda";

export const NUTRIENTS = ["calories", "protein", "carbs", "fat"] as const;

export type RecipeLine = { originalText: string; name: string; quantity: number | null; unit: string };

export type CountedLine = {
  /** The line as the recipe has it. */
  text: string;
  name: string;
  ingredient: Ingredient | null;
  /** "estimated" is counted too, using a typical weight. */
  status: "counted" | "estimated" | "not counted";
  /** The weight and USDA food used, or why it wasn't counted. */
  detail: string;
};

export type Totals = {
  lines: CountedLine[];
  counted: number;
  estimated: number;
  notCounted: number;
  /** Null when nothing could be counted. */
  recipe: Nutrients | null;
  perServing: Nutrients | null;
};

function nutrientsOf(ingredient: Ingredient | null): Nutrients | null {
  if (!ingredient) return null;
  const { calories, protein, carbs, fat } = ingredient;
  return calories === null || protein === null || carbs === null || fat === null ? null : { calories, protein, carbs, fat };
}

function missingReason(ingredient: Ingredient | null, problem: LookupProblem) {
  if (ingredient && ingredient.category !== null && ingredient.fdcId === null) return "too general to count, so name the exact type";
  if (ingredient?.lookedUpAt) return "USDA has no exact match";
  if (ingredient?.fdcId || ingredient === null) {
    if (problem === "down") return "not looked up yet, because USDA didn't answer";
    if (problem !== null) return "not looked up yet";
  }
  return "not recognized";
}

/** Adds up what can be counted. Everything else is left out and listed with the reason. */
export function addUp(recipe: RecipeLine[], ingredients: (Ingredient | null)[], servings: number, problem: LookupProblem = null): Totals {
  const sum: Nutrients = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const lines = recipe.map(({ originalText, name, quantity, unit }, index): CountedLine => {
    const ingredient = ingredients[index];
    const line = { text: originalText, name, ingredient };
    const per100 = nutrientsOf(ingredient);
    if (!ingredient || !per100) return { ...line, status: "not counted", detail: missingReason(ingredient, problem) };

    // Salt and water have none of the four, so any amount adds exactly nothing.
    if (NUTRIENTS.every((nutrient) => per100[nutrient] === 0)) return { ...line, status: "counted", detail: `adds nothing, USDA: ${ingredient.foodName}` };

    const weighed = toGrams(quantity, unit, ingredient);
    if ("reason" in weighed) return { ...line, status: "not counted", detail: weighed.reason };
    for (const nutrient of NUTRIENTS) sum[nutrient] += (per100[nutrient] * weighed.grams) / 100;
    const grams = weighed.grams < 10 ? Math.round(weighed.grams * 10) / 10 : Math.round(weighed.grams);
    return {
      ...line,
      status: weighed.estimated ? "estimated" : "counted",
      detail: `${weighed.estimated ? "about " : ""}${grams.toLocaleString("en-US")} g, USDA: ${ingredient.foodName}`,
    };
  });

  const count = (status: CountedLine["status"]) => lines.filter((line) => line.status === status).length;
  const notCounted = count("not counted");
  const counted = lines.length - notCounted;
  const perServing = Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient, sum[nutrient] / servings])) as Nutrients;
  return { lines, counted, estimated: count("estimated"), notCounted, recipe: counted ? sum : null, perServing: counted ? perServing : null };
}
