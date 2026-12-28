"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ClearCheckedButton() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function clear() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/shopping-list/checked", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (response?.ok) router.refresh();
    else setError("Could not clear them. Try again.");
  }

  return (
    <div>
      <button type="button" className="link disabled:opacity-60" disabled={busy} onClick={clear}>Clear ticked items</button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
