import { z } from "zod";
import { BlockedError } from "@/lib/import/import-error";
import { callService, ServiceError } from "@/lib/import/service";
import type { FoundVideo } from "@/lib/import/read-video";
import type { VideoLink } from "@/lib/import/video-link";
import { MAX_VIDEO_MINUTES } from "@/lib/import/video-rules";

const videosSchema = z.object({
  items: z.array(z.object({
    snippet: z.object({ title: z.string(), description: z.string(), channelId: z.string(), liveBroadcastContent: z.string().optional() }),
    contentDetails: z.object({ duration: z.string() }),
  })),
});
const commentsSchema = z.object({
  items: z.array(z.object({
    snippet: z.object({
      topLevelComment: z.object({ snippet: z.object({ textDisplay: z.string(), authorChannelId: z.object({ value: z.string() }).optional() }) }),
    }),
  })),
});

/** Reads "PT1H2M3S" as seconds. */
function readDuration(text: string) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text);
  if (!match) throw new ServiceError();
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
}

function ask(path: string) {
  const address = process.env.YOUTUBE_API_URL ?? "https://www.googleapis.com";
  return callService("YouTube", `${address}/youtube/v3/${path}`, { headers: { "x-goog-api-key": process.env.YOUTUBE_API_KEY ?? "" } });
}

/** Comments can be turned off, and are only a bonus, so a failure here never stops an import. */
async function creatorComments(videoId: string, channelId: string) {
  try {
    const response = await ask(`commentThreads?part=snippet&textFormat=plainText&order=relevance&maxResults=100&videoId=${videoId}`);
    const threads = commentsSchema.safeParse(response.ok ? await response.json() : null);
    if (!threads.success) return "";
    return threads.data.items
      .map((thread) => thread.snippet.topLevelComment.snippet)
      .filter((comment) => comment.authorChannelId?.value === channelId)
      .map((comment) => comment.textDisplay)
      .join("\n\n");
  } catch {
    return "";
  }
}

/** Looks up a public YouTube video through Google's official API. */
export async function findYouTube({ id, url }: VideoLink): Promise<FoundVideo> {
  const response = await ask(`videos?part=snippet,contentDetails&id=${id}`);
  if (!response.ok) throw new ServiceError();
  const videos = videosSchema.safeParse(await response.json());
  if (!videos.success) throw new ServiceError();
  const [video] = videos.data.items;
  if (!video) throw new BlockedError("That YouTube video is private, deleted or doesn't exist.");

  const { title, description, channelId, liveBroadcastContent = "none" } = video.snippet;
  if (liveBroadcastContent !== "none") throw new BlockedError("That YouTube video is live or hasn't started. Try again once it has ended.");
  const seconds = readDuration(video.contentDetails.duration);
  if (seconds > MAX_VIDEO_MINUTES * 60) throw new BlockedError(`That video is over ${MAX_VIDEO_MINUTES} minutes, which is too long to import.`);

  return {
    url,
    title,
    texts: [{ from: "Description", text: description }, { from: "Creator's comment", text: await creatorComments(id, channelId) }],
    video: { fileData: { fileUri: `https://www.youtube.com/watch?v=${id}` } },
    seconds,
    notes: [],
  };
}
