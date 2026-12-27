import type { PantryItem } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { PantryInput } from "@/lib/pantry-input";
import { parseAmount } from "@/lib/recipe-input";

// Every function takes the signed-in user's ID so no item is reachable without its owner.

function toRow(input: PantryInput) {
  const quantity = parseAmount(input.quantity);
  if (quantity === null) throw new Error("Pantry input must be validated first");
  return {
    name: input.name,
    quantity,
    quantityText: input.quantity,
    unit: input.unit || null,
    location: input.location,
    expiresOn: input.expiresOn && new Date(input.expiresOn),
  };
}

function toItem(row: PantryItem): PantryInput & { id: string } {
  return {
    id: row.id,
    name: row.name,
    quantity: row.quantityText,
    unit: row.unit ?? "",
    location: row.location,
    expiresOn: row.expiresOn?.toISOString().slice(0, 10) ?? null,
  };
}

export async function createPantryItem(userId: string, input: PantryInput) {
  return toItem(await db.pantryItem.create({ data: { ...toRow(input), userId } }));
}

/** Soonest expiry first, then items with no expiry date. */
export async function listPantryItems(userId: string) {
  const rows = await db.pantryItem.findMany({
    where: { userId },
    orderBy: [{ expiresOn: { sort: "asc", nulls: "last" } }, { name: "asc" }, { id: "asc" }],
  });
  return rows.map(toItem);
}

export async function getPantryItem(userId: string, id: string) {
  const row = await db.pantryItem.findFirst({ where: { id, userId } });
  return row && toItem(row);
}

/** Returns false if the user has no such item. */
export async function updatePantryItem(userId: string, id: string, input: PantryInput) {
  const { count } = await db.pantryItem.updateMany({ where: { id, userId }, data: toRow(input) });
  return count > 0;
}

/** Returns false if the user has no such item. */
export async function deletePantryItem(userId: string, id: string) {
  const { count } = await db.pantryItem.deleteMany({ where: { id, userId } });
  return count > 0;
}
