import http from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as photoRoute from "@/app/api/imports/photo/route";
import { DELETE, PATCH } from "@/app/api/recipes/[id]/route";
import { POST as SAVE } from "@/app/api/recipes/route";
import { db } from "@/lib/db";
import { returnImport, takeImport } from "@/lib/import/daily-limit";
import { MAX_PHOTO_BYTES } from "@/lib/import/photo-rules";
import { toDraft } from "@/lib/import/read-photo";
import { getRecipe, listRecipes, toRecipeInput } from "@/lib/recipes";
import { signUp } from "./helpers";

// What the AI service sends back for a photo of a recipe card. A local server stands in for the service.
const card = {
  title: "Grandma's Pancakes",
  servings: "Serves 4",
  time: "Prep 10 min, cook 20 min",
  ingredients: [
    { line: "1 ½ cups flour", clear: true },
    { line: "2 eggs", clear: true },
    { line: "salt", clear: true },
    { line: "12 tsp baking soda", clear: false },
    { line: "[unclear] cup milk", clear: true },
  ],
  steps: ["Mix everything.", "Cook until\n golden."],
};

type AiRequest = { model: string; messages: { content: { type: string; source?: { media_type: string; data: string } }[] }[] };
let requests: { key: string | undefined; body: AiRequest }[];
let reply: { status: number; body: unknown };

const says = (text: string, stop_reason = "end_turn") => ({
  status: 200,
  body: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } },
});

const server = http.createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const { authorization, "x-api-key": key } = request.headers;
  requests.push({ key: authorization ?? String(key), body: JSON.parse(Buffer.concat(chunks).toString()) });
  response.writeHead(reply.status, { "Content-Type": "application/json" }).end(JSON.stringify(reply.body));
});

const picture = () => sharp({ create: { width: 60, height: 40, channels: 3, background: "white" } });
const jpeg = await picture().jpeg().toBuffer();

function upload(body: Buffer | string | null, cookie = "", type = "image/jpeg") {
  return photoRoute.POST(new Request("http://localhost:3000/api/imports/photo", {
    method: "POST",
    headers: { "Content-Type": type, cookie },
    body: typeof body === "string" || body === null ? body : new Uint8Array(body),
  }));
}

function save(body: unknown, cookie = "") {
  return SAVE(new Request("http://localhost:3000/api/recipes", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  }));
}

/** Every row of every table that could hold something about an import. */
async function storedData() {
  return JSON.stringify([await db.recipe.findMany(), await db.recipePhoto.findMany(), await db.importCount.findMany()]);
}

const usedToday = async (userId: string) => (await db.importCount.findUnique({ where: { userId_kind: { userId, kind: "PHOTO" } } }))?.count ?? 0;

let ana: { id: string; cookie: string };
let ben: { id: string; cookie: string };

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
  await db.$disconnect();
});
beforeEach(async () => {
  await db.user.deleteMany();
  ana = await signUp("ana");
  ben = await signUp("ben");
  requests = [];
  reply = says(JSON.stringify(card));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("toDraft", () => {
  it("splits clear lines and keeps unclear ones whole", () => {
    const draft = toDraft(card);
    expect(draft).toMatchObject({ title: "Grandma's Pancakes", servings: 4, time: "Prep 10 min, cook 20 min", steps: ["Mix everything.", "Cook until golden."] });
    expect(draft.ingredients.map(({ amount, unit, name, unclear }) => [amount, unit, name, unclear])).toEqual([
      ["1 1/2", "cup", "flour", false],
      ["2", "", "eggs", false],
      ["", "", "salt", true],
      ["", "", "12 tsp baking soda", true],
      ["", "", "[unclear] cup milk", true],
    ]);
  });

  it("never fills in what the photo doesn't show", () => {
    const draft = toDraft({ title: "", servings: "", time: "", ingredients: [{ line: "flour", clear: true }], steps: [] });
    expect(draft).toEqual({
      title: "", servings: null, servingsText: "", time: "", steps: [],
      ingredients: [{ original: "flour", amount: "", unit: "", name: "flour", unclear: true }],
    });
  });

  it.each(["24 cookies", "4-6 servings", "Serves [unclear]"])("doesn't guess servings from %j", (servings) => {
    expect(toDraft({ ...card, servings })).toMatchObject({ servings: null, servingsText: servings });
  });

  it.each([
    ["an empty copy", { title: "Lunch", servings: "", time: "", ingredients: [], steps: [" "] }, /No recipe was found/],
    ["a missing field", { title: "Lunch" }, /could not be read/],
    ["a wrong type", { ...card, steps: "Mix" }, /could not be read/],
    ["nothing", null, /could not be read/],
    ["too many steps", { ...card, steps: Array(101).fill("Mix") }, /too long/],
  ])("refuses %s", (_name, value, message) => {
    expect(() => toDraft(value)).toThrow(message);
  });
});

describe("checking the file", () => {
  it.each([
    ["JPG", () => picture().jpeg()],
    ["PNG", () => picture().png()],
    ["WebP", () => picture().webp()],
  ])("reads a %s and sends the AI a clean JPEG", async (_name, make) => {
    const response = await upload(await make().toBuffer(), ana.cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ title: card.title });
    const image = requests[0].body.messages[0].content[0].source;
    expect(image?.media_type).toBe("image/jpeg");
    expect((await sharp(Buffer.from(image!.data, "base64")).metadata()).format).toBe("jpeg");
    expect(requests[0].key).toContain("test-key");
  });

  it("removes hidden details such as the location, and shrinks big photos", async () => {
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "white" } })
      .withExif({ IFD0: { Copyright: "secret-place" } }).jpeg().toBuffer();
    expect(big.includes("secret-place")).toBe(true);
    await upload(big, ana.cookie);
    const sent = Buffer.from(requests[0].body.messages[0].content[0].source!.data, "base64");
    expect(sent.includes("secret-place")).toBe(false);
    expect(await sharp(sent).metadata()).toMatchObject({ width: 2576, height: 1932 });
  });

  it.each<[string, () => Promise<Buffer | string | null> | Buffer | string | null, RegExp]>([
    ["no file", () => null, /JPG, PNG or WebP/],
    ["text", () => "not a picture", /JPG, PNG or WebP/],
    ["an SVG", () => "<svg xmlns='http://www.w3.org/2000/svg'/>", /JPG, PNG or WebP/],
    ["a GIF", () => picture().gif().toBuffer(), /JPG, PNG or WebP/],
    ["a PDF", () => "%PDF-1.7", /JPG, PNG or WebP/],
    ["a fake JPG", () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, 65)]), /damaged/],
    ["a cut-off JPG", async () => {
      const noise = await sharp({ create: { width: 300, height: 300, channels: 3, background: "white", noise: { type: "gaussian", mean: 128, sigma: 30 } } }).jpeg().toBuffer();
      return noise.subarray(0, noise.length / 2);
    }, /damaged/],
    ["too many pixels", () => sharp({ create: { width: 8000, height: 7000, channels: 3, background: "white" } }).png().toBuffer(), /too big/],
    ["over 10 MB", () => Buffer.concat([jpeg, Buffer.alloc(MAX_PHOTO_BYTES)]), /over 10 MB/],
  ])("rejects %s without calling the AI or using up an import", async (_name, make, message) => {
    const response = await upload(await make(), ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(message);
    expect(requests).toHaveLength(0);
    expect(await usedToday(ana.id)).toBe(0);
  });

  it("rejects signed-out uploads", async () => {
    expect((await upload(jpeg)).status).toBe(401);
    expect((await upload(jpeg, "better-auth.session_token=fake")).status).toBe(401);
    expect(requests).toHaveLength(0);
  });

  it("says so when no AI key is set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const response = await upload(jpeg, ana.cookie);
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/isn't set up/);
  });
});

describe("daily limit", () => {
  it("allows 10 photos a day for each user, then explains", async () => {
    for (let count = 1; count <= 10; count++) expect((await upload(jpeg, ana.cookie)).status).toBe(200);
    const blocked = await upload(jpeg, ana.cookie);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe("You've used all 10 photo imports for today. Try again after midnight Eastern time, or add the recipe by hand.");
    expect(requests).toHaveLength(10);
    expect((await upload(jpeg, ben.cookie)).status).toBe(200);
  });

  it("starts again the next day", async () => {
    for (let count = 1; count <= 10; count++) await takeImport(ana.id, "PHOTO", "2026-12-29");
    expect(await takeImport(ana.id, "PHOTO", "2026-12-29")).toBe(false);
    expect(await takeImport(ana.id, "PHOTO", "2026-12-30")).toBe(true);
    expect(await usedToday(ana.id)).toBe(1);
  });

  it("can't be passed by sending many at once", async () => {
    const results = await Promise.all(Array.from({ length: 25 }, () => takeImport(ana.id, "PHOTO")));
    expect(results.filter(Boolean)).toHaveLength(10);
  });

  it("never gives back more than was used", async () => {
    await takeImport(ana.id, "PHOTO");
    await returnImport(ana.id, "PHOTO");
    await returnImport(ana.id, "PHOTO");
    expect(await usedToday(ana.id)).toBe(0);
  });
});

describe("AI service problems", () => {
  it.each([401, 429, 500, 529])("doesn't count a photo when the service answers %i", async (status) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reply = { status, body: { type: "error", error: { type: "some_error", message: "private detail" } } };
    const response = await upload(jpeg, ana.cookie);
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/didn't count toward your limit/);
    expect(await usedToday(ana.id)).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private detail");
  });

  it.each([
    ["a refusal", says("", "refusal")],
    ["a copy that was cut short", says('{"title": "Panc', "max_tokens")],
    ["a complete copy with the wrong ending", says(JSON.stringify(card), "schema_enforcement_failed")],
    ["text that isn't data", says("Here is your recipe!")],
  ])("shows a clear message for %s", async (_name, answer) => {
    reply = answer;
    const response = await upload(jpeg, ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/could not be read/);
    expect(await usedToday(ana.id)).toBe(1);
  });
});

describe("review, save and cancel", () => {
  it("stores nothing but the count until the user saves, which is also what canceling leaves", async () => {
    const response = await upload(jpeg, ana.cookie);
    expect(response.headers.get("location")).toBeNull();
    const day = (await db.importCount.findMany())[0].day;
    expect(await storedData()).toBe(JSON.stringify([[], [], [{ userId: ana.id, kind: "PHOTO", day, count: 1 }]]));
  });

  it("saves the edited draft as a normal recipe, without the photo", async () => {
    const draft = await (await upload(jpeg, ana.cookie)).json();
    const ingredients = draft.ingredients.map(({ amount, unit, name }: Record<string, string>) => ({ amount, unit, name }));
    ingredients[3] = { amount: "1/2", unit: "tsp", name: "baking soda" };
    const response = await save({ title: "My Pancakes", servings: draft.servings, time: draft.time, steps: draft.steps, ingredients }, ana.cookie);
    expect(response.status).toBe(201);

    const recipe = await getRecipe(ana.id, (await response.json()).id);
    expect(recipe).toMatchObject({ title: "My Pancakes", servings: 4, time: "Prep 10 min, cook 20 min", sourceUrl: null, photo: null });
    expect(recipe?.ingredients.map((item) => item.originalText)).toEqual(["1 1/2 cups flour", "2 eggs", "salt", "1/2 tsp baking soda", "[unclear] cup milk"]);
    expect(await db.recipePhoto.count()).toBe(0);
  });

  it("uses the same checks as any recipe when saving", async () => {
    const draft = await (await upload(jpeg, ana.cookie)).json();
    expect((await save({ ...draft, title: "" }, ana.cookie)).status).toBe(400);
    expect((await save({ ...draft, servings: null }, ana.cookie)).status).toBe(400);
    expect((await save({ ...draft, time: "x".repeat(101) }, ana.cookie)).status).toBe(400);
    expect((await save(draft)).status).toBe(401);
    expect(await db.recipe.count()).toBe(0);
  });

  it("keeps, changes and removes the time when a recipe is edited", async () => {
    const recipe = { title: "Rice", servings: 2, time: "20 min", ingredients: [{ amount: "1", unit: "cup", name: "rice" }], steps: ["Simmer."] };
    const { id } = await (await save(recipe, ana.cookie)).json();
    const edit = async (body: unknown) => {
      await PATCH(new Request(`http://localhost:3000/api/recipes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", cookie: ana.cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
      return toRecipeInput((await getRecipe(ana.id, id))!).time;
    };
    expect(await edit({ ...recipe, time: undefined })).toBe("20 min");
    expect(await edit({ ...recipe, time: "25 min" })).toBe("25 min");
    expect(await edit({ ...recipe, time: "" })).toBeUndefined();
  });
});

describe("other users", () => {
  it("have no address to open an import at", () => {
    expect(Object.keys(photoRoute).filter((name) => name === name.toUpperCase())).toEqual(["POST"]);
  });

  it("can't see, change or delete a recipe saved from a photo", async () => {
    const draft = await (await upload(jpeg, ana.cookie)).json();
    const { id } = await (await save(draft, ana.cookie)).json();
    expect(await getRecipe(ben.id, id)).toBeNull();
    expect(await listRecipes(ben.id)).toEqual([]);
    const request = (method: string) => new Request(`http://localhost:3000/api/recipes/${id}`, { method, headers: { "Content-Type": "application/json", cookie: ben.cookie }, body: JSON.stringify(draft) });
    expect((await PATCH(request("PATCH"), { params: Promise.resolve({ id }) })).status).toBe(404);
    expect((await DELETE(request("DELETE"), { params: Promise.resolve({ id }) })).status).toBe(404);
    expect((await getRecipe(ana.id, id))?.title).toBe(card.title);
  });
});
