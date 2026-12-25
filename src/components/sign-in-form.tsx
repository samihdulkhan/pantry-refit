"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignInForm() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setBusy(true);
    setError("");
    try {
      const result = isNew
        ? await authClient.signUp.email({ name: String(form.get("name")), email, password })
        : await authClient.signIn.email({ email, password });
      if (!result.error) {
        router.replace("/recipes");
        // Reload the header, which depends on who is signed in.
        router.refresh();
        return;
      }
      setError(result.error.message ?? "Could not sign in. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-semibold">{isNew ? "Create an account" : "Sign in"}</h1>
      {isNew && (
        <label className="block">Name<input name="name" required autoComplete="name" className="field" /></label>
      )}
      <label className="block">Email<input name="email" type="email" required autoComplete="email" className="field" /></label>
      <label className="block">
        Password{isNew && " (at least 8 characters)"}
        <input name="password" type="password" required minLength={isNew ? 8 : undefined} autoComplete={isNew ? "new-password" : "current-password"} className="field" />
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="button" disabled={busy}>{isNew ? "Create account" : "Sign in"}</button>
      <p>
        <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(""); }}>
          {isNew ? "I already have an account" : "Create an account instead"}
        </button>
      </p>
    </form>
  );
}
