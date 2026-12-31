import { auth } from "@/lib/auth";
import { previewRefit, RefitError } from "@/lib/refit/refit";
import { refitInputSchema } from "@/lib/refit/refit-input";

/** Returns a preview only. No recipe is saved or changed. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to refit recipes" }, { status: 401 });

  const parsed = refitInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  try {
    const preview = await previewRefit(session.user.id, (await params).id, parsed.data);
    // The same answer for a missing recipe and someone else's recipe.
    return preview ? Response.json(preview) : Response.json({ error: "Recipe not found" }, { status: 404 });
  } catch (error) {
    if (!(error instanceof RefitError)) throw error;
    return Response.json({ error: error.message }, { status: error.status });
  }
}
