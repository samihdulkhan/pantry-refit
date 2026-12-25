import { z } from "zod";

/** Reads "2", "1.5", "1/2" or "1 1/2". Returns null if it is anything else. */
export function parseAmount(text: string): number | null {
  const match = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(text);
  let value: number;
  if (match) value = Number(match[1] ?? 0) + Number(match[2]) / Number(match[3]);
  else if (/^(\d+\.?\d*|\.\d+)$/.test(text)) value = Number(text);
  else return null;

  // Stored with three decimal places.
  const rounded = Math.round(value * 1000) / 1000;
  return rounded > 0 && rounded <= 100_000 ? rounded : null;
}

const ingredientSchema = z.object({
  amount: z
    .string()
    .trim()
    .max(20)
    .refine((text) => text === "" || parseAmount(text) !== null, "Use an amount like 2, 1.5 or 1 1/2"),
  unit: z.string().trim().max(30),
  name: z.string().trim().min(1, "Every ingredient needs a name").max(200),
});

export const recipeInputSchema = z.object({
  title: z.string().trim().min(1, "Add a title").max(200),
  servings: z.number("Servings must be a number").int("Servings must be a whole number").min(1, "Servings must be at least 1").max(100),
  ingredients: z.array(ingredientSchema).min(1, "Add at least one ingredient").max(100),
  steps: z.array(z.string().trim().min(1).max(2000)).min(1, "Add at least one step").max(100),
});

export type RecipeInput = z.infer<typeof recipeInputSchema>;
