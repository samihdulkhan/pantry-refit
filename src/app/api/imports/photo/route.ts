import { auth } from "@/lib/auth";
import { checkPhoto, readUpload } from "@/lib/import/check-photo";
import { ImportError } from "@/lib/import/import-error";
import { returnPhotoImport, takePhotoImport } from "@/lib/import/photo-limit";
import { DAILY_PHOTO_IMPORTS } from "@/lib/import/photo-rules";
import { canReadPhotos, PhotoServiceError, readPhoto } from "@/lib/import/read-photo";

export const maxDuration = 60;

/** Takes one photo as the request body and returns a draft to review. Neither is stored. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Sign in to import recipes" }, { status: 401 });
  if (!canReadPhotos()) return Response.json({ error: "Photo import isn't set up yet." }, { status: 503 });

  try {
    const photo = await checkPhoto(await readUpload(request));
    if (!(await takePhotoImport(session.user.id))) {
      const error = `You've used all ${DAILY_PHOTO_IMPORTS} photo imports for today. Try again after midnight Eastern time, or add the recipe by hand.`;
      return Response.json({ error }, { status: 429 });
    }
    return Response.json(await readPhoto(photo));
  } catch (error) {
    if (error instanceof ImportError) return Response.json({ error: error.message }, { status: 422 });
    if (error instanceof PhotoServiceError) {
      await returnPhotoImport(session.user.id);
      return Response.json({ error: "Photos can't be read right now. This one didn't count toward your limit. Try again later." }, { status: 503 });
    }
    throw error;
  }
}
