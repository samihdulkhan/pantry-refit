import { parseAmount } from "@/lib/recipe-input";
import { displayUnit, knownUnit } from "@/lib/units";

// Scales amounts with whole-number fractions, so 1/3 cup doubled is exactly 2/3 cup.

type Fraction = { top: number; bottom: number };

export type Scaled = {
  amount: string;
  unit: string;
  /** True when the exact amount has no clean way to write it. */
  rounded: boolean;
  /** The same amount in the recipe's own unit, when the unit changed. */
  sameAs: string | null;
};

function fraction(top: number, bottom: number): Fraction {
  let [a, b] = [top, bottom];
  while (b) [a, b] = [b, a % b];
  return { top: top / a, bottom: bottom / a };
}

/** Reads an amount that `parseAmount` accepts. */
function toFraction(amount: string, value: number): Fraction {
  const match = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(amount);
  if (match) {
    const [whole, top, bottom] = [Number(match[1] ?? 0), Number(match[2]), Number(match[3])];
    // Servings go up to 100 and units convert by up to 48. Past that, whole numbers stop being exact.
    if (Number.isSafeInteger((whole * bottom + top) * 4800) && Number.isSafeInteger(bottom * 4800)) return fraction(whole * bottom + top, bottom);
  }
  return fraction(Math.round(value * 1000), 1000);
}

const METRIC = new Set(["g", "kg", "ml", "liter"]);
/** The fractions a cook would recognize. */
const CLEAN = new Set([1, 2, 3, 4, 6, 8]);

function write({ top, bottom }: Fraction, unit: string): { text: string; rounded: boolean } {
  if (CLEAN.has(bottom) && !METRIC.has(unit)) {
    const whole = Math.floor(top / bottom);
    const rest = top % bottom;
    return { text: [whole || "", rest ? `${rest}/${bottom}` : ""].filter(Boolean).join(" "), rounded: false };
  }
  const value = top / bottom;
  if (1000 % bottom === 0) return { text: String(value), rounded: false };
  const places = value < 0.1 ? 1000 : 100;
  return { text: String(Math.round(value * places) / places), rounded: true };
}

// What each unit is comfortable to measure in. `size` is how many of the smallest unit it holds, which is always exact.
type Measure = { unit: string; size: number; min: number; below: number; bottoms: number[] };
const LADDERS: Measure[][] = [
  [
    { unit: "tsp", size: 1, min: 1 / 8, below: 3, bottoms: [1, 2, 4, 8] },
    { unit: "tbsp", size: 3, min: 1, below: 4, bottoms: [1, 2] },
    { unit: "cup", size: 48, min: 1 / 4, below: Infinity, bottoms: [1, 2, 3, 4] },
  ],
  [
    { unit: "oz", size: 1, min: 1 / 4, below: 16, bottoms: [1, 2, 4] },
    { unit: "lb", size: 16, min: 1 / 4, below: Infinity, bottoms: [1, 2, 3, 4] },
  ],
];

/** Moves to a handier unit, such as 1/8 cup to 2 tbsp, but only when the result is exact. */
function handier(amount: Fraction, unit: string): { amount: Fraction; unit: string } {
  const ladder = LADDERS.find((measures) => measures.some((measure) => measure.unit === unit));
  const current = ladder?.find((measure) => measure.unit === unit);
  if (!ladder || !current) return { amount, unit };
  const fits = ({ top, bottom }: Fraction, { min, below, bottoms }: Measure) => bottoms.includes(bottom) && top / bottom >= min && top / bottom < below;
  if (fits(amount, current)) return { amount, unit };
  for (const measure of ladder) {
    const converted = fraction(amount.top * current.size, amount.bottom * measure.size);
    if (fits(converted, measure)) return { amount: converted, unit: measure.unit };
  }
  return { amount, unit };
}

/** Scales an amount from one number of servings to another. Returns null if the result is too small or too large to save. */
export function scaleAmount(amount: string, unit: string, from: number, to: number): Scaled | null {
  if (from === to) return { amount, unit, rounded: false, sameAs: null };
  const value = parseAmount(amount);
  if (value === null) return null;
  const start = toFraction(amount, value);
  const exact = fraction(start.top * to, start.bottom * from);
  // "cups" becomes "cup", so half of it isn't "1 cups".
  const own = knownUnit(unit) ?? unit;
  const best = handier(exact, own);
  const { text, rounded } = write(best.amount, best.unit);
  if (parseAmount(text) === null) return null;
  const inOwnUnit = write(exact, own);
  const sameAs = best.unit === own || inOwnUnit.rounded ? null : `${inOwnUnit.text} ${displayUnit(own, exact.top / exact.bottom)}`;
  return { amount: text, unit: best.unit, rounded, sameAs };
}
