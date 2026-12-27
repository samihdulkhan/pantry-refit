import { auth } from "@/lib/auth";
import { createPantryItem } from "@/lib/pantry";
import { pantryInputSchema } from "@/lib/pantry-input";

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to save pantry items" }, { status: 401 });

  const parsed = pantryInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const item = await createPantryItem(session.user.id, parsed.data);
  return Response.json({ id: item.id }, { status: 201 });
}
