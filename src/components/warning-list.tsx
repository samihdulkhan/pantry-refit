import type { LookupProblem } from "@/lib/nutrition/ingredients";
import type { Warning } from "@/lib/nutrition/warnings";

const STYLES: Record<Warning["level"], { label: string; style: string }> = {
  warning: { label: "Warning: ", style: "bg-red-100 text-red-900" },
  // These already start with "Can't verify".
  unknown: { label: "", style: "bg-amber-100 text-amber-900" },
  // Not green, because nothing here means a recipe is safe.
  clear: { label: "Checked: ", style: "bg-stone-200 text-stone-900" },
};

export function WarningList({ warnings }: { warnings: Warning[] }) {
  return (
    <ul className="space-y-2">
      {warnings.map(({ level, text, items }) => (
        <li key={text} className={`rounded-md px-3 py-2 ${STYLES[level].style}`}>
          <p><strong>{STYLES[level].label}</strong>{text}</p>
          {items.length > 0 && <ul className="list-disc pl-5 text-sm">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        </li>
      ))}
    </ul>
  );
}

const PROBLEMS: Record<Exclude<LookupProblem, null>, (retry: string) => string> = {
  "no-key": () => "Nutrition lookups aren't set up yet, so some values are missing. The README explains how to add a free USDA key.",
  down: (retry) => `USDA's food database didn't answer, so some values are missing. ${retry} to try again.`,
  more: (retry) => `There are more ingredients to look up. ${retry} to continue.`,
};

/** Says why some nutrition values are missing. `retry` is what the user can do about it. */
export function LookupNote({ problem, retry = "Reload the page" }: { problem: LookupProblem; retry?: string }) {
  return problem && <p role="status" className="text-sm">{PROBLEMS[problem](retry)}</p>;
}
