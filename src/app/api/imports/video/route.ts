import { z } from "zod";
import { auth } from "@/lib/auth";
import { today } from "@/lib/expiry";
import { findReel, findTikTok } from "@/lib/import/apify";
import { returnImport, takeImport } from "@/lib/import/daily-limit";
import { BlockedError, ImportError } from "@/lib/import/import-error";
import { allowImport } from "@/lib/import/import-limit";
import { mergeSources } from "@/lib/import/merge-sources";
import { type FoundVideo, readSources, videoSetup } from "@/lib/import/read-video";
import { ServiceError } from "@/lib/import/service";
import { readVideoLink, type VideoLink } from "@/lib/import/video-link";
import { DAILY_VIDEO_IMPORTS, MAX_PASTED_TEXT } from "@/lib/import/video-rules";
import { findYouTube } from "@/lib/import/youtube";

export const maxDuration = 300;

const bodySchema = z.object({
  url: z.string("Paste a video link").trim().min(1, "Paste a video link").max(2000, "That link is too long"),
  /** The caption or transcript, pasted by the user. The video is then not opened. */
  text: z.string().trim().max(MAX_PASTED_TEXT, `Keep the pasted text under ${MAX_PASTED_TEXT.toLocaleString("en-US")} characters`).optional(),
  /** Also reads a Reel's on-screen text, which costs more. */
  readScreen: z.boolean().optional(),
});

const PASTE = "You can paste its caption or transcript instead.";
const NAMES = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };

function find(link: VideoLink, text: string | undefined, readScreen: boolean): Promise<FoundVideo> {
  if (text) return Promise.resolve({ url: link.url, title: "", texts: [{ from: "Pasted text", text }], seconds: 0, notes: [] });
  if (link.platform === "youtube") return findYouTube(link);
  return link.platform === "tiktok" ? findTikTok(link) : findReel(link, readScreen);
}

/** Reads one video into a draft to review. The video, its text and the draft are never stored. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to import recipes" }, { status: 401 });
  const setup = videoSetup();
  if (!setup.canRead) return Response.json({ error: "Video import isn't set up yet." }, { status: 503 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { url, text, readScreen = false } = parsed.data;
  let link: VideoLink;
  try {
    link = readVideoLink(url);
  } catch (error) {
    if (error instanceof ImportError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
  if (!text && !setup[link.platform]) {
    return Response.json({ error: `${NAMES[link.platform]} links aren't set up yet. ${PASTE}` }, { status: 503 });
  }
  // Blocked videos don't use up the daily limit, so this stops them being tried over and over.
  if (!allowImport(session.user.id)) return Response.json({ error: "Too many imports. Wait a few minutes and try again." }, { status: 429 });

  // An import can run past midnight, so it is given back on the day it was taken.
  const day = today();
  if (!(await takeImport(session.user.id, "VIDEO", day))) {
    const error = `You've used all ${DAILY_VIDEO_IMPORTS} video imports for today. Try again after midnight Eastern time, or add the recipe by hand.`;
    return Response.json({ error }, { status: 429 });
  }
  try {
    const found = await find(link, text, readScreen);
    const { copies, notes } = await readSources(found);
    const canReadScreen = link.platform === "instagram" && !text && !readScreen;
    return Response.json({ ...mergeSources(copies, { url: found.url, title: found.title, notes }), canReadScreen });
  } catch (error) {
    if (error instanceof BlockedError) {
      await returnImport(session.user.id, "VIDEO", day);
      return Response.json({ error: `${error.message} This one didn't count toward your limit. ${PASTE}` }, { status: 422 });
    }
    if (error instanceof ImportError) return Response.json({ error: error.message }, { status: 422 });
    // Anything else is our side's fault, so it isn't counted either.
    await returnImport(session.user.id, "VIDEO", day);
    if (!(error instanceof ServiceError)) throw error;
    return Response.json({ error: `Videos can't be read right now. This one didn't count toward your limit. Try again later. ${text ? "" : PASTE}`.trim() }, { status: 503 });
  }
}
