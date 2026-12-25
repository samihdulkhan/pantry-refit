import { auth } from "@/lib/auth";
import { recipeInputSchema } from "@/lib/recipe-input";
import { createRecipe } from "@/lib/recipes";

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to save recipes" }, { status: 401 });

  const parsed = recipeInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const recipe = await createRecipe(session.user.id, parsed.data);
  return Response.json({ id: recipe.id }, { status: 201 });
}
