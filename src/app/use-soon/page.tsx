import type { Metadata } from "next";
import Link from "next/link";
import { daysLeftText, expiryStatus, formatDate, today } from "@/lib/expiry";
import { requireUser } from "@/lib/session";
import { getUseSoon } from "@/lib/use-soon";

export const metadata: Metadata = { title: "Use it soon - PantryRefit" };

function DaysLeft({ days }: { days: number }) {
  return <strong className={days < 0 ? "text-red-700" : days <= 7 ? "text-amber-800" : "font-medium"}>{daysLeftText(days)}</strong>;
}

export default async function UseSoonPage() {
  const user = await requireUser();
  const currentDate = today();
  const { items, recipes } = await getUseSoon(user.id, currentDate);
  const expiring = items.some((item) => expiryStatus(item.expiresOn, currentDate) !== null);
  return (
    <div className="space-y-8 wrap-anywhere">
      <h1 className="text-2xl font-semibold">Use it soon</h1>
      <section>
        <h2 className="mb-2 text-xl font-semibold">Expiring first</h2>
        {items.length === 0 && <p>Nothing in your pantry has an expiry date.</p>}
        <ul className="divide-y divide-stone-300">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="text-sm text-stone-600">{item.amount}</p>
              </div>
              <p className="shrink-0 text-right text-sm">
                <DaysLeft days={item.days} />
                <span className="block text-stone-600">{formatDate(item.expiresOn)}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-xl font-semibold">Recipes that use them</h2>
        {recipes.length === 0 ? (
          <p>{expiring ? "None of your saved recipes use your expiring items." : "Nothing in your pantry has expired or expires within 7 days, so there are no recipes to rank."}</p>
        ) : (
          <>
            <p className="text-sm text-stone-600">
              Each ingredient scores 3 points if its pantry item has expired or has up to 2 days left, 2 points for 3 to 5 days, and 1 point for 6 to 7 days.
            </p>
            {recipes.some(({ uses }) => uses.some(({ days }) => days < 0)) && (
              <p className="mt-2 text-sm text-stone-600">Expired items score here, but recipe pages don&apos;t count them as stock. Check them before you cook.</p>
            )}
            <ol className="divide-y divide-stone-300">
              {recipes.map((recipe) => (
                <li key={recipe.id} className="py-3">
                  <Link href={`/recipes/${recipe.id}`} className="link font-medium">{recipe.title}</Link>
                  <p className="text-sm text-stone-600">
                    Score {recipe.score}, {recipe.matched} matched {recipe.matched === 1 ? "ingredient" : "ingredients"}
                  </p>
                  <ul className="mt-1 text-sm">
                    {recipe.uses.map(({ ingredient, item, days }, index) => (
                      <li key={index}>{ingredient}: uses your {item}, <DaysLeft days={days} /></li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
