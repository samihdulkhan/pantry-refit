import type { ImportKind } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { today } from "@/lib/expiry";
import { DAILY_PHOTO_IMPORTS } from "@/lib/import/photo-rules";
import { DAILY_VIDEO_IMPORTS } from "@/lib/import/video-rules";

const LIMITS: Record<ImportKind, number> = { PHOTO: DAILY_PHOTO_IMPORTS, VIDEO: DAILY_VIDEO_IMPORTS };

/**
 * Counts one import, and returns false if the user has none of that kind left on that day.
 * A single statement, so imports sent at the same moment can't slip past the limit.
 */
export async function takeImport(userId: string, kind: ImportKind, day = today()) {
  const changed = await db.$executeRaw`
    INSERT INTO "ImportCount" AS saved ("userId", "kind", "day", "count") VALUES (${userId}, ${kind}::"ImportKind", ${day}::date, 1)
    ON CONFLICT ("userId", "kind") DO UPDATE
      SET "count" = CASE WHEN saved."day" = EXCLUDED."day" THEN saved."count" + 1 ELSE 1 END, "day" = EXCLUDED."day"
      WHERE saved."day" <> EXCLUDED."day" OR saved."count" < ${LIMITS[kind]}`;
  return changed === 1;
}

/** Gives an import back when it failed through no fault of the user. */
export async function returnImport(userId: string, kind: ImportKind, day = today()) {
  await db.importCount.updateMany({
    where: { userId, kind, day: new Date(day), count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}
