import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { connect, type AddressInfo, type LookupFunction } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/imports/route";
import { POST as SAVE } from "@/app/api/recipes/route";
import { db } from "@/lib/db";
import { isBlockedSite } from "@/lib/import/blocked-sites";
import { isPublicAddress } from "@/lib/import/public-address";
import { robotsAllows } from "@/lib/import/robots";
import { fetchPage, network } from "@/lib/import/safe-fetch";
import { getRecipe, listRecipes } from "@/lib/recipes";
import { signUp } from "./helpers";

// A local server stands in for every site. Only the final connection is redirected to it, so all safety checks still run.
const PUBLIC = "93.184.216.34";
const original = { ...network };
let addresses: Record<string, string[]>;
let requests: string[];
let connectedTo: string[];
let robots: { status: number; body: string };

const recipeHtml = `<script type="application/ld+json">${JSON.stringify({
  "@type": "Recipe", name: "Toast", recipeYield: "2 servings", recipeIngredient: ["2 slices bread", "butter to taste"], recipeInstructions: ["Toast it."],
})}</script>`;

function respond(request: IncomingMessage, response: ServerResponse) {
  requests.push(`${request.headers.host}${request.url}`);
  const html = (body: string | Buffer, headers = {}) => response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...headers }).end(body);
  const redirect = (location: string) => response.writeHead(302, { Location: location }).end();
  switch (request.url) {
    case "/robots.txt": return response.writeHead(robots.status).end(robots.body);
    case "/recipe": return html(recipeHtml);
    case "/zipped": return html(gzipSync(recipeHtml), { "Content-Encoding": "gzip" });
    case "/news": return html("<p>No recipe here</p>");
    case "/moved": return redirect("http://other.test/recipe#comments");
    case "/loop": return redirect("/loop");
    case "/to-name": return redirect("http://inside.test/recipe");
    case "/to-ip": return redirect("http://127.0.0.1/recipe");
    case "/to-metadata": return redirect("http://169.254.169.254/latest/meta-data");
    case "/to-file": return redirect("file:///etc/passwd");
    case "/huge": return html("x".repeat(6 * 1024 * 1024));
    case "/zip-bomb": return html(gzipSync("x".repeat(50 * 1024 * 1024)), { "Content-Encoding": "gzip" });
    case "/silent": return;
    case "/drip": response.writeHead(200, { "Content-Type": "text/html" }); response.write("<html>"); return;
    case "/login": return response.writeHead(401).end();
    case "/forbidden": return response.writeHead(403).end();
    case "/picture": return response.writeHead(200, { "Content-Type": "image/png" }).end("x");
    default: return response.writeHead(404).end();
  }
}

const server = http.createServer(respond);
beforeAll(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)));
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await db.$disconnect();
});

beforeEach(() => {
  requests = [];
  connectedTo = [];
  robots = { status: 404, body: "" };
  addresses = { "food.test": [PUBLIC], "other.test": [PUBLIC], "inside.test": ["10.0.0.5"], "mixed.test": [PUBLIC, "127.0.0.1"] };
  network.lookup = async (host) => (addresses[host] ?? []).map((address) => ({ address, family: 4 }));
  const agent = new http.Agent();
  agent.createConnection = (options) => {
    const { lookup } = options as { lookup: LookupFunction };
    lookup("ignored", { all: false }, (_error, address) => connectedTo.push(String(address)));
    return connect((server.address() as AddressInfo).port, "127.0.0.1");
  };
  network.agent = agent;
});
afterEach(() => {
  Object.assign(network, original);
});

describe("isPublicAddress", () => {
  it.each(["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700::1111"])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "localhost", "",
  ])("blocks %j", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe("fetchPage", () => {
  it("opens a public page, connecting only to the address that was checked", async () => {
    expect(await fetchPage(" http://food.test/recipe#top ")).toEqual({ url: "http://food.test/recipe", html: recipeHtml });
    expect(new Set(connectedTo)).toEqual(new Set([PUBLIC]));
  });

  it("reads compressed pages", async () => {
    expect((await fetchPage("http://food.test/zipped")).html).toBe(recipeHtml);
  });

  it("follows a redirect to another public site", async () => {
    expect((await fetchPage("http://food.test/moved")).url).toBe("http://other.test/recipe");
  });

  it.each([
    "http://127.0.0.1/recipe", "http://localhost/recipe", "http://[::1]/recipe", "http://[::ffff:127.0.0.1]/recipe", "http://2130706433/recipe",
    "http://0x7f.1/recipe", "http://169.254.169.254/latest", "http://inside.test/recipe", "http://mixed.test/recipe",
    "http://food.test:5433/recipe", "http://user:pass@food.test/recipe", "http://unknown.test/recipe",
  ])("refuses %s without connecting", async (link) => {
    addresses.localhost = ["127.0.0.1"];
    await expect(fetchPage(link)).rejects.toThrow("Could not reach that website");
    expect(requests).toEqual([]);
  });

  it.each(["ftp://food.test/recipe", "file:///etc/passwd", "javascript:alert(1)"])("refuses %s", async (link) => {
    await expect(fetchPage(link)).rejects.toThrow("http or https");
    expect(requests).toEqual([]);
  });

  it.each([
    ["/to-name", "Could not reach"], ["/to-ip", "Could not reach"], ["/to-metadata", "Could not reach"], ["/to-file", "http or https"],
  ])("refuses the unsafe redirect %s", async (path, message) => {
    await expect(fetchPage(`http://food.test${path}`)).rejects.toThrow(message);
    expect(requests).toEqual(["food.test/robots.txt", `food.test${path}`]);
  });

  it("checks the address again after a redirect to the same site", async () => {
    let lookups = 0;
    network.lookup = async () => [{ address: ++lookups > 2 ? "127.0.0.1" : PUBLIC, family: 4 }];
    await expect(fetchPage("http://food.test/loop")).rejects.toThrow("Could not reach");
  });

  it("stops after three redirects", async () => {
    await expect(fetchPage("http://food.test/loop")).rejects.toThrow("too many times");
    expect(requests.filter((request) => request.endsWith("/loop"))).toHaveLength(4);
  });

  it.each(["/huge", "/zip-bomb"])("stops reading %s once it is too large", async (path) => {
    await expect(fetchPage(`http://food.test${path}`)).rejects.toThrow("too large");
  });

  it.each(["/silent", "/drip"])("gives up on the slow page %s", async (path) => {
    network.timeoutMs = 300;
    await expect(fetchPage(`http://food.test${path}`)).rejects.toThrow("too long");
  });

  it("gives up on a slow address lookup", async () => {
    network.timeoutMs = 100;
    network.lookup = () => new Promise(() => {});
    await expect(fetchPage("http://food.test/recipe")).rejects.toThrow("too long");
  });

  it.each([["/login", "doesn't allow"], ["/forbidden", "doesn't allow"], ["/missing", "doesn't exist"], ["/picture", "isn't a web page"]])(
    "explains %s and does not retry", async (path, message) => {
      await expect(fetchPage(`http://food.test${path}`)).rejects.toThrow(message);
      expect(requests).toEqual(["food.test/robots.txt", `food.test${path}`]);
    });

  it("does not open a page that robots.txt disallows, or when robots.txt is broken", async () => {
    robots = { status: 200, body: "User-agent: *\nDisallow: /recipe" };
    await expect(fetchPage("http://food.test/recipe")).rejects.toThrow("doesn't allow");
    robots = { status: 500, body: "" };
    await expect(fetchPage("http://food.test/recipe")).rejects.toThrow("isn't responding");
    expect(requests).toEqual(["food.test/robots.txt", "food.test/robots.txt"]);
  });
});

describe("site rules", () => {
  it.each([
    ["", "/a", true],
    ["User-agent: *\nDisallow:", "/a", true],
    ["User-agent: *\nDisallow: /", "/a", false],
    ["User-agent: *\nDisallow: /a\nAllow: /a/b", "/a/b", true],
    ["User-agent: *\nDisallow: /*?print=", "/a?print=1", false],
    ["User-agent: *\nDisallow: /*.pdf$", "/a.pdf?x", true],
    ["User-agent: OtherBot\nDisallow: /", "/a", true],
    ["User-agent: pantryrefit # us\nDisallow: /a\n\nUser-agent: *\nAllow: /", "/a", false],
    ["User-agent: *\nDisallow: /\n\nUser-agent: PantryRefit\nDisallow:", "/a", true],
    ["User-agent: PantryRefit\nUser-agent: OtherBot\nDisallow: /", "/a", false],
  ])("reads robots.txt %j for %s", (text, path, allowed) => {
    expect(robotsAllows(text, "PantryRefit", path)).toBe(allowed);
  });

  it("blocks listed sites and their subdomains only", () => {
    const sites = ["example.com"];
    expect(["example.com", "www.example.com", "notexample.com"].map((host) => isBlockedSite(host, sites))).toEqual([true, true, false]);
  });
});

describe("POST /api/imports", () => {
  beforeEach(async () => {
    await db.user.deleteMany();
  });

  const send = (handler: typeof POST, body: unknown, cookie = "") => handler(new Request("http://localhost:3000/api", {
    method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body),
  }));

  it("refuses signed-out visitors before opening anything", async () => {
    expect((await send(POST, { url: "http://food.test/recipe" })).status).toBe(401);
    expect(requests).toEqual([]);
  });

  it("returns a draft without saving it, then saves it only for the user who reviewed it", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const response = await send(POST, { url: "http://food.test/recipe" }, ana.cookie);
    expect(response.status).toBe(200);
    const draft = await response.json();
    expect(draft).toMatchObject({ sourceUrl: "http://food.test/recipe", title: "Toast", servings: 2, steps: ["Toast it."] });
    expect(await db.recipe.count()).toBe(0);

    const saved = await send(SAVE, { ...draft, title: "My toast", userId: ben.id }, ana.cookie);
    expect(saved.status).toBe(201);
    const { id } = await saved.json();
    expect(await getRecipe(ana.id, id)).toMatchObject({ title: "My toast", sourceUrl: "http://food.test/recipe" });
    expect(await getRecipe(ben.id, id)).toBeNull();
    expect(await listRecipes(ben.id)).toEqual([]);
  });

  it("explains problems, and saves nothing", async () => {
    const ana = await signUp("ana");
    for (const [url, status, message] of [
      ["", 400, "Paste a recipe link"], ["http://food.test/news", 422, "No recipe was found"], ["http://127.0.0.1/", 422, "Could not reach"], ["not a link", 422, "doesn't look like"],
    ] as const) {
      const response = await send(POST, { url }, ana.cookie);
      expect(response.status).toBe(status);
      expect((await response.json()).error).toContain(message);
    }
    expect(await db.recipe.count()).toBe(0);
  });

  it("limits each user to 10 imports in 10 minutes", async () => {
    const ana = await signUp("ana");
    const ben = await signUp("ben");
    const statuses = [];
    for (let index = 0; index < 11; index++) statuses.push((await send(POST, { url: "http://127.0.0.1/" }, ana.cookie)).status);
    expect(statuses).toEqual([...Array(10).fill(422), 429]);
    expect((await send(POST, { url: "http://127.0.0.1/" }, ben.cookie)).status).toBe(422);
  });
});
