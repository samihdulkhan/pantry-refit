import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import UseSoonPage from "@/app/use-soon/page";
import { db } from "@/lib/db";
import { addDays, daysLeft, daysLeftText, today } from "@/lib/expiry";
import { createPantryItem, deletePantryItem } from "@/lib/pantry";
import type { PantryInput } from "@/lib/pantry-input";
import { createRecipe, getRecipe } from "@/lib/recipes";
import { matchRecipe } from "@/lib/shopping-list";
import { expiryPoints, getUseSoon, rankRecipes } from "@/lib/use-soon";
import { signUp } from "./helpers";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/session", () => ({
  requireUser: async () => {
    if (!session.userId) throw new Error("signed out");
    return { id: session.userId };
  },
}));

const NOW = "2027-01-01";
const item = (name: string, days: number | null, quantity = "1", unit = "", from = NOW): PantryInput => ({
  name, quantity, unit, location: "FRIDGE", expiresOn: days === null ? null : addDays(from, days),
});
const need = (name: string, amount = "1", unit = "") => ({ name, amount, unit, text: [amount, unit, name].filter(Boolean).join(" ") });
const recipe = (title: string, ...ingredients: ReturnType<typeof need>[]) => ({ id: title, title, ingredients });
const rank = (recipes: ReturnType<typeof recipe>[], pantry: PantryInput[]) => rankRecipes(recipes, pantry, NOW);

describe("days left", () => {
  it.each([
    ["2026-12-30", -2, "Expired 2 days ago"],
    ["2026-12-31", -1, "Expired 1 day ago"],
    ["2027-01-01", 0, "Expires today"],
    ["2027-01-02", 1, "1 day left"],
    ["2027-01-31", 30, "30 days left"],
  ])("counts %s as %i", (date, days, text) => {
    expect(daysLeft(date, NOW)).toBe(days);
    expect(daysLeftText(days)).toBe(text);
  });
  it("is not shifted when the clocks change", () => {
    expect(daysLeft("2027-03-15", "2027-03-13")).toBe(2);
    expect(daysLeft("2027-11-08", "2027-11-06")).toBe(2);
  });
});

describe("scoring", () => {
  it.each([[-30, 3], [-1, 3], [0, 3], [2, 3], [3, 2], [5, 2], [6, 1], [7, 1], [8, 0], [365, 0]])("gives an item with %i days left %i points", (days, points) => {
    expect(expiryPoints(days)).toBe(points);
    const ranked = rank([recipe("Soup", need("onion"))], [item("Onions", days)]);
    expect(ranked.map(({ score }) => score)).toEqual(points ? [points] : []);
  });

  it("adds the points of every matched ingredient and says why", () => {
    const [ranked] = rank(
      [recipe("Omelet", need("eggs", "2"), need("milk, chilled", "1", "cup"), need("cheese"), need("rice"), need("salt"))],
      [item("Egg", 1, "6"), item("Milk, chilled", 4, "1", "cup"), item("Cheese", 7), item("Rice", null)],
    );
    expect(ranked).toMatchObject({ score: 6, matched: 4 });
    expect(ranked.uses).toEqual([
      { ingredient: "2 eggs", item: "Egg", days: 1, points: 3 },
      { ingredient: "1 cup milk, chilled", item: "Milk, chilled", days: 4, points: 2 },
      { ingredient: "1 cheese", item: "Cheese", days: 7, points: 1 },
    ]);
  });

  it("gives no points without an expiry date", () => {
    expect(rank([recipe("Rice", need("rice"))], [item("Rice", null)])).toEqual([]);
  });

  it("counts the item that expires first when several match, once per ingredient", () => {
    const [ranked] = rank([recipe("Shake", need("milk", "1", "cup"))], [item("Milk", 20, "1", "cup"), item("Milk", 6, "1", "cup"), item("Milk", 3, "1", "cup")]);
    expect(ranked).toMatchObject({ score: 2, matched: 1, uses: [{ days: 3 }] });
  });

  it("matches by the existing rules: similar names don't count, partial amounts and other units do", () => {
    expect(rank([recipe("Bowl", need("long-grain rice"))], [item("Rice", 1)])).toEqual([]);
    expect(rank([recipe("Cake", need("eggs", "12"))], [item("Eggs", 1, "2")])[0].score).toBe(3);
    expect(rank([recipe("Salad", need("spinach", "3", "cup"))], [item("Spinach", 1, "1", "package")])[0].score).toBe(3);
  });

  it("doesn't score the same stock twice once one line has used it up", () => {
    expect(rank([recipe("Cake", need("eggs", "2"), need("eggs", "1"))], [item("Eggs", 1, "2")])[0]).toMatchObject({ score: 3, matched: 1 });
  });
});

describe("ranking", () => {
  const pantry = [item("Spinach", 1), item("Eggs", 4), item("Leeks", 4), item("Rice", null)];
  it("puts the highest score first, whatever order the recipes come in", () => {
    const recipes = [recipe("A two", need("eggs")), recipe("B five", need("spinach"), need("eggs")), recipe("C three", need("spinach"))];
    for (const order of [recipes, [...recipes].reverse()]) {
      expect(rank(order, pantry).map(({ title, score }) => [title, score])).toEqual([["B five", 5], ["C three", 3], ["A two", 2]]);
    }
  });
  it("breaks ties by matched ingredients, then by title", () => {
    const recipes = [recipe("pie", need("eggs")), recipe("Zucchini bowl", need("leeks"), need("rice")), recipe("Quiche", need("leeks")), recipe("Omelet", need("eggs"))];
    for (const order of [recipes, [...recipes].reverse()]) {
      expect(rank(order, pantry).map(({ title, matched }) => [title, matched])).toEqual([["Zucchini bowl", 2], ["Omelet", 1], ["pie", 1], ["Quiche", 1]]);
    }
  });
  it("hides recipes that score 0", () => {
    expect(rank([recipe("Rice", need("rice")), recipe("Toast", need("bread")), recipe("Eggs", need("eggs"))], pantry).map(({ title }) => title)).toEqual(["Eggs"]);
  });
});

describe("for a signed-in user", () => {
  const add = (userId: string, name: string, days: number | null, quantity = "1", unit = "") => createPantryItem(userId, item(name, days, quantity, unit, today()));
  const cook = (userId: string, title: string, ...names: string[]) =>
    createRecipe(userId, { title, servings: 1, steps: ["Cook"], ingredients: names.map((name) => ({ amount: "1", unit: "", name })) });
  const page = async (userId: string) => {
    session.userId = userId;
    return renderToStaticMarkup(await UseSoonPage()).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  };

  beforeEach(async () => {
    session.userId = "";
    await db.user.deleteMany();
  });
  afterAll(() => db.$disconnect());

  it("lists expired items first, then the soonest, and leaves out items with no date", async () => {
    const ana = await signUp("ana");
    for (const [name, days] of [["Corn", 180], ["Rice", null], ["Eggs", 3], ["Milk", -1], ["Ham", 0], ["Kale", -4]] as const) await add(ana.id, name, days, "2", "cup");
    const { items } = await getUseSoon(ana.id);
    expect(items.map(({ name, days }) => [name, days])).toEqual([["Kale", -4], ["Milk", -1], ["Ham", 0], ["Eggs", 3], ["Corn", 180]]);
    expect(items[0].amount).toBe("2 cups");

    const html = await page(ana.id);
    expect(html).toMatch(/Kale\|2 cups\|Expired 4 days ago\|.*Milk\|2 cups\|Expired 1 day ago\|.*Ham\|2 cups\|Expires today\|.*Eggs\|2 cups\|3 days left\|.*Corn\|2 cups\|180 days left/);
    expect(html).not.toContain("Rice");
  });

  it("shows why a recipe ranked and links to it", async () => {
    const ana = await signUp("ana");
    await add(ana.id, "Milk", -1);
    await add(ana.id, "Eggs", 3);
    const { id } = await cook(ana.id, "Pancakes", "eggs", "milk", "flour");
    expect(await page(ana.id)).toMatch(/\|Pancakes\|Score 5, 2 matched ingredients\|1 eggs: uses your Eggs, \|3 days left\|1 milk: uses your Milk, \|Expired 1 day ago\|/);
    expect(renderToStaticMarkup(await UseSoonPage())).toContain(`href="/recipes/${id}"`);
  });

  it("still doesn't count expired items on the recipe page", async () => {
    const ana = await signUp("ana");
    await add(ana.id, "Milk", -1);
    const { id } = await cook(ana.id, "Shake", "milk");
    expect((await getUseSoon(ana.id)).recipes).toHaveLength(1);
    expect((await matchRecipe(ana.id, (await getRecipe(ana.id, id))!))[0].status).toBe("missing");
    expect(await page(ana.id)).toContain("Check them before you cook.");
  });

  it("leaves out an item once it is removed", async () => {
    const ana = await signUp("ana");
    const milk = await add(ana.id, "Milk", 1);
    await cook(ana.id, "Shake", "milk");
    expect((await getUseSoon(ana.id)).recipes).toHaveLength(1);
    await deletePantryItem(ana.id, milk.id);
    expect(await getUseSoon(ana.id)).toEqual({ items: [], recipes: [] });
  });

  it("says so when nothing has a date, nothing expires soon, or no recipe uses it", async () => {
    const ana = await signUp("ana");
    await cook(ana.id, "Shake", "milk");
    await add(ana.id, "Milk", null);
    let html = await page(ana.id);
    expect(html).toContain("Nothing in your pantry has an expiry date.");
    expect(html).toContain("so there are no recipes to rank.");
    expect(html).not.toContain("Shake");

    await add(ana.id, "Milk", 8);
    html = await page(ana.id);
    expect(html).not.toContain("Nothing in your pantry has an expiry date.");
    expect(html).toContain("so there are no recipes to rank.");

    await add(ana.id, "Eggs", 7);
    html = await page(ana.id);
    expect(html).toContain("None of your saved recipes use your expiring items.");
    expect(html).not.toContain("Shake");
  });

  it("never mixes in another user's pantry or recipes", async () => {
    const [ana, ben] = [await signUp("ana"), await signUp("ben")];
    await add(ana.id, "Milk", 1);
    await cook(ben.id, "Ben's shake", "milk");
    expect((await getUseSoon(ana.id)).recipes).toEqual([]);
    expect(await getUseSoon(ben.id)).toEqual({ items: [], recipes: [] });

    await cook(ana.id, "Ana's shake", "milk");
    expect((await getUseSoon(ana.id)).recipes.map(({ title }) => title)).toEqual(["Ana's shake"]);
    expect(await page(ben.id)).not.toMatch(/Milk|Ana/);
  });

  it("needs a signed-in user", async () => {
    await expect(UseSoonPage()).rejects.toThrow("signed out");
  });
});
