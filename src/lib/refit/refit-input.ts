import { z } from "zod";
import { ingredientSchema, recipeInputSchema } from "@/lib/recipe-input";
import { TO_TASTE } from "@/lib/units";

/** A replacement for one ingredient. Its amount is for the original servings, and is scaled with the rest. */
const swapSchema = ingredientSchema
  .safeExtend({ ingredientId: z.string().min(1).max(50) })
  .refine(({ amount, unit }) => amount !== "" || unit === TO_TASTE, "Enter an amount for each replacement, or choose to taste");

export const refitInputSchema = z.object({
  servings: recipeInputSchema.shape.servings,
  swaps: z.array(swapSchema).max(100).refine((swaps) => new Set(swaps.map((swap) => swap.ingredientId)).size === swaps.length, "Swap each ingredient only once"),
});

export const refitSaveSchema = refitInputSchema.extend({
  title: recipeInputSchema.shape.title,
  /** The version of the original that was previewed. */
  version: z.iso.datetime("Preview the changes first"),
});

export type RefitInput = z.infer<typeof refitInputSchema>;
export type RefitSave = z.infer<typeof refitSaveSchema>;
