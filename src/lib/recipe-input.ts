import { z } from "zod";
import { displayUnit, TO_TASTE } from "@/lib/units";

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

/** The line shown on the recipe page, such as "1 1/2 cups rice" or "salt to taste". */
export function ingredientText({ amount, unit, name }: RecipeInput["ingredients"][number]) {
  if (unit === TO_TASTE) return `${name} ${TO_TASTE}`;
  return [amount, displayUnit(unit, parseAmount(amount)), name].filter(Boolean).join(" ");
}

/** Finds the amount as the user typed it ("1/3"), because the saved quantity is rounded (0.333). */
export function typedAmount(originalText: string, quantity: number | null) {
  if (quantity === null) return "";
  // Try "1 1/2" before "1", and only accept text that means the saved quantity.
  for (const pattern of [/^\d+\s+\d+\/\d+/, /^\d+\/\d+/, /^[\d.]+/]) {
    const text = pattern.exec(originalText)?.[0];
    if (text && parseAmount(text) === quantity) return text;
  }
  return String(quantity);
}

export const ingredientSchema = z.object({
  amount: z
    .string()
    .trim()
    .max(20)
    .refine((text) => text === "" || parseAmount(text) !== null, "Use an amount like 2, 1.5 or 1 1/2"),
  unit: z.string().trim().max(30),
  name: z.string().trim().min(1, "Every ingredient needs a name").max(200),
}).refine(({ amount, unit }) => unit !== TO_TASTE || amount === "", "Leave the amount empty when the unit is to taste");

// JPEG files start with the bytes FF D8 FF, which is "/9j/" in base64.
const photoSchema = z
  .string()
  .max(3_000_000, "That picture is too large")
  .refine((text) => text.startsWith("/9j/") && z.base64().safeParse(text).success, "That picture could not be read");

export const recipeInputSchema = z.object({
  title: z.string().trim().min(1, "Add a title").max(200),
  description: z.string().trim().max(2000, "Keep the description under 2,000 characters").optional(),
  // Only used when a recipe is first saved. Editing never changes it.
  sourceUrl: z.url({ protocol: /^https?$/, error: "The source must be a website link" }).max(2000).optional(),
  servings: z.number("Servings must be a number").int("Servings must be a whole number").min(1, "Servings must be at least 1").max(100, "Servings can be at most 100"),
  // As written, such as "Prep 10 min, cook 30 min".
  time: z.string().trim().max(100, "Keep the time under 100 characters").optional(),
  ingredients: z.array(ingredientSchema).min(1, "Add at least one ingredient").max(100),
  steps: z.array(z.string().trim().min(1).max(2000)).min(1, "Add at least one step").max(100),
  // A base64 JPEG. Leave it out to keep the saved picture, or send null to remove it.
  photo: photoSchema.nullable().optional(),
});

export type RecipeInput = z.infer<typeof recipeInputSchema>;
