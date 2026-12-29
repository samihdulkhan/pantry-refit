import { readServings } from "@/lib/import/extract-recipe";
import { ImportError } from "@/lib/import/import-error";
import { keepWhole, parseIngredient, type ParsedIngredient } from "@/lib/import/parse-ingredient";
import { nameKey, similar } from "@/lib/matching";
import { parseAmount } from "@/lib/recipe-input";
import { knownUnit, TO_TASTE, unitFactor } from "@/lib/units";

// Compares what each source says using fixed rules. When they disagree, nothing is picked: the user decides.

/** One source's own copy of the recipe, such as the description or the speech. `at` is a time in the video. */
export type SourceCopy = {
  from: string;
  title: string;
  servings: string;
  time: string;
  ingredients: { line: string; clear: boolean; at: string }[];
  steps: { text: string; at: string }[];
};

/** What one source says, such as { from: "Spoken at 1:12", text: "2 cups flour" }. */
export type Version = { from: string; text: string };
export type IngredientVersion = Version & { amount: string; unit: string };

export type MergedIngredient = ParsedIngredient & {
  versions: IngredientVersion[];
  /** The amount is left empty when the sources disagree on it. */
  conflict: boolean;
  /** Something to check, such as another line that may be the same ingredient. */
  hint: string;
};

export type VideoDraft = {
  url: string;
  title: string;
  servings: number | null;
  servingsText: string;
  time: string;
  ingredients: MergedIngredient[];
  steps: string[];
  review: {
    /** The sources that held part of the recipe. */
    sources: string[];
    /** What could not be read, in plain words. */
    notes: string[];
    titleFrom: string;
    servings: { versions: (Version & { servings: number | null })[]; conflict: boolean };
    time: { versions: Version[]; conflict: boolean };
    steps: { versions: { from: string; steps: { text: string; at: string }[] }[]; conflict: boolean };
  };
};

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const PARTS: Record<string, string> = { half: "1/2", "a half": "1/2", "a quarter": "1/4", "one quarter": "1/4", "three quarters": "3/4", "a third": "1/3", "one third": "1/3", "two thirds": "2/3" };

/** Speech says "two cups of flour" or "half a cup". Changes only a leading amount, and only when it has one meaning. */
export function digitsFirst(line: string) {
  const words = NUMBER_WORDS.join("|");
  const whole = (word: string) => String(NUMBER_WORDS.indexOf(word.toLowerCase()) + 1);
  const part = /^(three quarters|two thirds|(?:a|one) (?:quarter|third)|a half|half)(?: of)?(?: an?)? (?=\S)/i.exec(line);
  if (part) return `${PARTS[part[1].toLowerCase()]} ${line.slice(part[0].length)}`;
  const andHalf = new RegExp(`^(${words}|\\d+) and a (half|quarter) (?=\\S)`, "i").exec(line);
  if (andHalf) {
    const number = /^\d/.test(andHalf[1]) ? andHalf[1] : whole(andHalf[1]);
    return `${number} ${PARTS[`a ${andHalf[2].toLowerCase()}`]} ${line.slice(andHalf[0].length)}`;
  }
  const number = new RegExp(`^(${words}) (?=\\S)`, "i").exec(line);
  if (number) return `${whole(number[1])} ${line.slice(number[0].length)}`;
  // "a cup of milk" is one cup, but "a little milk" is not an amount.
  const single = /^an? ([a-z]+)(?= )/i.exec(line);
  return single && knownUnit(single[1]) ? `1 ${line.slice(line.indexOf(" ") + 1)}` : line;
}

function readLine(line: string, clear: boolean): ParsedIngredient {
  if (!clear) return keepWhole(line);
  const parsed = parseIngredient(digitsFirst(line));
  // Always keep the source's own words, not the version with digits.
  return parsed.unclear ? keepWhole(line) : { ...parsed, original: line };
}

const hasAmount = (item: ParsedIngredient) => item.amount !== "" || item.unit === TO_TASTE;

/** True for equal amounts, even in different units: 1 tbsp is 3 tsp. Units that can't be compared count as different. */
function sameAmount(a: ParsedIngredient, b: ParsedIngredient) {
  if (a.unit === TO_TASTE || b.unit === TO_TASTE) return a.unit === b.unit;
  const factor = unitFactor(a.unit, b.unit);
  const [first, second] = [parseAmount(a.amount), parseAmount(b.amount)];
  if (factor === null || first === null || second === null) return false;
  // Amounts are rounded to three decimals.
  return Math.abs(first * factor - second) <= 0.0005 * factor + 0.0005 + 1e-9;
}

const place = (from: string, at: string) => (at ? `${from} at ${at}` : from);

function mergeIngredients(copies: SourceCopy[]): MergedIngredient[] {
  type Group = { key: string; sources: string[]; items: { parsed: ParsedIngredient; from: string }[] };
  const groups: Group[] = [];
  const byPlace = new Map<string, Group>();
  for (const copy of copies) {
    const seen = new Map<string, number>();
    for (const { line, clear, at } of copy.ingredients) {
      const parsed = readLine(line, clear);
      const key = nameKey(parsed.name);
      // A recipe can list butter twice. The first is compared with the first, the second with the second.
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      let group = byPlace.get(`${count} ${key}`);
      if (!group) {
        group = { key, sources: [], items: [] };
        byPlace.set(`${count} ${key}`, group);
        groups.push(group);
      }
      group.sources.push(copy.from);
      group.items.push({ parsed, from: place(copy.from, at) });
    }
  }

  const listed = copies.filter((copy) => copy.ingredients.length > 0).length;
  return groups.map((group) => {
    const withAmount = group.items.filter(({ parsed }) => hasAmount(parsed));
    const best = (withAmount[0] ?? group.items[0]).parsed;
    const conflict = withAmount.some(({ parsed }) => !sameAmount(best, parsed));
    const alike = groups.filter((other) => other !== group && !other.sources.some((source) => group.sources.includes(source)) && similar(other.key, group.key));
    const hints: string[] = [];
    if (listed > 1 && group.sources.length === 1) hints.push(`Only in: ${group.sources[0]}.`);
    if (alike.length > 0) hints.push(`May be the same as ${alike.map((other) => `"${other.items[0].parsed.name}"`).join(" or ")}. If so, remove one.`);
    return {
      ...best,
      ...(conflict ? { amount: "", unit: "" } : {}),
      versions: group.items.map(({ parsed, from }) => ({ from, text: parsed.original, amount: parsed.amount, unit: parsed.unit })),
      conflict,
      hint: hints.join(" "),
    };
  });
}

/** Ignores capitals, punctuation and the spelling of hours and minutes, but no other difference. */
function wordsKey(text: string) {
  return text.toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/\b(?:minutes?|mins?|m)\b/g, "min")
    .replace(/\b(?:hours?|hrs?|h)\b/g, "hr")
    .replace(/[^\p{L}\p{N}/.]+|\.(?!\d)/gu, " ")
    .trim();
}

const differ = (keys: string[]) => new Set(keys).size > 1;

/** Joins the copies into one draft for review. Throws if none of them holds a recipe. */
export function mergeSources(copies: SourceCopy[], { url, title = "", notes = [] }: { url: string; title?: string; notes?: string[] }): VideoDraft {
  const useful = copies.filter((copy) => copy.ingredients.length > 0 || copy.steps.length > 0);
  if (useful.length === 0) throw new ImportError(["No recipe was found in that video.", ...notes, "If it shows the recipe somewhere else, paste that text instead."].join(" "));

  const ingredients = mergeIngredients(useful);
  const stepVersions = useful.filter((copy) => copy.steps.length > 0).map(({ from, steps }) => ({ from, steps }));
  if (ingredients.length > 100 || stepVersions.some(({ steps }) => steps.length > 100)) throw new ImportError("That recipe is too long to import.");

  const servingsVersions = copies.filter((copy) => copy.servings).map(({ from, servings }) => ({ from, text: servings, servings: readServings(servings) }));
  const servings = [...new Set(servingsVersions.map((version) => version.servings).filter((number) => number !== null))];
  const timeVersions = copies.filter((copy) => copy.time).map(({ from, time }) => ({ from, text: time }));
  const timeConflict = differ(timeVersions.map(({ text }) => wordsKey(text)));
  const stepsConflict = differ(stepVersions.map(({ steps }) => steps.map(({ text }) => wordsKey(text)).join(" ")));
  const titled = title ? { from: "Video title", title } : copies.find((copy) => copy.title);

  return {
    url,
    title: titled?.title ?? "",
    servings: servings.length === 1 ? servings[0] : null,
    servingsText: servingsVersions.map(({ text }) => text).join(", "),
    time: timeConflict ? "" : (timeVersions[0]?.text ?? ""),
    ingredients,
    steps: stepsConflict || stepVersions.length === 0 ? [] : stepVersions[0].steps.map(({ text }) => text),
    review: {
      sources: useful.map((copy) => copy.from),
      notes,
      titleFrom: titled?.from ?? "",
      servings: { versions: servingsVersions, conflict: servings.length > 1 },
      time: { versions: timeVersions, conflict: timeConflict },
      steps: { versions: stepVersions, conflict: stepsConflict },
    },
  };
}
