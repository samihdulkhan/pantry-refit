import type { Match } from "@/lib/matching";

const LABELS: Record<Match["status"], { text: string; style: string }> = {
  have: { text: "Have", style: "bg-green-100 text-green-900" },
  partial: { text: "Partial", style: "bg-amber-100 text-amber-900" },
  missing: { text: "Missing", style: "bg-red-100 text-red-900" },
  check: { text: "Check units", style: "bg-sky-100 text-sky-900" },
};

/** How an ingredient compares with the pantry. */
export function PantryBadge({ status }: { status: Match["status"] }) {
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-sm font-medium ${LABELS[status].style}`}>{LABELS[status].text}</span>;
}
