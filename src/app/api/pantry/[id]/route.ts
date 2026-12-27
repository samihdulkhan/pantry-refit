import { auth } from "@/lib/auth";
import { deletePantryItem, updatePantryItem } from "@/lib/pantry";
import { pantryInputSchema } from "@/lib/pantry-input";

type Context = { params: Promise<{ id: string }> };

// The same answer for a missing item and someone else's item.
const notFound = () => Response.json({ error: "Pantry item not found" }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to edit pantry items" }, { status: 401 });

  const parsed = pantryInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { id } = await params;
  return (await updatePantryItem(session.user.id, id, parsed.data)) ? Response.json({ id }) : notFound();
}

export async function DELETE(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to delete pantry items" }, { status: 401 });

  const { id } = await params;
  return (await deletePantryItem(session.user.id, id)) ? new Response(null, { status: 204 }) : notFound();
}
