import { auth } from "@/lib/auth";
import { SEARCH_ERROR, storeSearchSchema } from "@/lib/store-search";
import { saveSearch, searchStores } from "@/lib/stores";

/**
 * Finds stores near a ZIP code, which is remembered, or an exact location, which is never saved.
 * A POST, so a location never ends up in an address or a server log.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to find stores" }, { status: 401 });

  const parsed = storeSearchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: SEARCH_ERROR }, { status: 400 });

  const result = searchStores(parsed.data);
  if ("error" in result) return Response.json(result, { status: 422 });
  if ("zip" in parsed.data) await saveSearch(session.user.id, parsed.data.zip, parsed.data.miles);
  return Response.json(result);
}
