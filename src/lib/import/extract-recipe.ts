import { ImportError } from "@/lib/import/import-error";
import { parseIngredient, type ParsedIngredient } from "@/lib/import/parse-ingredient";
import { plainLines, plainText } from "@/lib/import/plain-text";

type Json = Record<string, unknown>;

export type RecipeDraft = {
  title: string;
  /** Null when the site doesn't clearly say. */
  servings: number | null;
  /** What the site says it makes, such as "24 cookies". */
  servingsText: string;
  ingredients: ParsedIngredient[];
  steps: string[];
};

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const toList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);

function toText(value: unknown): string {
  if (typeof value === "string") return plainText(value);
  return typeof value === "number" ? String(value) : "";
}

function isType(node: Json, type: string) {
  return toList(node["@type"]).some((name) => typeof name === "string" && name.split(/[/:#]/).at(-1) === type);
}

/** Reads each <script type="application/ld+json"> block, skipping broken ones. */
function readJsonLd(html: string): unknown[] {
  const blocks: unknown[] = [];
  const opening = /<script\b/gi;
  const closing = /<\/script/gi;
  while (opening.exec(html)) {
    const tagEnd = html.indexOf(">", opening.lastIndex);
    if (tagEnd === -1) break;
    closing.lastIndex = tagEnd;
    const end = closing.exec(html);
    if (!end) break;
    if (/application\/ld\+json/i.test(html.slice(opening.lastIndex, tagEnd))) {
      try {
        // Some sites leave raw line breaks inside text, which JSON doesn't allow.
        blocks.push(JSON.parse(html.slice(tagEnd + 1, end.index).replace(/[\r\n\t]/g, " ")));
      } catch {
        // Another block may still hold the recipe.
      }
    }
    opening.lastIndex = closing.lastIndex;
  }
  return blocks;
}

/** Finds recipes at any depth. Uses a queue, so deeply nested data cannot overflow the stack. */
function findRecipes(blocks: unknown[]): Json[] {
  const recipes: Json[] = [];
  const queue = [...blocks];
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index];
    if (isObject(node) && isType(node, "Recipe")) recipes.push(node);
    if (typeof node !== "object" || node === null) continue;
    for (const child of Object.values(node)) if (typeof child === "object" && child !== null) queue.push(child);
  }
  return recipes;
}

function readSteps(value: unknown, depth = 0): string[] {
  if (depth > 5) return [];
  return toList(value).flatMap((item) => {
    if (typeof item === "string") return plainLines(item);
    if (!isObject(item)) return [];
    const nested = readSteps(item.itemListElement, depth + 1);
    if (isType(item, "HowToSection")) {
      const name = toText(item.name).replace(/:$/, "");
      return name && nested.length > 0 ? [`${name}: ${nested[0]}`, ...nested.slice(1)] : nested;
    }
    const text = toText(item.text);
    if (text) return [text];
    return nested.length > 0 ? nested : [toText(item.name)].filter(Boolean);
  });
}

/** Only trusts a number that clearly means servings: "4", "4 servings" or "Serves 4", but not "24 cookies" or "4-6". */
export function readServings(recipeYield: unknown): number | null {
  const entries = toList(recipeYield).map(toText).filter(Boolean);
  const clear = new Set<number>();
  const plain = new Set<number>();
  for (const entry of entries) {
    const match = /^(serves |servings:? )?(\d{1,3})(?![\d.,/]| ?[-–—]| to\b)(?: (servings?|people|persons?|portions?)\b)?(.*)$/i.exec(entry);
    if (!match) continue;
    if (match[1] || match[3]) clear.add(Number(match[2]));
    else if (match[4] === "") plain.add(Number(match[2]));
  }
  let [servings] = clear;
  if (clear.size === 0 && plain.size === 1) {
    const [number] = plain;
    // ["24", "24 cookies"] counts cookies, not servings.
    const counted = entries.some((entry) => entry !== String(number) && new RegExp(`^${number}\\b`).test(entry));
    if (!counted) servings = number;
  }
  return clear.size <= 1 && servings >= 1 && servings <= 100 ? servings : null;
}

/** Whether the recipe is marked as being for paying members only. */
const isPaywalled = (recipe: Json) => /false$/i.test(String(recipe.isAccessibleForFree ?? ""));

/** Reads the first recipe in a page's schema.org data. Throws if there is none. */
export function extractRecipe(html: string): RecipeDraft {
  for (const recipe of findRecipes(readJsonLd(html))) {
    const lines = toList(recipe.recipeIngredient ?? recipe.ingredients);
    const ingredients = lines.flatMap((line) => {
      if (typeof line !== "string") return [];
      // A list has one ingredient per entry. A single text has one per line.
      return lines.length > 1 ? [plainText(line)].filter(Boolean) : plainLines(line);
    });
    const steps = readSteps(recipe.recipeInstructions);
    if (ingredients.length === 0 && steps.length === 0) continue;
    if (isPaywalled(recipe)) throw new ImportError("That recipe is for the site's members only, so it can't be imported.");
    if (ingredients.length > 100 || steps.length > 100) throw new ImportError("That recipe is too long to import.");
    return {
      title: toText(toList(recipe.name)[0]),
      servings: readServings(recipe.recipeYield),
      servingsText: [...new Set(toList(recipe.recipeYield).map(toText).filter(Boolean))].join(", "),
      ingredients: ingredients.map(parseIngredient),
      steps,
    };
  }
  throw new ImportError("No recipe was found on that page. You can still add it by hand.");
}
