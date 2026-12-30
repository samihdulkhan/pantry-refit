import Link from "next/link";
import { findIngredients, type LookupProblem } from "@/lib/nutrition/ingredients";
import { getRules } from "@/lib/nutrition/rules";
import { addUp, NUTRIENTS, type Totals } from "@/lib/nutrition/totals";
import { checkRecipe, type Warning } from "@/lib/nutrition/warnings";
import type { getRecipe } from "@/lib/recipes";

const STYLES: Record<Warning["level"], { label: string; style: string }> = {
  warning: { label: "Warning: ", style: "bg-red-100 text-red-900" },
  // These already start with "Can't verify".
  unknown: { label: "", style: "bg-amber-100 text-amber-900" },
  // Not green, because nothing here means a recipe is safe.
  clear: { label: "Checked: ", style: "bg-stone-200 text-stone-900" },
};

const PROBLEMS: Record<Exclude<LookupProblem, null>, string> = {
  "no-key": "Nutrition lookups aren't set up yet, so some values are missing. The README explains how to add a free USDA key.",
  down: "USDA's food database didn't answer, so some values are missing. Reload the page to try again.",
  more: "There are more ingredients to look up. Reload the page to continue.",
};

/** Totals and warnings for one of the user's own recipes. Uses fixed rules only, never AI. */
export async function NutritionSection({ userId, recipe }: { userId: string; recipe: NonNullable<Awaited<ReturnType<typeof getRecipe>>> }) {
  const [{ rows, problem }, rules] = await Promise.all([findIngredients(recipe.ingredients.map(({ name }) => name)), getRules(userId)]);
  const lines = recipe.ingredients.map(({ originalText, name, quantity, unit }) => ({ originalText, name, quantity: quantity?.toNumber() ?? null, unit: unit ?? "" }));
  const totals = addUp(lines, rows, recipe.servings, problem);
  const hasRules = Boolean(rules.calories) || [rules.protein, rules.carbs, rules.fat].some((limit) => limit !== null) || rules.allergens.length + rules.excluded.length > 0;
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {checkRecipe(totals, rules).map(({ level, text, items }) => (
          <li key={text} className={`rounded-md px-3 py-2 ${STYLES[level].style}`}>
            <p><strong>{STYLES[level].label}</strong>{text}</p>
            {items.length > 0 && <ul className="list-disc pl-5 text-sm">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
          </li>
        ))}
      </ul>
      <p className="text-sm text-stone-600">
        Only the ingredient list is checked, not the steps. If you have an allergy, always read the labels.{" "}
        <Link href="/settings" className="link">{hasRules ? "Change your rules" : "Set your nutrition rules"}</Link>
      </p>
      {problem && <p role="status" className="text-sm">{PROBLEMS[problem]}</p>}
      <TotalsTable totals={totals} />
    </div>
  );
}

function TotalsTable({ totals }: { totals: Totals }) {
  const { lines, counted, estimated, recipe, perServing } = totals;
  const show = (value: number, nutrient: string) => `${Math.round(value).toLocaleString("en-US")}${nutrient === "calories" ? "" : " g"}`;
  return (
    <>
      {recipe && perServing ? (
        <div>
          <p className="font-medium">
            Estimated nutrition, based on {counted} of {lines.length} {lines.length === 1 ? "ingredient" : "ingredients"}.
          </p>
          {estimated > 0 && <p className="text-sm text-stone-600">{estimated} of those {estimated === 1 ? "uses" : "use"} a typical weight, such as 160 g for a cup of chopped onion.</p>}
          <table className="mt-2 w-full max-w-md text-left">
            <thead>
              <tr className="border-b border-stone-300"><th scope="col" className="py-1 font-medium">About</th><th scope="col" className="py-1 text-right font-medium">Per serving</th><th scope="col" className="py-1 text-right font-medium">Whole recipe</th></tr>
            </thead>
            <tbody>
              {NUTRIENTS.map((nutrient) => (
                <tr key={nutrient} className="border-b border-stone-200">
                  <th scope="row" className="py-1 font-normal first-letter:uppercase">{nutrient}</th>
                  <td className="py-1 text-right">{show(perServing[nutrient], nutrient)}</td>
                  <td className="py-1 text-right">{show(recipe[nutrient], nutrient)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="font-medium">No nutrition estimate, because 0 of {lines.length} {lines.length === 1 ? "ingredient" : "ingredients"} could be counted.</p>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-green-800">How each ingredient was counted</summary>
        <ul className="space-y-1 pt-2 text-sm">
          {lines.map(({ text, status, detail }, index) => (
            <li key={index}>{text}: <span className="text-stone-600">{status === "not counted" ? `not counted, ${detail}` : detail}</span></li>
          ))}
        </ul>
        <p className="pt-2 text-sm text-stone-600">
          Values from <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer" className="link">USDA FoodData Central</a>, for plain or raw foods. Your brand may differ.
        </p>
      </details>
    </>
  );
}
