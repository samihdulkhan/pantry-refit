import type { Version } from "@/lib/import/merge-sources";

/** Shows what each source says. When they disagree, each version can be used with one press. */
export function ConflictChoice({ what, versions, conflict, onUse }: {
  /** What the versions are about, such as "servings". */
  what: string;
  versions: Version[];
  conflict: boolean;
  onUse: (index: number) => void;
}) {
  if (versions.length === 0) return null;
  return (
    <div role="group" aria-label={`What each source says about the ${what}`} className={conflict ? "mt-2 rounded-md border border-amber-700 bg-amber-50 p-3 text-sm" : "text-sm text-stone-600"}>
      {conflict && <p><strong className="text-amber-800">The sources disagree on the {what}.</strong> Choose one or enter your own.</p>}
      <ul>
        {versions.map(({ from, text }, index) => (
          <li key={index} className="wrap-anywhere whitespace-pre-line">
            {from}: {text}{" "}
            {conflict && <button type="button" className="link" aria-label={`Use the ${what} from: ${from}`} onClick={() => onUse(index)}>Use this</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
