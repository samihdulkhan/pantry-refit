"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PantryBadge } from "@/components/pantry-badge";
import { readUnit, UnitField } from "@/components/unit-field";
import { LookupNote, WarningList } from "@/components/warning-list";
import type { Match } from "@/lib/matching";
import type { RefitPreview } from "@/lib/refit/refit";
import type { RefitInput } from "@/lib/refit/refit-input";
import { TO_TASTE } from "@/lib/units";

type Line = { id: string; text: string; amount: string; unit: string; status: Match["status"]; broken: string[] };
type PantryChoice = { id: string; name: string; label: string };

const servingsText = (count: number) => `${count} ${count === 1 ? "serving" : "servings"}`;

async function send<Result>(url: string, body: unknown): Promise<Result | { error: string }> {
  const failed = { error: "Something went wrong. Try again." };
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    return response.ok || typeof result.error === "string" ? result : failed;
  } catch {
    return failed;
  }
}

export function RefitForm({ recipeId, title, servings, limits, ingredients, pantry }: {
  recipeId: string;
  title: string;
  servings: number;
  /** Nutrition limits the original breaks. */
  limits: string[];
  ingredients: Line[];
  pantry: PantryChoice[];
}) {
  const router = useRouter();
  const [swapping, setSwapping] = useState<string[]>([]);
  // Kept together, so what gets saved is exactly what was previewed.
  const [previewed, setPreviewed] = useState<{ input: RefitInput; preview: RefitPreview } | null>(null);
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // Goes up with every change, so a slow answer for older choices is dropped.
  const version = useRef(0);

  useEffect(() => {
    if (previewed) heading.current?.focus();
  }, [previewed]);

  function changed() {
    version.current += 1;
    setPreviewed(null);
    setError("");
  }

  async function preview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const input: RefitInput = {
      servings: Number(text("servings")),
      swaps: ingredients.filter(({ id }) => swapping.includes(id)).map(({ id }) => ({ ingredientId: id, amount: text(`amount-${id}`), unit: readUnit(form, `-${id}`), name: text(`name-${id}`) })),
    };
    changed();
    const asked = version.current;
    setBusy("preview");
    const result = await send<RefitPreview>(`/api/recipes/${recipeId}/refit`, input);
    setBusy(null);
    if (asked !== version.current) return;
    if ("error" in result) setError(result.error);
    else setPreviewed({ input, preview: result });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!previewed) return;
    const newTitle = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    setBusy("save");
    setError("");
    const result = await send<{ id: string }>(`/api/recipes/${recipeId}/refit/save`, { ...previewed.input, version: previewed.preview.version, title: newTitle });
    if ("error" in result) {
      setError(result.error);
      setBusy(null);
      return;
    }
    router.push(`/recipes/${result.id}`);
    router.refresh();
  }

  return (
    <>
      <form method="post" onSubmit={preview} onChange={changed} className="space-y-6">
        {limits.length > 0 && <ul className="space-y-1 rounded-md bg-red-100 px-3 py-2 text-red-900">{limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>}
        <fieldset disabled={busy === "save"} className="space-y-6">
          <label className="block">Servings<input name="servings" type="number" required min={1} max={100} step={1} defaultValue={servings} className="field block max-w-28" /></label>
          <div>
            <h2 className="mb-2 text-xl font-semibold">Ingredients</h2>
            <ul className="divide-y divide-stone-300">
              {ingredients.map((line) => {
                const open = swapping.includes(line.id);
                return (
                  <li key={line.id} className="space-y-3 py-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p>{line.text}</p>
                        {line.broken.map((text) => <p key={text} className="text-sm text-red-700">{text}</p>)}
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <PantryBadge status={line.status} />
                        <button type="button" className="link" aria-expanded={open} aria-label={`${open ? "Keep" : "Swap"} ${line.text}`} onClick={() => { changed(); setSwapping(open ? swapping.filter((id) => id !== line.id) : [...swapping, line.id]); }}>
                          {open ? "Keep" : "Swap"}
                        </button>
                      </div>
                    </div>
                    {open && <SwapFields line={line} servings={servings} pantry={pantry} onChange={changed} />}
                  </li>
                );
              })}
            </ul>
          </div>
          <button className="button" disabled={busy !== null}>{busy === "preview" ? "Working it out…" : "Preview changes"}</button>
        </fieldset>
      </form>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {previewed && (
        <section className="space-y-6">
          <div>
            <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Before and after</h2>
            <p className="text-stone-600">Nothing is saved yet.</p>
          </div>
          <Comparison preview={previewed.preview} />
          <form method="post" onSubmit={save} className="space-y-4">
            <label className="block">Title of the copy<input name="title" required maxLength={200} defaultValue={title.endsWith("(refit)") ? title : `${title.slice(0, 192)} (refit)`} className="field" /></label>
            <button className="button" disabled={busy !== null}>{busy === "save" ? "Saving…" : "Save as a copy"}</button>
          </form>
        </section>
      )}
    </>
  );
}

function SwapFields({ line, servings, pantry, onChange }: { line: Line; servings: number; pantry: PantryChoice[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState(line.unit);
  // The count shows the unit field again when the unit is set by a button.
  const [resets, setResets] = useState(0);
  const toTaste = unit === TO_TASTE;

  return (
    <div className="space-y-3 rounded-md bg-stone-200 p-3">
      {pantry.length > 0 && (
        <label className="block text-sm">
          Pick from your pantry (optional)
          <select className="field block" value="" onChange={(event) => setName(pantry.find(({ id }) => id === event.target.value)?.name ?? name)}>
            <option value="">Choose an item, soonest to expire first</option>
            {pantry.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      )}
      <label className="block text-sm">Replace with<input name={`name-${line.id}`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} className="field" /></label>
      <div className="grid grid-cols-2 items-start gap-2 sm:max-w-sm">
        <label className="block text-sm">
          Amount
          <input name={`amount-${line.id}`} value={toTaste ? "" : amount} onChange={(event) => setAmount(event.target.value)} disabled={toTaste} required maxLength={20} placeholder={toTaste ? "" : "1 1/2"} className="field disabled:bg-stone-300" />
        </label>
        <div className="text-sm"><UnitField key={resets} initial={unit} suffix={`-${line.id}`} customLabel={`Custom unit to replace ${line.text}`} onUnitChange={setUnit} /></div>
      </div>
      <p className="text-sm text-stone-700">
        Enter the amount for the original {servingsText(servings)}. It is scaled with the rest.
        {line.amount && (
          <>
            {" "}
            <button type="button" className="link" onClick={() => { onChange(); setAmount(line.amount); setUnit(line.unit); setResets(resets + 1); }}>Use the same amount</button>
          </>
        )}
      </p>
    </div>
  );
}

function Comparison({ preview: { servings, lines, nutrition, steps } }: { preview: RefitPreview }) {
  const { before, after, change, unverified, problem } = nutrition;
  return (
    <>
      <div>
        <div className="hidden grid-cols-2 gap-6 border-b border-stone-300 pb-1 font-medium sm:grid">
          <p>Before, {servingsText(servings.before)}</p>
          <p>After, {servingsText(servings.after)}</p>
        </div>
        <p className="font-medium sm:hidden">{servingsText(servings.before)} before, {servingsText(servings.after)} after</p>
        <ul className="divide-y divide-stone-300">
          {lines.map((line, index) => (
            <li key={index} className="grid gap-x-6 gap-y-2 py-2 sm:grid-cols-2">
              <div className="flex items-start justify-between gap-4">
                <p><span className="text-sm text-stone-600 sm:hidden">Before: </span>{line.before.text}</p>
                <PantryBadge status={line.before.status} />
              </div>
              <div>
                <div className="flex items-start justify-between gap-4">
                  <p className={line.swapped ? "font-medium" : ""}>
                    <span className="text-sm font-normal text-stone-600 sm:hidden">After: </span>
                    {line.rounded && "about "}{line.after.text}{line.swapped && " (swapped)"}
                  </p>
                  <PantryBadge status={line.after.status} />
                </div>
                {[...line.notes, ...line.after.pantry].map((note) => <p key={note} className="text-sm text-stone-600">{note}</p>)}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2">
        <h3 className="text-lg font-semibold">Estimated nutrition per serving</h3>
        <table className="w-full max-w-lg text-left">
          <thead>
            <tr className="border-b border-stone-300">
              <th scope="col" className="py-1 font-medium">About</th>
              {["Before", "After", "Change"].map((name) => <th key={name} scope="col" className="py-1 pl-3 text-right font-medium">{name}</th>)}
            </tr>
          </thead>
          <tbody>
            {(["calories", "protein", "carbs", "fat"] as const).map((nutrient) => {
              const show = (value: number | undefined) => (value === undefined ? "Not counted" : `${Math.round(value).toLocaleString("en-US")}${nutrient === "calories" ? "" : " g"}`);
              return (
                <tr key={nutrient} className="border-b border-stone-200">
                  <th scope="row" className="py-1 font-normal first-letter:uppercase">{nutrient}</th>
                  <td className="py-1 pl-3 text-right">{show(before.perServing?.[nutrient])}</td>
                  <td className="py-1 pl-3 text-right">{show(after.perServing?.[nutrient])}</td>
                  <td className="py-1 pl-3 text-right">{change ? `${change[nutrient] > 0 ? "+" : ""}${show(change[nutrient])}` : "Can't verify"}</td>
                </tr>
              );
            })}
            <tr>
              <th scope="row" className="py-1 text-sm font-normal text-stone-600">Ingredients counted</th>
              <td className="py-1 pl-3 text-right text-sm text-stone-600">{before.counted} of {lines.length}</td>
              <td className="py-1 pl-3 text-right text-sm text-stone-600">{after.counted} of {lines.length}</td>
              <td />
            </tr>
          </tbody>
        </table>
        {unverified.length > 0 && <p className="text-sm">Can&apos;t verify the change, because this isn&apos;t counted: {unverified.join("; ")}.</p>}
        <LookupNote problem={problem} retry="Preview again" />
      </div>

      <div className="space-y-2">
        <h3 className="text-lg font-semibold">Warnings</h3>
        <div className="grid gap-6 sm:grid-cols-2">
          {([["Before", before], ["After", after]] as const).map(([name, { warnings }]) => (
            <div key={name} className="space-y-2">
              <h4 className="font-medium">{name}</h4>
              {warnings.length > 0 ? <WarningList warnings={warnings} /> : <p className="text-sm text-stone-600">Nothing to show for your rules.</p>}
            </div>
          ))}
        </div>
        <p className="text-sm text-stone-600">Only the ingredient list is checked, not the steps. If you have an allergy, always read the labels.</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-lg font-semibold">Steps</h3>
        <p>The steps are copied as they are. Amounts, times and pan sizes in them don&apos;t change. You can edit them after saving.</p>
        {steps.length > 0 && (
          <div className="rounded-md bg-amber-100 px-3 py-2 text-amber-900">
            <p><strong>These steps may mention something you swapped out:</strong></p>
            <ul className="text-sm">{steps.map(({ number, text }) => <li key={number}>{number}. {text}</li>)}</ul>
          </div>
        )}
        <p className="text-sm text-stone-600">This doesn&apos;t check whether a swap will cook or taste the same.</p>
      </div>
    </>
  );
}
