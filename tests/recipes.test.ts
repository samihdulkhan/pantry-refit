import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/recipes/[id]/route";
import { POST } from "@/app/api/recipes/route";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getRecipe, getRecipeInput, listRecipes } from "@/lib/recipes";

const input = {
  title: "Rice",
  servings: 2,
  ingredients: [
    { amount: "1 1/2", unit: "cups", name: "rice" },
    { amount: "", unit: "", name: "salt to taste" },
  ],
  steps: ["Rinse.", "Simmer."],
};

/** Creates a real account and returns its session cookie. */
async function signUp(name: string) {
  const { headers, response } = await auth.api.signUpEmail({
    body: { name, email: `${name}@example.com`, password: "test-password" },
    returnHeaders: true,
  });
  const cookie = headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  return { id: response.user.id, cookie };
}

function post(body: unknown, cookie = "") {
  return POST(new Request("http://localhost:3000/api/recipes", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
}

function change(method: "PATCH" | "DELETE", id: string, cookie = "", body: unknown = undefined) {
  const request = new Request(`http://localhost:3000/api/recipes/${id}`, {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  });
  return (method === "PATCH" ? PATCH : DELETE)(request, { params: Promise.resolve({ id }) });
}

async function saveRecipe(cookie: string, body: unknown = input): Promise<string> {
  return (await (await post(body, cookie)).json()).id;
}

const edited = {
  title: "Garlic Rice",
  servings: 3,
  ingredients: [
    { amount: "1/3", unit: "cup", name: "rice" },
    { amount: "2", unit: "clove", name: "garlic" },
    { amount: "3", unit: "sprigs", name: "parsley" },
    { amount: "", unit: "to taste", name: "salt" },
  ],
  steps: ["Cook."],
};

beforeEach(async () => {
  await db.user.deleteMany();
});
afterAll(() => db.$disconnect());

describe("creating a recipe", () => {
  it("saves everything the user entered, in order", async () => {
    const ana = await signUp("ana");
    const response = await post(input, ana.cookie);
    expect(response.status).toBe(201);

    const recipe = await getRecipe(ana.id, (await response.json()).id);
    expect(recipe).toMatchObject({ title: "Rice", servings: 2, steps: ["Rinse.", "Simmer."], userId: ana.id });
    expect(recipe?.ingredients.map((item) => [item.originalText, item.quantity?.toNumber() ?? null, item.unit])).toEqual([
      ["1 1/2 cups rice", 1.5, "cups"],
      ["salt to taste", null, null],
    ]);
  });

  it.each([["an invalid recipe", { ...input, title: "" }], ["broken JSON", "{"]])("rejects %s without saving", async (_name, body) => {
    const ana = await signUp("ana");
    expect((await post(body, ana.cookie)).status).toBe(400);
    expect(await db.recipe.count()).toBe(0);
  });
});

describe("recipe ownership", () => {
  it("rejects visitors who are not signed in", async () => {
    expect((await post(input)).status).toBe(401);
    expect(await db.recipe.count()).toBe(0);
  });

  it("uses the session's user, even if the request names someone else", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    await post({ ...input, userId: ben.id }, ana.cookie);
    expect(await listRecipes(ana.id)).toHaveLength(1);
    expect(await listRecipes(ben.id)).toHaveLength(0);
  });

  it("hides a recipe from every other user", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const { id } = await (await post(input, ana.cookie)).json();
    expect(await getRecipe(ana.id, id)).not.toBeNull();
    expect(await getRecipe(ben.id, id)).toBeNull();
    expect(await listRecipes(ben.id)).toEqual([]);
  });
});

describe("editing a recipe", () => {
  it("replaces the old values, and reopens with exactly what was entered", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie);
    expect((await change("PATCH", id, ana.cookie, edited)).status).toBe(200);
    expect(await getRecipeInput(ana.id, id)).toEqual(edited);
    expect((await getRecipe(ana.id, id))?.ingredients.map((item) => item.originalText)).toEqual([
      "1/3 cup rice", "2 cloves garlic", "3 sprigs parsley", "salt to taste",
    ]);
    expect(await db.recipeIngredient.count()).toBe(4);
  });

  it("keeps units saved before the dropdown existed", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie);
    await change("PATCH", id, ana.cookie, await getRecipeInput(ana.id, id));
    expect(await getRecipeInput(ana.id, id)).toEqual(input);
  });

  it("changes nothing when the edit is invalid", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie);
    expect((await change("PATCH", id, ana.cookie, { ...edited, title: "" })).status).toBe(400);
    expect(await getRecipeInput(ana.id, id)).toEqual(input);
  });
});

describe("deleting a recipe", () => {
  it("removes only that recipe and its ingredients", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie);
    const other = await saveRecipe(ana.cookie, edited);
    expect((await change("DELETE", id, ana.cookie)).status).toBe(204);
    expect((await listRecipes(ana.id)).map((recipe) => recipe.id)).toEqual([other]);
    expect(await db.recipeIngredient.count({ where: { recipeId: id } })).toBe(0);
    expect((await change("DELETE", id, ana.cookie)).status).toBe(404);
  });
});

describe.each(["PATCH", "DELETE"] as const)("%s ownership", (method) => {
  it("refuses other users and signed-out visitors, and leaves the recipe unchanged", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const id = await saveRecipe(ana.cookie);
    expect((await change(method, id, ben.cookie, edited)).status).toBe(404);
    expect((await change(method, id, "", edited)).status).toBe(401);
    expect(await getRecipeInput(ana.id, id)).toEqual(input);
    expect(await getRecipeInput(ben.id, id)).toBeNull();
  });
});
