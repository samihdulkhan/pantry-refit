import type { Metadata } from "next";
import Link from "next/link";
import { ClearCheckedButton } from "@/components/clear-checked-button";
import { ShoppingItem } from "@/components/shopping-item";
import { amountText } from "@/lib/matching";
import { requireUser } from "@/lib/session";
import { listShoppingItems } from "@/lib/shopping-list";

export const metadata: Metadata = { title: "Shopping list - PantryRefit" };

export default async function ShoppingPage() {
  const user = await requireUser();
  const items = await listShoppingItems(user.id);
  const groups = Map.groupBy(items, (item) => item.recipeId);
  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Shopping list</h1>
        {items.some((item) => item.checked) && <ClearCheckedButton />}
      </div>
      {items.length === 0 && (
        <p>Nothing to buy yet. Open one of <Link href="/recipes" className="link">your recipes</Link> and add what is missing.</p>
      )}
      {items.some((item) => !item.checked) && <p className="mb-6"><Link href="/stores" className="link">Find nearby stores</Link></p>}
      <div className="space-y-6">
        {[...groups].map(([recipeId, group]) => (
          <section key={recipeId}>
            <h2 className="text-lg font-semibold wrap-anywhere">
              {recipeId ? <Link href={`/recipes/${recipeId}`} className="link">{group[0].recipe?.title}</Link> : "From deleted recipes"}
            </h2>
            <ul className="divide-y divide-stone-300">
              {group.map((item) => (
                <ShoppingItem key={item.id} id={item.id} name={item.name} amount={amountText(item.amount ?? "", item.unit ?? "")} note={item.note} checked={item.checked} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
