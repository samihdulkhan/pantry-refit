import { daysLeft, today } from "@/lib/expiry";
import { amountText, matchPantry, type RecipeNeed } from "@/lib/matching";
import { listPantryItems } from "@/lib/pantry";
import type { PantryInput } from "@/lib/pantry-input";
import { listRecipeIngredients } from "@/lib/recipes";

// Ranks recipes by how well they use up food that expires soon. Fixed rules only.

type Recipe = { id: string; title: string; ingredients: (RecipeNeed & { text: string })[] };

/** Points for an ingredient, from the days left on the pantry item it matches. */
export function expiryPoints(days: number) {
  if (days <= 2) return 3;
  if (days <= 5) return 2;
  return days <= 7 ? 1 : 0;
}

/** Highest score first, then most matched ingredients, then title. Recipes that score 0 are left out. */
export function rankRecipes(recipes: Recipe[], pantry: PantryInput[], currentDate: string) {
  // The matcher skips expired items, but here they score. Without their dates, its own rules match them too.
  const undated = (item: PantryInput) => ({ ...item, expiresOn: null });
  const stock = pantry.map(undated);
  const soon = pantry
    .flatMap((item) => (item.expiresOn ? [{ item, days: daysLeft(item.expiresOn, currentDate) }] : []))
    .filter(({ days }) => expiryPoints(days) > 0)
    .sort((a, b) => a.days - b.days);
  if (soon.length === 0) return [];

  return recipes
    .map(({ id, title, ingredients }) => {
      const matches = matchPantry(ingredients, stock, currentDate);
      const matched = ingredients.filter((_, index) => matches[index].status !== "missing");
      const uses = matched.flatMap((need) => {
        // When several items match, the one that expires first counts.
        const match = soon.find(({ item }) => matchPantry([need], [undated(item)], currentDate)[0].status !== "missing");
        return match ? [{ ingredient: need.text, item: match.item.name, days: match.days, points: expiryPoints(match.days) }] : [];
      });
      return { id, title, score: uses.reduce((sum, { points }) => sum + points, 0), matched: matched.length, uses };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.matched - a.matched || a.title.localeCompare(b.title, "en") || a.id.localeCompare(b.id));
}

/** The user's pantry items that have an expiry date, soonest first, and their recipes that use the ones expiring soon. */
export async function getUseSoon(userId: string, currentDate = today()) {
  const [pantry, recipes] = await Promise.all([listPantryItems(userId), listRecipeIngredients(userId)]);
  const items = pantry.flatMap(({ id, name, quantity, unit, expiresOn }) =>
    expiresOn ? [{ id, name, amount: amountText(quantity, unit), expiresOn, days: daysLeft(expiresOn, currentDate) }] : [],
  );
  return { items, recipes: rankRecipes(recipes, pantry, currentDate) };
}
