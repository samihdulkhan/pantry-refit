"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readUnit, UnitField } from "@/components/unit-field";
import { LOCATIONS, type PantryInput } from "@/lib/pantry-input";
import { TO_TASTE } from "@/lib/units";

/** Adds a pantry item, or edits one when given its ID and saved values. */
export function PantryForm({ id, initial }: { id?: string; initial?: PantryInput }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(id ? `/api/pantry/${id}` : "/api/pantry", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: text("name"),
          quantity: text("quantity"),
          unit: readUnit(form),
          location: text("location"),
          expiresOn: text("expiresOn") || null,
        }),
      });
      if (response.ok) {
        router.push("/pantry");
        router.refresh();
        return;
      }
      const result: { error?: string } = await response.json();
      setError(result.error ?? "Could not save the item. Try again.");
    } catch {
      setError("Could not save the item. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="max-w-sm space-y-4">
      <h1 className="text-2xl font-semibold">{id ? "Edit pantry item" : "Add a pantry item"}</h1>
      <label className="block">Name<input name="name" defaultValue={initial?.name} required maxLength={200} className="field" /></label>
      <div className="grid grid-cols-2 items-start gap-4">
        <label className="block">Quantity<input name="quantity" defaultValue={initial?.quantity} required maxLength={20} placeholder="1 1/2" className="field" /></label>
        <UnitField initial={initial?.unit ?? ""} exclude={TO_TASTE} />
      </div>
      <label className="block">
        Stored in
        <select name="location" defaultValue={initial?.location ?? "PANTRY"} className="field block h-[calc(1lh+1.125rem)]">
          {Object.entries(LOCATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="block">Expiry date (optional)<input name="expiresOn" type="date" defaultValue={initial?.expiresOn ?? ""} className="field" /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="button" disabled={busy}>{busy ? "Saving…" : id ? "Save changes" : "Save item"}</button>
    </form>
  );
}
