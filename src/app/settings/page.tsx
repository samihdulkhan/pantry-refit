import type { Metadata } from "next";
import { NutritionRulesForm } from "@/components/nutrition-rules-form";
import { getRules } from "@/lib/nutrition/rules";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings - PantryRefit" };

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Nutrition rules</h1>
      <p className="mb-6">Each recipe page warns you when a recipe breaks one of these. Leave anything empty to skip it.</p>
      <NutritionRulesForm initial={await getRules(user.id)} />
    </>
  );
}
