import { expiryStatus, formatDate } from "@/lib/expiry";
import type { PantryInput } from "@/lib/pantry-input";
import { parseAmount } from "@/lib/recipe-input";
import { displayUnit, TO_TASTE, unitFactor } from "@/lib/units";

// Compares a recipe with the pantry using fixed rules. When a rule can't be sure, it says so.

export type RecipeNeed = { name: string; amount: string; unit: string };

export type Match = {
  status: "have" | "partial" | "missing" | "check";
  /** What the pantry has, in plain words. */
  notes: string[];
  /** What to put on the shopping list, or null when there is enough. */
  toBuy: (RecipeNeed & { note: string | null }) | null;
};

// Words that only describe preparation. "ground", "dried" or "crushed" can mean a different product, so they are not here.
export const PREPARATION = new Set((
  "chopped diced sliced minced drained rinsed peeled halved quartered cubed grated shredded divided melted softened beaten " +
  "packed sifted trimmed thawed seeded cored torn crumbled mashed juiced finely roughly coarsely thinly freshly lightly and"
).split(" "));

function singular(word: string) {
  if (word.length <= 3 || /(?:ss|us|is)$/.test(word)) return word;
  if (/^(?:leaves|loaves)$/.test(word)) return word.replace("ves", "f");
  // "berry" and "berries", but also "cookie" and "cookies".
  if (/ies?$/.test(word)) return word.replace(/ies?$/, "y");
  if (/(?:oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** The ingredient without a site's price, preparation words or "to taste", such as "Onions" for "Onions, finely chopped". */
export function productName(name: string) {
  return name
    // Some sites put their own price in the line, such as "olive oil ($0.10)".
    .replace(/\(\$[\d.]+\)/g, " ")
    .replace(/,? to taste\s*$/i, "")
    .split(",")
    .filter((part, index) => index === 0 || !part.toLowerCase().split(/[\s\-–]+/).filter(Boolean).every((word) => PREPARATION.has(word)))
    .join(",")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Onions, finely chopped" and "onion" both become "onion". Any other difference is kept. */
export function nameKey(name: string) {
  return productName(name).toLowerCase().replace(/’/g, "'").split(/[\s,\-–]+/).filter(Boolean).map(singular).join(" ");
}

/** True when one name has every word of the other, such as "rice" and "long-grain rice". */
export function similar(a: string, b: string) {
  const [short, long] = [a.split(" "), b.split(" ")].sort((x, y) => x.length - y.length);
  return short[0] !== "" && short.every((word) => long.includes(word));
}

/** Rounded up to two decimals, so a shortfall is never understated. */
function roundUp(value: number) {
  return String(Math.ceil(value * 100 - 1e-6) / 100);
}

export function amountText(amount: string, unit: string) {
  return [amount, displayUnit(unit, parseAmount(amount))].filter(Boolean).join(" ");
}

/** Returns one result per ingredient, in the same order. */
export function matchPantry(needs: RecipeNeed[], pantry: PantryInput[], currentDate: string): Match[] {
  const stock = pantry.map((item) => {
    const quantity = parseAmount(item.quantity) ?? 0;
    return {
      ...item,
      key: nameKey(item.name),
      text: amountText(item.quantity, item.unit),
      expired: expiryStatus(item.expiresOn, currentDate) === "expired",
      quantity,
      // Goes down as ingredients use it, so the same stock never counts twice.
      left: quantity,
    };
  });

  return needs.map((need) => {
    const key = nameKey(need.name);
    const sameName = stock.filter((item) => item.key === key);
    const usable = sameName.filter((item) => !item.expired);
    const notes = sameName
      .filter((item) => item.expired)
      .map((item) => `Your ${item.name} (${item.text}) expired ${formatDate(item.expiresOn ?? "")}, so it isn't counted.`);

    const unit = need.unit === TO_TASTE ? "" : need.unit;
    const buyAll = (note: string | null = null) => ({ name: need.name, amount: need.amount, unit, note });

    if (usable.length === 0) {
      const names = stock.filter((item) => !item.expired && similar(item.key, key)).map((item) => item.name);
      if (sameName.length === 0 && names.length > 0) {
        notes.push(`You have ${[...new Set(names)].join(", ")}. If that is the same thing, give both the same name.`);
      }
      return { status: "missing", notes, toBuy: buyAll() };
    }

    const have = usable.map((item) => item.text).join(" + ");
    const needed = parseAmount(need.amount);
    if (needed === null) return { status: "have", notes: [`You have ${have}. Amount not checked.`, ...notes], toBuy: null };

    const comparable = usable.flatMap((item) => {
      const factor = unitFactor(item.unit, unit);
      return factor === null ? [] : [{ item, factor }];
    });
    const available = comparable.reduce((sum, { item, factor }) => sum + item.left * factor, 0);
    // Amounts are stored to three decimals, so three 1/3 cups must still make 1 cup.
    const rounding = comparable.reduce((sum, { factor }) => sum + 0.0005 * factor, 0.0005);
    const enough = available + rounding >= needed;

    if (!enough && comparable.length < usable.length) {
      const reason = `can't be compared with ${amountText(need.amount, unit)}${unit ? "" : " (no unit)"}`;
      return {
        status: "check",
        notes: [`You have ${have}, which ${reason}.`, ...notes],
        toBuy: buyAll(`You have ${have} at home, which ${reason}. Check before buying.`),
      };
    }

    const converted = comparable.some(({ factor }) => factor !== 1);
    const total = comparable.reduce((sum, { item, factor }) => sum + item.quantity * factor, 0);
    const conversion = converted ? ` (about ${amountText(String(Math.round(total * 100) / 100), unit)})` : "";
    const used = comparable.some(({ item }) => item.left < item.quantity);
    let remaining = needed;
    for (const { item, factor } of comparable) {
      const taken = Math.min(item.left, remaining / factor);
      item.left -= taken;
      remaining -= taken * factor;
    }

    const counted = comparable.map(({ item }) => item.text).join(" + ");
    const stockNote = `You have ${counted}${conversion}.${used ? " Another ingredient line uses some of it." : ""}`;
    if (enough) return { status: "have", notes: [stockNote, ...notes], toBuy: null };

    const short = roundUp(needed - available);
    return {
      status: available > 0 ? "partial" : "missing",
      notes: [`${stockNote} Short ${amountText(short, unit)}.`, ...notes],
      toBuy: { name: need.name, amount: short, unit, note: null },
    };
  });
}
