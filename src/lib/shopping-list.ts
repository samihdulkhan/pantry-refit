import { db } from "@/lib/db";
import { today } from "@/lib/expiry";
import { matchPantry, nameKey, productName } from "@/lib/matching";
import { listPantryItems } from "@/lib/pantry";
import { getRecipe, toRecipeInput } from "@/lib/recipes";

// Every function takes the signed-in user's ID so no item is reachable without its owner.

type SavedRecipe = NonNullable<Awaited<ReturnType<typeof getRecipe>>>;

/** One result per ingredient, in recipe order. */
export async function matchRecipe(userId: string, recipe: SavedRecipe) {
  return matchPantry(toRecipeInput(recipe).ingredients, await listPantryItems(userId), today());
}

/**
 * Puts everything the pantry is short of on the list, replacing what this recipe added before.
 * Unchanged items stay ticked. Returns how many are listed, or null if the user has no such recipe.
 */
export async function addRecipeToList(userId: string, recipeId: string) {
  const recipe = await getRecipe(userId, recipeId);
  if (!recipe) return null;
  const toBuy = (await matchRecipe(userId, recipe)).flatMap((match) => match.toBuy ?? []);

  return db.$transaction(async (tx) => {
    // Lock the recipe, so pressing the button twice can't add everything twice.
    const locked = await tx.$queryRaw<unknown[]>`SELECT "id" FROM "Recipe" WHERE "id" = ${recipeId} AND "userId" = ${userId} FOR UPDATE`;
    if (locked.length === 0) return null;

    const same = (item: { name: string; amount: string | null; unit: string | null }) => JSON.stringify([item.name, item.amount, item.unit]);
    const ticked = (await tx.shoppingItem.findMany({ where: { userId, recipeId, checked: true } })).map(same);
    await tx.shoppingItem.deleteMany({ where: { userId, recipeId } });
    await tx.shoppingItem.createMany({
      data: toBuy.map(({ name, amount, unit, note }, position) => {
        const item = { name, amount: amount || null, unit: unit || null };
        // Each old tick is used once, in case a recipe lists the same thing twice.
        const tick = ticked.indexOf(same(item));
        if (tick >= 0) ticked.splice(tick, 1);
        return { ...item, note, position, userId, recipeId, checked: tick >= 0 };
      }),
    });
    return toBuy.length;
  });
}

export function listShoppingItems(userId: string) {
  return db.shoppingItem.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { position: "asc" }, { id: "asc" }],
    include: { recipe: { select: { title: true } } },
  });
}

/** What to look for in a store: each unticked item once, without preparation words. */
export async function listSearchTerms(userId: string) {
  const items = await db.shoppingItem.findMany({ where: { userId, checked: false }, orderBy: [{ createdAt: "asc" }, { position: "asc" }, { id: "asc" }], select: { name: true } });
  return [...new Map(items.map(({ name }) => [nameKey(name), productName(name)])).values()].filter(Boolean);
}

export function countItemsFromRecipe(userId: string, recipeId: string) {
  return db.shoppingItem.count({ where: { userId, recipeId } });
}

/** Returns false if the user has no such item. */
export async function setItemChecked(userId: string, id: string, checked: boolean) {
  const { count } = await db.shoppingItem.updateMany({ where: { id, userId }, data: { checked } });
  return count > 0;
}

/** Returns false if the user has no such item. */
export async function removeShoppingItem(userId: string, id: string) {
  const { count } = await db.shoppingItem.deleteMany({ where: { id, userId } });
  return count > 0;
}

export async function clearCheckedItems(userId: string) {
  await db.shoppingItem.deleteMany({ where: { userId, checked: true } });
}
