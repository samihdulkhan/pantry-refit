export const TO_TASTE = "to taste";

/** The units offered in the recipe form. Anything else is a custom unit. */
export const UNITS = [
  "tsp", "tbsp", "cup", "fl oz", "oz", "lb", "g", "kg", "ml", "liter",
  "piece", "clove", "can", "package", "pinch", TO_TASTE,
];

const PLURALS: Record<string, string> = {
  cup: "cups",
  liter: "liters",
  piece: "pieces",
  clove: "cloves",
  can: "cans",
  package: "packages",
  pinch: "pinches",
};

export function isCustomUnit(unit: string) {
  return unit !== "" && !UNITS.includes(unit);
}

/** "cup" becomes "cups" above 1. Abbreviations and custom units never change. */
export function displayUnit(unit: string, quantity: number | null) {
  return quantity !== null && quantity > 1 ? (PLURALS[unit] ?? unit) : unit;
}
