import { lookup as dnsLookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { pipeline, type Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { isBlockedSite } from "@/lib/import/blocked-sites";
import { ImportError } from "@/lib/import/import-error";
import { isPublicAddress } from "@/lib/import/public-address";
import { robotsAllows } from "@/lib/import/robots";

const APP_NAME = "PantryRefit";
const MAX_REDIRECTS = 3;
const MAX_BYTES = 5 * 1024 * 1024;

type Address = { address: string; family: number };

/** How we reach the internet. Tests replace these; the safety checks below always run. */
export const network = {
  lookup: (hostname: string): Promise<Address[]> => dnsLookup(hostname, { all: true }),
  agent: false as http.Agent | false,
  timeoutMs: 10_000,
};

// One message for "no such site" and "internal site", so links cannot be used to explore our network.
const unreachable = () => new ImportError("Could not reach that website. Check that the link is correct and public.");
const refused = () => new ImportError("That site doesn't allow this page to be imported. You can still add the recipe by hand.");

function orAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    promise.then(resolve, reject);
  });
}

/** Checks a link, and returns the public addresses its site uses. */
async function checkUrl(url: URL, signal: AbortSignal): Promise<Address[]> {
  if (!["http:", "https:"].includes(url.protocol)) throw new ImportError("Use a link that starts with http or https.");
  if (url.username || url.password || url.port) throw unreachable();
  if (isBlockedSite(url.hostname)) throw refused();

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const family = isIP(host);
  const addresses = family ? [{ address: host, family }] : await orAbort(network.lookup(host), signal);
  if (addresses.length === 0 || !addresses.every(({ address }) => isPublicAddress(address))) throw unreachable();
  return addresses;
}

function send(url: URL, addresses: Address[], signal: AbortSignal): Promise<IncomingMessage> {
  // Connect only to the addresses just checked. A second lookup could return a different, internal one.
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  };
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(url, {
      agent: network.agent,
      signal,
      lookup,
      headers: { "User-Agent": `${APP_NAME}/1.0`, Accept: "text/html", "Accept-Encoding": "gzip, br" },
    }, resolve);
    request.on("error", reject);
    request.end();
  });
}

/** Opens a link, repeating every check for each redirect. */
async function open(start: URL, signal: AbortSignal, beforeEach?: (url: URL) => Promise<void>) {
  let url = start;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const addresses = await checkUrl(url, signal);
    await beforeEach?.(url);
    const response = await send(url, addresses, signal);
    const status = response.statusCode ?? 0;
    const { location } = response.headers;
    if (![301, 302, 303, 307, 308].includes(status) || !location) return { url, status, response };
    response.destroy();
    url = new URL(location, url);
  }
  throw new ImportError("That link redirects too many times.");
}

/** Reads a response as text, stopping as soon as it is too large. */
async function readText(response: IncomingMessage) {
  const encoding = response.headers["content-encoding"]?.trim().toLowerCase() || "identity";
  const decoders = { gzip: createGunzip, "x-gzip": createGunzip, br: createBrotliDecompress, deflate: createInflate };
  let body: Readable = response;
  if (encoding !== "identity") {
    if (!(encoding in decoders)) throw unreachable();
    const decoder = decoders[encoding as keyof typeof decoders]();
    // Errors reach the loop below through the decoder.
    pipeline(response, decoder, () => {});
    body = decoder;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      response.destroy();
      throw new ImportError("That page is too large to import.");
    }
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const charset = /charset\s*=\s*["']?([\w-]+)/i;
  const label = charset.exec(response.headers["content-type"] ?? "") ?? charset.exec(bytes.toString("latin1", 0, 2048));
  try {
    return new TextDecoder(label?.[1] ?? "utf-8").decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

/** Throws unless the site's robots.txt lets us open the page. */
async function checkRobots(page: URL, signal: AbortSignal, cache: Map<string, string>) {
  let robots = cache.get(page.origin);
  if (robots === undefined) {
    const { status, response } = await open(new URL("/robots.txt", page), signal);
    if (status >= 200 && status < 300) robots = await readText(response);
    else {
      response.destroy();
      // The robots.txt standard: a missing file allows everything, a broken server allows nothing.
      if (status < 400 || status >= 500) throw new ImportError("That site isn't responding properly. Try again later.");
      robots = "";
    }
    cache.set(page.origin, robots);
  }
  if (!robotsAllows(robots, APP_NAME, page.pathname + page.search)) throw refused();
}

/** Fetches a public web page. Sends no cookies, and gives up if the site says no. */
export async function fetchPage(link: string): Promise<{ url: string; html: string }> {
  const text = link.trim();
  const start = URL.parse(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
  if (!start) throw new ImportError("That doesn't look like a website link.");

  const signal = AbortSignal.timeout(network.timeoutMs);
  const robots = new Map<string, string>();
  try {
    const { url, status, response } = await open(start, signal, (page) => checkRobots(page, signal, robots));
    if (status !== 200) {
      response.destroy();
      if ([401, 402, 403, 407, 429, 451].includes(status)) throw refused();
      if ([404, 410].includes(status)) throw new ImportError("That page doesn't exist. Check the link.");
      throw new ImportError("That site isn't responding properly. Try again later.");
    }
    if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers["content-type"] ?? "")) {
      response.destroy();
      throw new ImportError("That link isn't a web page.");
    }
    const html = await readText(response);
    url.hash = "";
    return { url: url.href, html };
  } catch (error) {
    if (error instanceof ImportError) throw error;
    if (signal.aborted) throw new ImportError("That site took too long to respond. Try again later.");
    throw unreachable();
  }
}
