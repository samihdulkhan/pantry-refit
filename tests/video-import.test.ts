import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as videoRoute from "@/app/api/imports/video/route";
import { DELETE, PATCH } from "@/app/api/recipes/[id]/route";
import { POST as SAVE } from "@/app/api/recipes/route";
import { db } from "@/lib/db";
import { returnImport, takeImport } from "@/lib/import/daily-limit";
import type { MergedIngredient } from "@/lib/import/merge-sources";
import { MAX_VIDEO_MB } from "@/lib/import/video-rules";
import { getRecipe, listRecipes } from "@/lib/recipes";
import { signUp } from "./helpers";

const YOUTUBE = "https://www.youtube.com/watch?v=aaaaaaaaaaa";
const TIKTOK = "https://www.tiktok.com/@cook/video/7543693751290481942";
const REEL = "https://www.instagram.com/reel/DX7lzTOJ1p6/";
const STORE = "https://api.apify.com/v2/key-value-stores/media1/records/video-1";
const VIDEO_BYTES = "pretend-video-bytes";

const nothing = { title: "", servings: "", time: "", ingredients: [], steps: [] };
const line = (text: string, at = "", clear = true) => ({ line: text, at, clear });
const step = (text: string, at = "") => ({ text, at });

const DESCRIPTION = "2 cups flour\n2 eggs\nServes 4\n30 min\nMix. Bake.";
const written = { title: "Pancakes", servings: "Serves 4", time: "30 min", ingredients: [line("2 cups flour"), line("2 eggs")], steps: [step("Mix."), step("Bake.")] };
const spoken = { ...nothing, ingredients: [line("3 cups flour", "01:12"), line("2 eggs", "1:15")], steps: [step("Mix.", "1:20"), step("Bake.", "2:00")] };

type Reply = { status?: number; body?: unknown; raw?: Buffer | string; type?: string; location?: string };
type Sent = { method: string; path: string; headers: http.IncomingHttpHeaders; body: string };
let sent: Sent[];
// One local server stands in for YouTube, Gemini and Apify. Each test can change any answer.
let answers: {
  video: Reply; comments: Reply; gemini: (body: string) => Reply; start: Reply; run: () => Reply; items: Reply; tiktokComments: Reply; file: Reply; remove: Reply;
};

const says = (value: unknown, finishReason = "STOP"): Reply => ({ body: { candidates: [{ finishReason, content: { parts: [{ text: "thinking", thought: true }, { text: typeof value === "string" ? value : JSON.stringify(value) }] } }] } });
const isVideo = (body: string) => /fileData|inlineData/.test(body);
const run = (status: string): Reply => ({ body: { data: { id: "run1", status } } });
const youtubeVideo = (change: object = {}, duration = "PT4M5S"): Reply => ({
  body: { items: [{ snippet: { title: "Fluffy Pancakes", description: DESCRIPTION, channelId: "cook-channel", liveBroadcastContent: "none", ...change }, contentDetails: { duration } }] },
});
const comment = (text: string, channel: string) => ({ snippet: { topLevelComment: { snippet: { textDisplay: text, authorChannelId: { value: channel } } } } });
const tiktok = (change: object = {}): Reply => ({
  body: [{ text: DESCRIPTION, webVideoUrl: TIKTOK, authorMeta: { name: "cook" }, videoMeta: { duration: 40 }, mediaUrls: [STORE], isSlideshow: false, commentsDatasetUrl: "https://api.apify.com/v2/datasets/comments1/items?clean=true", ...change }],
});
const reel = (change: object = {}): Reply => ({
  body: [{ type: "Video", caption: DESCRIPTION, ownerUsername: "cook", latestComments: [{ text: "Yum", ownerUsername: "fan" }], videoDuration: 30, transcript: "Add three cups of flour", downloadedVideo: null, ...change }],
});

function pick({ method, path, body }: Sent): Reply {
  if (path.startsWith("/youtube/v3/videos")) return answers.video;
  if (path.startsWith("/youtube/v3/commentThreads")) return answers.comments;
  if (path.startsWith("/v1beta/")) return answers.gemini(body);
  if (method === "DELETE") return answers.remove;
  if (path.startsWith("/v2/actors/")) return answers.start;
  if (path.endsWith("/abort")) return run("ABORTED");
  if (path.startsWith("/v2/actor-runs/run1/dataset/items")) return answers.items;
  if (path.startsWith("/v2/actor-runs/run1")) return answers.run();
  if (path.startsWith("/v2/datasets/comments1/items")) return answers.tiktokComments;
  if (path.startsWith("/v2/key-value-stores/media1/records/")) return answers.file;
  return { status: 404 };
}

const server = http.createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const entry = { method: request.method ?? "", path: request.url ?? "", headers: request.headers, body: Buffer.concat(chunks).toString() };
  sent.push(entry);
  const { status = 200, body = {}, raw, type = "application/json", location } = pick(entry);
  response.writeHead(status, { "Content-Type": type, ...(location ? { Location: location } : {}) }).end(raw ?? JSON.stringify(body));
});

const post = (body: unknown, cookie = "") => videoRoute.POST(new Request("http://localhost:3000/api/imports/video", {
  method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body),
}));
const save = (body: unknown, cookie = "") => SAVE(new Request("http://localhost:3000/api/recipes", {
  method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body),
}));

const usedToday = async (userId: string) => (await db.importCount.findUnique({ where: { userId_kind: { userId, kind: "VIDEO" } } }))?.count ?? 0;
const deleted = () => sent.filter(({ method }) => method === "DELETE").map(({ path }) => path);
const geminiCalls = () => sent.filter(({ path }) => path.startsWith("/v1beta/"));
const RUN_PARTS = ["/v2/actor-runs/run1/dataset", "/v2/actor-runs/run1/key-value-store", "/v2/actor-runs/run1/request-queue", "/v2/actor-runs/run1"];

let ana: { id: string; cookie: string };
let ben: { id: string; cookie: string };
let log: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const name of ["GEMINI_API_URL", "YOUTUBE_API_URL", "APIFY_API_URL"]) vi.stubEnv(name, address);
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
  sent = [];
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  answers = {
    video: youtubeVideo(),
    comments: { body: { items: [comment("First!", "fan-channel")] } },
    gemini: (body) => says(isVideo(body) ? { spoken, screen: nothing } : written),
    start: { status: 201, ...run("RUNNING") },
    run: () => run("SUCCEEDED"),
    items: tiktok(),
    tiktokComments: { body: [{ text: "Yum", uniqueId: "fan" }] },
    file: { raw: VIDEO_BYTES, type: "video/mp4" },
    remove: { status: 204, raw: "" },
  };
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("YouTube", () => {
  it("reads the page and the video separately, then shows where they disagree", async () => {
    const response = await post({ url: `${YOUTUBE}&t=5` }, ana.cookie);
    expect(response.status).toBe(200);
    const draft = await response.json();
    expect(draft).toMatchObject({ url: YOUTUBE, title: "Fluffy Pancakes", servings: 4, time: "30 min", steps: ["Mix.", "Bake."], canReadScreen: false });
    expect(draft.ingredients).toMatchObject([
      { name: "flour", amount: "", unit: "", conflict: true, versions: [{ from: "Description", text: "2 cups flour" }, { from: "Spoken at 1:12", text: "3 cups flour" }] },
      { name: "eggs", amount: "2", conflict: false },
    ]);
    expect(draft.review.sources).toEqual(["Description", "Spoken"]);
    expect(geminiCalls()).toHaveLength(2);
    // The video is opened by Google itself. We never download from YouTube.
    expect(geminiCalls().find(({ body }) => isVideo(body))?.body).toContain(`"fileUri":"${YOUTUBE}"`);
    expect(sent.some(({ path }) => path.startsWith("/v2/"))).toBe(false);
  });

  it("reads the creator's comments, but nobody else's", async () => {
    answers.comments = { body: { items: [comment("Use 9 cups, trust me", "fan-channel"), comment("Recipe: 2 cups flour", "cook-channel")] } };
    await post({ url: YOUTUBE }, ana.cookie);
    const bodies = geminiCalls().map(({ body }) => body).join();
    expect(bodies).toContain("Recipe: 2 cups flour");
    expect(bodies).not.toContain("trust me");
  });

  it("works when comments are turned off", async () => {
    answers.comments = { status: 403, body: { error: {} } };
    expect((await post({ url: YOUTUBE }, ana.cookie)).status).toBe(200);
  });

  it.each<[string, () => void, RegExp]>([
    ["a private or deleted video", () => { answers.video = { body: { items: [] } }; }, /private, deleted or doesn't exist/],
    ["a live video", () => { answers.video = youtubeVideo({ liveBroadcastContent: "live" }); }, /is live/],
    ["a video over 30 minutes", () => { answers.video = youtubeVideo({}, "PT30M1S"); }, /over 30 minutes/],
    ["a video over a day", () => { answers.video = youtubeVideo({}, "P1DT2S"); }, /over 30 minutes/],
  ])("refuses %s, offers pasting and doesn't count it", async (_name, change, message) => {
    change();
    const response = await post({ url: YOUTUBE }, ana.cookie);
    expect(response.status).toBe(422);
    const { error } = await response.json();
    expect(error).toMatch(message);
    expect(error).toMatch(/didn't count toward your limit. You can paste its caption or transcript/);
    expect(geminiCalls()).toHaveLength(0);
    expect(await usedToday(ana.id)).toBe(0);
  });

  it("still uses the description when the video itself can't be opened, and says so", async () => {
    answers.gemini = (body) => (isVideo(body) ? { status: 403, body: {} } : says(written));
    const draft = await (await post({ url: YOUTUBE }, ana.cookie)).json();
    expect(draft.review).toMatchObject({ sources: ["Description"], notes: ["The video's speech and on-screen text could not be read."] });
    expect(draft.ingredients[0]).toMatchObject({ amount: "2", conflict: false });
  });

  it("never trusts an amount that isn't in the description", async () => {
    answers.gemini = (body) => says(isVideo(body) ? { spoken: nothing, screen: nothing } : { ...written, ingredients: [line("5 cups flour")] });
    const draft = await (await post({ url: YOUTUBE }, ana.cookie)).json();
    expect(draft.ingredients).toMatchObject([{ amount: "", name: "5 cups flour", unclear: true }]);
  });
});

describe("TikTok", () => {
  it("reads the caption, the creator's comment and the video, then deletes every copy at Apify", async () => {
    answers.tiktokComments = { body: [{ text: "Use 9 cups", uniqueId: "fan" }, { text: "Also 1 tsp salt", uniqueId: "cook" }] };
    const states = ["RUNNING", "SUCCEEDED"];
    answers.run = () => run(states.shift() ?? "SUCCEEDED");
    const response = await post({ url: TIKTOK }, ana.cookie);
    expect(response.status).toBe(200);
    expect((await response.json()).review.sources).toEqual(["Caption", "Creator's comment", "Spoken"]);

    const bodies = geminiCalls().map(({ body }) => body).join();
    expect(bodies).toContain("Also 1 tsp salt");
    expect(bodies).not.toContain("Use 9 cups");
    expect(bodies).toContain(Buffer.from(VIDEO_BYTES).toString("base64"));
    expect(deleted().sort()).toEqual([...RUN_PARTS, "/v2/datasets/comments1", "/v2/key-value-stores/media1"].sort());
    expect(deleted().at(-1)).toBe("/v2/actor-runs/run1");
    // The copy is already gone before the AI starts reading.
    expect(sent.findLastIndex(({ method }) => method === "DELETE")).toBeLessThan(sent.findIndex(({ path }) => path.startsWith("/v1beta/")));
    expect(sent.find(({ path }) => path.startsWith("/v2/actors/"))?.path).toContain("maxTotalChargeUsd=0.5");
  });

  it("replaces a short share link with the video's full address", async () => {
    expect(await (await post({ url: "https://vm.tiktok.com/ZMabc123/" }, ana.cookie)).json()).toMatchObject({ url: TIKTOK });
  });

  it.each<[string, () => void, RegExp]>([
    ["a private video", () => { answers.items = { body: [{ url: TIKTOK, error: "Not found", errorCode: "POST_NOT_FOUND_OR_PRIVATE" }] }; }, /TikTok won't show that video/],
    ["an empty answer", () => { answers.items = { body: [] }; }, /TikTok won't show that video/],
    ["a photo post", () => { answers.items = tiktok({ isSlideshow: true }); }, /set of photos/],
  ])("explains %s, deletes the copy and doesn't count it", async (_name, change, message) => {
    change();
    const response = await post({ url: TIKTOK }, ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(message);
    expect(deleted()).toEqual(expect.arrayContaining(RUN_PARTS));
    expect(geminiCalls()).toHaveLength(0);
    expect(await usedToday(ana.id)).toBe(0);
  });

  it.each<[string, () => void, RegExp]>([
    ["is too large", () => { answers.file = { raw: Buffer.alloc(MAX_VIDEO_MB * 1024 * 1024 + 1), type: "video/mp4" }; }, /over 50 MB/],
    ["is too long", () => { answers.items = tiktok({ videoMeta: { duration: 1801 } }); }, /over 30 minutes/],
    ["can't be downloaded", () => { answers.file = { status: 404 }; }, /could not be downloaded/],
    ["was not saved by Apify", () => { answers.items = tiktok({ mediaUrls: [] }); }, /could not be downloaded/],
    ["is at an unknown address", () => { answers.items = tiktok({ mediaUrls: ["http://169.254.169.254/latest/meta-data"] }); }, /could not be downloaded/],
  ])("uses the caption alone when the video %s, and says so", async (_name, change, note) => {
    change();
    const response = await post({ url: TIKTOK }, ana.cookie);
    expect(response.status).toBe(200);
    const { review } = await response.json();
    expect(review.sources).toEqual(["Caption"]);
    expect(review.notes.join()).toMatch(note);
    expect(geminiCalls().some(({ body }) => isVideo(body))).toBe(false);
    expect(deleted()).toEqual(expect.arrayContaining(RUN_PARTS));
  });

  it("follows Apify to its own storage without sending our key there", async () => {
    const other = http.createServer((request, response) => {
      expect(request.headers.authorization).toBeUndefined();
      response.writeHead(200, { "Content-Type": "video/mp4" }).end("moved-video");
    });
    await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
    answers.file = { status: 302, location: `http://127.0.0.1:${(other.address() as AddressInfo).port}/file` };
    await post({ url: TIKTOK }, ana.cookie);
    other.closeAllConnections();
    other.close();
    expect(geminiCalls().map(({ body }) => body).join()).toContain(Buffer.from("moved-video").toString("base64"));
  });

  it("still deletes the copy when Apify's tool fails or its results can't be read", async () => {
    answers.run = () => run("FAILED");
    expect((await post({ url: TIKTOK }, ana.cookie)).status).toBe(503);
    expect(deleted()).toEqual(expect.arrayContaining(RUN_PARTS));
    sent = [];
    answers.run = () => run("SUCCEEDED");
    answers.items = { status: 500 };
    expect((await post({ url: TIKTOK }, ana.cookie)).status).toBe(503);
    expect(deleted()).toEqual(expect.arrayContaining(RUN_PARTS));
    expect(await usedToday(ana.id)).toBe(0);
  });

  it("stops an unfinished run before deleting it", async () => {
    answers.run = () => ({ status: 500 });
    expect((await post({ url: TIKTOK }, ana.cookie)).status).toBe(503);
    const abort = sent.findIndex(({ path }) => path.endsWith("/abort"));
    expect(abort).toBeGreaterThan(-1);
    expect(abort).toBeLessThan(sent.findIndex(({ method }) => method === "DELETE"));
  });

  it("finishes the import even if a deletion fails, after trying every part", async () => {
    answers.remove = { status: 500 };
    expect((await post({ url: TIKTOK }, ana.cookie)).status).toBe(200);
    expect(deleted()).toHaveLength(6);
  });
});

describe("Instagram Reels", () => {
  beforeEach(() => {
    answers.items = reel();
    answers.gemini = (body) => {
      if (isVideo(body)) return says({ spoken: nothing, screen: { ...nothing, ingredients: [line("2 cups flour", "0:05")] } });
      return says(body.includes("Add three cups") ? { ...nothing, ingredients: [line("three cups of flour")] } : written);
    };
  });

  it("reads the caption and transcript without downloading the video", async () => {
    const draft = await (await post({ url: REEL }, ana.cookie)).json();
    expect(draft).toMatchObject({ url: REEL, title: "Pancakes", canReadScreen: true });
    expect(draft.ingredients[0]).toMatchObject({ conflict: true, versions: [{ from: "Caption", amount: "2" }, { from: "Transcript", text: "three cups of flour", amount: "3" }] });
    expect(JSON.parse(sent[0].body)).toMatchObject({ username: [REEL], includeTranscript: true, includeDownloadedVideo: false });
    expect(deleted().sort()).toEqual([...RUN_PARTS].sort());
  });

  it("reads on-screen text only when asked, as another import", async () => {
    await post({ url: REEL }, ana.cookie);
    sent = [];
    answers.items = reel({ transcript: null, downloadedVideo: STORE });
    const draft = await (await post({ url: REEL, readScreen: true }, ana.cookie)).json();
    expect(draft.canReadScreen).toBe(false);
    expect(draft.review.sources).toEqual(["Caption", "On screen"]);
    expect(JSON.parse(sent[0].body)).toMatchObject({ includeTranscript: false, includeDownloadedVideo: true });
    expect(deleted()).toContain("/v2/key-value-stores/media1");
    expect(await usedToday(ana.id)).toBe(2);
  });

  it("says when there is no transcript", async () => {
    answers.items = reel({ transcript: null });
    expect((await (await post({ url: REEL }, ana.cookie)).json()).review.notes).toEqual(["No transcript was available, so the speech was not read."]);
  });

  it.each([
    ["a private Reel", { body: [{ error: "not_found", errorDescription: "Post does not exist" }] }, /Instagram won't show that Reel/],
    ["a picture post", reel({ type: "Image" }), /isn't a video/],
  ])("explains %s and doesn't count it", async (_name, items, message) => {
    answers.items = items;
    const response = await post({ url: REEL }, ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(message);
    expect(await usedToday(ana.id)).toBe(0);
  });
});

describe("pasted text", () => {
  it.each([YOUTUBE, TIKTOK, REEL])("is read instead of opening %s", async (url) => {
    const response = await post({ url, text: DESCRIPTION }, ana.cookie);
    expect(response.status).toBe(200);
    const draft = await response.json();
    expect(draft).toMatchObject({ url, title: "Pancakes", servings: 4, canReadScreen: false, review: { sources: ["Pasted text"], titleFrom: "Pasted text" } });
    expect(sent).toHaveLength(1);
    expect(await usedToday(ana.id)).toBe(1);
  });

  it("works for a site whose key is missing", async () => {
    vi.stubEnv("APIFY_API_TOKEN", "");
    const blocked = await post({ url: TIKTOK }, ana.cookie);
    const pasted = await post({ url: TIKTOK, text: DESCRIPTION }, ana.cookie);
    vi.stubEnv("APIFY_API_TOKEN", "test-apify-key");
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).error).toBe("TikTok links aren't set up yet. You can paste its caption or transcript instead.");
    expect(pasted.status).toBe(200);
  });

  it("says when it holds no recipe", async () => {
    answers.gemini = () => says(nothing);
    const response = await post({ url: TIKTOK, text: "hello" }, ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/No recipe was found/);
    expect(await usedToday(ana.id)).toBe(1);
  });
});

describe("requests", () => {
  it("must be signed in", async () => {
    expect((await post({ url: YOUTUBE })).status).toBe(401);
    expect((await post({ url: YOUTUBE }, "better-auth.session_token=fake")).status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it.each([
    [null], [{}], [{ url: 5 }], [{ url: " " }], [{ url: "https://vimeo.com/1" }], [{ url: "http://169.254.169.254/" }],
    [{ url: "x".repeat(2001) }], [{ url: YOUTUBE, text: "x".repeat(20_001) }], [{ url: YOUTUBE, readScreen: "yes" }],
  ])("are refused before anything is opened or counted: %#", async (body) => {
    const response = await post(body, ana.cookie);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBeTruthy();
    expect(sent).toHaveLength(0);
    expect(await usedToday(ana.id)).toBe(0);
  });

  it("are refused when no AI key is set", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const response = await post({ url: YOUTUBE }, ana.cookie);
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/isn't set up/);
  });

  it("send each service its own key, only in a header", async () => {
    await post({ url: YOUTUBE }, ana.cookie);
    await post({ url: TIKTOK }, ana.cookie);
    for (const { path, headers, body } of sent) {
      const key = path.startsWith("/youtube") ? "test-youtube-key" : path.startsWith("/v1beta") ? "test-gemini-key" : "Bearer test-apify-key";
      expect(headers["x-goog-api-key"] ?? headers.authorization).toBe(key);
      expect(path + body).not.toMatch(/test-(youtube|gemini|apify)-key/);
      expect(path + body + JSON.stringify(headers)).not.toMatch(/ana|example\.com/);
    }
  });
});

describe("daily limit", () => {
  it("allows 5 videos a day for each user, then explains", async () => {
    for (let count = 1; count <= 5; count++) expect((await post({ url: YOUTUBE }, ana.cookie)).status).toBe(200);
    sent = [];
    const blocked = await post({ url: YOUTUBE, text: DESCRIPTION }, ana.cookie);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe("You've used all 5 video imports for today. Try again after midnight Eastern time, or add the recipe by hand.");
    expect(sent).toHaveLength(0);
    expect((await post({ url: YOUTUBE }, ben.cookie)).status).toBe(200);
  });

  it("is separate from the photo limit, and starts again the next day", async () => {
    for (let count = 1; count <= 5; count++) expect(await takeImport(ana.id, "VIDEO", "2026-12-29")).toBe(true);
    expect(await takeImport(ana.id, "VIDEO", "2026-12-29")).toBe(false);
    expect(await takeImport(ana.id, "PHOTO", "2026-12-29")).toBe(true);
    expect(await takeImport(ana.id, "VIDEO", "2026-12-30")).toBe(true);
  });

  it("can't be passed by sending many at once, and gives back only its own kind", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => takeImport(ana.id, "VIDEO")));
    expect(results.filter(Boolean)).toHaveLength(5);
    await returnImport(ana.id, "PHOTO");
    expect(await usedToday(ana.id)).toBe(5);
  });

  it("stops blocked videos being tried over and over", async () => {
    answers.video = { body: { items: [] } };
    const statuses: number[] = [];
    for (let count = 1; count <= 11; count++) statuses.push((await post({ url: YOUTUBE }, ana.cookie)).status);
    expect(statuses).toEqual([...Array(10).fill(422), 429]);
  });
});

describe("service problems", () => {
  it.each<[string, () => void, string]>([
    ["Gemini is busy", () => { answers.gemini = () => ({ status: 429, body: { error: { message: "private detail" } } }); }, YOUTUBE],
    ["YouTube refuses our key", () => { answers.video = { status: 400, body: { error: { message: "private detail" } } }; }, YOUTUBE],
    ["Apify is out of credit", () => { answers.start = { status: 402, body: { error: { message: "private detail" } } }; }, TIKTOK],
  ])("don't count when %s", async (_name, change, url) => {
    change();
    const response = await post({ url }, ana.cookie);
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/didn't count toward your limit.*paste/);
    expect(await usedToday(ana.id)).toBe(0);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private detail|aaaaaaaaaaa|7543693751290481942|key/);
  });

  it.each([
    ["a refusal", says("", "SAFETY")],
    ["a copy that was cut short", says('{"title": "Panc', "MAX_TOKENS")],
    ["a complete copy with the wrong ending", says(written, "RECITATION")],
    ["text that isn't data", says("Here is your recipe!")],
    ["a blocked request", { body: { promptFeedback: { blockReason: "OTHER" } } }],
  ])("show a clear message for %s", async (_name, reply) => {
    answers.gemini = () => reply;
    const response = await post({ url: YOUTUBE }, ana.cookie);
    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/could not read that video.*didn't count.*paste/);
  });
});

describe("review, save and cancel", () => {
  const fields = ({ amount, unit, name }: MergedIngredient) => ({ amount, unit, name });

  it("stores nothing but the count until the user saves, which is also what canceling leaves", async () => {
    await post({ url: TIKTOK }, ana.cookie);
    expect(await db.recipe.count()).toBe(0);
    expect(await db.importCount.findMany({ select: { userId: true, kind: true, count: true } })).toEqual([{ userId: ana.id, kind: "VIDEO", count: 1 }]);
  });

  it("saves the edited draft as a normal recipe, linked to the video", async () => {
    const draft = await (await post({ url: YOUTUBE }, ana.cookie)).json();
    const ingredients = draft.ingredients.map(fields);
    ingredients[0] = { amount: "2 1/2", unit: "cup", name: "flour" };
    const response = await save({ title: "My Pancakes", sourceUrl: draft.url, servings: 3, time: draft.time, steps: draft.steps, ingredients }, ana.cookie);
    expect(response.status).toBe(201);
    const recipe = await getRecipe(ana.id, (await response.json()).id);
    expect(recipe).toMatchObject({ title: "My Pancakes", servings: 3, time: "30 min", sourceUrl: YOUTUBE, description: null, photo: null });
    expect(recipe?.ingredients.map((item) => item.originalText)).toEqual(["2 1/2 cups flour", "2 eggs"]);
  });

  it("uses the same checks as any recipe when saving", async () => {
    const draft = await (await post({ url: YOUTUBE }, ana.cookie)).json();
    const recipe = { title: draft.title, sourceUrl: draft.url, servings: 4, steps: draft.steps, ingredients: draft.ingredients.map(fields) };
    expect((await save({ ...recipe, title: "" }, ana.cookie)).status).toBe(400);
    expect((await save({ ...recipe, servings: null }, ana.cookie)).status).toBe(400);
    expect((await save({ ...recipe, steps: [] }, ana.cookie)).status).toBe(400);
    expect((await save(recipe)).status).toBe(401);
    expect(await db.recipe.count()).toBe(0);
  });
});

describe("other users", () => {
  it("have no address to open an import at", () => {
    expect(Object.keys(videoRoute).filter((name) => name === name.toUpperCase())).toEqual(["POST"]);
  });

  it("can't see, change or delete a recipe saved from a video", async () => {
    const recipe = { title: "Pancakes", sourceUrl: YOUTUBE, servings: 4, steps: ["Mix."], ingredients: [{ amount: "2", unit: "", name: "eggs" }] };
    const { id } = await (await save(recipe, ana.cookie)).json();
    expect(await getRecipe(ben.id, id)).toBeNull();
    expect(await listRecipes(ben.id)).toEqual([]);
    const request = (method: string) => new Request(`http://localhost:3000/api/recipes/${id}`, { method, headers: { "Content-Type": "application/json", cookie: ben.cookie }, body: JSON.stringify(recipe) });
    expect((await PATCH(request("PATCH"), { params: Promise.resolve({ id }) })).status).toBe(404);
    expect((await DELETE(request("DELETE"), { params: Promise.resolve({ id }) })).status).toBe(404);
    expect((await getRecipe(ana.id, id))?.title).toBe("Pancakes");
  });
});
