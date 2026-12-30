import { beforeEach, describe, expect, it } from "vitest";
import { PUT } from "@/app/api/nutrition-rules/route";
import { db } from "@/lib/db";
import { getRules } from "@/lib/nutrition/rules";
import { signUp } from "./helpers";

const EMPTY = { calories: null, protein: null, carbs: null, fat: null, allergens: [], excluded: [] };
const RULES = { calories: { amount: 600, per: "meal" }, protein: 40, carbs: 0, fat: 20, allergens: ["milk", "sesame"], excluded: ["cilantro", "pork"] };

const save = (body: unknown, cookie = "") => PUT(new Request("http://localhost:3000/api/nutrition-rules", { method: "PUT", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) }));

beforeEach(async () => {
  await db.user.deleteMany();
});

describe("saving rules", () => {
  it("starts empty, then saves and replaces the full set", async () => {
    const ana = await signUp("ana");
    expect(await getRules(ana.id)).toEqual(EMPTY);
    expect((await save(RULES, ana.cookie)).status).toBe(200);
    expect(await getRules(ana.id)).toEqual(RULES);

    await save({ ...EMPTY, calories: { amount: 2000, per: "day" }, allergens: ["milk"] }, ana.cookie);
    expect(await getRules(ana.id)).toEqual({ ...EMPTY, calories: { amount: 2000, per: "day" }, allergens: ["milk"] });
    await save(EMPTY, ana.cookie);
    expect(await db.nutritionRule.count()).toBe(0);
  });

  it("keeps an excluded ingredient or allergen once", async () => {
    const ana = await signUp("ana");
    const response = await save({ ...EMPTY, allergens: ["soy", "milk", "soy"], excluded: ["Onions", "onion", " pork "] }, ana.cookie);
    expect(await response.json()).toMatchObject({ allergens: ["milk", "soy"], excluded: ["Onions", "pork"] });
  });

  it("two saves at once leave one complete set", async () => {
    const ana = await signUp("ana");
    const other = { ...EMPTY, allergens: ["eggs"], fat: 5 };
    const responses = await Promise.all([save(RULES, ana.cookie), save(other, ana.cookie), save(RULES, ana.cookie), save(other, ana.cookie)]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect([RULES, other]).toContainEqual(await getRules(ana.id));
  });

  it.each([
    ["a negative limit", { ...EMPTY, fat: -1 }], ["zero calories", { ...EMPTY, calories: { amount: 0, per: "meal" } }], ["part of a gram", { ...EMPTY, protein: 1.5 }], ["text for a number", { ...EMPTY, carbs: "20" }],
    ["an unknown period", { ...EMPTY, calories: { amount: 500, per: "week" } }], ["an unknown allergen", { ...EMPTY, allergens: ["gluten"] }], ["an empty exclusion", { ...EMPTY, excluded: [" "] }], ["an exclusion with no name", { ...EMPTY, excluded: [", 1"] }],
    ["a very long exclusion", { ...EMPTY, excluded: ["a".repeat(61)] }], ["too many exclusions", { ...EMPTY, excluded: Array.from({ length: 51 }, (_, index) => `item${index}x`) }],
    ["a missing part", { calories: null }], ["another user's ID", { ...EMPTY, userId: "someone" }], ["nothing", null],
  ])("refuses %s", async (_what, body) => {
    const ana = await signUp("ana");
    await save(RULES, ana.cookie);
    const response = await save(body, ana.cookie);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toEqual(expect.any(String));
    expect(await getRules(ana.id)).toEqual(RULES);
  });

  it("explains that gluten can't be checked", async () => {
    const ana = await signUp("ana");
    expect((await (await save({ ...EMPTY, excluded: ["Gluten"] }, ana.cookie)).json()).error).toMatch(/Gluten can't be checked/);
  });
});

describe("privacy", () => {
  it("needs a signed-in user", async () => {
    expect((await save(RULES)).status).toBe(401);
    expect(await db.nutritionRule.count()).toBe(0);
  });

  it("one user can't read another user's rules", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await save(RULES, ana.cookie);
    expect(await getRules(ben.id)).toEqual(EMPTY);
    expect(await (await save(EMPTY, ben.cookie)).json()).toEqual(EMPTY);
  });

  it("one user can't change another user's rules, even by sending their ID", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await save(RULES, ana.cookie);
    await save(EMPTY, ben.cookie);
    await save({ ...EMPTY, fat: 1 }, ben.cookie);
    expect((await save({ ...EMPTY, userId: ana.id }, ben.cookie)).status).toBe(400);
    expect(await getRules(ana.id)).toEqual(RULES);
  });

  it("deletes the rules with the account, and leaves other users' rules", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await save(RULES, ana.cookie);
    await save(RULES, ben.cookie);
    await db.user.delete({ where: { id: ana.id } });
    expect(await getRules(ana.id)).toEqual(EMPTY);
    expect(await getRules(ben.id)).toEqual(RULES);
  });
});
