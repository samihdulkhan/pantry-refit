"use client";

import Link from "next/link";
import { useState } from "react";
import { RecipeForm } from "@/components/recipe-form";
import type { VideoDraft } from "@/lib/import/merge-sources";
import { DAILY_VIDEO_IMPORTS, MAX_PASTED_TEXT, MAX_VIDEO_MINUTES } from "@/lib/import/video-rules";

type Draft = VideoDraft & { canReadScreen: boolean };

/** Asks for a video link, then shows the draft for review. The draft lives only in this page until it is saved. */
export function VideoImportForm({ sites }: { sites: string[] }) {
  // The number makes each draft start a fresh review form.
  const [review, setReview] = useState<{ draft: Draft; number: number } | null>(null);
  const [url, setUrl] = useState("");
  const [pasting, setPasting] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function read(body: { url: string; text?: string; readScreen?: boolean }) {
    setBusy(true);
    setError("");
    setCanceled(false);
    try {
      const response = await fetch("/api/imports/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: Draft & { error?: string } = await response.json();
      if (response.ok) setReview({ draft: result, number: (review?.number ?? 0) + 1 });
      else {
        setError(result.error ?? "Could not read that video. Try again.");
        if (response.status === 422 || response.status === 503) setPasting(true);
      }
    } catch {
      setError("Could not read that video. Try again.");
    }
    setBusy(false);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = pasting ? String(new FormData(event.currentTarget).get("text") ?? "").trim() : "";
    void read({ url, text: text || undefined });
  }

  function cancel() {
    if (!window.confirm("Delete this draft? Nothing will be saved.")) return;
    setReview(null);
    setCanceled(true);
    setError("");
  }

  function readScreen() {
    if (window.confirm("Read this Reel again with its on-screen text? This replaces the draft and any changes, and uses another of today's imports.")) {
      void read({ url: review?.draft.url ?? url, readScreen: true });
    }
  }

  if (review) {
    const { draft, number } = review;
    return (
      <div className="space-y-4">
        {draft.canReadScreen && (
          <p className="text-sm text-stone-600">
            Text shown on the screen was not read.{" "}
            <button type="button" className="link" disabled={busy} onClick={readScreen}>{busy ? "Reading…" : "Read it too"}</button>
          </p>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <RecipeForm key={number} initial={draft} source={{ from: "video", url: draft.url, servingsText: draft.servingsText, review: draft.review }} onCancel={cancel} />
      </div>
    );
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Import from a video</h1>
      {canceled && <p role="status">Canceled. The draft was deleted.</p>}
      <label className="block">
        Video link
        <input name="url" inputMode="url" value={url} onChange={(event) => setUrl(event.target.value)} required maxLength={2000} disabled={busy} placeholder="https://" className="field" />
      </label>
      <p className="text-sm text-stone-600">
        {sites.length > 0 ? `Works with public ${sites.join(", ")} links, up to ${MAX_VIDEO_MINUTES} minutes long.` : "Opening links isn't set up yet, but you can paste a caption or transcript."} You can import {DAILY_VIDEO_IMPORTS} videos a day, and check and change everything before it is saved.
      </p>
      {pasting ? (
        <label className="block">
          Caption or transcript
          <textarea name="text" rows={8} maxLength={MAX_PASTED_TEXT} disabled={busy} className="field" />
          <span className="text-sm text-stone-600">If you paste text here, the app reads it instead of opening the video.</span>
        </label>
      ) : (
        <button type="button" className="link" disabled={busy} onClick={() => setPasting(true)}>Paste a caption or transcript instead</button>
      )}
      <p className="text-sm text-stone-600">
        Google&apos;s Gemini AI reads the video and its text. On its free plan, Google can use them to improve its products, and people may review them. TikTok and Instagram videos are fetched by another company, Apify, and its copy is deleted once read. PantryRefit never stores the video.
      </p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button className="button" disabled={busy}>{busy ? "Reading…" : "Import video"}</button>
        <Link href="/recipes/new" className="link">Add by hand instead</Link>
      </div>
      {busy && <p role="status" className="text-sm text-stone-600">This can take a few minutes. Keep this page open.</p>}
    </form>
  );
}
