import { auth } from "@/lib/auth";
import { getRecipePhoto } from "@/lib/recipes";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });

  const photo = await getRecipePhoto(session.user.id, (await params).id);
  if (!photo) return new Response(null, { status: 404 });

  // The browser may keep a copy, but must check here before each use.
  const headers = { "Cache-Control": "private, no-cache", ETag: `"${photo.updatedAt.getTime()}"` };
  if (request.headers.get("if-none-match") === headers.ETag) return new Response(null, { status: 304, headers });
  return new Response(photo.data, {
    headers: { ...headers, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" },
  });
}
