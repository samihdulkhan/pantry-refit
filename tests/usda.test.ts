import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { findIngredients } from "@/lib/nutrition/ingredients";
import { sameFood } from "@/lib/nutrition/usda";

const nutrients = { 208: 40, 203: 1.1, 204: 0.1, 205: 9.34 };
const calls: { path: string; body: { fdcIds?: number[]; query?: string } | null; headers: Headers }[] = [];
let foods: { fdcId: number; description: string; values?: Record<string, number>; portions?: object[] }[] = [];
let status = 200;

beforeEach(async () => {
  await db.ingredient.deleteMany();
  calls.length = 0;
  foods = [];
  status = 200;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path: url.pathname + url.search, body, headers: new Headers(init?.headers) });
    if (status !== 200) return new Response("busy", { status });
    if (url.pathname.endsWith("/foods")) {
      return Response.json(body.fdcIds.map((fdcId: number) => ({ fdcId, description: `Food ${fdcId}`, foodNutrients: Object.entries(nutrients).map(([number, amount]) => ({ number, amount })) })));
    }
    if (url.pathname.endsWith("/foods/search")) return Response.json({ foods });
    const food = foods.find(({ fdcId }) => url.pathname.endsWith(`/${fdcId}`))!;
    return Response.json({ ...food, foodNutrients: Object.entries(food.values ?? nutrients).map(([number, amount]) => ({ nutrient: { number }, amount })), foodPortions: food.portions ?? [] });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("saving lookups", () => {
  it("asks USDA once, then answers from the database", async () => {
    const first = await findIngredients(["onion, chopped", "olive oil"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].body?.fdcIds).toEqual([170000, 171413]);
    expect(first.problem).toBeNull();
    expect(first.rows[0]).toMatchObject({ name: "onion", calories: 40, protein: 1.1, fat: 0.1, carbs: 9.34, foodName: "Food 170000" });

    const second = await findIngredients(["Onions", "extra-virgin olive oil"]);
    expect(calls).toHaveLength(1);
    expect(second.rows.map((row) => row?.id)).toEqual(first.rows.map((row) => row?.id));
  });

  it("only asks about what is new, and once for a repeated ingredient", async () => {
    await findIngredients(["onion"]);
    await findIngredients(["onion", "garlic", "garlic cloves, minced"]);
    expect(calls.map(({ body }) => body?.fdcIds)).toEqual([[170000], [169230]]);
  });

  it("asks for up to 20 foods at a time", async () => {
    const names = "onion,leek,garlic,ginger,tomato,carrot,celery,potato,broccoli,cabbage,spinach,kale,cucumber,zucchini,eggplant,corn,peas,okra,beet,radish,turnip,parsnip".split(",");
    await findIngredients(names);
    expect(calls.map(({ body }) => body?.fdcIds?.length)).toEqual([20, 2]);
  });

  it("keeps the key out of the address, and sends only the ingredient", async () => {
    await findIngredients(["onion", "kohlrabi"]);
    for (const { path, headers } of calls) {
      expect(path).not.toContain("test-usda-key");
      expect(headers.get("X-Api-Key")).toBe("test-usda-key");
    }
    expect(calls[1].body).toEqual({ query: "kohlrabi", dataType: ["SR Legacy"], requireAllWords: true, pageSize: 50 });
  });

  it("never asks about a name too general to have one answer", async () => {
    const { rows, problem } = await findIngredients(["shredded cheese"]);
    expect(calls).toHaveLength(0);
    expect(problem).toBeNull();
    expect(rows[0]).toMatchObject({ name: "cheese", calories: null, allergens: ["milk"], allergensVerified: false });
  });

  it("doesn't save an outage, so it is asked again", async () => {
    status = 429;
    const down = await findIngredients(["onion", "kohlrabi"]);
    expect(down.problem).toBe("down");
    expect(down.rows[0]).toMatchObject({ name: "onion", calories: null, lookedUpAt: null });
    status = 200;
    expect((await findIngredients(["onion"])).rows[0]?.calories).toBe(40);
  });

  it("works without a key, apart from the values", async () => {
    vi.stubEnv("USDA_API_KEY", "");
    const { rows, problem } = await findIngredients(["butter"]);
    expect(problem).toBe("no-key");
    expect(rows[0]).toMatchObject({ calories: null, allergens: ["milk"], allergensVerified: true });
    expect(calls).toHaveLength(0);
  });

  it("brings an older saved row up to date with the starter list, and drops another food's values", async () => {
    await db.ingredient.create({ data: { key: "butter", name: "butter", fdcId: 1, calories: 5, protein: 5, carbs: 5, fat: 5, lookedUpAt: new Date(), allergens: [], allergensVerified: true } });
    const { rows } = await findIngredients(["butter"]);
    expect(rows[0]).toMatchObject({ fdcId: 173410, calories: 40, allergens: ["milk"] });
  });
});

describe("ingredients that aren't on the list", () => {
  it("uses an exact name match, with USDA's own weights, and never verifies its allergens", async () => {
    foods = [
      { fdcId: 5, description: "Kohlrabi, cooked, boiled, drained, with salt" },
      { fdcId: 6, description: "Kohlrabi, raw", portions: [{ amount: 1, modifier: "slice (3/8\" thick)", gramWeight: 16 }, { amount: 0.5, modifier: "cup, chopped", gramWeight: 67.5 }, { amount: 1, modifier: "medium", gramWeight: 300 }] },
    ];
    const { rows } = await findIngredients(["kohlrabi, peeled"]);
    expect(rows[0]).toMatchObject({ foodName: "Kohlrabi, raw", calories: 40, gramsPerPiece: 300, allergens: [], allergensVerified: false, category: null });
    expect(rows[0]!.gramsPerMl! * 236.5882365).toBeCloseTo(135, 6);
    expect(calls).toHaveLength(2);
    await findIngredients(["Kohlrabi"]);
    expect(calls).toHaveLength(2);
  });

  it("saves that USDA has no match, instead of taking the closest result", async () => {
    foods = [{ fdcId: 7, description: "Cheese spread, cream cheese base" }];
    const { rows } = await findIngredients(["quark"]);
    expect(rows[0]).toMatchObject({ fdcId: null, calories: null, lookedUpAt: expect.any(Date) });
    await findIngredients(["quark"]);
    expect(calls).toHaveLength(1);
  });

  it("leaves out a food with a missing value", async () => {
    foods = [{ fdcId: 8, description: "Kohlrabi, raw", values: { 208: 27, 203: 1.7 } }];
    expect((await findIngredients(["kohlrabi"])).rows[0]).toMatchObject({ calories: null, protein: null });
  });

  it("never sends a line that was kept whole", async () => {
    const { rows } = await findIngredients(["1-inch piece of ginger, or 2 tsp from Mom's jar", "email ana@example.com", "the good cheese my sister brings over"]);
    expect(rows).toEqual([null, null, null]);
    expect(calls).toHaveLength(0);
  });

  it("searches for a limited number of new names in one go", async () => {
    const names = Array.from({ length: 17 }, (_, index) => `mystery ${String.fromCharCode(97 + index)}${"z".repeat(3)}`);
    expect((await findIngredients(names)).problem).toBe("more");
    expect(calls).toHaveLength(15);
    expect((await findIngredients(names)).problem).toBeNull();
    expect(calls).toHaveLength(17);
  });

  it.each([
    ["kohlrabi", "Kohlrabi, raw"], ["swordfish", "Fish, swordfish, raw"], ["dried marjoram", "Spices, marjoram, dried"], ["leeks", "Leeks, (bulb and lower leaf-portion), raw"],
  ])("accepts %s as %s", (name, description) => expect(sameFood(name, description)).toBe(true));

  it.each([
    ["milk", "Crackers, milk"], ["chicken breast", "Lunchmeat, chicken breast, sliced"], ["kohlrabi", "Kohlrabi, cooked, boiled, drained, without salt"], ["marjoram", "Spices, marjoram, dried"],
    ["egg", "Bagels, egg"], ["raw", "Kohlrabi, raw"], ["almond flour", "Nuts, almonds"],
  ])("refuses %s as %s", (name, description) => expect(sameFood(name, description)).toBe(false));
});
