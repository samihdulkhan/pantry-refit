import { describe, expect, it } from "vitest";
import { parseAmount } from "@/lib/recipe-input";
import { scaleAmount } from "@/lib/refit/scale";
import { unitFactor } from "@/lib/units";

const scale = (amount: string, unit: string, from: number, to: number) => {
  const result = scaleAmount(amount, unit, from, to);
  return result && `${result.rounded ? "about " : ""}${result.amount} ${result.unit}`.trim();
};

describe("scaling amounts", () => {
  it.each([
    ["1/3", "cup", 4, 8, "2/3 cup"],
    ["1/3", "cup", 1, 3, "1 cup"],
    ["1 1/2", "cup", 2, 3, "2 1/4 cup"],
    ["2", "cup", 4, 1, "1/2 cup"],
    ["1", "", 4, 6, "1 1/2"],
    ["3", "clove", 2, 1, "1 1/2 clove"],
    ["1.5", "cup", 2, 4, "3 cup"],
    ["2", "sprigs", 4, 8, "4 sprigs"],
    ["1", "cup", 3, 4, "1 1/3 cup"],
  ])("%s %s from %i to %i servings is %s", (amount, unit, from, to, expected) => {
    expect(scale(amount, unit, from, to)).toBe(expected);
  });

  it("keeps metric amounts as decimals", () => {
    expect(scale("250", "g", 4, 6)).toBe("375 g");
    expect(scale("1", "liter", 4, 2)).toBe("0.5 liter");
    expect(scale("100", "g", 3, 2)).toBe("about 66.67 g");
  });

  it("marks an amount as rounded only when it isn't exact", () => {
    expect(scale("1", "cup", 5, 3)).toBe("0.6 cup");
    expect(scale("2", "", 7, 1)).toBe("about 0.29");
    expect(scale("1/8", "tsp", 9, 5)).toBe("about 0.069 tsp");
  });

  it("changes nothing when the servings stay the same", () => {
    expect(scaleAmount("16", "tbsp", 4, 4)).toEqual({ amount: "16", unit: "tbsp", rounded: false, sameAs: null });
    expect(scale("2", "cups", 4, 4)).toBe("2 cups");
  });

  it("reads other spellings of a unit, so half of 2 cups is 1 cup", () => {
    expect(scale("2", "cups", 4, 2)).toBe("1 cup");
    expect(scale("2", "Tablespoons", 1, 2)).toBe("1/4 cup");
  });

  it("returns nothing for an amount too small or too large to save", () => {
    expect(scaleAmount("0.01", "g", 100, 1)).toBeNull();
    expect(scaleAmount("100000", "g", 1, 2)).toBeNull();
    expect(scaleAmount("", "cup", 1, 2)).toBeNull();
    expect(scaleAmount("some", "cup", 1, 2)).toBeNull();
  });

  it("stays right for fractions with very long numbers", () => {
    const result = scaleAmount("333333333/666666667", "cup", 1, 2)!;
    expect(parseAmount(result.amount)).toBeCloseTo(1, 2);
  });
});

describe("handier units", () => {
  it.each([
    ["1/4", "cup", 4, 2, "2 tbsp", "1/8 cup"],
    ["1", "tbsp", 2, 1, "1 1/2 tsp", "1/2 tbsp"],
    ["2", "tsp", 2, 6, "2 tbsp", "6 tsp"],
    ["2", "tbsp", 1, 4, "1/2 cup", "8 tbsp"],
    ["1/4", "lb", 2, 1, "2 oz", "1/8 lb"],
    ["12", "oz", 2, 4, "1 1/2 lb", "24 oz"],
  ])("%s %s from %i to %i servings is %s, the same as %s", (amount, unit, from, to, expected, sameAs) => {
    expect(scale(amount, unit, from, to)).toBe(expected);
    expect(scaleAmount(amount, unit, from, to)!.sameAs).toBe(sameAs);
  });

  it("keeps the unit when no other one is both exact and easy to measure", () => {
    expect(scale("5", "tbsp", 2, 2)).toBe("5 tbsp");
    expect(scale("1/3", "cup", 2, 1)).toBe("1/6 cup");
    expect(scale("5", "tbsp", 1, 1)).toBe("5 tbsp");
    expect(scale("2 1/2", "tbsp", 1, 2)).toBe("5 tbsp");
  });

  it("never turns volume into weight, or a can into anything else", () => {
    for (const unit of ["can", "package", "piece", "pinch", "clove", "", "fl oz"]) expect(scaleAmount("1", unit, 8, 1)!.unit).toBe(unit);
  });

  it("every unit change is exactly the same amount", () => {
    for (const unit of ["tsp", "tbsp", "cup", "oz", "lb"]) {
      for (const amount of ["1/4", "1/3", "1/2", "2/3", "3/4", "1", "1 1/2", "2", "3", "5"]) {
        for (let from = 1; from <= 12; from++) for (let to = 1; to <= 12; to++) {
          const result = scaleAmount(amount, unit, from, to);
          if (!result) throw new Error(`${amount} ${unit} ${from} ${to}`);
          const exact = (parseAmount(amount)! * to) / from;
          const got = parseAmount(result.amount)! * unitFactor(result.unit, unit)!;
          // Amounts are stored to three decimals, and rounded ones to two.
          const allowed = (result.rounded ? 0.0056 : 0.0006) * unitFactor(result.unit, unit)! + (0.0005 * to) / from;
          expect(Math.abs(got - exact), `${amount} ${unit} from ${from} to ${to} became ${result.amount} ${result.unit}`).toBeLessThanOrEqual(allowed);
        }
      }
    }
  });
});
