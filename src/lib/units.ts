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

const UNIT_WORDS: Record<string, string[]> = {
  tsp: ["tsp", "tsps", "teaspoon", "teaspoons"],
  tbsp: ["tbsp", "tbsps", "tbs", "tablespoon", "tablespoons"],
  cup: ["cup", "cups"],
  "fl oz": ["fl oz", "fluid ounce", "fluid ounces"],
  oz: ["oz", "ounce", "ounces"],
  lb: ["lb", "lbs", "pound", "pounds"],
  g: ["g", "gram", "grams"],
  kg: ["kg", "kgs", "kilogram", "kilograms"],
  ml: ["ml", "mls", "milliliter", "milliliters", "millilitre", "millilitres"],
  liter: ["l", "liter", "liters", "litre", "litres"],
  piece: ["piece", "pieces"],
  clove: ["clove", "cloves"],
  can: ["can", "cans"],
  package: ["package", "packages", "pkg", "pkgs"],
  pinch: ["pinch", "pinches"],
};
const UNIT_BY_WORD = new Map(Object.entries(UNIT_WORDS).flatMap(([unit, words]) => words.map((word) => [word, unit] as const)));

/** Reads any spelling of a unit in the list, such as "Tablespoons" for "tbsp". */
export function knownUnit(word: string) {
  return UNIT_BY_WORD.get(word.toLowerCase());
}

// US kitchen measures, in milliliters and grams. These are exact definitions, not estimates.
const VOLUME: Record<string, number> = { tsp: 4.92892159375, tbsp: 14.78676478125, "fl oz": 29.5735295625, cup: 236.5882365, ml: 1, liter: 1000 };
const WEIGHT: Record<string, number> = { oz: 28.349523125, lb: 453.59237, g: 1, kg: 1000 };

/**
 * How many `to` make one `from`, or null if they can't be compared.
 * Volume never becomes weight, and a can, package or piece only equals itself.
 */
export function unitFactor(from: string, to: string) {
  const a = knownUnit(from) ?? from.toLowerCase();
  const b = knownUnit(to) ?? to.toLowerCase();
  if (a === b) return 1;
  for (const table of [VOLUME, WEIGHT]) if (Object.hasOwn(table, a) && Object.hasOwn(table, b)) return table[a] / table[b];
  return null;
}
