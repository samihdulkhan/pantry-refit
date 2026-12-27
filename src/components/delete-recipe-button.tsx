"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteRecipeButton({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm("Delete this recipe? This can't be undone.")) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/recipes/${id}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      router.replace("/recipes");
      router.refresh();
      return;
    }
    setError("Could not delete the recipe. Try again.");
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="link text-red-700 disabled:opacity-60" disabled={busy} onClick={remove}>
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </>
  );
}
