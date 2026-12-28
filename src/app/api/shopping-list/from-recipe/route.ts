import { z } from "zod";
import { auth } from "@/lib/auth";
import { addRecipeToList } from "@/lib/shopping-list";

const bodySchema = z.object({ recipeId: z.string("Choose a recipe").min(1, "Choose a recipe").max(100) });

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to use your shopping list" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const count = await addRecipeToList(session.user.id, parsed.data.recipeId);
  // The same answer for a missing recipe and someone else's recipe.
  return count === null ? Response.json({ error: "Recipe not found" }, { status: 404 }) : Response.json({ count });
}
