import { describe, expect, it } from "vitest";
import { STARTER_INGREDIENTS } from "@/data/ingredients";
import type { Ingredient } from "@/generated/prisma/client";
import { nameKey } from "@/lib/matching";
import { toGrams } from "@/lib/nutrition/grams";
import { plainName, starterFor } from "@/lib/nutrition/ingredients";
import { addUp } from "@/lib/nutrition/totals";

const row = (name: string, values: Partial<Ingredient> = {}): Ingredient => ({
  id: name, key: name, name, aliases: [], category: "vegetable", gramsPerMl: null, gramsPerPiece: null, fdcId: 1, foodName: `${name}, raw`,
  calories: 100, protein: 10, carbs: 20, fat: 5, lookedUpAt: new Date(), allergens: [], allergensVerified: true, updatedAt: new Date(), ...values,
});
const line = (quantity: number | null, unit: string, name: string) => ({ originalText: `${quantity ?? ""} ${unit} ${name}`.trim(), name, quantity, unit });

describe("converting to grams", () => {
  const onion = row("onion", { gramsPerMl: 160 / 236.5882365, gramsPerPiece: 110 });

  it.each([[2, "g", 2], [1, "kg", 1000], [1, "oz", 28.349523125], [1.5, "lb", 680.388555], [2, "pounds", 907.18474]])("converts %s %s exactly", (quantity, unit, grams) => {
    const result = toGrams(quantity, unit, onion);
    expect(result).toEqual({ grams: expect.closeTo(grams, 6), estimated: false });
  });

  it.each([[1, "cup", 160], [2, "cups", 320], [1, "tbsp", 10], [3, "tsp", 10], [236.5882365, "ml", 160], [1, "", 110], [2, "piece", 220]])("estimates %s %s from the stored weight", (quantity, unit, grams) => {
    expect(toGrams(quantity, unit, onion)).toEqual({ grams: expect.closeTo(grams, 6), estimated: true });
  });

  it("only knows a clove of garlic", () => {
    expect(toGrams(2, "clove", row("garlic", { gramsPerPiece: 3 }))).toEqual({ grams: 6, estimated: true });
    expect(toGrams(2, "clove", onion)).toHaveProperty("reason");
  });

  it.each([[null, ""], [null, "to taste"], [1, "can"], [1, "package"], [1, "pinch"], [2, "sprigs"]])("never guesses a weight for %s %s", (quantity, unit) => {
    expect(toGrams(quantity, unit, onion)).toEqual({ reason: expect.any(String) });
  });

  it("never guesses when the ingredient has no stored weight", () => {
    expect(toGrams(1, "cup", row("beef"))).toEqual({ reason: "no known weight for a cup of it" });
    expect(toGrams(1, "", row("beef"))).toEqual({ reason: "no known weight for one" });
  });
});

describe("adding up a recipe", () => {
  it("gives the whole recipe and one serving", () => {
    const totals = addUp([line(200, "g", "rice"), line(100, "g", "beans")], [row("rice"), row("beans", { calories: 60, protein: 4, carbs: 8, fat: 0 })], 4);
    expect(totals.recipe).toEqual({ calories: 260, protein: 24, carbs: 48, fat: 10 });
    expect(totals.perServing).toEqual({ calories: 65, protein: 6, carbs: 12, fat: 2.5 });
    expect(totals).toMatchObject({ counted: 2, estimated: 0, notCounted: 0 });
  });

  it("counts estimated and uncounted ingredients, and leaves the uncounted ones out", () => {
    const totals = addUp(
      [line(100, "g", "rice"), line(1, "", "onion"), line(1, "can", "beans"), line(1, "cup", "quark")],
      [row("rice"), row("onion", { gramsPerPiece: 100 }), row("beans"), null],
      2,
    );
    expect(totals).toMatchObject({ counted: 2, estimated: 1, notCounted: 2, recipe: { calories: 200 }, perServing: { calories: 100 } });
    expect(totals.lines.map(({ status }) => status)).toEqual(["counted", "estimated", "not counted", "not counted"]);
    expect(totals.lines[1].detail).toBe("about 100 g, USDA: onion, raw");
    expect(totals.lines[2].detail).toBe('no known weight for "can"');
  });

  it("shows no totals when nothing could be counted, instead of zero", () => {
    expect(addUp([line(1, "cup", "quark")], [null], 2)).toMatchObject({ counted: 0, notCounted: 1, recipe: null, perServing: null });
  });

  it("doesn't count a food with a missing value", () => {
    expect(addUp([line(100, "g", "rice")], [row("rice", { fat: null })], 1)).toMatchObject({ counted: 0, recipe: null });
  });

  it("counts salt with no amount, because any amount adds nothing", () => {
    const salt = row("salt", { calories: 0, protein: 0, carbs: 0, fat: 0 });
    expect(addUp([line(null, "to taste", "salt")], [salt], 1)).toMatchObject({ counted: 1, estimated: 0, recipe: { calories: 0 } });
    // Pepper has calories, so without an amount it can't be counted.
    expect(addUp([line(null, "to taste", "pepper")], [row("pepper")], 1)).toMatchObject({ counted: 0 });
  });

  it("says why something isn't counted", () => {
    const reason = (ingredient: Ingredient | null, problem: "no-key" | "down" | null = null) => addUp([line(1, "cup", "x")], [ingredient], 1, problem).lines[0].detail;
    const empty = { calories: null, protein: null, carbs: null, fat: null, foodName: null };
    expect(reason(row("cheese", { ...empty, fdcId: null, lookedUpAt: null }))).toMatch(/too general/);
    expect(reason(row("quark", { ...empty, fdcId: null, category: null }))).toBe("USDA has no exact match");
    expect(reason(row("rice", { ...empty, lookedUpAt: null }), "down")).toMatch(/USDA didn't answer/);
    expect(reason(row("rice", { ...empty, lookedUpAt: null }), "no-key")).toBe("not looked up yet");
    expect(reason(null)).toBe("not recognized");
  });
});

describe("recognizing an ingredient", () => {
  it.each([
    ["Onions, finely chopped", "onion"], ["finely chopped onion", "onion"], ["large eggs", "egg"], ["freshly ground black pepper", "black pepper"],
    ["fresh basil leaves", "basil"], ["dried basil", "dried basil"], ["boneless, skinless chicken breasts", "chicken breast"], ["boneless skinless chicken breasts, cut into 1-inch cubes", "chicken breast"],
    ["extra-virgin olive oil", "olive oil"], ["unsalted butter, at room temperature", "unsalted butter"], ["salt to taste", "salt"], ["garlic cloves, minced", "garlic"], ["parsley, for garnish", "parsley"],
    ["shredded cheese", "cheese"], ["jalapeños, seeded", "jalapeño"], ["parmesan cheese, plus more for serving", "parmesan cheese"],
  ])("reads %s as %s", (name, expected) => {
    expect(starterFor(name)?.name ?? null).toBe(expected);
  });

  // Reading any of these as the plain ingredient could hide an allergen or use the wrong food.
  it.each(["flour, gluten-free", "butter or margarine", "chicken breast stuffed with cheese", "vegan butter", "milk chocolate cake", "onion, fried in butter", "2 to 3 eggs", "olive oil (or butter)", "imitation crab"])("doesn't guess %s", (name) => {
    expect(starterFor(name)).toBeNull();
  });

  it("keeps everything it isn't sure about", () => {
    expect(plainName("flour, gluten-free")).toBe("flour, gluten-free");
    expect(plainName("ground pork")).toBe("ground pork");
    expect(plainName("onion, cut into peanut sauce")).toBe("onion, cut into peanut sauce");
  });
});

describe("starter list", () => {
  it("uses every name once, with sensible weights", () => {
    const keys = STARTER_INGREDIENTS.flatMap(({ name, aliases }) => [name, ...(aliases?.split(",") ?? [])].map(nameKey));
    expect(keys.filter((key, index) => !key || keys.indexOf(key) !== index)).toEqual([]);
    for (const { name, fdcId, cup, piece } of STARTER_INGREDIENTS) {
      // No food means nothing to weigh. The densest food, syrup, is about 340 g a cup.
      if (fdcId === null) expect([cup, piece], name).toEqual([undefined, undefined]);
      if (cup !== undefined) expect(cup > 5 && cup < 345, name).toBe(true);
      if (piece !== undefined) expect(piece > 0 && piece < 1000, name).toBe(true);
    }
  });

  it.each([
    ["butter", "milk"], ["ghee", "milk"], ["parmesan", "milk"], ["pesto", "milk"], ["mayonnaise", "eggs"], ["egg noodles", "eggs"], ["Worcestershire sauce", "fish"], ["fish sauce", "fish"],
    ["oyster sauce", "shellfish"], ["shrimp", "shellfish"], ["scallops", "shellfish"], ["almond milk", "tree nuts"], ["pine nuts", "tree nuts"], ["peanut oil", "peanuts"], ["soy sauce", "wheat"],
    ["soy sauce", "soy"], ["couscous", "wheat"], ["panko", "wheat"], ["miso", "soy"], ["tofu", "soy"], ["vegetable oil", "soy"], ["tahini", "sesame"], ["hummus", "sesame"],
  ] as const)("tags %s with %s", (name, allergen) => {
    expect(starterFor(name)?.contains).toContain(allergen);
  });

  it("never treats a food whose recipe depends on the brand as verified", () => {
    for (const name of ["bread", "chicken broth", "sausage", "bacon", "curry powder", "semisweet chocolate chips", "margarine", "barbecue sauce", "corn tortilla", "taco seasoning"]) expect(starterFor(name)?.varies, name).toBe(true);
  });
});
