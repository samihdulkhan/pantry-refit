import { RecipeForm } from "@/components/recipe-form";
import { requireUser } from "@/lib/session";

export default async function NewRecipePage() {
  await requireUser();
  return <RecipeForm />;
}
