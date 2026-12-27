import { auth } from "@/lib/auth";

/** Creates a real account and returns its session cookie. */
export async function signUp(name: string) {
  const { headers, response } = await auth.api.signUpEmail({
    body: { name, email: `${name}@example.com`, password: "test-password" },
    returnHeaders: true,
  });
  const cookie = headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  return { id: response.user.id, cookie };
}
