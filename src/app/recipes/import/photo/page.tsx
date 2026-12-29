import Link from "next/link";
import { connection } from "next/server";
import { PhotoImportForm } from "@/components/photo-import-form";
import { canReadPhotos } from "@/lib/import/read-photo";
import { requireUser } from "@/lib/session";

export default async function ImportPhotoPage() {
  await connection();
  await requireUser();
  if (canReadPhotos()) return <PhotoImportForm />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Import from a photo</h1>
      <p>Photo import isn&apos;t set up yet. It needs a key for the AI service, which the README explains.</p>
      <Link href="/recipes/new" className="link">Add by hand instead</Link>
    </div>
  );
}
