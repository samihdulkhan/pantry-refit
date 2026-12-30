-- CreateEnum
CREATE TYPE "NutritionRuleKind" AS ENUM ('MAX_PER_SERVING', 'MAX_PER_DAY', 'ALLERGEN', 'AVOID');

-- CreateTable
CREATE TABLE "Ingredient" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[],
    "category" TEXT,
    "gramsPerMl" DOUBLE PRECISION,
    "gramsPerPiece" DOUBLE PRECISION,
    "fdcId" INTEGER,
    "foodName" TEXT,
    "calories" DOUBLE PRECISION,
    "protein" DOUBLE PRECISION,
    "carbs" DOUBLE PRECISION,
    "fat" DOUBLE PRECISION,
    "lookedUpAt" TIMESTAMP(3),
    "allergens" TEXT[],
    "allergensVerified" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NutritionRule" (
    "id" TEXT NOT NULL,
    "kind" "NutritionRuleKind" NOT NULL,
    "target" TEXT NOT NULL,
    "amount" INTEGER,
    "userId" TEXT NOT NULL,

    CONSTRAINT "NutritionRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Ingredient_key_key" ON "Ingredient"("key");

-- CreateIndex
CREATE UNIQUE INDEX "NutritionRule_userId_kind_target_key" ON "NutritionRule"("userId", "kind", "target");

-- AddForeignKey
ALTER TABLE "NutritionRule" ADD CONSTRAINT "NutritionRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

