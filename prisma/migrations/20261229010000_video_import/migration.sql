-- Counts photo and video imports apart. Renaming keeps the counts already saved.
CREATE TYPE "ImportKind" AS ENUM ('PHOTO', 'VIDEO');

ALTER TABLE "PhotoImportCount" RENAME TO "ImportCount";
ALTER TABLE "ImportCount" RENAME CONSTRAINT "PhotoImportCount_userId_fkey" TO "ImportCount_userId_fkey";

ALTER TABLE "ImportCount" ADD COLUMN "kind" "ImportKind" NOT NULL DEFAULT 'PHOTO';
ALTER TABLE "ImportCount" ALTER COLUMN "kind" DROP DEFAULT;

ALTER TABLE "ImportCount" DROP CONSTRAINT "PhotoImportCount_pkey";
ALTER TABLE "ImportCount" ADD CONSTRAINT "ImportCount_pkey" PRIMARY KEY ("userId", "kind");
