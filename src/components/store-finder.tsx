"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDate } from "@/lib/expiry";
import { CHAIN_NAMES, retailerSearchUrl } from "@/lib/retailer-links";
import { DEFAULT_MILES, MILES } from "@/lib/store-search";
import type { NearbyStore, NearbyStores } from "@/lib/stores";

type Results = NearbyStores & { exact: boolean; miles: number };
type Props = { saved: { zip: string; miles: number } | null; initial: NearbyStores | null; terms: string[] };

function distanceText(miles: number, exact: boolean) {
  if (miles < 1) return "Less than 1 mile away";
  // A ZIP code covers a wide area, so decimals would look more precise than they are.
  return exact ? `${miles.toFixed(1)} miles away` : `About ${Math.round(miles)} ${Math.round(miles) === 1 ? "mile" : "miles"} away`;
}

/** Finds stores by ZIP code or location. `terms` are the unticked shopping items. */
export function StoreFinder({ saved, initial, terms }: Props) {
  const [zip, setZip] = useState(saved?.zip ?? "");
  const [miles, setMiles] = useState(saved?.miles ?? DEFAULT_MILES);
  const [remembered, setRemembered] = useState(saved !== null);
  const [results, setResults] = useState<Results | null>(initial && { ...initial, exact: false, miles: saved?.miles ?? DEFAULT_MILES });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(body: { zip: string; miles: number } | { latitude: number; longitude: number; miles: number }) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/stores/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: NearbyStores & { error?: string } = await response.json();
      if (response.ok) {
        setResults({ stores: result.stores, total: result.total, exact: !("zip" in body), miles: body.miles });
        if ("zip" in body) setRemembered(true);
      } else {
        setResults(null);
        setError(result.error ?? "Could not find stores. Try again.");
      }
    } catch {
      setError("Could not find stores. Try again.");
    }
    setBusy(false);
  }

  function locate() {
    if (!("geolocation" in navigator)) return setError("This browser can't share your location. Enter a ZIP code instead.");
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => search({ latitude: coords.latitude, longitude: coords.longitude, miles }),
      () => {
        setBusy(false);
        setError("Could not get your location. Allow it in your browser, or enter a ZIP code instead.");
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function forget() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/stores/saved-zip", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError("Could not forget it. Try again.");
    setZip("");
    setRemembered(false);
    setResults(null);
  }

  return (
    <div className="space-y-6">
      <form method="post" className="space-y-3" onSubmit={(event) => { event.preventDefault(); search({ zip: zip.trim(), miles }); }}>
        <div className="flex flex-wrap items-end gap-4">
          <label className="block w-32">
            ZIP code
            <input name="zip" inputMode="numeric" autoComplete="postal-code" required pattern="\d{5}" maxLength={5} title="5 digits" value={zip} onChange={(event) => setZip(event.target.value)} className="field" />
          </label>
          <label className="block w-32">
            Within
            <select name="miles" value={miles} onChange={(event) => setMiles(Number(event.target.value))} className="field">
              {MILES.map((value) => <option key={value} value={value}>{value} miles</option>)}
            </select>
          </label>
          <button className="button" disabled={busy}>{busy ? "Searching…" : "Find stores"}</button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <button type="button" className="link disabled:opacity-60" disabled={busy} onClick={locate}>Use my location</button>
          {remembered && <button type="button" className="link disabled:opacity-60" disabled={busy} onClick={forget}>Forget my ZIP code</button>}
        </div>
        <p className="text-sm text-stone-600">Your ZIP code and distance are saved to your account until you forget them. Your exact location is never saved.</p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </form>

      {results && (
        <section className="space-y-3">
          <p role="status">
            {results.total === 0 && `No Walmart, Aldi, Publix or Sprouts found within ${results.miles} miles in Florida. Try a longer distance.`}
            {results.total > 0 && results.total === results.stores.length && `${results.total} ${results.total === 1 ? "store" : "stores"} within ${results.miles} miles.`}
            {results.total > results.stores.length && `The closest ${results.stores.length} of ${results.total} stores within ${results.miles} miles.`}
          </p>
          {results.total > 0 && (
            <p className="text-sm text-stone-600">
              <strong>We don&apos;t know what&apos;s in stock. Check with the store.</strong>{" "}
              Distances are straight lines{results.exact ? "" : " from the middle of the ZIP code"}, not driving miles.
            </p>
          )}
          <ul className="divide-y divide-stone-300">
            {results.stores.map((store) => <Store key={store.id} store={store} exact={results.exact} terms={terms} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

function Store({ store, exact, terms }: { store: NearbyStore; exact: boolean; terms: string[] }) {
  const chain = CHAIN_NAMES[store.chain];
  const chainSite = `${chain}${chain.endsWith("s") ? "'" : "'s"} site`;
  return (
    <li className="space-y-1 py-3 wrap-anywhere">
      <h2 className="font-semibold">{store.name}</h2>
      <p>{store.address || "Address not listed"}</p>
      <p className="text-sm text-stone-600">{distanceText(store.distance, exact)}</p>
      {store.hours ? (
        <p className="text-sm text-stone-600">
          Usually {store.hours.hours}. <a href={store.hours.source} target="_blank" rel="noopener noreferrer" className="link">{chainSite}</a>, checked {formatDate(store.hours.checkedOn)}. Holidays may differ.
        </p>
      ) : (
        <p className="text-sm"><a href={store.website} target="_blank" rel="noopener noreferrer" className="link">Check hours on {chainSite}</a></p>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-green-800">Search {chain} for your shopping list</summary>
        {terms.length === 0 ? (
          <p className="pt-2 text-sm">Nothing left on <Link href="/shopping" className="link">your shopping list</Link>.</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-2 pt-2 text-sm">
            {terms.map((term) => (
              <li key={term}><a href={retailerSearchUrl(store.chain, term)} target="_blank" rel="noopener noreferrer" className="link" aria-label={`Search ${chain} for ${term}`}>{term}</a></li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}
