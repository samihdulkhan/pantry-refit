"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Asks first, then deletes the thing at `url` and opens `returnTo`. */
export function DeleteButton({ url, name, returnTo }: { url: string; name: string; returnTo: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Delete ${name}? This can't be undone.`)) return;
    setBusy(true);
    setError("");
    const response = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      router.replace(returnTo);
      router.refresh();
      return;
    }
    setError("Could not delete it. Try again.");
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="link text-red-700 disabled:opacity-60" disabled={busy} aria-label={`Delete ${name}`} onClick={remove}>
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </>
  );
}
