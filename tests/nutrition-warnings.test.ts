import { describe, expect, it } from "vitest";
import type { Ingredient } from "@/generated/prisma/client";
import { nameKey } from "@/lib/matching";
import { starterFor } from "@/lib/nutrition/ingredients";
import type { NutritionRules } from "@/lib/nutrition/rules-input";
import { addUp } from "@/lib/nutrition/totals";
import { checkRecipe } from "@/lib/nutrition/warnings";

const NONE: NutritionRules = { calories: null, protein: null, carbs: null, fat: null, allergens: [], excluded: [] };

/** The saved row for a name on the starter list, with made-up nutrients. */
function row(name: string): Ingredient | null {
  const item = starterFor(name);
  return item && {
    id: item.name, key: nameKey(item.name), name: item.name, aliases: (item.aliases?.split(",") ?? []).map(nameKey), category: item.category, gramsPerMl: null, gramsPerPiece: null,
    fdcId: item.fdcId, foodName: item.name, calories: 100, protein: 10, carbs: 20, fat: 5, lookedUpAt: new Date(), allergens: item.contains ?? [], allergensVerified: !item.varies, updatedAt: new Date(),
  };
}

/** 100 g of each ingredient, for one serving. */
function check(names: string[], rules: Partial<NutritionRules>, servings = 1) {
  const lines = names.map((name) => ({ originalText: `100 g ${name}`, name, quantity: 100, unit: "g" }));
  return checkRecipe(addUp(lines, names.map(row), servings), { ...NONE, ...rules });
}
const texts = (warnings: ReturnType<typeof check>, level: string) => warnings.filter((warning) => warning.level === level).map(({ text }) => text);

describe("targets and limits", () => {
  it("warns when a serving is over the meal target", () => {
    expect(check(["onion", "carrot"], { calories: { amount: 150, per: "meal" } })).toEqual([
      { level: "warning", text: "Over your limit of 150 calories per meal. One serving has about 200.", items: [] },
    ]);
  });

  it("compares one serving, not the whole recipe", () => {
    expect(texts(check(["onion", "carrot"], { calories: { amount: 150, per: "meal" } }, 2), "clear")).toEqual(["Within your limit of 150 calories per meal. One serving has about 100."]);
  });

  it("shows the share of a daily target, and only warns when one serving is over the whole day", () => {
    expect(texts(check(["onion"], { calories: { amount: 2000, per: "day" } }), "clear")).toEqual(["Within your limit of 2,000 calories per day. One serving has about 100, 5% of the day."]);
    expect(texts(check(["onion"], { calories: { amount: 80, per: "day" } }), "warning")).toHaveLength(1);
  });

  it.each([["protein", 9], ["carbs", 19], ["fat", 4]] as const)("warns when %s is over its limit", (nutrient, max) => {
    expect(texts(check(["onion"], { [nutrient]: max }), "warning")[0]).toContain(`Over your limit of ${max} g of ${nutrient} per serving`);
    expect(texts(check(["onion"], { [nutrient]: max + 1 }), "warning")).toEqual([]);
  });

  it("can't verify a limit while something isn't counted, but still warns once it is over", () => {
    const [limit] = check(["onion", "quark"], { calories: { amount: 150, per: "meal" } }).filter(({ text }) => text.includes("limit"));
    expect(limit).toEqual({ level: "unknown", text: "Can't verify your limit of 150 calories per meal. One serving has at least about 100, and 1 ingredient isn't counted.", items: [] });
    expect(texts(check(["onion", "quark"], { calories: { amount: 50, per: "meal" } }), "warning")).toHaveLength(1);
    expect(texts(check(["quark"], { fat: 10 }), "unknown")).toContain("Can't verify your limit of 10 g of fat per serving, because no ingredients could be counted.");
  });
});

describe("allergens", () => {
  it("warns about an allergen and names the ingredient", () => {
    expect(check(["onion", "butter"], { allergens: ["milk"] })).toEqual([{ level: "warning", text: "Contains milk", items: ["100 g butter"] }]);
  });

  it("an unknown ingredient shows can't verify, and never safe or none found", () => {
    const warnings = check(["onion", "zaatar blend"], { allergens: ["peanuts", "sesame"] });
    expect(warnings).toEqual([{ level: "unknown", text: "Can't verify 1 ingredient for peanuts or sesame", items: ["100 g zaatar blend (not on our list)"] }]);
    expect(JSON.stringify(warnings)).not.toMatch(/safe|free of|allergen.free|no peanuts|none|found/i);
  });

  it("says so even when the user has no rules", () => {
    expect(check(["onion", "zaatar blend"], {})).toEqual([{ level: "unknown", text: "Can't verify 1 ingredient for allergens", items: ["100 g zaatar blend (not on our list)"] }]);
    expect(check(["onion"], {})).toEqual([]);
  });

  it("can't verify a food whose recipe depends on the brand", () => {
    expect(check(["chicken broth"], { allergens: ["wheat"] })).toEqual([{ level: "unknown", text: "Can't verify 1 ingredient for wheat", items: ["100 g chicken broth (depends on the brand, so check the label)"] }]);
    // It certainly contains wheat, and nothing else was asked about.
    expect(texts(check(["bread"], { allergens: ["wheat"] }), "unknown")).toEqual([]);
    expect(texts(check(["bread"], { allergens: ["wheat", "milk"] }), "unknown")).toHaveLength(1);
  });

  it("only says none found once every ingredient was verified", () => {
    expect(check(["onion", "carrot"], { allergens: ["milk", "eggs"] })).toEqual([{ level: "clear", text: "No milk or eggs found. All 2 ingredients were checked.", items: [] }]);
    // One allergen found and another not.
    expect(texts(check(["onion", "butter"], { allergens: ["milk", "eggs"] }), "clear")).toEqual(["No eggs found. All 2 ingredients were checked."]);
  });

  it("warns when the name of an unknown ingredient suggests an allergen", () => {
    expect(texts(check(["spelt flour"], { allergens: ["wheat"] }), "warning")).toEqual(["May contain wheat, going by the name"]);
    expect(texts(check(["2 to 3 eggs, beaten with cream"], { allergens: ["milk", "eggs"] }), "warning")).toHaveLength(2);
    expect(texts(check(["chocolate cookies"], { allergens: ["wheat"] }), "warning")).toHaveLength(1);
    // On the list, so the name isn't used: neither contains the allergen.
    expect(texts(check(["coconut milk", "cream of tartar"], { allergens: ["milk"] }), "warning")).toEqual([]);
  });
});

describe("excluded ingredients", () => {
  it.each([
    ["onion", "Onions, finely chopped"], ["scallions", "green onions"], ["bell pepper", "red bell pepper"], ["pork", "bacon"], ["meat", "ground beef"], ["red meat", "ground lamb"], ["poultry", "chicken broth"],
    ["dairy", "butter"], ["milk", "butter"], ["nuts", "peanut butter"], ["nuts", "walnuts"], ["seafood", "shrimp"], ["corn", "cornstarch"], ["tomato", "ketchup"], ["Mushrooms", "portobello"], ["truffle", "truffle salt"],
  ])("excluding %s finds %s", (excluded, ingredient) => {
    expect(check([ingredient], { excluded: [excluded] })[0]).toEqual({ level: "warning", text: `Contains "${excluded}", which you exclude`, items: [`100 g ${ingredient}`] });
  });

  it.each([["egg", "eggplant"], ["nuts", "nutmeg"], ["corn", "carrot"], ["ham", "graham crackers"]])("excluding %s doesn't flag %s", (excluded, ingredient) => {
    expect(texts(check([ingredient], { excluded: [excluded] }), "warning")).toEqual([]);
  });

  it("can't verify an ingredient it doesn't know, or one that depends on the brand", () => {
    const warnings = check(["zaatar blend", "salsa"], { excluded: ["cilantro"] });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ level: "unknown", text: 'Can\'t verify 2 ingredients for "cilantro"' });
  });

  it("can't verify a word it doesn't know, even when every ingredient is known", () => {
    const warnings = check(["tomato"], { excluded: ["nightshades"] });
    expect(warnings).toEqual([{ level: "unknown", text: "Can't verify \"nightshades\". We don't know that word, so only the names were compared.", items: [] }]);
  });

  it("says a known word wasn't found once everything was checked", () => {
    expect(texts(check(["tomato"], { excluded: ["cilantro"] }), "clear")).toEqual(['No "cilantro" found. The only ingredient was checked.']);
  });
});

it("shows broken rules first, then what can't be verified", () => {
  const levels = check(["butter", "quark"], { allergens: ["milk"], fat: 500, calories: { amount: 50, per: "meal" } }).map(({ level }) => level);
  expect(levels).toEqual([...levels].sort((a, b) => ["warning", "unknown", "clear"].indexOf(a) - ["warning", "unknown", "clear"].indexOf(b)));
  expect(new Set(levels)).toEqual(new Set(["warning", "unknown"]));
});
