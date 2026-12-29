import { ImportError } from "@/lib/import/import-error";

export type Platform = "youtube" | "tiktok" | "instagram";
/** `url` is rebuilt from the parts we recognize, so nothing else in a pasted link is ever used. */
export type VideoLink = { platform: Platform; id: string; url: string };

const UNSUPPORTED = "Use a link to a YouTube video, YouTube Short, TikTok or Instagram Reel.";

function youtube(url: URL): VideoLink | null {
  const [, first, second] = url.pathname.split("/");
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = first;
  else if (first === "watch") id = url.searchParams.get("v");
  else if (["shorts", "live", "embed"].includes(first)) id = second;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  return { platform: "youtube", id, url: first === "shorts" ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}` };
}

function tiktok(url: URL): VideoLink | null {
  const video = /^\/@([\w.-]+)\/video\/(\d{5,25})\/?$/.exec(url.pathname);
  if (video) return { platform: "tiktok", id: video[2], url: `https://www.tiktok.com/@${video[1]}/video/${video[2]}` };
  if (/^\/@[\w.-]+\/photo\//.test(url.pathname)) throw new ImportError("That TikTok is a set of photos, not a video.");
  // The short links made by TikTok's Share button.
  const short = /^\/(t\/)?(\w{5,20})\/?$/.exec(url.pathname);
  const isShortHost = url.hostname === "vm.tiktok.com" || url.hostname === "vt.tiktok.com";
  if (!short || Boolean(short[1]) === isShortHost) return null;
  return { platform: "tiktok", id: short[2], url: isShortHost ? `https://${url.hostname}/${short[2]}/` : `https://www.tiktok.com/t/${short[2]}/` };
}

function instagram(url: URL): VideoLink | null {
  const id = /^\/(?:[\w.]+\/)?(?:reels?|p)\/([\w-]{5,40})\/?$/.exec(url.pathname)?.[1];
  return id ? { platform: "instagram", id, url: `https://www.instagram.com/reel/${id}/` } : null;
}

const SITES: Record<string, (url: URL) => VideoLink | null> = { "youtube.com": youtube, "youtu.be": youtube, "tiktok.com": tiktok, "instagram.com": instagram };

/** Recognizes a video link. Throws if it isn't one we support. */
export function readVideoLink(link: string): VideoLink {
  const text = link.trim();
  const url = URL.parse(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
  if (!url) throw new ImportError("That doesn't look like a video link.");
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) throw new ImportError(UNSUPPORTED);
  const site = url.hostname.replace(/^(?:www|m|music|vm|vt)\./, "");
  const video = Object.hasOwn(SITES, site) ? SITES[site](url) : null;
  if (!video) throw new ImportError(UNSUPPORTED);
  return video;
}
