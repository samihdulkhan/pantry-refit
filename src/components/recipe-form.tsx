"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConflictChoice } from "@/components/conflict-choice";
import { PhotoField } from "@/components/photo-field";
import { readUnit, UnitField } from "@/components/unit-field";
import type { IngredientVersion, VideoDraft } from "@/lib/import/merge-sources";
import type { RecipeInput } from "@/lib/recipe-input";
import { TO_TASTE } from "@/lib/units";

type FormIngredient = RecipeInput["ingredients"][number] & {
  original?: string;
  unclear?: boolean;
  // Only for videos, which have several sources.
  versions?: IngredientVersion[];
  conflict?: boolean;
  hint?: string;
};
type FormValues = Pick<RecipeInput, "title" | "description" | "time" | "steps"> & { servings: number | null; ingredients: FormIngredient[] };

/** Where an imported draft came from. A photo's address only works in this browser tab. */
type Source = { from: "site" | "photo" | "video"; url: string; servingsText: string; review?: VideoDraft["review"] };

const emptyIngredient: FormIngredient = { amount: "", unit: "", name: "" };

/** Adds a recipe, edits one when given its ID, or reviews an imported one when given its source. */
export function RecipeForm({ id, initial, source, onCancel, savedPhotoUrl = null }: {
  id?: string;
  initial?: FormValues;
  source?: Source;
  onCancel?: () => void;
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
  const servings = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLInputElement>(null);
  const steps = useRef<HTMLTextAreaElement>(null);
  const review = source?.review;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const recipe = {
      title: text("title"),
      description: text("description"),
      sourceUrl: source && source.from !== "photo" ? source.url : undefined,
      servings: Number(text("servings")),
      time: text("time"),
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
      {source?.from === "photo" && (
        <div className="space-y-2">
          <p>Check this against your photo, especially the amounts. Anything marked [unclear] could not be read. Nothing is saved until you choose Save recipe, and then the photo is deleted.</p>
          <a href={source.url} target="_blank" className="link block">
            <Image src={source.url} alt="Your recipe photo" width={640} height={640} unoptimized className="max-h-[32rem] w-full rounded-md bg-stone-200 object-contain" />
            Open full size
          </a>
        </div>
      )}
      {source?.from === "site" && (
        <p>
          Check this against <a href={source.url} target="_blank" rel="noopener noreferrer" className="link wrap-anywhere">the original page</a>. Nothing is saved until you choose Save recipe.
        </p>
      )}
      {source && review && (
        <div className="space-y-2">
          <p>
            Check this against <a href={source.url} target="_blank" rel="noopener noreferrer" className="link wrap-anywhere">the video</a>, especially the amounts. Anything marked [unclear] could not be read. Nothing is saved until you choose Save recipe.
          </p>
          <p className="text-sm text-stone-600">Recipe found in: {review.sources.join(", ")}.</p>
          {review.notes.map((note) => <p key={note} className="text-sm text-amber-800">{note}</p>)}
        </div>
      )}
      <div>
        <label className="block">Title<input name="title" defaultValue={initial?.title} required maxLength={200} className="field" /></label>
        {review?.titleFrom && <p className="text-sm text-stone-600">From: {review.titleFrom}</p>}
      </div>
      <label className="block">Description (optional)<textarea name="description" defaultValue={initial?.description} maxLength={2000} rows={3} className="field" /></label>
      <div>
        <label className="block">Servings<input ref={servings} name="servings" type="number" required min={1} max={100} defaultValue={initial ? (initial.servings ?? "") : 4} className="field block max-w-28" /></label>
        {source && !review && initial?.servings === null && (
          <p className="text-sm text-stone-600">
            {source.servingsText ? `The ${source.from} says: ${source.servingsText}. ` : `The ${source.from} doesn't say. `}Enter how many it serves.
          </p>
        )}
        {review && initial?.servings === null && !review.servings.conflict && <p className="text-sm text-stone-600">The video doesn&apos;t clearly say. Enter how many it serves.</p>}
        {review && (
          <ConflictChoice what="servings" {...review.servings} onUse={(index) => {
            if (servings.current) servings.current.value = String(review.servings.versions[index].servings ?? "");
          }} />
        )}
      </div>
      <div>
        <label className="block">Time {review?.time.conflict ? "" : "(optional)"}<input ref={time} name="time" defaultValue={initial?.time} required={review?.time.conflict} maxLength={100} placeholder={review?.time.conflict ? "" : "45 minutes"} className="field" /></label>
        {review && (
          <ConflictChoice what="time" {...review.time} onUse={(index) => {
            if (time.current) time.current.value = review.time.versions[index].text;
          }} />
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
            source={source?.from}
            onRemove={rows.length > 1 ? () => setRows(rows.filter((row) => row.key !== key)) : undefined}
          />
        ))}
        <button type="button" className="link" disabled={rows.length >= 100} onClick={() => setRows([...rows, { key: nextKey.current++, ingredient: emptyIngredient }])}>Add another ingredient</button>
      </fieldset>
      <div>
        <label className="block">Steps, one per line<textarea ref={steps} name="steps" defaultValue={initial?.steps.join("\n")} required rows={6} className="field" /></label>
        {review?.steps.versions.length === 0 && <p className="text-sm text-stone-600">No steps were found. Add them yourself.</p>}
        {review && (
          <ConflictChoice
            what="steps"
            conflict={review.steps.conflict}
            versions={review.steps.versions.map((version) => ({
              from: version.from,
              text: version.steps.map(({ text, at }, index) => `\n${index + 1}. ${text}${at ? ` (${at})` : ""}`).join(""),
            }))}
            onUse={(index) => {
              if (steps.current) steps.current.value = review.steps.versions[index].steps.map(({ text }) => text).join("\n");
            }}
          />
        )}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button className="button" disabled={busy || openingPhoto}>{busy ? "Saving…" : id ? "Save changes" : "Save recipe"}</button>
        {onCancel && <button type="button" className="link" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function IngredientRow({ id, number, initial, source, onRemove }: {
  id: number;
  number: number;
  initial: FormIngredient;
  source?: Source["from"];
  onRemove?: () => void;
}) {
  const [amount, setAmount] = useState(initial.amount);
  const [unit, setUnit] = useState(initial.unit);
  // The count shows the unit field again each time a version is chosen, even the same one twice.
  const [chosen, setChosen] = useState({ unit: initial.unit, count: 0 });
  const { versions, conflict = false, hint } = initial;
  const toTaste = unit === TO_TASTE;

  function choose(index: number) {
    if (!versions) return;
    setAmount(versions[index].amount);
    setUnit(versions[index].unit);
    setChosen({ unit: versions[index].unit, count: chosen.count + 1 });
  }

  return (
    <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[6rem_8rem_1fr_auto]">
      <label className="block text-sm">
        Amount
        <input name={`amount-${id}`} value={toTaste ? "" : amount} onChange={(event) => setAmount(event.target.value)} disabled={toTaste} required={conflict} maxLength={20} placeholder={toTaste || conflict ? "" : "1 1/2"} className="field disabled:bg-stone-200" />
      </label>
      <div className="text-sm">
        <UnitField key={chosen.count} initial={chosen.unit} suffix={`-${id}`} customLabel={`Custom unit for ingredient ${number}`} onUnitChange={setUnit} />
      </div>
      <label className="block text-sm">Ingredient<input name={`name-${id}`} defaultValue={initial.name} required maxLength={200} className="field" /></label>
      <button type="button" className="link mt-5 py-2 text-left disabled:cursor-default disabled:opacity-50" disabled={!onRemove} aria-label={`Remove ingredient ${number}`} onClick={onRemove}>Remove</button>
      {versions && (
        <div className="col-span-full">
          {hint && <p className="text-sm text-amber-800">{hint}</p>}
          {initial.unclear && <p className="text-sm"><strong className="text-amber-800">Check this line.</strong></p>}
          <ConflictChoice what={`amount of ${initial.name}`} versions={versions} conflict={conflict} onUse={choose} />
        </div>
      )}
      {initial.original && !versions && (
        <p className="col-span-full text-sm text-stone-600 wrap-anywhere">
          {initial.unclear && <strong className="text-amber-800">Check this line. </strong>}
          From the {source}: {initial.original}
        </p>
      )}
    </div>
  );
}
