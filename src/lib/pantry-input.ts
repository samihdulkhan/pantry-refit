import { z } from "zod";
import { parseAmount } from "@/lib/recipe-input";
import { TO_TASTE } from "@/lib/units";

export const LOCATIONS = { PANTRY: "Pantry", FRIDGE: "Fridge", FREEZER: "Freezer" } as const;

export const pantryInputSchema = z.object({
  name: z.string().trim().min(1, "Add a name").max(200),
  quantity: z
    .string()
    .trim()
    .max(20)
    .refine((text) => parseAmount(text) !== null, "Enter a quantity above zero, like 2, 1.5 or 1 1/2"),
  unit: z.string().trim().max(30).refine((unit) => unit !== TO_TASTE, "Pantry items need a measurable unit"),
  location: z.enum(["PANTRY", "FRIDGE", "FREEZER"], "Choose where it is stored"),
  expiresOn: z.iso.date("Enter a real expiry date").nullable(),
});

export type PantryInput = z.infer<typeof pantryInputSchema>;
