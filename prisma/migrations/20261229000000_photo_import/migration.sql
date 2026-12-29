-- AlterTable
ALTER TABLE "Recipe" ADD COLUMN     "time" TEXT;

-- CreateTable
CREATE TABLE "PhotoImportCount" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "PhotoImportCount_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "PhotoImportCount" ADD CONSTRAINT "PhotoImportCount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

