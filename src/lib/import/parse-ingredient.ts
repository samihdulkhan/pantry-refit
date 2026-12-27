import { parseAmount } from "@/lib/recipe-input";
import { TO_TASTE } from "@/lib/units";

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

const FRACTIONS: Record<string, string> = {
  "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅕": "1/5", "⅖": "2/5", "⅗": "3/5", "⅘": "4/5",
  "⅙": "1/6", "⅚": "5/6", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
};

export type ParsedIngredient = {
  /** The site's own line, shown beside the parsed values. */
  original: string;
  amount: string;
  unit: string;
  name: string;
  /** True when the line was kept whole because it could not be read with confidence. */
  unclear: boolean;
};

/** Splits a plain text line such as "1 ½ cups flour". Keeps the whole line as the name rather than guess. */
export function parseIngredient(original: string): ParsedIngredient {
  const unclear = { original, amount: "", unit: "", name: original, unclear: true };
  const line = original
    // Only the leading amount changes. Fractions later in the line stay as the site wrote them.
    .replace(/^(\d*)\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/, (_whole, digits, fraction) => `${digits} ${FRACTIONS[fraction]} `)
    .replace(/^([\d ]+)⁄/, "$1/")
    .replace(/\s+/g, " ")
    .trim();

  const toTaste = /^([^\d]+?),? to taste$/i.exec(line);
  if (toTaste) return { original, amount: "", unit: TO_TASTE, name: toTaste[1], unclear: false };

  const amount = /^(?:\d+ \d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)/.exec(line)?.[0];
  if (!amount || parseAmount(amount) === null) return unclear;
  let rest = line.slice(amount.length).trim();
  // Ranges, sums and sizes: "2 to 3 eggs", "1-inch piece", "1 14-oz can", "1,000 g".
  const notOneAmount = /^(?:[-–—+×/,.%"″'’\d]|(?:to|or|and|plus|x)\b)/i;
  if (notOneAmount.test(rest)) return unclear;

  const word = /^(?:fl\.? oz|fluid ounces?|[a-z]+)(?![a-z'’-])/i.exec(rest)?.[0];
  // "T", "t" and "c" mean different things to different writers.
  if (word && /^[tc]$/i.test(word)) return unclear;
  const unit = word && UNIT_BY_WORD.get(word.toLowerCase().replace(".", ""));
  if (unit) {
    rest = rest.slice(word.length).replace(/^\./, "").trim();
    if (notOneAmount.test(rest)) return unclear;
    rest = rest.replace(/^of /i, "");
  }
  return rest ? { original, amount, unit: unit ?? "", name: rest, unclear: false } : unclear;
}
