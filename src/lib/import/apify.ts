import { z } from "zod";
import { BlockedError } from "@/lib/import/import-error";
import type { FoundVideo } from "@/lib/import/read-video";
import { callService, ServiceError } from "@/lib/import/service";
import { readVideoLink, type VideoLink } from "@/lib/import/video-link";
import { MAX_VIDEO_MB, MAX_VIDEO_MINUTES } from "@/lib/import/video-rules";

// TikTok and Instagram offer no official way to read a public video, so a third-party service, Apify, does it.
// Remove APIFY_API_TOKEN to turn this off. Check both sites' terms before opening the app to the public.

const RUN_SECONDS = 150;
// Apify stops a run before it costs more than this. TikTok's tool doesn't accept less.
const MAX_RUN_USD = 0.5;

const runSchema = z.object({ data: z.object({ id: z.string().regex(/^\w+$/), status: z.string() }) });
const tiktokSchema = z.object({
  text: z.string().nullish(),
  webVideoUrl: z.string().nullish(),
  authorMeta: z.object({ name: z.string().nullish() }).nullish(),
  videoMeta: z.object({ duration: z.number().nullish() }).nullish(),
  mediaUrls: z.array(z.string()).nullish(),
  isSlideshow: z.boolean().nullish(),
  commentsDatasetUrl: z.string().nullish(),
  error: z.string().nullish(),
  errorCode: z.string().nullish(),
});
const commentSchema = z.object({ text: z.string().nullish(), uniqueId: z.string().nullish(), repliesToId: z.string().nullish() });
const reelSchema = z.object({
  type: z.string().nullish(),
  caption: z.string().nullish(),
  ownerUsername: z.string().nullish(),
  latestComments: z.array(z.object({ text: z.string().nullish(), ownerUsername: z.string().nullish() })).nullish(),
  videoDuration: z.number().nullish(),
  transcript: z.string().nullish(),
  downloadedVideo: z.string().nullish(),
  error: z.string().nullish(),
});

function ask(path: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const address = process.env.APIFY_API_URL ?? "https://api.apify.com";
  return callService("Apify", `${address}/v2/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.APIFY_API_TOKEN ?? ""}`, "Content-Type": "application/json" },
  });
}

async function readJson<T>(schema: z.ZodType<T>, response: Response): Promise<T> {
  const parsed = schema.safeParse(response.ok ? await response.json().catch(() => null) : null);
  if (!parsed.success) throw new ServiceError();
  return parsed.data;
}

/** Finds the ID of a dataset or key-value store in an Apify address. Any other address is ignored. */
function storageId(kind: "datasets" | "key-value-stores", address: string | null | undefined) {
  return new RegExp(`^https://api\\.apify\\.com/v2/${kind}/([\\w-]+)`).exec(address ?? "")?.[1];
}

const UNFINISHED = ["READY", "RUNNING", "TIMING-OUT", "ABORTING"];

/** Deletes everything Apify kept for a run, trying every part even if one fails. */
async function cleanUp(runId: string, finished: boolean, extras: string[]) {
  const remove = (path: string) => ask(path, { method: "DELETE" }).catch(() => null);
  // Only a finished run can be deleted.
  if (!finished) {
    await ask(`actor-runs/${runId}/abort`, { method: "POST" }).catch(() => null);
    await ask(`actor-runs/${runId}?waitForFinish=20`).catch(() => null);
  }
  await Promise.all(["dataset", "key-value-store", "request-queue"].map((part) => remove(`actor-runs/${runId}/${part}`)).concat(extras.map(remove)));
  await remove(`actor-runs/${runId}`);
}

/** Runs one of Apify's tools, hands its results to `readItems`, then always deletes Apify's copy. */
async function withRun<T>(tool: string, input: object, readItems: (items: unknown[], alsoDelete: string[]) => Promise<T>): Promise<T> {
  const started = await ask(`actors/${tool}/runs?timeout=${RUN_SECONDS}&maxTotalChargeUsd=${MAX_RUN_USD}`, { method: "POST", body: JSON.stringify(input) });
  let run = (await readJson(runSchema, started)).data;
  const extras: string[] = [];
  try {
    const deadline = Date.now() + (RUN_SECONDS + 20) * 1000;
    while (UNFINISHED.includes(run.status)) {
      if (Date.now() > deadline) throw new ServiceError();
      run = (await readJson(runSchema, await ask(`actor-runs/${run.id}?waitForFinish=20`))).data;
    }
    if (run.status !== "SUCCEEDED") throw new ServiceError();
    return await readItems(await readJson(z.array(z.unknown()), await ask(`actor-runs/${run.id}/dataset/items`)), extras);
  } finally {
    await cleanUp(run.id, !UNFINISHED.includes(run.status), extras);
  }
}

/** Brings Apify's copy of the video into memory. It is never written to disk. */
async function download(address: string | null | undefined): Promise<{ video?: FoundVideo["video"]; note?: string }> {
  const missing = { note: "The video could not be downloaded, so its speech and on-screen text were not read." };
  const path = /^https:\/\/api\.apify\.com\/v2\/(key-value-stores\/[\w-]+\/records\/[\w.%-]+)$/.exec(address?.split("?")[0] ?? "")?.[1];
  if (!path) return missing;
  try {
    // Apify may pass a large file on from its own storage. Our key isn't sent along to another address.
    const response = await ask(path, { timeoutMs: 60_000, redirect: "follow" });
    if (!response.ok || !response.body) return missing;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      // Leaving the loop also stops the download.
      if (size > MAX_VIDEO_MB * 1024 * 1024) return { note: `That video is over ${MAX_VIDEO_MB} MB, so its speech and on-screen text were not read.` };
      chunks.push(chunk);
    }
    const type = response.headers.get("content-type")?.split(";")[0] ?? "";
    return { video: { inlineData: { mimeType: /^video\/[\w-]+$/.test(type) ? type : "video/mp4", data: Buffer.concat(chunks).toString("base64") } } };
  } catch {
    return missing;
  }
}

const tooLong = (seconds: number) => seconds > MAX_VIDEO_MINUTES * 60;
const TOO_LONG_NOTE = `That video is over ${MAX_VIDEO_MINUTES} minutes, so its speech and on-screen text were not read.`;

export function findTikTok(link: VideoLink): Promise<FoundVideo> {
  const input = {
    postURLs: [link.url], resultsPerPage: 1, shouldDownloadVideos: true, commentsPerPost: 20, topLevelCommentsPerPost: 20, maxRepliesPerComment: 0,
    downloadSubtitlesOptions: "NEVER_DOWNLOAD_SUBTITLES", scrapeRelatedVideos: false, proxyCountryCode: "None",
  };
  return withRun("clockworks~tiktok-scraper", input, async ([item], alsoDelete) => {
    const post = tiktokSchema.safeParse(item);
    // Note the extra storage first, so it is deleted even if the post can't be used.
    const comments = storageId("datasets", post.data?.commentsDatasetUrl);
    const media = post.data?.mediaUrls?.[0];
    const store = storageId("key-value-stores", media);
    if (comments) alsoDelete.push(`datasets/${comments}`);
    if (store) alsoDelete.push(`key-value-stores/${store}`);

    if (!post.success || post.data.error || post.data.errorCode) throw new BlockedError("TikTok won't show that video. It may be private, deleted, age-restricted or limited to some countries.");
    if (post.data.isSlideshow) throw new BlockedError("That TikTok is a set of photos, not a video.");

    const author = post.data.authorMeta?.name;
    let creatorComments = "";
    if (comments && author) {
      const found = await ask(`datasets/${comments}/items?limit=50`).then((response) => readJson(z.array(commentSchema), response)).catch(() => []);
      creatorComments = found.filter((comment) => comment.uniqueId === author).map((comment) => comment.text ?? "").join("\n\n");
    }
    const seconds = post.data.videoMeta?.duration ?? 0;
    const { video, note } = tooLong(seconds) ? { note: TOO_LONG_NOTE } : await download(media);
    return {
      url: fullLink(post.data.webVideoUrl) ?? link.url,
      title: "",
      texts: [{ from: "Caption", text: post.data.text ?? "" }, { from: "Creator's comment", text: creatorComments }],
      video,
      seconds,
      notes: note ? [note] : [],
    };
  });
}

/** A short share link becomes the video's full address once TikTok's tool has opened it. */
function fullLink(address: string | null | undefined) {
  try {
    return address ? readVideoLink(address).url : undefined;
  } catch {
    return undefined;
  }
}

/** Reads a Reel's caption and speech. Reading its on-screen text means downloading the video, which costs more. */
export function findReel(link: VideoLink, readScreen: boolean): Promise<FoundVideo> {
  const input = { username: [link.url], resultsLimit: 1, includeTranscript: !readScreen, includeDownloadedVideo: readScreen, includeSharesCount: false };
  return withRun("apify~instagram-reel-scraper", input, async ([item], alsoDelete) => {
    const reel = reelSchema.safeParse(item);
    const store = storageId("key-value-stores", reel.data?.downloadedVideo);
    if (store) alsoDelete.push(`key-value-stores/${store}`);

    if (!reel.success || reel.data.error || (!reel.data.ownerUsername && !reel.data.caption)) throw new BlockedError("Instagram won't show that Reel. It may be private, deleted or only for signed-in people.");
    if (reel.data.type && reel.data.type !== "Video") throw new BlockedError("That Instagram post isn't a video.");

    const { ownerUsername, caption, transcript, latestComments } = reel.data;
    const seconds = reel.data.videoDuration ?? 0;
    const notes: string[] = [];
    let video: FoundVideo["video"];
    if (readScreen) {
      const result = tooLong(seconds) ? { note: TOO_LONG_NOTE } : await download(reel.data.downloadedVideo);
      if (result.note) notes.push(result.note);
      if ("video" in result) video = result.video;
    } else if (!transcript) notes.push("No transcript was available, so the speech was not read.");

    return {
      url: link.url,
      title: "",
      texts: [
        { from: "Caption", text: caption ?? "" },
        { from: "Creator's comment", text: (latestComments ?? []).filter((comment) => ownerUsername && comment.ownerUsername === ownerUsername).map((comment) => comment.text ?? "").join("\n\n") },
        { from: "Transcript", text: transcript ?? "" },
      ],
      video,
      seconds,
      notes,
    };
  });
}
