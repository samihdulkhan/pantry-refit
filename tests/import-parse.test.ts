import { describe, expect, it } from "vitest";
import { extractRecipe, readServings } from "@/lib/import/extract-recipe";
import { parseIngredient } from "@/lib/import/parse-ingredient";

describe("parseIngredient", () => {
  it.each([
    ["1 ½ cups flour", "1 1/2", "cup", "flour"],
    ["1½ cups flour", "1 1/2", "cup", "flour"],
    ["¾ tsp. salt", "3/4", "tsp", "salt"],
    ["2 tablespoons oil", "2", "tbsp", "oil"],
    ["1 Tbsp olive oil", "1", "tbsp", "olive oil"],
    ["1.5 pounds ground beef", "1.5", "lb", "ground beef"],
    ["150g (5oz) chicken", "150", "g", "(5oz) chicken"],
    ["8 fl. oz milk", "8", "fl oz", "milk"],
    ["1 cup of rice", "1", "cup", "rice"],
    ["2 cans black beans, drained", "2", "can", "black beans, drained"],
    ["½ onion (diced, ½ cup)", "1/2", "", "onion (diced, ½ cup)"],
    ["1⁄2 cup milk", "1/2", "cup", "milk"],
    ["1 egg", "1", "", "egg"],
    ["2 garlic cloves, minced", "2", "", "garlic cloves, minced"],
    ["3 sprigs thyme", "3", "", "sprigs thyme"],
    ["1 (14 oz) can tomatoes", "1", "", "(14 oz) can tomatoes"],
    ["salt and pepper to taste", "", "to taste", "salt and pepper"],
    ["Salt, to taste", "", "to taste", "Salt"],
  ])("reads %j", (original, amount, unit, name) => {
    expect(parseIngredient(original)).toEqual({ original, amount, unit, name, unclear: false });
  });

  it.each([
    "2 to 3 ripe bananas", "2-3 cloves garlic", "2 – 3 eggs", "1 cup plus 2 tbsp sugar", "1 cup/240ml milk",
    "1 14-oz can tomatoes", "2 1.5 lb steaks", "1 1/2-inch piece ginger", "1,000 g flour", "0 eggs", "2 T butter", "2 cups",
    "Pinch of salt", "fresh parsley", "For the sauce:",
  ])("keeps %j whole for the user to check", (original) => {
    expect(parseIngredient(original)).toEqual({ original, amount: "", unit: "", name: original, unclear: true });
  });
});

describe("readServings", () => {
  it.each([
    [4, 4], ["4", 4], ["4 servings", 4], ["Serves 6", 6], [["4", "4 servings (1 cup each)"], 4], [["10", "1 loaf"], 10],
    ["4-6", null], ["4 to 6 servings", null], [["4", "4 - 5 people as a side"], null], [["24", "24 cookies"], null],
    ["24 cookies", null], ["1 loaf", null], ["0", null], [["4 servings", "6 servings"], null], [undefined, null],
  ])("reads %j as %j", (recipeYield, servings) => {
    expect(readServings(recipeYield)).toBe(servings);
  });
});

const page = (...blocks: unknown[]) => `<html><head><script>var a = "<b>";</script>${blocks
  .map((block) => `<script type="application/ld+json">${typeof block === "string" ? block : JSON.stringify(block)}</script>`)
  .join("")}</head><body>Hello</body></html>`;

describe("extractRecipe", () => {
  const soup = { "@type": "Recipe", name: "Soup", recipeYield: "2", recipeIngredient: ["1 onion"], recipeInstructions: "Chop.\nCook." };

  it("reads nested data, grouped steps and encoded text, and leaves out the description", () => {
    const draft = extractRecipe(page("{broken", {
      "@context": "https://schema.org",
      "@graph": [{ "@type": "WebPage" }, {
        "@type": ["Recipe", "NewsArticle"],
        name: "Mom&#39;s <b>Pie</b>",
        description: "Written by the site.",
        image: "https://example.com/pie.jpg",
        recipeYield: ["8", "8 servings"],
        recipeIngredient: ["2 cups flour", "&amp;frac12; tsp salt"],
        recipeInstructions: [
          { "@type": "HowToSection", name: "Crust", itemListElement: [{ "@type": "HowToStep", text: "Mix.<br>Rest." }, { "@type": "HowToStep", text: "Roll." }] },
          { "@type": "HowToStep", name: "Bake." },
        ],
      }],
    }));
    expect(draft).toEqual({
      title: "Mom's Pie",
      servings: 8,
      servingsText: "8, 8 servings",
      ingredients: [
        { original: "2 cups flour", amount: "2", unit: "cup", name: "flour", unclear: false },
        { original: "½ tsp salt", amount: "1/2", unit: "tsp", name: "salt", unclear: false },
      ],
      steps: ["Crust: Mix. Rest.", "Roll.", "Bake."],
    });
  });

  it("allows raw line breaks inside the data, and plain text steps", () => {
    expect(extractRecipe(page('{"@type":"Recipe","name":"Big\nSoup","recipeIngredient":["1 onion"]}')).title).toBe("Big Soup");
    expect(extractRecipe(page(soup)).steps).toEqual(["Chop.", "Cook."]);
  });

  it.each([
    ["no data", "<html><body>Hello</body></html>"],
    ["other data", page({ "@type": "Article", name: "News" })],
    ["only broken data", page("{broken")],
    ["an empty recipe", page({ "@type": "Recipe", name: "Soup" })],
    ["an unfinished script", '<script type="application/ld+json">{"@type":"Recipe"'],
  ])("says no recipe was found for %s", (_name, html) => {
    expect(() => extractRecipe(html)).toThrow("No recipe was found");
  });

  it("refuses members-only recipes and very long ones", () => {
    expect(() => extractRecipe(page({ ...soup, isAccessibleForFree: "False" }))).toThrow("members only");
    expect(() => extractRecipe(page({ ...soup, recipeIngredient: Array(101).fill("1 egg") }))).toThrow("too long");
  });

  it("survives extremely nested data", () => {
    expect(() => extractRecipe(page("[".repeat(50_000) + "]".repeat(50_000)))).toThrow("No recipe was found");
  });
});
