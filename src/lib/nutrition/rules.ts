import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ALLERGENS } from "@/lib/nutrition/allergens";
import type { NutritionRules } from "@/lib/nutrition/rules-input";

// Both functions take the signed-in user's ID so no rule is reachable without its owner.

export async function getRules(userId: string): Promise<NutritionRules> {
  const rows = await db.nutritionRule.findMany({ where: { userId }, orderBy: { target: "asc" } });
  const amount = (kind: "MAX_PER_SERVING" | "MAX_PER_DAY", target: string) => rows.find((row) => row.kind === kind && row.target === target)?.amount ?? null;
  const targets = (kind: "ALLERGEN" | "AVOID") => rows.filter((row) => row.kind === kind).map((row) => row.target);
  const [meal, day] = [amount("MAX_PER_SERVING", "calories"), amount("MAX_PER_DAY", "calories")];
  const allergens = targets("ALLERGEN");
  return {
    calories: meal !== null ? { amount: meal, per: "meal" } : day !== null ? { amount: day, per: "day" } : null,
    protein: amount("MAX_PER_SERVING", "protein"),
    carbs: amount("MAX_PER_SERVING", "carbs"),
    fat: amount("MAX_PER_SERVING", "fat"),
    allergens: ALLERGENS.filter((allergen) => allergens.includes(allergen)),
    excluded: targets("AVOID"),
  };
}

/** Replaces all of the user's rules. */
export async function saveRules(userId: string, rules: NutritionRules) {
  const data: Omit<Prisma.NutritionRuleCreateManyInput, "userId">[] = [
    ...rules.allergens.map((target) => ({ kind: "ALLERGEN" as const, target })),
    ...rules.excluded.map((target) => ({ kind: "AVOID" as const, target })),
  ];
  if (rules.calories) data.push({ kind: rules.calories.per === "day" ? "MAX_PER_DAY" : "MAX_PER_SERVING", target: "calories", amount: rules.calories.amount });
  for (const target of ["protein", "carbs", "fat"] as const) {
    const amount = rules[target];
    if (amount !== null) data.push({ kind: "MAX_PER_SERVING", target, amount });
  }
  await db.$transaction(async (tx) => {
    // Lock the user, so two saves at once can't mix their rules.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    await tx.nutritionRule.deleteMany({ where: { userId } });
    await tx.nutritionRule.createMany({ data: data.map((row) => ({ ...row, userId })) });
  });
}
