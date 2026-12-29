"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RecipeForm } from "@/components/recipe-form";
import { DAILY_PHOTO_IMPORTS, MAX_PHOTO_BYTES, PHOTO_TOO_LARGE, PHOTO_TYPES, READING_SIZE, WRONG_PHOTO_TYPE } from "@/lib/import/photo-rules";
import type { PhotoDraft } from "@/lib/import/read-photo";
import { shrinkPhoto } from "@/lib/shrink-photo";

/** Asks for a photo, then shows the draft for review. The photo and draft live only in this page. */
export function PhotoImportForm() {
  const [review, setReview] = useState<{ draft: PhotoDraft; photoUrl: string } | null>(null);
  const [canceled, setCanceled] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Lets go of the photo once the review ends, whether it was saved, canceled or left.
  useEffect(() => {
    if (review) return () => URL.revokeObjectURL(review.photoUrl);
  }, [review]);

  async function read(file: File) {
    if (!PHOTO_TYPES.includes(file.type)) return setError(WRONG_PHOTO_TYPE);
    if (file.size > MAX_PHOTO_BYTES) return setError(PHOTO_TOO_LARGE);
    let photo: Blob;
    try {
      photo = await (await fetch(await shrinkPhoto(file, READING_SIZE, 0.9))).blob();
    } catch {
      return setError("That photo could not be opened. It may be damaged. Try another one.");
    }
    try {
      const response = await fetch("/api/imports/photo", { method: "POST", headers: { "Content-Type": photo.type }, body: photo });
      const result: PhotoDraft & { error?: string } = await response.json();
      if (response.ok) setReview({ draft: result, photoUrl: URL.createObjectURL(photo) });
      else setError(result.error ?? "Could not read that photo. Try again.");
    } catch {
      setError("Could not read that photo. Try again.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("photo");
    setBusy(true);
    setError("");
    setCanceled(false);
    if (file instanceof File) await read(file);
    setBusy(false);
  }

  function cancel() {
    if (!window.confirm("Delete this photo and draft? Nothing will be saved.")) return;
    setReview(null);
    setCanceled(true);
  }

  if (review) {
    const { draft, photoUrl } = review;
    return <RecipeForm initial={draft} source={{ from: "photo", url: photoUrl, servingsText: draft.servingsText }} onCancel={cancel} />;
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Import from a photo</h1>
      {canceled && <p role="status">Canceled. The photo and draft were deleted.</p>}
      <label className="block">Recipe photo<input name="photo" type="file" accept={PHOTO_TYPES.join(",")} required disabled={busy} className="field" /></label>
      <p className="text-sm text-stone-600">
        JPG, PNG or WebP, up to 10 MB. You can import {DAILY_PHOTO_IMPORTS} photos a day, and check and change everything before it is saved.
      </p>
      <p className="text-sm text-stone-600">
        Your photo is sent to Anthropic, whose AI copies the text. Anthropic normally deletes it within 30 days. PantryRefit never stores it.
      </p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button className="button" disabled={busy}>{busy ? "Reading…" : "Read photo"}</button>
        <Link href="/recipes/new" className="link">Add by hand instead</Link>
      </div>
      {busy && <p role="status" className="text-sm text-stone-600">This can take up to a minute.</p>}
    </form>
  );
}
