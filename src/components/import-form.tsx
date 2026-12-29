"use client";

import Link from "next/link";
import { useState } from "react";
import { RecipeForm } from "@/components/recipe-form";
import type { RecipeDraft } from "@/lib/import/extract-recipe";

type ImportedDraft = RecipeDraft & { sourceUrl: string };

/** Asks for a link, then shows the draft for review. The draft lives only in this page until it is saved. */
export function ImportForm() {
  const [draft, setDraft] = useState<ImportedDraft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get("url"));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const result: ImportedDraft & { error?: string } = await response.json();
      if (response.ok) setDraft(result);
      else setError(result.error ?? "Could not import that recipe. Try again.");
    } catch {
      setError("Could not import that recipe. Try again.");
    }
    setBusy(false);
  }

  if (draft) return <RecipeForm initial={draft} source={{ from: "site", url: draft.sourceUrl, servingsText: draft.servingsText }} />;

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-semibold">Import a recipe</h1>
      <label className="block">Recipe link<input name="url" inputMode="url" required maxLength={2000} placeholder="https://" className="field" /></label>
      <p className="text-sm text-stone-600">You can check and change everything before it is saved.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button className="button" disabled={busy}>{busy ? "Importing…" : "Import"}</button>
        <Link href="/recipes/new" className="link">Add by hand instead</Link>
      </div>
    </form>
  );
}
