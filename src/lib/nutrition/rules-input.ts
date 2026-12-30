import { z } from "zod";
import { nameKey } from "@/lib/matching";
import { ALLERGENS } from "@/lib/nutrition/allergens";

export const MAX_EXCLUDED = 50;

const calories = z.number("Calories must be a number").int("Calories must be a whole number").min(1, "Calories must be at least 1").max(20_000, "Keep calories under 20,000");
const grams = z.number("Limits must be a number of grams").int("Limits must be whole grams").min(0, "Limits can't be negative").max(2_000, "Keep limits under 2,000 grams");

const excluded = z.string().trim().max(60, "Keep each excluded ingredient under 60 characters")
  .refine((text) => /\p{L}/u.test(nameKey(text)), "Every excluded ingredient needs a name")
  // Barley and rye contain gluten too, and nothing here checks for them.
  .refine((text) => !nameKey(text).split(" ").includes("gluten"), "Gluten can't be checked yet. Choose Wheat instead, and check labels for barley and rye yourself");

/** Always the full set of rules. It replaces what was saved before. */
export const nutritionRulesSchema = z.strictObject({
  calories: z.strictObject({ amount: calories, per: z.enum(["meal", "day"], "Choose per meal or per day") }).nullable(),
  // The most a serving may have, in grams.
  protein: grams.nullable(),
  carbs: grams.nullable(),
  fat: grams.nullable(),
  allergens: z.array(z.enum(ALLERGENS, "Choose allergens from the list")).max(ALLERGENS.length).transform((list) => ALLERGENS.filter((allergen) => list.includes(allergen))),
  // "Onion" and "onions" are the same, so only the first is kept.
  excluded: z.array(excluded).max(MAX_EXCLUDED, `Keep it to ${MAX_EXCLUDED} excluded ingredients`)
    .transform((list) => list.filter((text, index) => list.findIndex((other) => nameKey(other) === nameKey(text)) === index)),
});

export type NutritionRules = z.infer<typeof nutritionRulesSchema>;
