import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { getRecipe, photoUrl } from "@/lib/recipes";
import { requireUser } from "@/lib/session";

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const recipe = await getRecipe(user.id, (await params).id);
  if (!recipe) notFound();
  const photo = photoUrl(recipe);
  return (
    <article className="space-y-6 wrap-anywhere">
      <Link href="/recipes" className="link">Back to recipes</Link>
      <div>
        <h1 className="text-3xl font-semibold">{recipe.title}</h1>
        <p className="text-stone-600">Serves {recipe.servings}</p>
        {recipe.sourceUrl && (
          <p className="text-stone-600">
            From <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer" className="link">{new URL(recipe.sourceUrl).hostname}</a>
          </p>
        )}
        <div className="mt-4 flex items-center gap-4">
          <Link href={`/recipes/${recipe.id}/edit`} className="button">Edit</Link>
          <DeleteButton url={`/api/recipes/${recipe.id}`} name={recipe.title} returnTo="/recipes" />
        </div>
      </div>
      {photo && <Image src={photo} alt={`Picture of ${recipe.title}`} width={640} height={400} unoptimized className="max-h-96 w-full rounded-md object-cover" />}
      {recipe.description && <p className="whitespace-pre-line">{recipe.description}</p>}
      <section>
        <h2 className="mb-2 text-xl font-semibold">Ingredients</h2>
        <ul className="list-disc space-y-1 pl-5">
          {recipe.ingredients.map((item) => <li key={item.id}>{item.originalText}</li>)}
        </ul>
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
