import Link from "next/link";
import { listRecipes } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

export default async function RecipesPage() {
  const user = await requireUser();
  const recipes = await listRecipes(user.id);
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your recipes</h1>
        <Link href="/recipes/new" className="button">Add recipe</Link>
      </div>
      {recipes.length === 0 && <p>No recipes yet. Add your first one.</p>}
      <ul className="divide-y divide-stone-300">
        {recipes.map((recipe) => (
          <li key={recipe.id} className="py-3">
            <Link href={`/recipes/${recipe.id}`} className="link font-medium wrap-anywhere">{recipe.title}</Link>
            <p className="text-sm text-stone-600">Serves {recipe.servings}, {recipe._count.ingredients} ingredients</p>
          </li>
        ))}
      </ul>
    </>
  );
}
