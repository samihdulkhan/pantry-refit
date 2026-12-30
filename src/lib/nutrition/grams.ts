import { displayUnit, knownUnit, TO_TASTE, unitFactor } from "@/lib/units";

export type Weights = { name: string; gramsPerMl: number | null; gramsPerPiece: number | null };
export type Weighed = { grams: number; estimated: boolean } | { reason: string };

/** Turns an amount into grams. A weight converts exactly; anything else uses the ingredient's stored weight and is an estimate. */
export function toGrams(quantity: number | null, unit: string, ingredient: Weights): Weighed {
  if (quantity === null || unit === TO_TASTE) return { reason: "no amount given" };

  const weight = unitFactor(unit, "g");
  if (weight !== null) return { grams: quantity * weight, estimated: false };

  const volume = unitFactor(unit, "ml");
  if (volume !== null) {
    return ingredient.gramsPerMl === null
      ? { reason: `no known weight for a ${unit} of it` }
      : { grams: quantity * volume * ingredient.gramsPerMl, estimated: true };
  }

  const word = knownUnit(unit) ?? unit;
  const pieces = word === "" || word === "piece" || (word === "clove" && ingredient.name === "garlic");
  if (pieces) {
    return ingredient.gramsPerPiece === null
      ? { reason: "no known weight for one" }
      : { grams: quantity * ingredient.gramsPerPiece, estimated: true };
  }
  return { reason: `no known weight for "${displayUnit(unit, quantity)}"` };
}
