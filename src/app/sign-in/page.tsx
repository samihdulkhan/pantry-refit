import { redirect } from "next/navigation";
import { SignInForm } from "@/components/sign-in-form";
import { getUser } from "@/lib/session";

export default async function SignInPage() {
  if (await getUser()) redirect("/recipes");
  return <SignInForm />;
}
