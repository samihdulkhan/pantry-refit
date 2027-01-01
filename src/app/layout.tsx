import type { Metadata } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/sign-out-button";
import { getUser } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "PantryRefit",
  description: "Refit recipes to your pantry and nutrition goals.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  return (
    <html lang="en">
      <body className="bg-stone-50 text-stone-900">
        <header className="border-b border-stone-300 bg-white">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <Link href="/" className="text-lg font-semibold">PantryRefit</Link>
            {user && (
              <nav className="flex flex-wrap gap-x-4 gap-y-1">
                <Link href="/recipes" className="link">Recipes</Link>
                <Link href="/pantry" className="link">Pantry</Link>
                <Link href="/use-soon" className="link">Use soon</Link>
                <Link href="/shopping" className="link">Shopping</Link>
                <Link href="/stores" className="link">Stores</Link>
                <Link href="/settings" className="link">Settings</Link>
                <SignOutButton />
              </nav>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
