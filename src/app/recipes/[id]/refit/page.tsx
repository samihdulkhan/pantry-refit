import Link from "next/link";
import { notFound } from "next/navigation";
import { RefitForm } from "@/components/refit-form";
import { expiryStatus, formatDate, today } from "@/lib/expiry";
import { amountText, matchPantry } from "@/lib/matching";
import { findIngredients } from "@/lib/nutrition/ingredients";
import { getRules } from "@/lib/nutrition/rules";
import { addUp } from "@/lib/nutrition/totals";
import { checkRecipe } from "@/lib/nutrition/warnings";
import { listPantryItems } from "@/lib/pantry";
import { getRecipe, toRecipeInput } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

export default async function RefitPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const recipe = await getRecipe(user.id, (await params).id);
  if (!recipe) notFound();
  const [{ rows, problem }, rules, pantry] = await Promise.all([findIngredients(recipe.ingredients.map(({ name }) => name)), getRules(user.id), listPantryItems(user.id)]);
  const ingredients = toRecipeInput(recipe).ingredients;
  const matches = matchPantry(ingredients, pantry, today());
  const lines = recipe.ingredients.map(({ originalText, name, quantity, unit }) => ({ originalText, name, quantity: quantity?.toNumber() ?? null, unit: unit ?? "" }));
  const broken = checkRecipe(addUp(lines, rows, recipe.servings, problem), rules).filter(({ level }) => level === "warning");
  return (
    <div className="space-y-6 wrap-anywhere">
      <Link href={`/recipes/${recipe.id}`} className="link">Back to recipe</Link>
      <div>
        <h1 className="text-3xl font-semibold">Refit {recipe.title}</h1>
        <p className="text-stone-600">Make a changed copy. This recipe stays as it is.</p>
      </div>
      <RefitForm
        recipeId={recipe.id}
        title={recipe.title}
        servings={recipe.servings}
        limits={broken.filter(({ items }) => items.length === 0).map(({ text }) => text)}
        ingredients={recipe.ingredients.map(({ id, originalText }, index) => ({
          id,
          text: originalText,
          amount: ingredients[index].amount,
          unit: ingredients[index].unit,
          status: matches[index].status,
          broken: broken.filter(({ items }) => items.includes(originalText)).map(({ text }) => text),
        }))}
        // Soonest expiry first, and nothing that has expired.
        pantry={pantry.filter(({ expiresOn }) => expiryStatus(expiresOn, today()) !== "expired").map(({ id, name, quantity, unit, expiresOn }) => ({
          id,
          name,
          label: `${name}, ${amountText(quantity, unit)}${expiresOn ? `, expires ${formatDate(expiresOn)}` : ""}`,
        }))}
      />
    </div>
  );
}
