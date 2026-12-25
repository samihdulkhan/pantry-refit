"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export function RecipeForm() {
  const router = useRouter();
  const nextRow = useRef(1);
  const [rows, setRows] = useState([0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const recipe = {
      title: text("title"),
      servings: Number(text("servings")),
      ingredients: rows.map((row) => ({
        amount: text(`amount-${row}`),
        unit: text(`unit-${row}`),
        name: text(`name-${row}`),
      })),
      steps: text("steps").split("\n").map((step) => step.trim()).filter(Boolean),
    };
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipe),
      });
      const result: { id?: string; error?: string } = await response.json();
      if (response.ok) return router.push(`/recipes/${result.id}`);
      setError(result.error ?? "Could not save the recipe. Try again.");
    } catch {
      setError("Could not save the recipe. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-6">
      <h1 className="text-2xl font-semibold">Add a recipe</h1>
      <label className="block">Title<input name="title" required maxLength={200} className="field" /></label>
      <label className="block">Servings<input name="servings" type="number" required min={1} max={100} defaultValue={4} className="field block max-w-28" /></label>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-xl font-semibold">Ingredients</legend>
        <p className="text-sm text-stone-600">Leave the amount and unit empty for things like salt to taste.</p>
        {rows.map((row, index) => (
          <div key={row} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[6rem_7rem_1fr_auto]">
            <label className="block text-sm">Amount<input name={`amount-${row}`} maxLength={20} placeholder="1 1/2" className="field" /></label>
            <label className="block text-sm">Unit<input name={`unit-${row}`} maxLength={30} placeholder="cups" className="field" /></label>
            <label className="block text-sm">Ingredient<input name={`name-${row}`} required maxLength={200} className="field" /></label>
            <button type="button" className="link py-2 text-left disabled:cursor-default disabled:opacity-50" disabled={rows.length === 1} aria-label={`Remove ingredient ${index + 1}`} onClick={() => setRows(rows.filter((r) => r !== row))}>Remove</button>
          </div>
        ))}
        <button type="button" className="link" disabled={rows.length >= 100} onClick={() => setRows([...rows, nextRow.current++])}>Add another ingredient</button>
      </fieldset>
      <label className="block">Steps, one per line<textarea name="steps" required rows={6} className="field" /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="button" disabled={busy}>{busy ? "Saving…" : "Save recipe"}</button>
    </form>
  );
}
