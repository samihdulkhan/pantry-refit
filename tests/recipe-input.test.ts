import { describe, expect, it } from "vitest";
import { parseAmount, recipeInputSchema } from "@/lib/recipe-input";

describe("parseAmount", () => {
  it.each([["2", 2], ["1.5", 1.5], [".5", 0.5], ["1/2", 0.5], ["1 1/2", 1.5], ["1/3", 0.333]])("reads %s", (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each(["", "0", "-1", "1/0", "0.0001", "a few", "2-3", "1e9"])("rejects %j", (text) => {
    expect(parseAmount(text)).toBeNull();
  });
});

describe("recipeInputSchema", () => {
  const valid = { title: "Toast", servings: 1, ingredients: [{ amount: "", unit: "", name: "bread" }], steps: ["Toast it."] };

  it("accepts an ingredient with no amount", () => {
    expect(recipeInputSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ["blank title", { title: "  " }],
    ["zero servings", { servings: 0 }],
    ["part servings", { servings: 1.5 }],
    ["no ingredients", { ingredients: [] }],
    ["unreadable amount", { ingredients: [{ amount: "some", unit: "", name: "bread" }] }],
    ["no steps", { steps: [] }],
  ])("rejects %s", (_name, change) => {
    expect(recipeInputSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
