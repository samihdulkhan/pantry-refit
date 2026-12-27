"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PhotoField } from "@/components/photo-field";
import type { RecipeInput } from "@/lib/recipe-input";
import { isCustomUnit, TO_TASTE, UNITS } from "@/lib/units";

const CUSTOM = "custom";
const emptyIngredient = { amount: "", unit: "", name: "" };

/** Adds a recipe, or edits one when given its ID and saved values. */
export function RecipeForm({ id, initial, savedPhotoUrl = null }: {
  id?: string;
  initial?: RecipeInput;
  savedPhotoUrl?: string | null;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(() =>
    (initial?.ingredients ?? [emptyIngredient]).map((ingredient, key) => ({ key, ingredient })),
  );
  const nextKey = useRef(rows.length);
  // A new picture as a data URL, null once removed, or undefined if untouched.
  const [photo, setPhoto] = useState<string | null>();
  const [openingPhoto, setOpeningPhoto] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const recipe = {
      title: text("title"),
      servings: Number(text("servings")),
      ingredients: rows.map(({ key }) => ({
        amount: text(`amount-${key}`),
        unit: text(`unit-${key}`) === CUSTOM ? text(`custom-unit-${key}`) : text(`unit-${key}`),
        name: text(`name-${key}`),
      })),
      steps: text("steps").split("\n").map((step) => step.trim()).filter(Boolean),
      // The server wants only the base64 part of the data URL.
      photo: photo ? photo.slice(photo.indexOf(",") + 1) : photo,
    };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(id ? `/api/recipes/${id}` : "/api/recipes", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipe),
      });
      const result: { id?: string; error?: string } = await response.json();
      if (response.ok) {
        router.push(`/recipes/${result.id}`);
        router.refresh();
        return;
      }
      setError(result.error ?? "Could not save the recipe. Try again.");
    } catch {
      setError("Could not save the recipe. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-6">
      <h1 className="text-2xl font-semibold">{id ? "Edit recipe" : "Add a recipe"}</h1>
      <label className="block">Title<input name="title" defaultValue={initial?.title} required maxLength={200} className="field" /></label>
      <label className="block">Servings<input name="servings" type="number" required min={1} max={100} defaultValue={initial?.servings ?? 4} className="field block max-w-28" /></label>
      <PhotoField url={photo === undefined ? savedPhotoUrl : photo} busy={openingPhoto} setBusy={setOpeningPhoto} onChange={setPhoto} />
      <fieldset className="space-y-3">
        <legend className="mb-2 text-xl font-semibold">Ingredients</legend>
        <p className="text-sm text-stone-600">For things like salt, choose to taste as the unit.</p>
        {rows.map(({ key, ingredient }, index) => (
          <IngredientRow
            key={key}
            id={key}
            number={index + 1}
            initial={ingredient}
            onRemove={rows.length > 1 ? () => setRows(rows.filter((row) => row.key !== key)) : undefined}
          />
        ))}
        <button type="button" className="link" disabled={rows.length >= 100} onClick={() => setRows([...rows, { key: nextKey.current++, ingredient: emptyIngredient }])}>Add another ingredient</button>
      </fieldset>
      <label className="block">Steps, one per line<textarea name="steps" defaultValue={initial?.steps.join("\n")} required rows={6} className="field" /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="button" disabled={busy || openingPhoto}>{busy ? "Saving…" : id ? "Save changes" : "Save recipe"}</button>
    </form>
  );
}

function IngredientRow({ id, number, initial, onRemove }: {
  id: number;
  number: number;
  initial: RecipeInput["ingredients"][number];
  onRemove?: () => void;
}) {
  const [amount, setAmount] = useState(initial.amount);
  const [unit, setUnit] = useState(isCustomUnit(initial.unit) ? CUSTOM : initial.unit);
  const toTaste = unit === TO_TASTE;

  return (
    <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[6rem_8rem_1fr_auto]">
      <label className="block text-sm">
        Amount
        <input name={`amount-${id}`} value={toTaste ? "" : amount} onChange={(event) => setAmount(event.target.value)} disabled={toTaste} maxLength={20} placeholder={toTaste ? "" : "1 1/2"} className="field disabled:bg-stone-200" />
      </label>
      <div className="space-y-2 text-sm">
        <label className="block">
          Unit
          <select name={`unit-${id}`} value={unit} onChange={(event) => setUnit(event.target.value)} className="field h-[2.375rem]">
            <option value="">No unit</option>
            {UNITS.map((option) => <option key={option}>{option}</option>)}
            <option value={CUSTOM}>Custom…</option>
          </select>
        </label>
        {unit === CUSTOM && (
          <input name={`custom-unit-${id}`} defaultValue={isCustomUnit(initial.unit) ? initial.unit : ""} required maxLength={30} aria-label={`Custom unit for ingredient ${number}`} placeholder="sprigs" className="field" />
        )}
      </div>
      <label className="block text-sm">Ingredient<input name={`name-${id}`} defaultValue={initial.name} required maxLength={200} className="field" /></label>
      <button type="button" className="link mt-5 py-2 text-left disabled:cursor-default disabled:opacity-50" disabled={!onRemove} aria-label={`Remove ingredient ${number}`} onClick={onRemove}>Remove</button>
    </div>
  );
}
