import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/recipes/[id]/route";
import { POST as SAVE } from "@/app/api/recipes/[id]/refit/save/route";
import { POST as PREVIEW } from "@/app/api/recipes/[id]/refit/route";
import { db } from "@/lib/db";
import { today, addDays } from "@/lib/expiry";
import { nameKey } from "@/lib/matching";
import { findIngredients } from "@/lib/nutrition/ingredients";
import { saveRules } from "@/lib/nutrition/rules";
import { createPantryItem } from "@/lib/pantry";
import type { RecipeInput } from "@/lib/recipe-input";
import { createRecipe, getRecipe, getRecipePhoto } from "@/lib/recipes";
import type { RefitPreview } from "@/lib/refit/refit";
import { signUp } from "./helpers";

const PHOTO = "/9j/4AAQSkZJRg==";
const recipe: RecipeInput = {
  title: "Onion Butter",
  description: "From my aunt.",
  sourceUrl: "https://example.com/onion-butter",
  servings: 4,
  time: "20 min",
  ingredients: [
    { amount: "200", unit: "g", name: "butter" },
    { amount: "100", unit: "g", name: "onion, chopped" },
    { amount: "", unit: "to taste", name: "salt" },
  ],
  steps: ["Melt the butter.", "Add the onions and cook.", "Serve."],
  photo: PHOTO,
};
const NO_RULES = { calories: null, protein: null, carbs: null, fat: null, allergens: [], excluded: [] };

let ann: Awaited<ReturnType<typeof signUp>>;
let id: string;

async function call(route: typeof PREVIEW, path: string, recipeId: string, body: unknown, cookie: string) {
  const response = await route(new Request(`http://localhost:3000/api/recipes/${recipeId}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }), { params: Promise.resolve({ id: recipeId }) });
  return { status: response.status, body: await response.json() };
}
const preview = (body: unknown, cookie = ann.cookie, recipeId = id) => call(PREVIEW, "refit", recipeId, body, cookie);
const save = (body: unknown, cookie = ann.cookie, recipeId = id) => call(SAVE, "refit/save", recipeId, body, cookie);

/** A preview that must work. */
async function show(body: unknown): Promise<RefitPreview> {
  const result = await preview(body);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return result.body;
}
const ingredientId = async (index: number) => (await getRecipe(ann.id, id))!.ingredients[index].id;
const swap = async (index: number, amount: string, unit: string, name: string) => ({ ingredientId: await ingredientId(index), amount, unit, name });

/** Everything stored about a recipe. */
const stored = (recipeId: string) => db.recipe.findUnique({ where: { id: recipeId }, include: { ingredients: { orderBy: { position: "asc" } }, photo: true, shoppingItems: true } });

/** Saves made-up values, as if USDA had answered. */
async function know(values: Record<string, [calories: number, protein: number, carbs: number, fat: number]>) {
  await findIngredients(Object.keys(values));
  for (const [name, [calories, protein, carbs, fat]] of Object.entries(values)) {
    const data = { foodName: name, calories, protein, carbs, fat, lookedUpAt: new Date() };
    await db.ingredient.update({ where: { key: nameKey(name) }, data });
  }
}

beforeEach(async () => {
  await db.user.deleteMany();
  await db.ingredient.deleteMany();
  ann = await signUp("ann");
  id = (await createRecipe(ann.id, recipe)).id;
  await know({ butter: [700, 1, 0, 80], onion: [40, 1, 9, 0], salt: [0, 0, 0, 0], "olive oil": [900, 0, 0, 100] });
});
afterAll(() => db.$disconnect());

describe("previewing", () => {
  it("scales every amount, and says what isn't scaled", async () => {
    const { lines, servings } = await show({ servings: 6, swaps: [] });
    expect(servings).toEqual({ before: 4, after: 6 });
    expect(lines.map(({ before, after }) => [before.text, after.text])).toEqual([
      ["200 g butter", "300 g butter"], ["100 g onion, chopped", "150 g onion, chopped"], ["salt to taste", "salt to taste"],
    ]);
    expect(lines.map(({ notes }) => notes)).toEqual([[], [], ["Not scaled, because it's to taste."]]);
  });

  it("never guesses for lines without one clear amount", async () => {
    id = (await createRecipe(ann.id, { ...recipe, ingredients: [
      { amount: "", unit: "", name: "2 to 3 eggs" },
      { amount: "1", unit: "cup", name: "flour (120 g)" },
      { amount: "2", unit: "", name: "onions" },
    ] })).id;
    const { lines } = await show({ servings: 14, swaps: [] });
    expect(lines.map(({ after }) => after.text)).toEqual(["2 to 3 eggs", "3 1/2 cups flour (120 g)", "7 onions"]);
    expect(lines[0].notes).toEqual(["Not scaled, because it has no single amount. Adjust it yourself."]);
    expect(lines[1].notes).toEqual(["Only the amount at the start was scaled. Check the number in the name."]);
    const rounded = (await show({ servings: 3, swaps: [await swap(2, "1", "", "leek")] })).lines[2];
    expect(rounded).toMatchObject({ rounded: false, after: { text: "3/4 leek" } });
    expect((await show({ servings: 7, swaps: [await swap(2, "1/6", "", "leek")] })).lines[2]).toMatchObject({ rounded: true, after: { text: "0.29 leek" } });
  });

  it("scales a swap with the rest", async () => {
    const { lines } = await show({ servings: 8, swaps: [await swap(0, "1/3", "cup", "olive oil")] });
    expect(lines[0]).toMatchObject({ swapped: true, before: { text: "200 g butter" }, after: { text: "2/3 cup olive oil" } });
    expect(lines[1].swapped).toBe(false);
  });

  it("compares nutrition per serving before and after", async () => {
    const { nutrition } = await show({ servings: 4, swaps: [await swap(0, "100", "g", "olive oil")] });
    expect(nutrition.before).toMatchObject({ perServing: { calories: 360, protein: 0.75, carbs: 2.25, fat: 40 }, counted: 3 });
    expect(nutrition.after).toMatchObject({ perServing: { calories: 235, protein: 0.25, carbs: 2.25, fat: 25 }, counted: 3 });
    expect(nutrition.change).toEqual({ calories: -125, protein: -1, carbs: 0, fat: -15 });
    expect(nutrition.unverified).toEqual([]);
  });

  it("scaling alone doesn't change a serving", async () => {
    const { nutrition } = await show({ servings: 10, swaps: [] });
    expect(nutrition.after.perServing).toEqual(nutrition.before.perServing);
    expect(nutrition.change).toEqual({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it("can't verify the change when either side of a swap isn't counted", async () => {
    const unknown = (await show({ servings: 4, swaps: [await swap(0, "200", "g", "zaatar blend")] })).nutrition;
    // The total fell only because the new ingredient isn't in it.
    expect(unknown.after.perServing!.calories).toBeLessThan(unknown.before.perServing!.calories);
    expect(unknown).toMatchObject({ change: null, unverified: ["200 g zaatar blend"] });

    id = (await createRecipe(ann.id, { ...recipe, ingredients: [{ amount: "1", unit: "can", name: "zaatar blend" }, { amount: "100", unit: "g", name: "onion" }] })).id;
    expect((await show({ servings: 4, swaps: [await swap(0, "100", "g", "olive oil")] })).nutrition).toMatchObject({ change: null, unverified: ["1 can zaatar blend"] });
    // Left alone, it adds the same to both sides.
    expect((await show({ servings: 8, swaps: [await swap(1, "100", "g", "olive oil")] })).nutrition.change).toMatchObject({ calories: 215 });
  });

  it("can't verify the change per serving when an uncounted line wasn't scaled", async () => {
    id = (await createRecipe(ann.id, { ...recipe, ingredients: [{ amount: "", unit: "", name: "2 to 3 eggs" }, { amount: "100", unit: "g", name: "onion" }] })).id;
    expect((await show({ servings: 8, swaps: [] })).nutrition).toMatchObject({ change: null, unverified: ["2 to 3 eggs"] });
    expect((await show({ servings: 4, swaps: [await swap(1, "100", "g", "olive oil")] })).nutrition.change).toMatchObject({ calories: 215 });
  });

  it("checks the user's rules on both versions", async () => {
    await saveRules(ann.id, { ...NO_RULES, calories: { amount: 300, per: "meal" }, allergens: ["milk"], excluded: ["onion"] });
    const { nutrition } = await show({ servings: 4, swaps: [await swap(0, "100", "g", "olive oil")] });
    const texts = (side: RefitPreview["nutrition"]["before"], level: string) => side.warnings.filter((warning) => warning.level === level).map(({ text }) => text).join("\n");
    expect(texts(nutrition.before, "warning")).toMatch(/Contains milk[\s\S]*Over your limit of 300 calories/);
    expect(texts(nutrition.after, "warning")).toBe('Contains "onion", which you exclude');
    expect(texts(nutrition.after, "clear")).toMatch(/No milk found/);
    // A swap can break a rule too.
    const worse = await show({ servings: 4, swaps: [await swap(1, "100", "g", "cheddar cheese")] });
    expect(worse.nutrition.after.warnings.find(({ text }) => text === "Contains milk")?.items).toEqual(["200 g butter", "100 g cheddar cheese"]);
  });

  it("shows can't verify for an unknown swap, and never safe", async () => {
    await saveRules(ann.id, { ...NO_RULES, allergens: ["milk"] });
    const result = await show({ servings: 4, swaps: [await swap(0, "200", "g", "zaatar blend")] });
    expect(result.nutrition.after.warnings).toContainEqual({ level: "unknown", text: "Can't verify 1 ingredient for milk", items: ["200 g zaatar blend (not on our list)"] });
    expect(result.nutrition.after.warnings.some(({ level }) => level === "clear")).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/\bsafe\b|allergen.free|No milk/i);
  });

  it("compares both versions with the pantry", async () => {
    await createPantryItem(ann.id, { name: "Olive oil", quantity: "150", unit: "g", location: "PANTRY", expiresOn: null });
    await createPantryItem(ann.id, { name: "Onions", quantity: "120", unit: "g", location: "PANTRY", expiresOn: addDays(today(), 3) });
    const { lines } = await show({ servings: 8, swaps: [await swap(0, "50", "g", "olive oil")] });
    expect(lines.map(({ before, after }) => [before.status, after.status])).toEqual([["missing", "have"], ["have", "partial"], ["missing", "missing"]]);
    expect(lines[1].after.pantry).toEqual(["You have 120 g. Short 80 g."]);
  });

  it("points out steps that may mention what was swapped out", async () => {
    expect((await show({ servings: 4, swaps: [await swap(1, "100", "g", "leek")] })).steps).toEqual([{ number: 2, text: "Add the onions and cook." }]);
    expect((await show({ servings: 8, swaps: [] })).steps).toEqual([]);
    // Only the amount changed, so the step is still right.
    expect((await show({ servings: 4, swaps: [await swap(0, "100", "g", "butter")] })).steps).toEqual([]);
  });

  it("saves no recipe and changes nothing", async () => {
    const before = await stored(id);
    await show({ servings: 8, swaps: [await swap(0, "100", "g", "olive oil")] });
    expect(await stored(id)).toEqual(before);
    expect(await db.recipe.count()).toBe(1);
    expect(await db.recipeIngredient.count()).toBe(3);
    expect(await db.shoppingItem.count()).toBe(0);
  });

  it.each([
    ["no changes", { servings: 4, swaps: [] }, "Change the servings or swap an ingredient first"],
    ["zero servings", { servings: 0, swaps: [] }, "Servings must be at least 1"],
    ["part of a serving", { servings: 2.5, swaps: [] }, "Servings must be a whole number"],
    ["too many servings", { servings: 101, swaps: [] }, "Servings can be at most 100"],
    ["no name", { servings: 4, swaps: [{ ingredientId: "x", amount: "1", unit: "", name: " " }] }, "Every ingredient needs a name"],
    ["no amount", { servings: 4, swaps: [{ ingredientId: "x", amount: "", unit: "cup", name: "oil" }] }, "Enter an amount for each replacement, or choose to taste"],
    ["an amount that isn't a number", { servings: 4, swaps: [{ ingredientId: "x", amount: "some", unit: "cup", name: "oil" }] }, /Use an amount like/],
    ["an amount with to taste", { servings: 4, swaps: [{ ingredientId: "x", amount: "1", unit: "to taste", name: "oil" }] }, /Leave the amount empty/],
    ["the same ingredient twice", { servings: 4, swaps: Array(2).fill({ ingredientId: "x", amount: "1", unit: "", name: "oil" }) }, "Swap each ingredient only once"],
    ["broken JSON", "{", /./],
  ])("rejects %s", async (_name, body, message) => {
    const result = await preview(body);
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(message);
  });

  it("rejects a swap for the same thing, and one that gets too large", async () => {
    expect((await preview({ servings: 4, swaps: [await swap(0, "200", "g", "butter")] })).status).toBe(400);
    const large = await preview({ servings: 100, swaps: [await swap(0, "90000", "g", "butter")] });
    expect(large).toEqual({ status: 400, body: { error: "The amount of butter would be too small or too large for 100 servings" } });
  });
});

describe("saving", () => {
  const change = async () => ({ servings: 8, swaps: [await swap(0, "100", "g", "olive oil")] });

  it("saves a linked copy with everything else kept", async () => {
    const input = await change();
    const { version, lines } = await show(input);
    const result = await save({ ...input, version, title: "Oil version" });
    expect(result.status).toBe(201);
    const copy = (await getRecipe(ann.id, result.body.id))!;
    expect(copy).toMatchObject({ title: "Oil version", servings: 8, description: "From my aunt.", sourceUrl: recipe.sourceUrl, time: "20 min", steps: recipe.steps, parent: { id, title: "Onion Butter" } });
    // Exactly what the preview showed.
    expect(copy.ingredients.map(({ originalText }) => originalText)).toEqual(lines.map(({ after }) => after.text));
    expect(copy.ingredients.map(({ quantity, unit, name }) => [quantity?.toNumber() ?? null, unit, name])).toEqual([[200, "g", "olive oil"], [200, "g", "onion, chopped"], [null, "to taste", "salt"]]);
    expect(Buffer.from((await getRecipePhoto(ann.id, copy.id))!.data).toString("base64")).toBe(PHOTO);
  });

  it("never changes the original", async () => {
    const before = await stored(id);
    const input = await change();
    await save({ ...input, version: (await show(input)).version, title: "Copy" });
    expect(await stored(id)).toEqual(before);
    expect(await db.recipe.count()).toBe(2);
  });

  it("editing or deleting one leaves the other alone", async () => {
    const input = await change();
    const copyId = (await save({ ...input, version: (await show(input)).version, title: "Copy" })).body.id;
    const original = await stored(id);
    const request = (method: string, body?: unknown) => new Request("http://localhost:3000", { method, headers: { "Content-Type": "application/json", cookie: ann.cookie }, body: JSON.stringify(body) });
    const { title, servings, ingredients, steps } = recipe;
    await PATCH(request("PATCH", { title: `${title} 2`, servings, ingredients, steps }), { params: Promise.resolve({ id: copyId }) });
    expect(await stored(id)).toEqual(original);
    expect((await getRecipe(ann.id, copyId))!.parent?.id).toBe(id);

    expect((await DELETE(request("DELETE"), { params: Promise.resolve({ id }) })).status).toBe(204);
    const copy = (await getRecipe(ann.id, copyId))!;
    expect(copy).toMatchObject({ title: "Onion Butter 2", parentRecipeId: null, parent: null });
    expect(copy.ingredients).toHaveLength(3);
  });

  it("refuses when the original changed after the preview", async () => {
    const input = { servings: 8, swaps: [] };
    const { version } = await show(input);
    const swapped = await change();
    const { title, ingredients, steps } = recipe;
    await PATCH(new Request("http://localhost:3000", { method: "PATCH", headers: { "Content-Type": "application/json", cookie: ann.cookie }, body: JSON.stringify({ title, servings: 2, ingredients, steps }) }), { params: Promise.resolve({ id }) });
    expect((await save({ ...input, version, title: "Copy" })).status).toBe(409);
    // Its ingredients have new IDs now.
    expect((await preview(swapped)).status).toBe(409);
    expect(await db.recipe.count()).toBe(1);
  });

  it("needs a title, a preview and a change", async () => {
    const { version } = await show({ servings: 8, swaps: [] });
    expect((await save({ servings: 8, swaps: [], version, title: " " })).body.error).toBe("Add a title");
    expect((await save({ servings: 8, swaps: [], title: "Copy" })).status).toBe(400);
    expect((await save({ servings: 4, swaps: [], version, title: "Copy" })).status).toBe(400);
    expect(await db.recipe.count()).toBe(1);
  });

  it("ignores amounts, owners and parents sent by the browser", async () => {
    const ben = await signUp("ben");
    const { version } = await show({ servings: 8, swaps: [] });
    const { body } = await save({ servings: 8, swaps: [], version, title: "Copy", userId: ben.id, parentRecipeId: "x", ingredients: [{ amount: "1", unit: "", name: "sugar" }] });
    expect(await stored(body.id)).toMatchObject({ userId: ann.id, parentRecipeId: id });
    expect((await getRecipe(ann.id, body.id))!.ingredients[0].name).toBe("butter");
  });
});

describe("privacy", () => {
  it("signed out gets 401", async () => {
    expect((await preview({ servings: 8, swaps: [] }, "")).status).toBe(401);
    expect((await save({ servings: 8, swaps: [], version: new Date().toISOString(), title: "Copy" }, "")).status).toBe(401);
  });

  it("another user's recipe looks like it doesn't exist", async () => {
    const ben = await signUp("ben");
    const { version } = await show({ servings: 8, swaps: [] });
    const missing = await preview({ servings: 8, swaps: [] }, ben.cookie, "nope");
    expect(missing.status).toBe(404);
    expect(await preview({ servings: 8, swaps: [] }, ben.cookie)).toEqual(missing);
    expect(await save({ servings: 8, swaps: [], version, title: "Copy" }, ben.cookie)).toEqual(missing);
    expect(await db.recipe.count()).toBe(1);
  });

  it("another user's ingredient can't be swapped in or named", async () => {
    const ben = await signUp("ben");
    const other = await createRecipe(ben.id, recipe);
    const theirs = (await getRecipe(ben.id, other.id))!.ingredients[0].id;
    expect((await preview({ servings: 8, swaps: [{ ingredientId: theirs, amount: "1", unit: "", name: "leek" }] })).status).toBe(409);
  });
});
