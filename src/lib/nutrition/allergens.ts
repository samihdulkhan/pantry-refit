/** The FDA's nine major food allergens. */
export const ALLERGENS = ["milk", "eggs", "fish", "shellfish", "tree nuts", "peanuts", "wheat", "soy", "sesame"] as const;

export type Allergen = (typeof ALLERGENS)[number];
