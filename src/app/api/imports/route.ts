import { z } from "zod";
import { auth } from "@/lib/auth";
import { extractRecipe } from "@/lib/import/extract-recipe";
import { ImportError } from "@/lib/import/import-error";
import { allowImport } from "@/lib/import/import-limit";
import { fetchPage } from "@/lib/import/safe-fetch";

const importSchema = z.object({ url: z.string().trim().min(1, "Paste a recipe link").max(2000, "That link is too long") });

/** Returns a draft for the user to review. Saves nothing. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to import recipes" }, { status: 401 });

  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  if (!allowImport(session.user.id)) {
    return Response.json({ error: "Too many imports. Wait a few minutes and try again." }, { status: 429 });
  }

  try {
    const { url, html } = await fetchPage(parsed.data.url);
    return Response.json({ sourceUrl: url, ...extractRecipe(html) });
  } catch (error) {
    if (error instanceof ImportError) return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }
}
