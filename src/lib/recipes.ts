import { db } from "@/lib/db";
import { parseAmount, type RecipeInput } from "@/lib/recipe-input";

// Every function takes the signed-in user's ID so no recipe is reachable without its owner.

export function createRecipe(userId: string, input: RecipeInput) {
  return db.recipe.create({
    data: {
      userId,
      title: input.title,
      servings: input.servings,
      steps: input.steps,
      ingredients: {
        create: input.ingredients.map(({ amount, unit, name }, position) => ({
          position,
          originalText: [amount, unit, name].filter(Boolean).join(" "),
          quantity: parseAmount(amount),
          unit: unit || null,
          name,
        })),
      },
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
