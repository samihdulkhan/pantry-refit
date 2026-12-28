import { z } from "zod";
import { auth } from "@/lib/auth";
import { removeShoppingItem, setItemChecked } from "@/lib/shopping-list";

type Context = { params: Promise<{ id: string }> };

const bodySchema = z.object({ checked: z.boolean("Send checked as true or false") });

// The same answer for a missing item and someone else's item.
const notFound = () => Response.json({ error: "Shopping item not found" }, { status: 404 });

export async function PATCH(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to use your shopping list" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { id } = await params;
  return (await setItemChecked(session.user.id, id, parsed.data.checked)) ? Response.json({ id }) : notFound();
}

export async function DELETE(request: Request, { params }: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to use your shopping list" }, { status: 401 });

  const { id } = await params;
  return (await removeShoppingItem(session.user.id, id)) ? new Response(null, { status: 204 }) : notFound();
}
