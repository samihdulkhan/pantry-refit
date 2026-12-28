"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = { id: string; name: string; amount: string; note: string | null; checked: boolean };

export function ShoppingItem({ id, name, amount, note, checked: savedChecked }: Props) {
  const router = useRouter();
  const [checked, setChecked] = useState(savedChecked);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(method: "PATCH" | "DELETE", body?: { checked: boolean }) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/shopping-list/items/${id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) router.refresh();
    else setError("Could not save that. Try again.");
    return response?.ok ?? false;
  }

  async function toggle() {
    // Not disabled while saving, because that would lose keyboard focus.
    if (busy) return;
    setChecked(!checked);
    if (!(await send("PATCH", { checked: !checked }))) setChecked(checked);
  }

  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 wrap-anywhere">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-green-800" checked={checked} onChange={toggle} />
          <span className={checked ? "text-stone-600 line-through" : ""}>
            {amount && <strong className="font-medium">{amount}</strong>} {name}
          </span>
        </label>
        {note && <p className="pl-8 text-sm text-stone-600"><strong className="text-sky-900">Check units:</strong> {note}</p>}
        {error && <p role="alert" className="pl-8 text-red-700">{error}</p>}
      </div>
      <button type="button" className="link shrink-0 disabled:opacity-60" disabled={busy} aria-label={`Remove ${name}`} onClick={() => send("DELETE")}>Remove</button>
    </li>
  );
}
