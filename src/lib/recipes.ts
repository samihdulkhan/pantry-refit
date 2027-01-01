import type { RecipeIngredient } from "@/generated/prisma/client";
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

const photoVersion = { select: { updatedAt: true } };

/** The picture's address, which changes with the picture so an old copy is never shown. */
export function photoUrl(recipe: { id: string; photo: { updatedAt: Date } | null }) {
  return recipe.photo && `/api/recipes/${recipe.id}/photo?v=${recipe.photo.updatedAt.getTime()}`;
}

/** `parentRecipeId` is the recipe a refit was made from, which must be the user's own. */
export function createRecipe(userId: string, input: RecipeInput, parentRecipeId: string | null = null) {
  return db.recipe.create({
    data: {
      userId,
      title: input.title,
      description: input.description || null,
      sourceUrl: input.sourceUrl,
      servings: input.servings,
      time: input.time || null,
      steps: input.steps,
      parentRecipeId,
      ingredients: { create: ingredientRows(input.ingredients) },
      photo: input.photo ? { create: { data: Buffer.from(input.photo, "base64") } } : undefined,
    },
  });
}

export function listRecipes(userId: string) {
  return db.recipe.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, servings: true, photo: photoVersion, _count: { select: { ingredients: true } } },
  });
}

export function getRecipe(userId: string, id: string) {
  return db.recipe.findFirst({
    where: { id, userId },
    include: { photo: photoVersion, parent: { select: { id: true, title: true } }, ingredients: { orderBy: { position: "asc" } } },
  });
}

export function getRecipePhoto(userId: string, id: string) {
  return db.recipePhoto.findFirst({ where: { recipeId: id, recipe: { userId } } });
}

function toIngredientInput({ originalText, quantity, unit, name }: Pick<RecipeIngredient, "originalText" | "quantity" | "unit" | "name">) {
  return { amount: typedAmount(originalText, quantity?.toNumber() ?? null), unit: unit ?? "", name };
}

/** Every recipe with its ingredients, for comparing them all with the pantry. */
export async function listRecipeIngredients(userId: string) {
  const recipes = await db.recipe.findMany({
    where: { userId },
    select: { id: true, title: true, ingredients: { orderBy: { position: "asc" }, select: { originalText: true, quantity: true, unit: true, name: true } } },
  });
  return recipes.map(({ id, title, ingredients }) => ({
    id,
    title,
    ingredients: ingredients.map((row) => ({ ...toIngredientInput(row), text: row.originalText })),
  }));
}

/** The recipe in the shape the form uses, for editing. */
export function toRecipeInput(recipe: NonNullable<Awaited<ReturnType<typeof getRecipe>>>): RecipeInput {
  return {
    title: recipe.title,
    description: recipe.description ?? undefined,
    servings: recipe.servings,
    time: recipe.time ?? undefined,
    steps: recipe.steps,
    ingredients: recipe.ingredients.map(toIngredientInput),
  };
}

/** Returns false if the user has no such recipe. */
export function updateRecipe(userId: string, id: string, input: RecipeInput) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.recipe.updateMany({
      where: { id, userId },
      data: {
        title: input.title,
        // Left out means unchanged; empty means removed.
        description: input.description === undefined ? undefined : input.description || null,
        servings: input.servings,
        time: input.time === undefined ? undefined : input.time || null,
        steps: input.steps,
      },
    });
    if (count === 0) return false;
    await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
    await tx.recipeIngredient.createMany({
      data: ingredientRows(input.ingredients).map((row) => ({ ...row, recipeId: id })),
    });
    if (input.photo === null) await tx.recipePhoto.deleteMany({ where: { recipeId: id } });
    if (input.photo) {
      const data = Buffer.from(input.photo, "base64");
      await tx.recipePhoto.upsert({ where: { recipeId: id }, create: { recipeId: id, data }, update: { data } });
    }
    return true;
  });
}

/** Returns false if the user has no such recipe. The database removes its ingredients and picture too. */
export async function deleteRecipe(userId: string, id: string) {
  const { count } = await db.recipe.deleteMany({ where: { id, userId } });
  return count > 0;
}
