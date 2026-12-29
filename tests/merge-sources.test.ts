import { describe, expect, it } from "vitest";
import { digitsFirst, mergeSources, type SourceCopy } from "@/lib/import/merge-sources";
import { checkCopy } from "@/lib/import/read-video";
import { readVideoLink } from "@/lib/import/video-link";

const url = "https://www.youtube.com/watch?v=aaaaaaaaaaa";

function copy(from: string, lines: (string | [line: string, at: string, clear?: boolean])[], rest: Partial<SourceCopy> = {}): SourceCopy {
  return {
    from, title: "", servings: "", time: "", steps: [],
    ingredients: lines.map((entry) => {
      const [line, at = "", clear = true] = typeof entry === "string" ? [entry] : entry;
      return { line, at, clear };
    }),
    ...rest,
  };
}
const merge = (...copies: SourceCopy[]) => mergeSources(copies, { url });
const steps = (...texts: string[]) => texts.map((text) => ({ text, at: "" }));

describe("readVideoLink", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s&list=abc", "youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=tracking", "youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["m.youtube.com/shorts/dQw4w9WgXcQ?feature=share", "youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["https://www.tiktok.com/@some.cook/video/7543693751290481942?lang=en", "tiktok", "https://www.tiktok.com/@some.cook/video/7543693751290481942"],
    ["https://vm.tiktok.com/ZMabc123/", "tiktok", "https://vm.tiktok.com/ZMabc123/"],
    ["https://www.tiktok.com/t/ZTabc123/", "tiktok", "https://www.tiktok.com/t/ZTabc123/"],
    ["https://www.instagram.com/reel/DX7lzTOJ1p6/?igsh=tracking", "instagram", "https://www.instagram.com/reel/DX7lzTOJ1p6/"],
    ["https://instagram.com/some.cook/reel/DX7lzTOJ1p6", "instagram", "https://www.instagram.com/reel/DX7lzTOJ1p6/"],
    ["https://www.instagram.com/p/DX7lzTOJ1p6/", "instagram", "https://www.instagram.com/reel/DX7lzTOJ1p6/"],
  ])("reads %s", (link, platform, clean) => {
    expect(readVideoLink(link)).toMatchObject({ platform, url: clean });
  });

  it.each([
    "", "not a link", "https://vimeo.com/12345", "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/playlist?list=PL123", "https://www.tiktok.com/@some.cook", "https://www.instagram.com/some.cook/",
    "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ", "https://evil.test/?u=https://youtu.be/dQw4w9WgXcQ", "https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com:8080/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "file:///etc/passwd", "http://localhost/watch?v=dQw4w9WgXcQ", "https://constructor/watch",
  ])("refuses %j", (link) => {
    expect(() => readVideoLink(link)).toThrow(/link/);
  });

  it("explains that TikTok photo posts aren't videos", () => {
    expect(() => readVideoLink("https://www.tiktok.com/@some.cook/photo/7543693751290481942")).toThrow(/set of photos/);
  });
});

describe("digitsFirst", () => {
  it.each([
    ["two cups of flour", "2 cups of flour"],
    ["half a cup of milk", "1/2 cup of milk"],
    ["half an onion", "1/2 onion"],
    ["a quarter of a teaspoon salt", "1/4 teaspoon salt"],
    ["three quarters cup sugar", "3/4 cup sugar"],
    ["one and a half cups rice", "1 1/2 cups rice"],
    ["2 and a half cups rice", "2 1/2 cups rice"],
    ["a cup of milk", "1 cup of milk"],
    ["a pinch of salt", "1 pinch of salt"],
  ])("reads %j", (line, digits) => expect(digitsFirst(line)).toBe(digits));

  it.each(["a little milk", "a few eggs", "some flour", "a couple cups flour", "onion", "salt to taste", "halved grapes", "tender beef"])("leaves %j alone", (line) => {
    expect(digitsFirst(line)).toBe(line);
  });
});

describe("mergeSources", () => {
  it("joins the same ingredient from several sources and says where each came from", () => {
    const { ingredients, review } = merge(copy("Description", ["2 cups flour", "1 tbsp sugar"]), copy("Spoken", [["two cups of Flour", "1:12"], ["3 tsp sugar", "1:20"]]));
    expect(ingredients).toHaveLength(2);
    expect(ingredients[0]).toMatchObject({
      amount: "2", unit: "cup", name: "flour", conflict: false, unclear: false, hint: "",
      versions: [{ from: "Description", text: "2 cups flour" }, { from: "Spoken at 1:12", text: "two cups of Flour" }],
    });
    // 1 tbsp is exactly 3 tsp.
    expect(ingredients[1]).toMatchObject({ amount: "1", unit: "tbsp", conflict: false });
    expect(review.sources).toEqual(["Description", "Spoken"]);
  });

  it.each([
    ["different amounts", "2 cups flour", "3 cups flour"],
    ["units that can't be compared", "1 cup flour", "120 g flour"],
    ["an amount and to taste", "1 tsp salt", "salt to taste"],
    ["a unit and none", "2 cloves garlic", "2 garlic"],
  ])("leaves the amount empty for %s", (_name, first, second) => {
    const [item, ...others] = merge(copy("Description", [first]), copy("Spoken", [second])).ingredients;
    expect(others).toEqual([]);
    expect(item).toMatchObject({ amount: "", unit: "", conflict: true });
    expect(item.versions.map(({ text }) => text)).toEqual([first, second]);
  });

  it("finds a conflict in the third source too", () => {
    expect(merge(copy("Caption", ["2 eggs"]), copy("Spoken", ["2 eggs"]), copy("On screen", ["3 eggs"])).ingredients[0].conflict).toBe(true);
  });

  it("uses the only amount given, without calling it a conflict", () => {
    expect(merge(copy("Caption", ["salt"]), copy("Spoken", ["1 tsp salt"])).ingredients).toMatchObject([{ amount: "1", unit: "tsp", name: "salt", conflict: false }]);
  });

  it("never makes up a missing amount", () => {
    expect(merge(copy("Caption", ["flour", "some butter"])).ingredients).toMatchObject([
      { amount: "", unit: "", name: "flour", unclear: true }, { amount: "", unit: "", name: "some butter", unclear: true },
    ]);
  });

  it("keeps unclear lines whole", () => {
    expect(merge(copy("Spoken", [["12 tsp baking soda", "0:30", false], "2-3 eggs"])).ingredients).toMatchObject([
      { amount: "", unit: "", name: "12 tsp baking soda", unclear: true }, { amount: "", unit: "", name: "2-3 eggs", unclear: true },
    ]);
  });

  it("labels ingredients found in one source, and points out likely doubles without joining them", () => {
    const { ingredients } = merge(copy("Caption", ["1 cup rice", "2 eggs"]), copy("Spoken", ["1 cup long-grain rice", "2 eggs"]));
    expect(ingredients.map(({ name, hint }) => [name, hint])).toEqual([
      ["rice", 'Only in: Caption. May be the same as "long-grain rice". If so, remove one.'],
      ["eggs", ""],
      ["long-grain rice", 'Only in: Spoken. May be the same as "rice". If so, remove one.'],
    ]);
  });

  it("compares repeated ingredients in order", () => {
    const { ingredients } = merge(copy("Caption", ["2 tbsp butter", "1 cup butter"]), copy("Spoken", ["2 tbsp butter", "1 cup butter"]));
    expect(ingredients.map(({ amount, conflict }) => [amount, conflict])).toEqual([["2", false], ["1", false]]);
  });

  it("leaves servings, time and steps empty when sources disagree", () => {
    const draft = merge(
      copy("Description", ["2 eggs"], { servings: "Serves 4", time: "30 minutes", steps: steps("Mix.", "Bake.") }),
      copy("Spoken", ["2 eggs"], { servings: "6 servings", time: "45 min", steps: steps("Mix well.", "Bake.") }),
    );
    expect(draft).toMatchObject({ servings: null, time: "", steps: [] });
    expect(draft.review.servings).toEqual({ conflict: true, versions: [{ from: "Description", text: "Serves 4", servings: 4 }, { from: "Spoken", text: "6 servings", servings: 6 }] });
    expect(draft.review.time).toEqual({ conflict: true, versions: [{ from: "Description", text: "30 minutes" }, { from: "Spoken", text: "45 min" }] });
    expect(draft.review.steps.conflict).toBe(true);
    expect(draft.review.steps.versions).toHaveLength(2);
  });

  it("ignores differences that don't change the meaning", () => {
    const draft = merge(
      copy("Description", ["2 eggs"], { servings: "Serves 4", time: "1 hour 30 minutes", steps: steps("Mix.", "Bake!") }),
      copy("Spoken", ["2 eggs"], { servings: "4 servings", time: "1 hr 30min", steps: steps("mix", "bake") }),
    );
    expect(draft).toMatchObject({ servings: 4, time: "1 hour 30 minutes", steps: ["Mix.", "Bake!"] });
    expect(draft.review.steps.conflict || draft.review.time.conflict || draft.review.servings.conflict).toBe(false);
  });

  it("prefers the video's own title, and says where the title came from", () => {
    const caption = copy("Caption", ["2 eggs"], { title: "Fried Eggs" });
    expect(merge(caption)).toMatchObject({ title: "Fried Eggs", review: { titleFrom: "Caption" } });
    expect(mergeSources([caption], { url, title: "Best Eggs" })).toMatchObject({ title: "Best Eggs", review: { titleFrom: "Video title" } });
  });

  it("refuses a video without a recipe, or with far too much", () => {
    expect(() => merge(copy("Caption", [], { title: "My day" }))).toThrow(/No recipe was found/);
    expect(() => merge()).toThrow(/No recipe was found/);
    expect(() => merge(copy("Caption", Array.from({ length: 101 }, (_, index) => `${index + 1} eggs`).map((line, index) => `${line} kind${index}`)))).toThrow(/too long/);
  });
});

describe("checkCopy", () => {
  const text = "Pancakes!\n2 cups  flour\nsalt\nServes 4. Takes 20 min";

  it("trusts lines that are in the text", () => {
    const checked = checkCopy(copy("Caption", ["2 cups flour", "salt"], { servings: "Serves 4", time: "20 min" }), text);
    expect(checked).toMatchObject({ servings: "Serves 4", time: "20 min", ingredients: [{ clear: true }, { clear: true }] });
  });

  it("marks changed or added lines, and drops numbers the text doesn't have", () => {
    const checked = checkCopy(copy("Caption", ["3 cups flour", "1 tsp salt"], { servings: "Serves 6", time: "25 min" }), text);
    expect(checked).toMatchObject({ servings: "", time: "", ingredients: [{ clear: false }, { clear: false }] });
  });
});
