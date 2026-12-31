import Link from "next/link";
import { LookupNote, WarningList } from "@/components/warning-list";
import { findIngredients } from "@/lib/nutrition/ingredients";
import { getRules } from "@/lib/nutrition/rules";
import { addUp, NUTRIENTS, type Totals } from "@/lib/nutrition/totals";
import { checkRecipe } from "@/lib/nutrition/warnings";
import type { getRecipe } from "@/lib/recipes";

/** Totals and warnings for one of the user's own recipes. Uses fixed rules only, never AI. */
export async function NutritionSection({ userId, recipe }: { userId: string; recipe: NonNullable<Awaited<ReturnType<typeof getRecipe>>> }) {
  const [{ rows, problem }, rules] = await Promise.all([findIngredients(recipe.ingredients.map(({ name }) => name)), getRules(userId)]);
  const lines = recipe.ingredients.map(({ originalText, name, quantity, unit }) => ({ originalText, name, quantity: quantity?.toNumber() ?? null, unit: unit ?? "" }));
  const totals = addUp(lines, rows, recipe.servings, problem);
  const hasRules = Boolean(rules.calories) || [rules.protein, rules.carbs, rules.fat].some((limit) => limit !== null) || rules.allergens.length + rules.excluded.length > 0;
  return (
    <div className="space-y-4">
      <WarningList warnings={checkRecipe(totals, rules)} />
      <p className="text-sm text-stone-600">
        Only the ingredient list is checked, not the steps. If you have an allergy, always read the labels.{" "}
        <Link href="/settings" className="link">{hasRules ? "Change your rules" : "Set your nutrition rules"}</Link>
      </p>
      <LookupNote problem={problem} />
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
