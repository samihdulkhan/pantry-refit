import type { Metadata } from "next";
import Link from "next/link";
import { DeleteButton } from "@/components/delete-button";
import { expiryStatus, formatDate, today } from "@/lib/expiry";
import { listPantryItems } from "@/lib/pantry";
import { LOCATIONS } from "@/lib/pantry-input";
import { parseAmount } from "@/lib/recipe-input";
import { requireUser } from "@/lib/session";
import { displayUnit } from "@/lib/units";

export const metadata: Metadata = { title: "Pantry - PantryRefit" };

export default async function PantryPage() {
  const user = await requireUser();
  const items = await listPantryItems(user.id);
  const currentDate = today();
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your pantry</h1>
        <Link href="/pantry/new" className="button">Add item</Link>
      </div>
      {items.length === 0 && <p>Nothing here yet. Add what you have at home.</p>}
      <ul className="divide-y divide-stone-300">
        {items.map((item) => {
          const status = expiryStatus(item.expiresOn, currentDate);
          return (
            <li key={item.id} className="flex items-center justify-between gap-4 py-3">
              <div className="wrap-anywhere">
                <p className="font-medium">{item.name}</p>
                <p className="text-sm text-stone-600">
                  {[item.quantity, displayUnit(item.unit, parseAmount(item.quantity))].filter(Boolean).join(" ")}, {LOCATIONS[item.location].toLowerCase()}
                </p>
                <p className="text-sm text-stone-600">
                  {status === "expired" && <strong className="text-red-700">Expired: </strong>}
                  {status === "soon" && <strong className="text-amber-800">Expires soon: </strong>}
                  {item.expiresOn ? `${status ? "" : "Expires "}${formatDate(item.expiresOn)}` : "No expiry date"}
                </p>
              </div>
              <div className="flex shrink-0 gap-4">
                <Link href={`/pantry/${item.id}/edit`} className="link" aria-label={`Edit ${item.name}`}>Edit</Link>
                <DeleteButton url={`/api/pantry/${item.id}`} name={item.name} returnTo="/pantry" />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
