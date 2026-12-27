import { db } from "@/lib/db";
import { ingredientText, parseAmount, typedAmount, type RecipeInput } from "@/lib/recipe-input";

// Every function takes the signed-in user's ID so no recipe is reachable without its owner.

function ingredientRows(ingredients: RecipeInput["ingredients"]) {
  return ingredients.map((ingredient, position) => ({
    position,
    originalText: ingredientText(ingredient),
    quantity: parseAmount(ingredient.amount),
    unit: ingredient.unit || null,
    name: ingredient.name,
  }));
}

export function createRecipe(userId: string, input: RecipeInput) {
  return db.recipe.create({
    data: {
      userId,
      title: input.title,
      servings: input.servings,
      steps: input.steps,
      ingredients: { create: ingredientRows(input.ingredients) },
    },
  });
}

export function listRecipes(userId: string) {
  return db.recipe.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, servings: true, _count: { select: { ingredients: true } } },
  });
}

export function getRecipe(userId: string, id: string) {
  return db.recipe.findFirst({
    where: { id, userId },
    include: { ingredients: { orderBy: { position: "asc" } } },
  });
}

/** The recipe in the shape the form uses, for editing. */
export async function getRecipeInput(userId: string, id: string): Promise<RecipeInput | null> {
  const recipe = await getRecipe(userId, id);
  if (!recipe) return null;
  return {
    title: recipe.title,
    servings: recipe.servings,
    steps: recipe.steps,
    ingredients: recipe.ingredients.map(({ originalText, quantity, unit, name }) => ({
      amount: typedAmount(originalText, quantity?.toNumber() ?? null),
      unit: unit ?? "",
      name,
    })),
  };
}

/** Returns false if the user has no such recipe. */
export function updateRecipe(userId: string, id: string, input: RecipeInput) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.recipe.updateMany({
      where: { id, userId },
      data: { title: input.title, servings: input.servings, steps: input.steps },
    });
    if (count === 0) return false;
    await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
    await tx.recipeIngredient.createMany({
      data: ingredientRows(input.ingredients).map((row) => ({ ...row, recipeId: id })),
    });
    return true;
  });
}

/** Returns false if the user has no such recipe. The database removes its ingredients too. */
export async function deleteRecipe(userId: string, id: string) {
  const { count } = await db.recipe.deleteMany({ where: { id, userId } });
  return count > 0;
}
