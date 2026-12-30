import { auth } from "@/lib/auth";
import { saveRules } from "@/lib/nutrition/rules";
import { nutritionRulesSchema } from "@/lib/nutrition/rules-input";

/** Replaces the signed-in user's rules. */
export async function PUT(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to save nutrition rules" }, { status: 401 });

  const parsed = nutritionRulesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  await saveRules(session.user.id, parsed.data);
  return Response.json(parsed.data);
}
