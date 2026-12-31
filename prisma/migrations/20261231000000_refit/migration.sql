-- AlterTable
ALTER TABLE "Recipe" ADD COLUMN     "parentRecipeId" TEXT;

-- CreateIndex
CREATE INDEX "Recipe_parentRecipeId_idx" ON "Recipe"("parentRecipeId");

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_parentRecipeId_fkey" FOREIGN KEY ("parentRecipeId") REFERENCES "Recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;
