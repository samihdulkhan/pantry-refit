"use client";

import Image from "next/image";
import { useState } from "react";
import { shrinkPhoto } from "@/lib/shrink-photo";

/** Shows the picture at `url`, and lets the user choose another or remove it. */
export function PhotoField({ url, busy, setBusy, onChange }: {
  url: string | null;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onChange: (dataUrl: string | null) => void;
}) {
  const [error, setError] = useState("");

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await shrinkPhoto(file));
    } catch {
      setError("Could not open that picture. Try a JPG or PNG file.");
    }
    // Lets the user choose the same file again after removing it.
    input.value = "";
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <p>Picture (optional)</p>
      {url && <Image src={url} alt="Recipe picture" width={256} height={192} unoptimized className="h-48 w-64 rounded-md object-cover" />}
      <div className="flex items-center gap-4">
        <label className="link rounded-sm focus-within:outline-2">
          {busy ? "Opening…" : url ? "Change picture" : "Add a picture"}
          <input type="file" accept="image/*" onChange={choose} disabled={busy} className="sr-only" />
        </label>
        {url && <button type="button" className="link" disabled={busy} onClick={() => onChange(null)}>Remove picture</button>}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
