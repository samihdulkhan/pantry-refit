import type { Metadata } from "next";
import { StoreFinder } from "@/components/store-finder";
import { formatDate } from "@/lib/expiry";
import { requireUser } from "@/lib/session";
import { listSearchTerms } from "@/lib/shopping-list";
import { getSavedSearch, searchStores, STORES_UPDATED_ON } from "@/lib/stores";
import { storeSearchSchema } from "@/lib/store-search";

export const metadata: Metadata = { title: "Stores - PantryRefit" };

export default async function StoresPage() {
  const user = await requireUser();
  const [saved, terms] = await Promise.all([getSavedSearch(user.id), listSearchTerms(user.id)]);
  // Checked again, in case the allowed distances or ZIP codes have changed since it was saved.
  const search = storeSearchSchema.safeParse(saved);
  const found = search.success ? searchStores(search.data) : null;
  const usable = found && !("error" in found) ? found : null;
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Nearby stores</h1>
      <p className="mb-6">Walmart, Aldi, Publix and Sprouts in Florida.</p>
      <StoreFinder saved={usable && saved} initial={usable} terms={terms} />
      <p className="mt-8 text-sm text-stone-600">
        Store list from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="link">© OpenStreetMap contributors</a>, {formatDate(STORES_UPDATED_ON)}, with local corrections. Stores may have opened, moved or closed since. ZIP code areas from the US Census Bureau.
      </p>
    </>
  );
}
