import { ImportForm } from "@/components/import-form";
import { requireUser } from "@/lib/session";

export default async function ImportRecipePage() {
  await requireUser();
  return <ImportForm />;
}
