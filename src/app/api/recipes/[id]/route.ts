import { auth } from "@/lib/auth";
import { recipeInputSchema } from "@/lib/recipe-input";
import { deleteRecipe, updateRecipe } from "@/lib/recipes";

type Context = { params: Promise<{ id: string }> };

// The same answer for a missing recipe and someone else's recipe.
const notFound = () => Response.json({ error: "Recipe not found" }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to edit recipes" }, { status: 401 });

  const parsed = recipeInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { id } = await params;
  return (await updateRecipe(session.user.id, id, parsed.data)) ? Response.json({ id }) : notFound();
}

export async function DELETE(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to delete recipes" }, { status: 401 });

  const { id } = await params;
  return (await deleteRecipe(session.user.id, id)) ? new Response(null, { status: 204 }) : notFound();
}
