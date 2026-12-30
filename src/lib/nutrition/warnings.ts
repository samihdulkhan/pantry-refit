import { STARTER_INGREDIENTS } from "@/data/ingredients";
import { nameKey } from "@/lib/matching";
import type { Allergen } from "@/lib/nutrition/allergens";
import type { NutritionRules } from "@/lib/nutrition/rules-input";
import type { CountedLine, Totals } from "@/lib/nutrition/totals";

// Compares a recipe with the user's rules using fixed rules, never AI. What can't be checked is "can't verify", never "safe".

export type Warning = {
  /** "warning" breaks a rule, "unknown" can't be verified, and "clear" was checked in full. */
  level: "warning" | "unknown" | "clear";
  text: string;
  /** The ingredients it is about. */
  items: string[];
};

// Words that suggest an allergen in a name that isn't on the starter list. They can only add a warning, never clear one.
const HINTS: Record<Allergen, string> = {
  milk: "milk cheese butter cream yogurt yoghurt buttermilk whey casein ghee custard dairy cheddar mozzarella parmesan brie gouda feta ricotta mascarpone queso paneer kefir",
  eggs: "egg yolk mayonnaise mayo aioli meringue",
  fish: "fish salmon tuna cod anchovy tilapia trout halibut sardine mackerel haddock snapper catfish swordfish mahi grouper bass caviar roe",
  shellfish: "shellfish shrimp prawn crab lobster crawfish crayfish clam mussel oyster scallop squid calamari octopus",
  "tree nuts": "nut almond walnut pecan cashew pistachio hazelnut macadamia praline marzipan nutella",
  peanuts: "peanut nut",
  wheat: "wheat flour bread breadcrumb pasta noodle spaghetti macaroni lasagna ramen udon cracker tortilla bun roll bagel biscuit crouton couscous semolina farro spelt seitan panko dough pastry cake cookie",
  soy: "soy soya soybean tofu miso edamame tamari tempeh",
  sesame: "sesame tahini hummus halva",
};
const HINT_WORDS = Object.fromEntries(Object.entries(HINTS).map(([allergen, words]) => [allergen, new Set(words.split(" ").map(nameKey))])) as Record<Allergen, Set<string>>;

/** Excluding one of these also checks the allergen tags, so "dairy" finds butter. */
const ALLERGENS_BY_WORD: Record<string, Allergen[]> = {
  milk: ["milk"], dairy: ["milk"], lactose: ["milk"], egg: ["eggs"], fish: ["fish"], shellfish: ["shellfish"], seafood: ["fish", "shellfish"],
  nut: ["tree nuts", "peanuts"], "tree nut": ["tree nuts"], peanut: ["peanuts"], wheat: ["wheat"], soy: ["soy"], soya: ["soy"], sesame: ["sesame"],
};
const CATEGORIES_BY_WORD: Record<string, string[]> = {
  meat: ["beef", "pork", "lamb", "chicken", "turkey", "sausage"],
  "red meat": ["beef", "pork", "lamb", "sausage"],
  poultry: ["chicken", "turkey"],
};

const has = (text: string, term: string) => {
  const words = text.split(" ");
  return term.split(" ").every((word) => words.includes(word));
};

const LISTED = STARTER_INGREDIENTS.map(({ name, aliases, category }) => ({ names: [name, ...(aliases?.split(",") ?? [])].map(nameKey), category }));

/** False for words such as "nightshade", where finding nothing would prove nothing. */
function isKnown(term: string) {
  return Boolean(ALLERGENS_BY_WORD[term] || CATEGORIES_BY_WORD[term]) || LISTED.some(({ names, category }) => category === term || names.some((name) => has(name, term)));
}

function isExcluded({ name, ingredient }: CountedLine, term: string) {
  const names = [nameKey(name), ...(ingredient ? [nameKey(ingredient.name), ...ingredient.aliases] : [])];
  if (names.some((text) => has(text, term))) return true;
  if (!ingredient) return false;
  if ((ALLERGENS_BY_WORD[term] ?? []).some((allergen) => ingredient.allergens.includes(allergen))) return true;
  return (CATEGORIES_BY_WORD[term] ?? [term]).includes(ingredient.category ?? "");
}

const number = (value: number) => Math.round(value).toLocaleString("en-US");
const ingredientCount = (count: number) => `${count} ${count === 1 ? "ingredient" : "ingredients"}`;

function listWords(words: string[]) {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

function limitWarnings({ perServing, notCounted }: Totals, rules: NutritionRules): Warning[] {
  const limits = [
    rules.calories && { nutrient: "calories" as const, max: rules.calories.amount, unit: "calories", per: rules.calories.per },
    ...(["protein", "carbs", "fat"] as const).map((nutrient) => {
      const max = rules[nutrient];
      return max === null ? null : { nutrient, max, unit: `g of ${nutrient}`, per: "serving" as const };
    }),
  ].filter((limit) => limit !== null);

  return limits.map(({ nutrient, max, unit, per }): Warning => {
    const limit = `your limit of ${number(max)} ${unit} per ${per}`;
    if (!perServing) return { level: "unknown", text: `Can't verify ${limit}, because no ingredients could be counted.`, items: [] };
    // Compared as shown, so the page never says 500 is over 500.
    const amount = Math.round(perServing[nutrient]);
    const share = per === "day" ? `, ${Math.round((amount / max) * 100)}% of the day` : "";
    if (amount > max) return { level: "warning", text: `Over ${limit}. One serving has about ${number(amount)}${share}.`, items: [] };
    if (notCounted > 0) return { level: "unknown", text: `Can't verify ${limit}. One serving has at least about ${number(amount)}${share}, and ${ingredientCount(notCounted)} ${notCounted === 1 ? "isn't" : "aren't"} counted.`, items: [] };
    return { level: "clear", text: `Within ${limit}. One serving has about ${number(amount)}${share}.`, items: [] };
  });
}

function foodWarnings({ lines }: Totals, rules: NutritionRules): Warning[] {
  const warnings: Warning[] = [];
  const clear: string[] = [];
  const texts = (found: CountedLine[]) => found.map((line) => line.text);

  for (const allergen of rules.allergens) {
    const contains = lines.filter(({ ingredient }) => ingredient?.allergens.includes(allergen));
    const hinted = lines.filter((line) => !starterLine(line) && nameKey(line.name).split(" ").some((word) => HINT_WORDS[allergen].has(word)));
    if (contains.length > 0) warnings.push({ level: "warning", text: `Contains ${allergen}`, items: texts(contains) });
    if (hinted.length > 0) warnings.push({ level: "warning", text: `May contain ${allergen}, going by the name`, items: texts(hinted) });
    if (contains.length + hinted.length === 0) clear.push(allergen);
  }

  const unknownTerms: string[] = [];
  for (const excluded of rules.excluded) {
    const term = nameKey(excluded);
    const found = lines.filter((line) => isExcluded(line, term));
    if (found.length > 0) warnings.push({ level: "warning", text: `Contains "${excluded}", which you exclude`, items: texts(found) });
    else if (isKnown(term)) clear.push(`"${excluded}"`);
    else unknownTerms.push(`"${excluded}"`);
  }

  const wanted = [...rules.allergens, ...rules.excluded.map((excluded) => `"${excluded}"`)];
  const unverified = lines.filter(({ ingredient }) => !ingredient?.allergensVerified
    // Nothing is left to check when it already contains everything the user asked about.
    && (wanted.length === 0 || rules.excluded.length > 0 || rules.allergens.some((allergen) => !ingredient?.allergens.includes(allergen))));
  if (unverified.length > 0) {
    warnings.push({
      level: "unknown",
      text: `Can't verify ${ingredientCount(unverified.length)} for ${wanted.length > 0 ? listWords(wanted) : "allergens"}`,
      items: unverified.map((line) => `${line.text} (${starterLine(line) ? "depends on the brand, so check the label" : "not on our list"})`),
    });
  }
  if (unknownTerms.length > 0) {
    warnings.push({ level: "unknown", text: `Can't verify ${listWords(unknownTerms)}. We don't know that word, so only the names were compared.`, items: [] });
  }
  // Only once every ingredient was verified.
  if (clear.length > 0 && unverified.length === 0 && lines.length > 0) {
    warnings.push({ level: "clear", text: `No ${listWords(clear)} found. ${lines.length === 1 ? "The only ingredient was" : `All ${lines.length} ingredients were`} checked.`, items: [] });
  }
  return warnings;
}

/** Only starter ingredients have a category. */
function starterLine({ ingredient }: CountedLine) {
  return ingredient !== null && ingredient.category !== null;
}

/** Rules that are broken come first, then what can't be verified. */
export function checkRecipe(totals: Totals, rules: NutritionRules): Warning[] {
  const order = { warning: 0, unknown: 1, clear: 2 };
  return [...foodWarnings(totals, rules), ...limitWarnings(totals, rules)].sort((a, b) => order[a.level] - order[b.level]);
}
