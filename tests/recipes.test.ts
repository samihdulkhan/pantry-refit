import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/recipes/route";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getRecipe, listRecipes } from "@/lib/recipes";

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
