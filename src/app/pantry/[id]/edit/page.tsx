import { notFound } from "next/navigation";
import { PantryForm } from "@/components/pantry-form";
import { getPantryItem } from "@/lib/pantry";
import { requireUser } from "@/lib/session";

export default async function EditPantryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const item = await getPantryItem(user.id, (await params).id);
  if (!item) notFound();
  return <PantryForm id={item.id} initial={item} />;
}
