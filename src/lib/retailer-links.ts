import type { Chain } from "@/lib/stores";

export const CHAIN_NAMES: Record<Chain, string> = { walmart: "Walmart", aldi: "Aldi", publix: "Publix", sprouts: "Sprouts" };

const SEARCH_PAGES: Record<Chain, [page: string, parameter: string]> = {
  walmart: ["https://www.walmart.com/search", "q"],
  aldi: ["https://www.aldi.us/store/aldi/s", "k"],
  publix: ["https://www.publix.com/search", "searchTerm"],
  sprouts: ["https://shop.sprouts.com/store/sprouts/s", "k"],
};

/** The chain's own search page. It says nothing about whether a store has the item. */
export function retailerSearchUrl(chain: Chain, term: string) {
  const [page, parameter] = SEARCH_PAGES[chain];
  return `${page}?${new URLSearchParams({ [parameter]: term })}`;
}
