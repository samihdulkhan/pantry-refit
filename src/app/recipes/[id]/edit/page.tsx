import { notFound } from "next/navigation";
import { RecipeForm } from "@/components/recipe-form";
import { getRecipe, photoUrl, toRecipeInput } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

export default async function EditRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const recipe = await getRecipe(user.id, id);
  if (!recipe) notFound();
  return <RecipeForm id={id} initial={toRecipeInput(recipe)} savedPhotoUrl={photoUrl(recipe)} />;
}
