"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) return;
    router.replace("/");
    // Clear the previous user's pages from the browser's cache.
    router.refresh();
  }
  return <button type="button" className="link" onClick={signOut}>Sign out</button>;
}
