import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/pantry/[id]/route";
import { POST } from "@/app/api/pantry/route";
import { db } from "@/lib/db";
import { getPantryItem, listPantryItems } from "@/lib/pantry";
import { signUp } from "./helpers";

const rice = { name: "Rice", quantity: "1 1/2", unit: "lb", location: "PANTRY", expiresOn: "2027-06-01" };
const herbs = { name: "Parsley", quantity: "1/3", unit: "bunch", location: "FRIDGE", expiresOn: null };

function request(method: string, cookie: string, body: unknown) {
  return new Request("http://localhost:3000/api/pantry", {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const post = (body: unknown, cookie = "") => POST(request("POST", cookie, body));

function change(method: "PATCH" | "DELETE", id: string, cookie = "", body?: unknown) {
  return (method === "PATCH" ? PATCH : DELETE)(request(method, cookie, body), { params: Promise.resolve({ id }) });
}

async function save(cookie: string, body: unknown = rice): Promise<string> {
  return (await (await post(body, cookie)).json()).id;
}

beforeEach(async () => {
  await db.user.deleteMany();
});
afterAll(() => db.$disconnect());

describe("pantry items", () => {
  it.each([["every field", rice], ["a custom unit and no expiry", herbs], ["no unit", { ...rice, unit: "" }]])("creates an item with %s", async (_name, body) => {
    const ana = await signUp("ana");
    const response = await post(body, ana.cookie);
    expect(response.status).toBe(201);
    const { id } = await response.json();
    expect(await getPantryItem(ana.id, id)).toEqual({ id, ...body });
  });

  it("edits every field, and can clear the expiry date", async () => {
    const ana = await signUp("ana");
    const id = await save(ana.cookie);
    expect((await change("PATCH", id, ana.cookie, herbs)).status).toBe(200);
    expect(await listPantryItems(ana.id)).toEqual([{ id, ...herbs }]);
    expect((await db.pantryItem.findFirst())?.quantity.toNumber()).toBe(0.333);
  });

  it("deletes only the chosen item", async () => {
    const ana = await signUp("ana");
    const id = await save(ana.cookie);
    const other = await save(ana.cookie, herbs);
    expect((await change("DELETE", id, ana.cookie)).status).toBe(204);
    expect((await listPantryItems(ana.id)).map((item) => item.id)).toEqual([other]);
    expect((await change("DELETE", id, ana.cookie)).status).toBe(404);
  });

  it("lists the soonest expiry first and no expiry last", async () => {
    const ana = await signUp("ana");
    for (const [name, expiresOn] of [["Salt", null], ["Beans", "2028-01-01"], ["Milk", "2026-12-30"], ["Flour", null], ["Old ham", "2026-01-01"], ["Eggs", "2026-12-30"]]) {
      await save(ana.cookie, { ...rice, name, expiresOn });
    }
    expect((await listPantryItems(ana.id)).map((item) => item.name)).toEqual(["Old ham", "Eggs", "Milk", "Beans", "Flour", "Salt"]);
  });
});

describe("pantry validation", () => {
  const cases: [string, unknown][] = [
    ["a blank name", { ...rice, name: "  " }],
    ["no quantity", { ...rice, quantity: "" }],
    ["a zero quantity", { ...rice, quantity: "0" }],
    ["a negative quantity", { ...rice, quantity: "-1" }],
    ["a quantity in words", { ...rice, quantity: "some" }],
    ["to taste as the unit", { ...rice, unit: "to taste" }],
    ["an unknown location", { ...rice, location: "GARAGE" }],
    ["an impossible date", { ...rice, expiresOn: "2026-02-30" }],
    ["broken JSON", "{"],
  ];

  it.each(cases)("rejects %s when creating and editing", async (_name, body) => {
    const ana = await signUp("ana");
    const id = await save(ana.cookie);
    expect((await post(body, ana.cookie)).status).toBe(400);
    expect((await change("PATCH", id, ana.cookie, body)).status).toBe(400);
    expect(await listPantryItems(ana.id)).toEqual([{ id, ...rice }]);
  });
});

describe("pantry ownership", () => {
  it("uses the session's user, even if the request names someone else", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await save(ana.cookie, { ...rice, userId: ben.id });
    expect(await listPantryItems(ana.id)).toHaveLength(1);
    expect(await listPantryItems(ben.id)).toEqual([]);
  });

  it("hides an item from other users and signed-out visitors, who cannot change it", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const id = await save(ana.cookie);
    expect(await getPantryItem(ben.id, id)).toBeNull();
    expect((await post(rice)).status).toBe(401);
    for (const method of ["PATCH", "DELETE"] as const) {
      expect((await change(method, id, ben.cookie, herbs)).status).toBe(404);
      expect((await change(method, id, "", herbs)).status).toBe(401);
    }
    expect(await listPantryItems(ana.id)).toEqual([{ id, ...rice }]);
  });
});
