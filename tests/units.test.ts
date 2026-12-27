import { describe, expect, it } from "vitest";
import { ingredientText, recipeInputSchema, typedAmount } from "@/lib/recipe-input";
import { isCustomUnit, UNITS } from "@/lib/units";

describe("units", () => {
  it("offers every common unit", () => {
    expect(UNITS).toEqual(expect.arrayContaining([
      "tsp", "tbsp", "cup", "fl oz", "oz", "lb", "g", "kg", "ml", "liter",
      "piece", "clove", "can", "package", "pinch", "to taste",
    ]));
  });

  it("treats only unlisted units as custom", () => {
    expect(["cups", "sprigs"].map(isCustomUnit)).toEqual([true, true]);
    expect(["", "cup", "to taste"].map(isCustomUnit)).toEqual([false, false, false]);
  });
});

describe("ingredientText", () => {
  it.each([
    ["1", "cup", "rice", "1 cup rice"],
    ["1/2", "cup", "rice", "1/2 cup rice"],
    ["1 1/2", "cup", "rice", "1 1/2 cups rice"],
    ["2", "pinch", "salt", "2 pinches salt"],
    ["2", "tbsp", "oil", "2 tbsp oil"],
    ["2", "cans", "beans", "2 cans beans"],
    ["2", "", "eggs", "2 eggs"],
    ["", "to taste", "salt", "salt to taste"],
  ])("writes %j %j %j as %j", (amount, unit, name, text) => {
    expect(ingredientText({ amount, unit, name })).toBe(text);
  });
});

describe("typedAmount", () => {
  it.each([
    ["1/3 cup rice", 0.333, "1/3"],
    ["1 1/2 cups rice", 1.5, "1 1/2"],
    [".5 cup rice", 0.5, ".5"],
    ["2 1/2-inch steaks", 2, "2"],
    ["salt to taste", null, ""],
    ["rice", 3, "3"],
  ])("reads %j", (text, quantity, amount) => {
    expect(typedAmount(text, quantity)).toBe(amount);
  });
});

it("rejects an amount with to taste", () => {
  const recipe = (amount: string) => ({ title: "Soup", servings: 1, steps: ["Cook."], ingredients: [{ amount, unit: "to taste", name: "salt" }] });
  expect(recipeInputSchema.safeParse(recipe("")).success).toBe(true);
  expect(recipeInputSchema.safeParse(recipe("1")).success).toBe(false);
});
