import Link from "next/link";
import { connection } from "next/server";
import { VideoImportForm } from "@/components/video-import-form";
import { videoSetup } from "@/lib/import/read-video";
import { requireUser } from "@/lib/session";

export default async function ImportVideoPage() {
  await connection();
  await requireUser();
  const { canRead, youtube, tiktok, instagram } = videoSetup();
  if (canRead) {
    const sites = [youtube && "YouTube", tiktok && "TikTok", instagram && "Instagram Reel"].filter((site) => site !== false);
    return <VideoImportForm sites={sites} />;
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Import from a video</h1>
      <p>Video import isn&apos;t set up yet. It needs free keys, which the README explains.</p>
      <Link href="/recipes/new" className="link">Add by hand instead</Link>
    </div>
  );
}
