import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";

export default async function HomePage() {
  if (await getUser()) redirect("/recipes");
  return (
    <>
      <h1 className="text-3xl font-semibold">Cook with what you have</h1>
      <p className="my-4">Keep your recipes in one place. Pantry matching and shopping lists are coming next.</p>
      <Link href="/sign-in" className="button">Sign in or create an account</Link>
    </>
  );
}
