import { db } from "@/lib/db";
import { today } from "@/lib/expiry";
import { DAILY_PHOTO_IMPORTS } from "@/lib/import/photo-rules";

/**
 * Counts one photo import, and returns false if the user has none left on that day.
 * A single statement, so imports sent at the same moment can't slip past the limit.
 */
export async function takePhotoImport(userId: string, day = today()) {
  const changed = await db.$executeRaw`
    INSERT INTO "PhotoImportCount" AS saved ("userId", "day", "count") VALUES (${userId}, ${day}::date, 1)
    ON CONFLICT ("userId") DO UPDATE
      SET "count" = CASE WHEN saved."day" = EXCLUDED."day" THEN saved."count" + 1 ELSE 1 END, "day" = EXCLUDED."day"
      WHERE saved."day" <> EXCLUDED."day" OR saved."count" < ${DAILY_PHOTO_IMPORTS}`;
  return changed === 1;
}

/** Gives an import back when the photo could not be read through no fault of the user. */
export async function returnPhotoImport(userId: string, day = today()) {
  await db.photoImportCount.updateMany({
    where: { userId, day: new Date(day), count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}
