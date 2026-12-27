import "dotenv/config";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays, today } from "@/lib/expiry";
import { createPantryItem } from "@/lib/pantry";
import { pantryInputSchema } from "@/lib/pantry-input";
import { recipeInputSchema } from "@/lib/recipe-input";
import { createRecipe } from "@/lib/recipes";

const demo = { name: "Demo Cook", email: "demo@example.com", password: "demo-password" };

const recipes = [
  {
    title: "Black Beans and Rice",
    servings: 4,
    ingredients: [
      { amount: "1", unit: "cup", name: "long-grain rice" },
      { amount: "2", unit: "cups", name: "water" },
      { amount: "1", unit: "tbsp", name: "olive oil" },
      { amount: "1", unit: "", name: "onion, chopped" },
      { amount: "2", unit: "cans", name: "black beans, drained" },
      { amount: "", unit: "", name: "salt to taste" },
    ],
    steps: [
      "Simmer the rice in the water, covered, until tender.",
      "Cook the onion in the oil until soft.",
      "Add the beans, heat through, and season. Serve over the rice.",
    ],
  },
  {
    title: "Spinach Omelet",
    servings: 1,
    ingredients: [
      { amount: "2", unit: "", name: "eggs" },
      { amount: "1 1/2", unit: "cups", name: "spinach" },
      { amount: "1/4", unit: "cup", name: "shredded cheese" },
      { amount: "1", unit: "tsp", name: "butter" },
    ],
    steps: [
      "Wilt the spinach in the butter, then set it aside.",
      "Pour in the beaten eggs and cook until fully set.",
      "Add the spinach and cheese, then fold.",
    ],
  },
];

// Expiry dates count from the day the demo data is loaded.
const pantry = [
  { name: "Spinach", quantity: "1", unit: "package", location: "FRIDGE", expiresInDays: -1 },
  { name: "Eggs", quantity: "6", unit: "", location: "FRIDGE", expiresInDays: 3 },
  { name: "Shredded cheese", quantity: "8", unit: "oz", location: "FRIDGE", expiresInDays: 21 },
  { name: "Frozen corn", quantity: "1 1/2", unit: "lb", location: "FREEZER", expiresInDays: 180 },
  { name: "Long-grain rice", quantity: "2", unit: "lb", location: "PANTRY", expiresInDays: null },
];

async function main() {
  // The demo password is public, so this account must only exist on a local database.
  const host = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("Demo data can only be added to a local database.");

  const existing = await db.user.findUnique({ where: { email: demo.email } });
  const userId = existing?.id ?? (await auth.api.signUpEmail({ body: demo })).user.id;

  if ((await db.recipe.count({ where: { userId } })) === 0) {
    for (const recipe of recipes) await createRecipe(userId, recipeInputSchema.parse(recipe));
  }
  if ((await db.pantryItem.count({ where: { userId } })) === 0) {
    for (const { expiresInDays, ...item } of pantry) {
      const expiresOn = expiresInDays === null ? null : addDays(today(), expiresInDays);
      await createPantryItem(userId, pantryInputSchema.parse({ ...item, expiresOn }));
    }
  }
  console.log(`Demo data is ready. Sign in as ${demo.email} with password ${demo.password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
