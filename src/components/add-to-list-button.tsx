"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

/** `toBuy` is how many ingredients the pantry is short of. `listed` is how many this recipe already has on the list. */
export function AddToListButton({ recipeId, toBuy, listed }: { recipeId: string; toBuy: number; listed: number }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    setMessage("");
    setError("");
    const response = await fetch("/api/shopping-list/from-recipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipeId }),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError("Could not update your shopping list. Try again.");
    const { count }: { count: number } = await response.json();
    setMessage(count === 0 ? "Nothing left to buy for this recipe." : `Your list has ${items(count)} from this recipe.`);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {toBuy === 0 && listed === 0 && !message && <p>Nothing to buy for this recipe.</p>}
      {(toBuy > 0 || listed > 0) && (
        <button type="button" className="button" disabled={busy} onClick={add}>
          {busy ? "Saving…" : listed > 0 ? "Update shopping list" : `Add ${items(toBuy)} to shopping list`}
        </button>
      )}
      <p role="status">
        {message} {(message || listed > 0) && <Link href="/shopping" className="link">View shopping list</Link>}
      </p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
