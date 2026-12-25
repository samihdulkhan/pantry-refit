# PantryRefit architecture plan

**Recommendation:** version one covers import → review → save → pantry → refit → shopping list. Live store prices, basket comparison, cultural adaptation and receipt audits come later. The README is already updated (not committed).

**Shape:** one Next.js app. Pages read the database directly; the API routes below handle changes and outside services. Every query is limited to the signed-in user.

## 1. Database schema
Version one:
- **User**, plus the sign-in library's session tables
- **Ingredient** (shared list): name, aliases, category, grams per ml, grams per piece, USDA food ID, nutrients per 100 g, allergen tags
- **Recipe**: user, title, servings, steps, source URL, cuisine, `parentRecipeId` (a refit is saved as a copy; the original stays intact)
- **RecipeIngredient**: recipe, original text, quantity, unit, optional ingredient link, match confidence, optional flag
- **RecipeImport**: user, type (link/photo), source, raw result, draft JSON, status (processing/needs review/saved/failed), error
- **PantryItem**: user, ingredient, quantity, unit, location, expiry date, `isLeftover`
- **NutritionRule**: user, kind (allergen/avoid/min/max), target (such as peanut or sodium), amount per serving
- **ShoppingList** and **ShoppingListItem**: ingredient, quantity needed, source recipe, checked

Later:
- **Store**, **StoreProduct**, **PriceSnapshot** (price, stock status, source, time checked)
- **Receipt**, **ReceiptLine** (raw text, matched ingredient, quantity, price)

## 2. Pages
Version one:
- `/` landing and sign-in; `/recipes` saved recipes, with a "use it soon" sort
- `/recipes/import` paste a link or upload a photo; `/recipes/import/[id]` review and correct the draft
- `/recipes/[id]` recipe, pantry match, nutrition; `/recipes/[id]/refit` scale and swap, before/after
- `/pantry` stock and expiry dates; `/shopping` missing ingredients; `/settings` nutrition rules

Later: `/stores/compare`, `/receipts`, `/receipts/[id]`

## 3. API routes
Version one:
- `POST /api/imports`, `GET|PATCH /api/imports/[id]`, `POST /api/imports/[id]/confirm`
- `POST /api/recipes` (manual entry), `PATCH|DELETE /api/recipes/[id]`
- `POST /api/recipes/[id]/refit` (preview), `POST /api/recipes/[id]/refit/save`
- `GET /api/ingredients?q=` (search)
- `POST /api/pantry`, `PATCH|DELETE /api/pantry/[id]`
- `PUT /api/nutrition-rules`
- `POST /api/shopping-list/from-recipe`, `PATCH|DELETE /api/shopping-list/items/[id]`

Later: `GET /api/stores/nearby`, `POST /api/baskets/compare`, `POST /api/recipes/[id]/adapt`, `POST /api/receipts`, `PATCH /api/receipts/[id]`

## 4. Build order
Each slice works from screen to database, has tests, and is usable before the next begins.
1. **Foundation:** sign in, type in a recipe by hand, save it, view it
2. **Link import:** read the page's built-in recipe data (schema.org), then review and save
3. **Pantry:** add stock, match it to a recipe, show have / missing / unsure
4. **Shopping list:** send missing ingredients to a list, check them off
5. **Photo import:** an AI vision model fills the same review screen
6. **Nutrition:** USDA data, rules, warnings on recipes
7. **Refit:** scale servings, swap ingredients, save as a copy
8. **Use it soon:** rank recipes by expiring items and leftovers. **Version one ends here.**
9. **Stores:** nearby stores and prices from one provider, then basket comparison
10. **Receipts:** photo → review → pantry update and price check
11. **Cultural adaptation:** suggestions that keep a dish's defining ingredients and explain each swap

## 5. Risks
- **Import accuracy:** sites omit recipe data or block requests, and AI can misread "1/2" as "12". Never auto-save; show the original beside the draft; flag low-confidence lines; test against about 30 real links and photos.
- **Link safety:** a pasted URL could target private servers. Block internal addresses, check redirects, cap size and time.
- **Nutrition data:** "1 cup chopped onion" needs a weight guess. Show totals as estimates, with how many ingredients were counted.
- **Allergies:** a missed match could hurt someone. Unknown ingredients show "can't verify", never "safe". Fixed rules make this check, not AI.
- **USDA limits:** 1,000 requests per hour by default, so save each lookup in our database.
- **Store inventory (biggest risk):** no free source covers every chain.
  - Kroger's API reportedly offers prices by store, but Kroger has only one Florida store (Harris Teeter, Fernandina Beach), with a second planned for 2027.
  - I found no public Publix API. Instacart's looks like the best Florida fit; its access terms and price data need checking before slice 9.
  - Show "last checked" times and never promise an item is in stock. No scraping.
- **AI cost and privacy:** set a daily import limit per user; delete photos after review.

## 6. Out of scope for version one
- Live prices and stock, basket comparison, receipt audits, cultural adaptation (slices 9–11)
- Ordering or checkout, barcode scanning, native mobile apps
- Social features, shared households, meal-plan calendars
- Medical diet advice, languages other than English, video imports

## Questions for you
- Is it OK for store prices to wait until after version one? I recommend yes; the shopping list is useful without them.
- Is a small pay-per-use AI cost OK for photo import? If not, slice 5 moves to later.
- Which area should store search cover first? I assumed Florida.
