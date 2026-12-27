import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as GET_PHOTO } from "@/app/api/recipes/[id]/photo/route";
import { DELETE, PATCH } from "@/app/api/recipes/[id]/route";
import { POST } from "@/app/api/recipes/route";
import { db } from "@/lib/db";
import { getRecipe, listRecipes, photoUrl, toRecipeInput } from "@/lib/recipes";
import { signUp } from "./helpers";

const input = {
  title: "Rice",
  servings: 2,
  ingredients: [
    { amount: "1 1/2", unit: "cups", name: "rice" },
    { amount: "", unit: "", name: "salt to taste" },
  ],
  steps: ["Rinse.", "Simmer."],
};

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

async function getRecipeInput(userId: string, id: string) {
  const recipe = await getRecipe(userId, id);
  return recipe && toRecipeInput(recipe);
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

describe("description and source", () => {
  it("keeps the source when editing, and can clear the description", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie, { ...input, description: "Quick.", sourceUrl: "https://example.com/rice" });
    await change("PATCH", id, ana.cookie, { ...input, sourceUrl: "https://example.com/other" });
    expect(await getRecipe(ana.id, id)).toMatchObject({ description: "Quick.", sourceUrl: "https://example.com/rice" });
    await change("PATCH", id, ana.cookie, { ...input, description: "" });
    expect((await getRecipe(ana.id, id))?.description).toBeNull();
  });

  it("only accepts website links as the source", async () => {
    const ana = await signUp("ana");
    expect((await post({ ...input, sourceUrl: "javascript:alert(1)" }, ana.cookie)).status).toBe(400);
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

describe("recipe pictures", () => {
  // Only the first bytes are checked, so these stand in for real JPEG files.
  const jpeg = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)]);
  const first = jpeg("first");
  const second = jpeg("second");
  const withPhoto = (photo: Buffer | null) => ({ ...input, photo: photo?.toString("base64") ?? null });
  const getPhoto = (id: string, cookie = "", headers = {}) =>
    GET_PHOTO(new Request(`http://localhost:3000/api/recipes/${id}/photo`, { headers: { cookie, ...headers } }), { params: Promise.resolve({ id }) });
  const bytes = async (response: Response) => Buffer.from(await response.arrayBuffer());

  it("saves, keeps, replaces and removes a picture", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie, withPhoto(first));
    const saved = await getPhoto(id, ana.cookie);
    expect(saved.headers.get("content-type")).toBe("image/jpeg");
    expect(await bytes(saved)).toEqual(first);
    expect((await getPhoto(id, ana.cookie, { "if-none-match": saved.headers.get("etag") })).status).toBe(304);

    await change("PATCH", id, ana.cookie, input);
    expect(await bytes(await getPhoto(id, ana.cookie))).toEqual(first);

    const oldUrl = photoUrl((await listRecipes(ana.id))[0]);
    await change("PATCH", id, ana.cookie, withPhoto(second));
    expect(await bytes(await getPhoto(id, ana.cookie))).toEqual(second);
    expect(photoUrl((await listRecipes(ana.id))[0])).not.toBe(oldUrl);

    await change("PATCH", id, ana.cookie, withPhoto(null));
    expect((await getPhoto(id, ana.cookie)).status).toBe(404);
    expect(photoUrl((await listRecipes(ana.id))[0])).toBeNull();
  });

  it("deletes the picture with its recipe", async () => {
    const ana = await signUp("ana");
    const id = await saveRecipe(ana.cookie, withPhoto(first));
    await change("DELETE", id, ana.cookie);
    expect(await db.recipePhoto.count()).toBe(0);
  });

  it("hides the picture from other users and signed-out visitors, who cannot change it", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const id = await saveRecipe(ana.cookie, withPhoto(first));
    expect((await getPhoto(id, ben.cookie)).status).toBe(404);
    expect((await getPhoto(id)).status).toBe(401);
    expect((await change("PATCH", id, ben.cookie, withPhoto(second))).status).toBe(404);
    expect((await change("PATCH", id, ben.cookie, withPhoto(null))).status).toBe(404);
    expect(await bytes(await getPhoto(id, ana.cookie))).toEqual(first);
  });

  it.each([
    ["a file that is not a JPEG", Buffer.from("<svg></svg>")],
    ["a picture that is too large", jpeg("x".repeat(3_000_000))],
  ])("rejects %s", async (_name, photo) => {
    const ana = await signUp("ana");
    expect((await post(withPhoto(photo), ana.cookie)).status).toBe(400);
    expect(await db.recipe.count()).toBe(0);
  });
});
