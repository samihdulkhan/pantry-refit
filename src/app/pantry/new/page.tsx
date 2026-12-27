import { PantryForm } from "@/components/pantry-form";
import { requireUser } from "@/lib/session";

export default async function NewPantryItemPage() {
  await requireUser();
  return <PantryForm />;
}
