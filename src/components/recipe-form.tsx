"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PhotoField } from "@/components/photo-field";
import { readUnit, UnitField } from "@/components/unit-field";
import type { RecipeInput } from "@/lib/recipe-input";
import { TO_TASTE } from "@/lib/units";

type FormIngredient = RecipeInput["ingredients"][number] & { original?: string; unclear?: boolean };
type FormValues = Pick<RecipeInput, "title" | "description" | "steps"> & { servings: number | null; ingredients: FormIngredient[] };

const emptyIngredient: FormIngredient = { amount: "", unit: "", name: "" };

/** Adds a recipe, edits one when given its ID, or reviews an imported one when given its source. */
export function RecipeForm({ id, initial, source, savedPhotoUrl = null }: {
  id?: string;
  initial?: FormValues;
  source?: { url: string; servingsText: string };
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
      description: text("description"),
      sourceUrl: source?.url,
      servings: Number(text("servings")),
      ingredients: rows.map(({ key }) => ({
        amount: text(`amount-${key}`),
        unit: readUnit(form, `-${key}`),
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
      <h1 className="text-2xl font-semibold">{id ? "Edit recipe" : source ? "Review recipe" : "Add a recipe"}</h1>
      {source && (
        <p>
          Check this against <a href={source.url} target="_blank" rel="noopener noreferrer" className="link wrap-anywhere">the original page</a>. Nothing is saved until you choose Save recipe.
        </p>
      )}
      <label className="block">Title<input name="title" defaultValue={initial?.title} required maxLength={200} className="field" /></label>
      <label className="block">Description (optional)<textarea name="description" defaultValue={initial?.description} maxLength={2000} rows={3} className="field" /></label>
      <div>
        <label className="block">Servings<input name="servings" type="number" required min={1} max={100} defaultValue={initial ? (initial.servings ?? "") : 4} className="field block max-w-28" /></label>
        {source && initial?.servings === null && (
          <p className="text-sm text-stone-600">
            {source.servingsText ? `The site says: ${source.servingsText}. ` : "The site doesn't say. "}Enter how many it serves.
          </p>
        )}
      </div>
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
  initial: FormIngredient;
  onRemove?: () => void;
}) {
  const [amount, setAmount] = useState(initial.amount);
  const [unit, setUnit] = useState(initial.unit);
  const toTaste = unit === TO_TASTE;

  return (
    <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[6rem_8rem_1fr_auto]">
      <label className="block text-sm">
        Amount
        <input name={`amount-${id}`} value={toTaste ? "" : amount} onChange={(event) => setAmount(event.target.value)} disabled={toTaste} maxLength={20} placeholder={toTaste ? "" : "1 1/2"} className="field disabled:bg-stone-200" />
      </label>
      <div className="text-sm">
        <UnitField initial={initial.unit} suffix={`-${id}`} customLabel={`Custom unit for ingredient ${number}`} onUnitChange={setUnit} />
      </div>
      <label className="block text-sm">Ingredient<input name={`name-${id}`} defaultValue={initial.name} required maxLength={200} className="field" /></label>
      <button type="button" className="link mt-5 py-2 text-left disabled:cursor-default disabled:opacity-50" disabled={!onRemove} aria-label={`Remove ingredient ${number}`} onClick={onRemove}>Remove</button>
      {initial.original && (
        <p className="col-span-full text-sm text-stone-600 wrap-anywhere">
          {initial.unclear && <strong className="text-amber-800">Check this line. </strong>}
          From the site: {initial.original}
        </p>
      )}
    </div>
  );
}
