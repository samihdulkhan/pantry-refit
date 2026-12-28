import { auth } from "@/lib/auth";
import { forgetSearch } from "@/lib/stores";

export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to change your ZIP code" }, { status: 401 });

  await forgetSearch(session.user.id);
  return new Response(null, { status: 204 });
}
