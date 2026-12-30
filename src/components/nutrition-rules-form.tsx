"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ALLERGENS, type Allergen } from "@/lib/nutrition/allergens";
import type { NutritionRules } from "@/lib/nutrition/rules-input";

const HINTS: Partial<Record<Allergen, string>> = { shellfish: "including clams, mussels and scallops", "tree nuts": "not coconut" };

export function NutritionRulesForm({ initial }: { initial: NutritionRules }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const amount = (name: string) => (text(name) === "" ? null : Number(text(name)));
    const calories = amount("calories");
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      const response = await fetch("/api/nutrition-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calories: calories === null ? null : { amount: calories, per: text("per") },
          protein: amount("protein"),
          carbs: amount("carbs"),
          fat: amount("fat"),
          allergens: form.getAll("allergens"),
          excluded: text("excluded").split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
        }),
      });
      if (response.ok) {
        setSaved(true);
        router.refresh();
      } else {
        const result: { error?: string } = await response.json();
        setError(result.error ?? "Could not save your rules. Try again.");
      }
    } catch {
      setError("Could not save your rules. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} onChange={() => setSaved(false)} className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-lg font-semibold">Calorie target</legend>
        <div className="grid max-w-sm grid-cols-2 gap-4">
          <label className="block">Calories<input name="calories" type="number" min={1} max={20000} step={1} defaultValue={initial.calories?.amount} className="field" /></label>
          <label className="block">
            For
            <select name="per" defaultValue={initial.calories?.per ?? "meal"} className="field block h-[calc(1lh+1.125rem)]">
              <option value="meal">each meal</option>
              <option value="day">the whole day</option>
            </select>
          </label>
        </div>
        <p className="mt-2 text-sm text-stone-600">One serving counts as one meal. A daily target only warns when one serving is over the whole day.</p>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-lg font-semibold">Most in one serving</legend>
        <div className="grid max-w-md grid-cols-3 gap-4">
          {(["protein", "carbs", "fat"] as const).map((name) => (
            <label key={name} className="block first-letter:uppercase">{name} (g)<input name={name} type="number" min={0} max={2000} step={1} defaultValue={initial[name] ?? undefined} className="field" /></label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-lg font-semibold">Allergens</legend>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {ALLERGENS.map((allergen) => (
            <label key={allergen} className="flex items-baseline gap-2">
              <input type="checkbox" name="allergens" value={allergen} defaultChecked={initial.allergens.includes(allergen)} />
              <span><span className="inline-block first-letter:uppercase">{allergen}</span>{HINTS[allergen] && <span className="text-sm text-stone-600"> ({HINTS[allergen]})</span>}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-stone-600">Wheat isn&apos;t the same as gluten. Barley and rye are not flagged.</p>
      </fieldset>

      <label className="block">
        <span className="text-lg font-semibold">Excluded ingredients</span>
        <textarea name="excluded" rows={4} defaultValue={initial.excluded.join("\n")} placeholder={"cilantro\npork"} className="field mt-2" />
        <span className="text-sm text-stone-600">One per line. These are compared by name and kind of food, so pork also finds bacon.</span>
      </label>

      <p className="rounded-md bg-amber-100 p-3 text-amber-900">
        These checks can miss things. If you have an allergy, always read the labels yourself.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Save rules"}</button>
        {saved && <p role="status">Rules saved.</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </div>
    </form>
  );
}
