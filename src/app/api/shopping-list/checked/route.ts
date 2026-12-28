import { auth } from "@/lib/auth";
import { clearCheckedItems } from "@/lib/shopping-list";

/** Removes every ticked item from the user's own list. */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to use your shopping list" }, { status: 401 });

  await clearCheckedItems(session.user.id);
  return new Response(null, { status: 204 });
}
