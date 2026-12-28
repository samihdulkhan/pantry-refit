import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as CLEAR } from "@/app/api/shopping-list/checked/route";
import { POST } from "@/app/api/shopping-list/from-recipe/route";
import { DELETE, PATCH } from "@/app/api/shopping-list/items/[id]/route";
import { db } from "@/lib/db";
import { createPantryItem, deletePantryItem, updatePantryItem } from "@/lib/pantry";
import type { PantryInput } from "@/lib/pantry-input";
import { createRecipe, deleteRecipe, getRecipe, updateRecipe } from "@/lib/recipes";
import { countItemsFromRecipe, listShoppingItems, matchRecipe } from "@/lib/shopping-list";
import { signUp } from "./helpers";

const recipe = {
  title: "Rice bowl",
  servings: 2,
  steps: ["Cook"],
  ingredients: [
    { amount: "2", unit: "", name: "eggs" },
    { amount: "2", unit: "cup", name: "rice" },
    { amount: "1/3", unit: "cup", name: "soy sauce" },
    { amount: "3", unit: "cup", name: "spinach" },
    { amount: "", unit: "to taste", name: "salt" },
  ],
};
const item = (name: string, quantity: string, unit: string): PantryInput => ({ name, quantity, unit, location: "PANTRY", expiresOn: null });
const pantry = [item("Eggs", "6", ""), item("Rice", "1", "cup"), item("Spinach", "1", "package")];

function request(method: string, cookie: string, body?: unknown) {
  return new Request("http://localhost:3000/api/shopping-list", {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
const add = (recipeId: unknown, cookie = "") => POST(request("POST", cookie, { recipeId }));
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const tick = (id: string, checked: unknown, cookie = "") => PATCH(request("PATCH", cookie, { checked }), params(id));
const remove = (id: string, cookie = "") => DELETE(request("DELETE", cookie), params(id));

/** A signed-in user with the recipe and pantry above. */
async function cook(name: string) {
  const user = await signUp(name);
  const { id: recipeId } = await createRecipe(user.id, recipe);
  const items = [];
  for (const input of pantry) items.push(await createPantryItem(user.id, input));
  return { ...user, recipeId, pantry: items };
}
const list = async (userId: string) =>
  (await listShoppingItems(userId)).map(({ name, amount, unit, checked }) => [name, amount, unit, checked]);
const itemId = async (userId: string, name: string) => (await listShoppingItems(userId)).find((row) => row.name === name)!.id;

beforeEach(async () => {
  await db.user.deleteMany();
});
afterAll(() => db.$disconnect());

describe("shopping list from a recipe", () => {
  it("labels each ingredient from the saved recipe and pantry", async () => {
    const ana = await cook("ana");
    const saved = await getRecipe(ana.id, ana.recipeId);
    expect((await matchRecipe(ana.id, saved!)).map((match) => match.status)).toEqual(["have", "partial", "missing", "check", "missing"]);
  });

  it("adds missing items and shortfalls with amount and unit, in recipe order", async () => {
    const ana = await cook("ana");
    const response = await add(ana.recipeId, ana.cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ count: 4 });
    expect(await list(ana.id)).toEqual([
      ["rice", "1", "cup", false],
      ["soy sauce", "1/3", "cup", false],
      ["spinach", "3", "cup", false],
      ["salt", null, null, false],
    ]);
    const notes = (await listShoppingItems(ana.id)).map((row) => row.note);
    expect(notes.map(Boolean)).toEqual([false, false, true, false]);
    expect(notes[2]).toContain("1 package");
  });

  it("changes neither the pantry nor the recipe", async () => {
    const ana = await cook("ana");
    const before = [await db.pantryItem.findMany({ orderBy: { id: "asc" } }), await getRecipe(ana.id, ana.recipeId)];
    await add(ana.recipeId, ana.cookie);
    await tick(await itemId(ana.id, "rice"), true, ana.cookie);
    expect([await db.pantryItem.findMany({ orderBy: { id: "asc" } }), await getRecipe(ana.id, ana.recipeId)]).toEqual(before);
  });

  it("updates instead of duplicating, and keeps ticks on unchanged items", async () => {
    const ana = await cook("ana");
    await add(ana.recipeId, ana.cookie);
    await tick(await itemId(ana.id, "soy sauce"), true, ana.cookie);
    await tick(await itemId(ana.id, "rice"), true, ana.cookie);
    await updatePantryItem(ana.id, ana.pantry[1].id, item("Rice", "1/2", "cup"));
    await deletePantryItem(ana.id, ana.pantry[0].id);
    await add(ana.recipeId, ana.cookie);
    expect(await list(ana.id)).toEqual([
      ["eggs", "2", null, false],
      ["rice", "1.5", "cup", false],
      ["soy sauce", "1/3", "cup", true],
      ["spinach", "3", "cup", false],
      ["salt", null, null, false],
    ]);
  });

  it("doesn't duplicate items when the button is pressed twice at once", async () => {
    const ana = await cook("ana");
    await Promise.all([add(ana.recipeId, ana.cookie), add(ana.recipeId, ana.cookie), add(ana.recipeId, ana.cookie)]);
    expect(await countItemsFromRecipe(ana.id, ana.recipeId)).toBe(4);
  });

  it("empties the recipe's items once the pantry covers it, and leaves other recipes alone", async () => {
    const ana = await cook("ana");
    const other = await createRecipe(ana.id, { ...recipe, title: "Toast", ingredients: [{ amount: "2", unit: "", name: "bread" }] });
    await add(ana.recipeId, ana.cookie);
    await add(other.id, ana.cookie);
    await updateRecipe(ana.id, ana.recipeId, { ...recipe, ingredients: [recipe.ingredients[0]] });
    expect(await (await add(ana.recipeId, ana.cookie)).json()).toEqual({ count: 0 });
    expect(await list(ana.id)).toEqual([["bread", "2", null, false]]);
  });

  it("keeps items on the list after their recipe is deleted", async () => {
    const ana = await cook("ana");
    await add(ana.recipeId, ana.cookie);
    await deleteRecipe(ana.id, ana.recipeId);
    const items = await listShoppingItems(ana.id);
    expect(items).toHaveLength(4);
    expect(items.every((row) => row.recipeId === null)).toBe(true);
  });
});

describe("checking off", () => {
  it("saves ticks and unticks, so they are there when the list is loaded again", async () => {
    const ana = await cook("ana");
    await add(ana.recipeId, ana.cookie);
    const id = await itemId(ana.id, "rice");
    const saved = async () => (await db.shoppingItem.findUnique({ where: { id } }))?.checked;

    expect((await tick(id, true, ana.cookie)).status).toBe(200);
    expect(await saved()).toBe(true);
    expect((await list(ana.id)).filter(([, , , checked]) => checked)).toEqual([["rice", "1", "cup", true]]);

    expect((await tick(id, false, ana.cookie)).status).toBe(200);
    expect(await saved()).toBe(false);
  });

  it("removes one item, or every ticked item", async () => {
    const ana = await cook("ana");
    await add(ana.recipeId, ana.cookie);
    expect((await remove(await itemId(ana.id, "salt"), ana.cookie)).status).toBe(204);
    await tick(await itemId(ana.id, "rice"), true, ana.cookie);
    expect((await CLEAR(request("DELETE", ana.cookie))).status).toBe(204);
    expect((await list(ana.id)).map(([name]) => name)).toEqual(["soy sauce", "spinach"]);
  });

  it("rejects bad input", async () => {
    const ana = await cook("ana");
    await add(ana.recipeId, ana.cookie);
    const id = await itemId(ana.id, "rice");
    for (const checked of ["true", 1, null, undefined]) expect((await tick(id, checked, ana.cookie)).status).toBe(400);
    for (const recipeId of [undefined, "", 5]) expect((await add(recipeId, ana.cookie)).status).toBe(400);
    expect((await POST(request("POST", ana.cookie, "{"))).status).toBe(400);
    expect((await add("no-such-recipe", ana.cookie)).status).toBe(404);
  });
});

describe("shopping list ownership", () => {
  it("never compares a recipe with someone else's pantry", async () => {
    const ana = await cook("ana");
    const ben = await signUp("ben");
    const { id } = await createRecipe(ben.id, recipe);
    await add(id, ben.cookie);
    expect((await list(ben.id)).map(([name]) => name)).toEqual(["eggs", "rice", "soy sauce", "spinach", "salt"]);
    expect(await list(ana.id)).toEqual([]);
  });

  it("hides the list from other users and signed-out visitors, who cannot change it", async () => {
    const ana = await cook("ana");
    const ben = await signUp("ben");
    await add(ana.recipeId, ana.cookie);
    const id = await itemId(ana.id, "rice");
    await tick(id, true, ana.cookie);
    const before = await list(ana.id);

    expect(await list(ben.id)).toEqual([]);
    expect(await countItemsFromRecipe(ben.id, ana.recipeId)).toBe(0);
    expect((await add(ana.recipeId, ben.cookie)).status).toBe(404);
    expect((await tick(id, false, ben.cookie)).status).toBe(404);
    expect((await remove(id, ben.cookie)).status).toBe(404);
    expect((await CLEAR(request("DELETE", ben.cookie))).status).toBe(204);

    expect((await add(ana.recipeId)).status).toBe(401);
    expect((await tick(id, false)).status).toBe(401);
    expect((await remove(id)).status).toBe(401);
    expect((await CLEAR(request("DELETE", ""))).status).toBe(401);

    expect(await list(ana.id)).toEqual(before);
    expect(await list(ben.id)).toEqual([]);
  });

  it("uses the session's user, even if the request names someone else", async () => {
    const ana = await cook("ana");
    const ben = await signUp("ben");
    await POST(request("POST", ana.cookie, { recipeId: ana.recipeId, userId: ben.id }));
    expect(await list(ana.id)).toHaveLength(4);
    expect(await list(ben.id)).toEqual([]);
  });
});
