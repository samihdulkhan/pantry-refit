import { describe, expect, it } from "vitest";
import { matchPantry, nameKey } from "@/lib/matching";
import type { PantryInput } from "@/lib/pantry-input";
import { unitFactor } from "@/lib/units";

const TODAY = "2026-12-28";

const need = (amount: string, unit: string, name: string) => ({ amount, unit, name });
const stock = (quantity: string, unit: string, name: string, expiresOn: string | null = null): PantryInput =>
  ({ name, quantity, unit, location: "PANTRY", expiresOn });
const match = (ingredient: ReturnType<typeof need>, ...pantry: PantryInput[]) => matchPantry([ingredient], pantry, TODAY)[0];

describe("comparing one ingredient with the pantry", () => {
  it("full match: nothing to buy", () => {
    expect(match(need("2", "", "eggs"), stock("6", "", "Eggs"))).toEqual({ status: "have", notes: ["You have 6."], toBuy: null });
    expect(match(need("6", "", "eggs"), stock("6", "", "Eggs")).status).toBe("have");
  });

  it("partial: buys only the shortfall", () => {
    expect(match(need("2", "cup", "rice"), stock("1", "cup", "Rice"))).toEqual({
      status: "partial",
      notes: ["You have 1 cup. Short 1 cup."],
      toBuy: { name: "rice", amount: "1", unit: "cup", note: null },
    });
  });

  it("missing: buys the whole amount as typed", () => {
    expect(match(need("1/3", "cup", "olive oil"), stock("6", "", "Eggs"))).toEqual({
      status: "missing",
      notes: [],
      toBuy: { name: "olive oil", amount: "1/3", unit: "cup", note: null },
    });
  });

  it("unit mismatch: flags it, and lists the full amount with a note", () => {
    const result = match(need("2", "cup", "spinach"), stock("1", "package", "Spinach"));
    expect(result.status).toBe("check");
    expect(result.notes).toEqual(["You have 1 package, which can't be compared with 2 cups."]);
    expect(result.toBuy).toEqual({
      name: "spinach", amount: "2", unit: "cup",
      note: "You have 1 package at home, which can't be compared with 2 cups. Check before buying.",
    });
  });

  it("flags a mismatch when only some of the stock can be compared", () => {
    const pantry = [stock("1", "cup", "Rice"), stock("1", "package", "Rice")];
    expect(match(need("2", "cup", "rice"), ...pantry)).toMatchObject({ status: "check", toBuy: { amount: "2" } });
    expect(match(need("1", "cup", "rice"), ...pantry)).toMatchObject({ status: "have", notes: ["You have 1 cup."] });
  });

  it("shows a conversion instead of making it silently", () => {
    expect(match(need("8", "oz", "rice"), stock("2", "lb", "Rice")).notes).toEqual(["You have 2 lb (about 32 oz)."]);
    expect(match(need("1", "cup", "milk"), stock("4", "tbsp", "Milk"))).toMatchObject({
      status: "partial", notes: ["You have 4 tbsp (about 0.25 cup). Short 0.75 cup."], toBuy: { amount: "0.75", unit: "cup" },
    });
  });

  it("adds up several pantry entries", () => {
    expect(match(need("3", "cup", "flour"), stock("1", "cup", "Flour"), stock("2", "cup", "flour"))).toMatchObject({
      status: "have", notes: ["You have 1 cup + 2 cups."],
    });
  });

  it("doesn't report a shortfall that only comes from rounding thirds", () => {
    const third = stock("1/3", "cup", "Sugar");
    expect(match(need("1", "cup", "sugar"), third, third, third).status).toBe("have");
    expect(match(need("5 1/3", "tbsp", "sugar"), third).status).toBe("have");
  });

  it("rounds a shortfall up, never down", () => {
    expect(match(need("1", "cup", "sugar"), stock("1/3", "cup", "Sugar")).toBuy?.amount).toBe("0.67");
    expect(match(need("1", "cup", "sugar"), stock("2/3", "cup", "Sugar")).toBuy?.amount).toBe("0.34");
  });

  it("doesn't count expired stock, and says so", () => {
    expect(match(need("1", "cup", "milk"), stock("2", "cup", "Milk", "2026-12-27"))).toMatchObject({
      status: "missing", notes: ["Your Milk (2 cups) expired Dec 27, 2026, so it isn't counted."], toBuy: { amount: "1" },
    });
    expect(match(need("1", "cup", "milk"), stock("2", "cup", "Milk", TODAY)).status).toBe("have");
    expect(match(need("2", "cup", "milk"), stock("2", "cup", "Milk", "2026-12-27"), stock("1", "cup", "Milk")).status).toBe("partial");
  });

  it("says the amount wasn't checked when the recipe gives none", () => {
    expect(match(need("", "to taste", "salt"), stock("1", "lb", "Salt"))).toEqual({
      status: "have", notes: ["You have 1 lb. Amount not checked."], toBuy: null,
    });
    expect(match(need("", "to taste", "salt"))).toMatchObject({ status: "missing", toBuy: { name: "salt", amount: "", unit: "" } });
  });

  it("never counts a similar name, but points it out", () => {
    const result = match(need("1", "cup", "long-grain rice"), stock("5", "cup", "Rice"));
    expect(result.status).toBe("missing");
    expect(result.notes).toEqual(["You have Rice. If that is the same thing, give both the same name."]);
    expect(match(need("1", "cup", "rice"), stock("5", "cup", "Ice")).notes).toEqual([]);
  });
});

describe("comparing a whole recipe", () => {
  it("doesn't count the same stock twice", () => {
    const [first, second, third] = matchPantry(
      [need("1", "cup", "butter"), need("1", "cup", "butter, melted"), need("1", "tbsp", "butter")],
      [stock("1 1/2", "cup", "Butter")],
      TODAY,
    );
    expect(first).toMatchObject({ status: "have", toBuy: null });
    expect(second).toMatchObject({ status: "partial", toBuy: { amount: "0.5", unit: "cup" } });
    expect(second.notes[0]).toContain("Another ingredient line uses some of it.");
    expect(third).toMatchObject({ status: "missing", toBuy: { amount: "1", unit: "tbsp" } });
  });

  it("treats an empty pantry as everything missing", () => {
    expect(matchPantry([need("1", "", "egg"), need("", "", "2 to 3 carrots")], [], TODAY).map((item) => item.status)).toEqual(["missing", "missing"]);
  });
});

describe("ingredient names", () => {
  it.each([
    ["Onions", "onion, finely chopped"],
    ["Tomatoes", "tomato"],
    ["Berries", "berry"],
    ["Cookies", "cookie"],
    ["Bay leaves", "bay leaf"],
    ["Long grain rice", "long-grain rice"],
    ["Olive oil", "olive oil ($0.10)"],
    ["Black beans", "black beans, drained and rinsed"],
    ["Salt", "salt to taste"],
  ])("treats %s and %s as the same", (a, b) => expect(nameKey(a)).toBe(nameKey(b)));

  it.each([
    ["Flour", "gluten-free flour"],
    ["Flour", "flour, gluten-free"],
    ["Milk", "milk, lactose-free"],
    ["Butter", "peanut butter"],
    ["Chicken", "chicken, ground"],
    ["Rice", "rice vinegar"],
    ["Onions", "onion (or shallot)"],
  ])("keeps %s and %s apart", (a, b) => expect(nameKey(a)).not.toBe(nameKey(b)));
});

describe("unit conversion", () => {
  it.each([["cup", "tbsp", 16], ["tbsp", "tsp", 3], ["cup", "fl oz", 8], ["lb", "oz", 16], ["kg", "g", 1000], ["liter", "ml", 1000], ["cups", "cup", 1], ["Bunch", "bunch", 1], ["", "", 1]])(
    "1 %s is %s x %d", (from, to, factor) => expect(unitFactor(from, to)).toBeCloseTo(factor, 9),
  );

  it.each([["cup", "oz"], ["fl oz", "oz"], ["can", "g"], ["package", "can"], ["piece", ""], ["", "lb"], ["pinch", "tsp"], ["bunch", "cup"], ["constructor", "cup"]])(
    "never converts %s to %s", (from, to) => {
      expect(unitFactor(from, to)).toBeNull();
      expect(unitFactor(to, from)).toBeNull();
    },
  );
});
