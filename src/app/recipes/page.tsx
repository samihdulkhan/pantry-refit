import Image from "next/image";
import Link from "next/link";
import { listRecipes, photoUrl } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

export default async function RecipesPage() {
  const user = await requireUser();
  const recipes = await listRecipes(user.id);
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your recipes</h1>
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          <Link href="/recipes/import" className="link">Import from link</Link>
          <Link href="/recipes/import/photo" className="link">Import from photo</Link>
          <Link href="/recipes/import/video" className="link">Import from video</Link>
          <Link href="/recipes/new" className="button">Add recipe</Link>
        </div>
      </div>
      {recipes.length === 0 && <p>No recipes yet. Add your first one.</p>}
      <ul className="divide-y divide-stone-300">
        {recipes.map((recipe) => {
          const photo = photoUrl(recipe);
          return (
            <li key={recipe.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <Link href={`/recipes/${recipe.id}`} className="link font-medium wrap-anywhere">{recipe.title}</Link>
                <p className="text-sm text-stone-600">Serves {recipe.servings}, {recipe._count.ingredients} ingredients</p>
              </div>
              {photo && <Image src={photo} alt="" width={64} height={64} unoptimized className="size-16 shrink-0 rounded-md object-cover" />}
            </li>
          );
        })}
      </ul>
    </>
  );
}
