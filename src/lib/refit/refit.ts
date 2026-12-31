import { today } from "@/lib/expiry";
import { matchPantry, nameKey, type Match } from "@/lib/matching";
import { findIngredients, plainName, type LookupProblem } from "@/lib/nutrition/ingredients";
import { getRules } from "@/lib/nutrition/rules";
import { addUp, NUTRIENTS, type Totals } from "@/lib/nutrition/totals";
import type { Nutrients } from "@/lib/nutrition/usda";
import { checkRecipe, type Warning } from "@/lib/nutrition/warnings";
import { listPantryItems } from "@/lib/pantry";
import { ingredientText, parseAmount, type RecipeInput } from "@/lib/recipe-input";
import { createRecipe, getRecipe, getRecipePhoto, toRecipeInput } from "@/lib/recipes";
import type { RefitInput, RefitSave } from "@/lib/refit/refit-input";
import { scaleAmount } from "@/lib/refit/scale";
import { TO_TASTE } from "@/lib/units";

// Works out a changed copy of a recipe with fixed rules, never AI. The original is only ever read.
// Every function takes the signed-in user's ID so no recipe is reachable without its owner.

/** A refit that can't be done, with a message for the user. */
export class RefitError extends Error {
  constructor(message: string, readonly status: 400 | 409) {
    super(message);
  }
}

type SavedRecipe = NonNullable<Awaited<ReturnType<typeof getRecipe>>>;
type Ingredient = RecipeInput["ingredients"][number];

type RefitLine = {
  before: Ingredient;
  after: Ingredient;
  swapped: boolean;
  /** False when the servings changed but this amount couldn't. */
  scaled: boolean;
  rounded: boolean;
  /** What the user should know about the new amount. */
  notes: string[];
};

const isToTaste = ({ unit, name }: Ingredient) => unit === TO_TASTE || /\bto taste\s*$/i.test(name);

function refitLine(before: Ingredient, swap: Ingredient | undefined, from: number, to: number): RefitLine {
  const start = swap ?? before;
  const line = { before, after: start, swapped: swap !== undefined, scaled: true, rounded: false, notes: [] };
  if (from === to) return line;
  if (isToTaste(start)) return { ...line, scaled: false, notes: ["Not scaled, because it's to taste."] };
  if (start.amount === "") return { ...line, scaled: false, notes: ["Not scaled, because it has no single amount. Adjust it yourself."] };

  const result = scaleAmount(start.amount, start.unit, from, to);
  if (!result) throw new RefitError(`The amount of ${start.name} would be too small or too large for ${to} servings`, 400);
  const notes: string[] = [];
  if (result.rounded) notes.push("Rounded, because the exact amount isn't a clean number.");
  if (result.sameAs) notes.push(`Same as ${result.sameAs}.`);
  // Such as "flour (120 g)" or "butter, plus 1 tbsp for the pan".
  if (/[\d¼-¾⅐-⅞]/.test(start.name)) notes.push("Only the amount at the start was scaled. Check the number in the name.");
  return { ...line, after: { amount: result.amount, unit: result.unit, name: start.name }, rounded: result.rounded, notes };
}

function refitLines(recipe: SavedRecipe, { servings, swaps }: RefitInput): RefitLine[] {
  const byId = new Map(swaps.map(({ ingredientId, amount, unit, name }) => [ingredientId, { amount, unit, name }]));
  // Editing a recipe gives its ingredients new IDs.
  if (swaps.some(({ ingredientId }) => !recipe.ingredients.some(({ id }) => id === ingredientId))) {
    throw new RefitError("This recipe has changed. Reload the page and try again", 409);
  }
  const lines = toRecipeInput(recipe).ingredients.map((ingredient, index) => refitLine(ingredient, byId.get(recipe.ingredients[index].id), recipe.servings, servings));
  const same = lines.every(({ before, after }) => before.amount === after.amount && before.unit === after.unit && before.name === after.name);
  if (servings === recipe.servings && same) throw new RefitError("Change the servings or swap an ingredient first", 400);
  return lines;
}

/** Steps that share a word with an ingredient that was swapped out. */
function stepsToCheck(steps: string[], lines: RefitLine[]) {
  const names = lines.filter(({ before, after, swapped }) => swapped && nameKey(before.name) !== nameKey(after.name)).map(({ before }) => plainName(before.name).split(",")[0]);
  const words = new Set(names.flatMap((name) => nameKey(name.replace(/[^\p{L}\s'-]/gu, " ")).split(" ")).filter((word) => word.length > 2));
  return steps.flatMap((text, index) => (nameKey(text.replace(/[^\p{L}\s'-]/gu, " ")).split(" ").some((word) => words.has(word)) ? [{ number: index + 1, text }] : []));
}

/** The change in one serving, or the lines that make it impossible to tell. */
function nutritionChange(lines: RefitLine[], before: Totals, after: Totals, sameServings: boolean): { change: Nutrients | null; unverified: string[] } {
  const unverified = lines.flatMap((line, index) => {
    const [was, now] = [before.lines[index], after.lines[index]];
    if (was.status !== "not counted" && now.status !== "not counted") return [];
    // The same uncounted food in the same share adds the same to a serving, whatever that is.
    if (!line.swapped && (sameServings || line.scaled || isToTaste(line.before))) return [];
    return [was.status === "not counted" ? was.text : now.text];
  });
  if (unverified.length > 0 || !before.perServing || !after.perServing) return { change: null, unverified };
  const [was, now] = [before.perServing, after.perServing];
  // The difference between the values as shown, so the table always adds up.
  return { change: Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient, Math.round(now[nutrient]) - Math.round(was[nutrient])])) as Nutrients, unverified };
}

type Side = { perServing: Nutrients | null; counted: number; warnings: Warning[] };

export type RefitPreview = {
  version: string;
  servings: { before: number; after: number };
  lines: {
    before: { text: string; status: Match["status"] };
    after: { text: string; status: Match["status"]; pantry: string[] };
    swapped: boolean;
    rounded: boolean;
    notes: string[];
  }[];
  nutrition: { before: Side; after: Side; change: Nutrients | null; unverified: string[]; problem: LookupProblem };
  steps: { number: number; text: string }[];
};

/** Shows the changes without saving a recipe. Returns null if the user has no such recipe. */
export async function previewRefit(userId: string, recipeId: string, input: RefitInput): Promise<RefitPreview | null> {
  const recipe = await getRecipe(userId, recipeId);
  if (!recipe) return null;
  const lines = refitLines(recipe, input);
  const before = lines.map((line) => line.before);
  const after = lines.map((line) => line.after);

  const [{ rows, problem }, rules, pantry] = await Promise.all([
    findIngredients([...before, ...after].map(({ name }) => name)),
    getRules(userId),
    listPantryItems(userId),
  ]);
  const total = (ingredients: Ingredient[], start: number, servings: number) =>
    addUp(ingredients.map((item) => ({ originalText: ingredientText(item), name: item.name, quantity: parseAmount(item.amount), unit: item.unit })), rows.slice(start, start + ingredients.length), servings, problem);
  const [was, now] = [total(before, 0, recipe.servings), total(after, before.length, input.servings)];
  const [had, has] = [before, after].map((needs) => matchPantry(needs, pantry, today()));
  const side = (totals: Totals): Side => ({ perServing: totals.perServing, counted: totals.counted, warnings: checkRecipe(totals, rules) });

  return {
    version: recipe.updatedAt.toISOString(),
    servings: { before: recipe.servings, after: input.servings },
    lines: lines.map((line, index) => ({
      before: { text: ingredientText(line.before), status: had[index].status },
      after: { text: ingredientText(line.after), status: has[index].status, pantry: has[index].notes },
      swapped: line.swapped,
      rounded: line.rounded,
      notes: line.notes,
    })),
    nutrition: { before: side(was), after: side(now), ...nutritionChange(lines, was, now, recipe.servings === input.servings), problem },
    steps: stepsToCheck(recipe.steps, lines),
  };
}

/** Saves the changes as a new recipe, worked out again from the original. Returns null if the user has no such recipe. */
export async function saveRefit(userId: string, recipeId: string, input: RefitSave) {
  const [recipe, photo] = await Promise.all([getRecipe(userId, recipeId), getRecipePhoto(userId, recipeId)]);
  if (!recipe) return null;
  if (recipe.updatedAt.toISOString() !== input.version) throw new RefitError("This recipe has changed since the preview. Reload the page and preview again", 409);
  const ingredients = refitLines(recipe, input).map((line) => line.after);
  return createRecipe(userId, {
    ...toRecipeInput(recipe),
    title: input.title,
    servings: input.servings,
    ingredients,
    sourceUrl: recipe.sourceUrl ?? undefined,
    photo: photo && Buffer.from(photo.data).toString("base64"),
  }, recipe.id);
}
