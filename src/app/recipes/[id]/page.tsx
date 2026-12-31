import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToListButton } from "@/components/add-to-list-button";
import { DeleteButton } from "@/components/delete-button";
import { NutritionSection } from "@/components/nutrition-section";
import { PantryBadge } from "@/components/pantry-badge";
import { getRecipe, photoUrl } from "@/lib/recipes";
import { requireUser } from "@/lib/session";
import { countItemsFromRecipe, matchRecipe } from "@/lib/shopping-list";

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const recipe = await getRecipe(user.id, (await params).id);
  if (!recipe) notFound();
  const photo = photoUrl(recipe);
  const [matches, listed] = await Promise.all([matchRecipe(user.id, recipe), countItemsFromRecipe(user.id, recipe.id)]);
  return (
    <article className="space-y-6 wrap-anywhere">
      <Link href="/recipes" className="link">Back to recipes</Link>
      <div>
        <h1 className="text-3xl font-semibold">{recipe.title}</h1>
        <p className="text-stone-600">Serves {recipe.servings}</p>
        {recipe.time && <p className="text-stone-600">Time: {recipe.time}</p>}
        {recipe.sourceUrl && (
          <p className="text-stone-600">
            From <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer" className="link">{new URL(recipe.sourceUrl).hostname}</a>
          </p>
        )}
        {recipe.parent && <p className="text-stone-600">Refit of <Link href={`/recipes/${recipe.parent.id}`} className="link">{recipe.parent.title}</Link></p>}
        <div className="mt-4 flex items-center gap-4">
          <Link href={`/recipes/${recipe.id}/refit`} className="button">Refit</Link>
          <Link href={`/recipes/${recipe.id}/edit`} className="link">Edit</Link>
          <DeleteButton url={`/api/recipes/${recipe.id}`} name={recipe.title} returnTo="/recipes" />
        </div>
      </div>
      {photo && <Image src={photo} alt={`Picture of ${recipe.title}`} width={640} height={400} unoptimized className="max-h-96 w-full rounded-md object-cover" />}
      {recipe.description && <p className="whitespace-pre-line">{recipe.description}</p>}
      <section>
        <h2 className="mb-2 text-xl font-semibold">Nutrition and warnings</h2>
        {/* A first lookup can take a few seconds, so the rest of the page doesn't wait for it. */}
        <Suspense fallback={<p role="status">Checking nutrition and allergens…</p>}>
          <NutritionSection userId={user.id} recipe={recipe} />
        </Suspense>
      </section>
      <section>
        <h2 className="mb-2 text-xl font-semibold">Ingredients</h2>
        <p className="mb-2 text-sm text-stone-600">Compared with your pantry, for {recipe.servings} {recipe.servings === 1 ? "serving" : "servings"}.</p>
        <ul className="mb-4 divide-y divide-stone-300">
          {recipe.ingredients.map((item, index) => {
            const { status, notes } = matches[index];
            return (
              <li key={item.id} className="flex items-start justify-between gap-4 py-2">
                <div>
                  <p>{item.originalText}</p>
                  {notes.map((note) => <p key={note} className="text-sm text-stone-600">{note}</p>)}
                </div>
                <PantryBadge status={status} />
              </li>
            );
          })}
        </ul>
        <AddToListButton recipeId={recipe.id} toBuy={matches.filter((match) => match.toBuy).length} listed={listed} />
      </section>
      <section>
        <h2 className="mb-2 text-xl font-semibold">Steps</h2>
        <ol className="list-decimal space-y-2 pl-5">
          {recipe.steps.map((step, index) => <li key={index}>{step}</li>)}
        </ol>
      </section>
    </article>
  );
}
