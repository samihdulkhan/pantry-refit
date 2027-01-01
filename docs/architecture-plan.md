# PantryRefit architecture plan

**Recommendation:** version one covers recipes → pantry → import (link, photo or video) with review → shopping list → nearby store directory → nutrition → refit. Live store prices and stock, basket comparison, cultural adaptation and receipt audits come later.

**Shape:** one Next.js app. Pages read the database directly; the API routes below handle changes and outside services. Every query is limited to the signed-in user.

## 1. Database schema
Version one:
- **User**, plus the sign-in library's session tables
- **Ingredient** (shared list, added by the nutrition slice; pantry matching compares names without it): name, aliases, category, grams per ml, grams per piece, USDA food ID, nutrients per 100 g, allergen tags, and whether other allergens can be ruled out. Filled from a starter list in `src/data` and from USDA lookups
- **Recipe**: user, title, description, servings, time (as written), steps, source URL, cuisine, `parentRecipeId` (a refit is saved as a copy; the original stays intact)
- **RecipePhoto**: recipe, JPEG data (one optional picture per recipe, kept until the user removes it; separate from import photos)
- **RecipeIngredient**: recipe, original text, quantity, unit. Nutrition finds the ingredient by name when the page opens, so nothing is linked
- **ImportCount**: user, kind (photo or video), day, count, for the daily limits. There is no import table: drafts stay in the browser until they are saved
- **PantryItem**: user, name, quantity (typed and rounded), unit, location, expiry date. The ingredient link and `isLeftover` are added by the slices that need them
- **NutritionRule**: user, kind (most per serving, most per day, allergen, avoid), target (such as calories or peanuts), amount
- **ShoppingItem**: user, name, amount, unit, note, source recipe, checked. One list per user, so there is no separate list table
- **User** additions with the store slice: last ZIP code and search radius in miles. An exact location is never saved
- No **Store** table: the directory is files in the project (`src/data`), from OpenStreetMap and the US Census, with hours checked by hand for local stores

Later:
- **StoreProduct**, **PriceSnapshot** (price, stock status, source, time checked)
- **Receipt**, **ReceiptLine** (raw text, matched ingredient, quantity, price)

## 2. Pages
Version one:
- `/` landing and sign-in; `/recipes` saved recipes; `/use-soon` expiring items and the recipes that use them
- `/recipes/import` paste a link, `/recipes/import/photo` upload a photo, or `/recipes/import/video` paste a video link, then review and correct the draft
- `/recipes/[id]` recipe, pantry match, nutrition; `/recipes/[id]/refit` scale and swap, before/after, save as a copy
- `/pantry` stock and expiry dates; `/shopping` missing ingredients; `/stores` nearby stores; `/settings` nutrition rules, location and radius

Later: `/stores/compare`, `/receipts`, `/receipts/[id]`

## 3. API routes
Version one:
- `POST /api/imports` (link), `POST /api/imports/photo` (photo) and `POST /api/imports/video` (video link or pasted text). Each returns a draft and saves nothing
- `POST /api/recipes` (manual entry), `PATCH|DELETE /api/recipes/[id]`, `GET /api/recipes/[id]/photo`
- `POST /api/recipes/[id]/refit` (preview, saves no recipe), `POST /api/recipes/[id]/refit/save` (works it out again and saves a copy)
- `POST /api/pantry`, `PATCH|DELETE /api/pantry/[id]`
- `PUT /api/nutrition-rules`
- `POST /api/shopping-list/from-recipe`, `PATCH|DELETE /api/shopping-list/items/[id]`, `DELETE /api/shopping-list/checked`
- `POST /api/stores/nearby` (ZIP code or location, plus miles; a POST keeps locations out of logs), `DELETE /api/stores/saved-zip`

Later: `POST /api/baskets/compare`, `POST /api/recipes/[id]/adapt`, `POST /api/receipts`, `PATCH /api/receipts/[id]`

## 4. Build order
Each slice works from screen to database, has tests, and is usable before the next begins.
1. **Foundation:** sign in, type in a recipe by hand, save it, view it
2. **Pantry:** add, edit and delete stock; soonest expiry first, with expired and expiring labels
3. **Link import:** read the page's built-in recipe data (schema.org), then review and save
4. **Shopping list:** match pantry stock to a recipe, show have / partial / missing / check units, send missing ingredients and shortfalls to a list, check them off
5. **Store directory:** Walmart Cypress Parkway, Aldi, Publix and Sprouts around Poinciana and Kissimmee, Florida. Show distance, hours, and retailer search links for missing ingredients. No price or stock claims
6. **Photo and video import:** AI fills the same review screen, with a daily limit per user. Photos and videos are never stored. Videos come from YouTube, TikTok and Instagram Reels; the page text, creator's comments, speech and on-screen text are copied separately, and conflicts are left for the user
7. **Nutrition:** USDA data, rules, warnings on recipes
8. **Refit:** scale servings, swap ingredients, save as a copy
9. **Use it soon:** rank recipes by expiring items (marking leftovers isn't built). **Version one ends here.**
10. **Live prices and stock:** one provider, then basket comparison
11. **Receipts:** photo → review → pantry update and price check
12. **Cultural adaptation:** suggestions that keep a dish's defining ingredients and explain each swap

## 5. Risks
- **Import accuracy:** sites omit recipe data or block requests, and AI can misread "1/2" as "12". Never auto-save; show the original beside the draft; flag low-confidence lines; test against about 30 real links (and photos in slice 6).
- **Link safety:** a pasted URL could target private servers. Block internal addresses, check redirects, cap size and time.
- **Site terms:** `robots.txt` can allow what a site's terms forbid. Import one page per request, keep it private with its source link, never copy photos or descriptions, and check major sites' terms before a public launch.
- **Nutrition data:** "1 cup chopped onion" needs a weight guess. Show totals as estimates, with how many ingredients were counted.
- **Allergies:** a missed match could hurt someone. Unknown ingredients show "can't verify", never "safe". Fixed rules make this check, not AI.
- **USDA limits:** 1,000 requests per hour by default, so save each lookup in our database.
- **Store inventory (biggest risk):** no free source covers every chain.
  - Kroger's API reportedly offers prices by store, but Kroger has only one Florida store (Harris Teeter, Fernandina Beach), with a second planned for 2027.
  - I found no public Publix API. Instacart's looks like the best Florida fit; its access terms and price data need checking before slice 10.
  - Never claim an item is in stock without a source and last checked time. No scraping.
- **Location privacy:** ask only when store search is used, allow a ZIP code instead, and let users delete it.
- **Video platforms (slice 6):** only YouTube has an official way in. TikTok and Instagram go through Apify, for personal use only; both sites forbid automated copying without permission, so this must be off before a public launch. Private or blocked videos fall back to pasted text.
- **AI cost and privacy (slice 6):** 10 photos and 5 videos a day per user. The app never stores photos. Anthropic normally deletes them within 30 days.

## 6. Out of scope for version one
- Live prices and stock, basket comparison, receipt audits, cultural adaptation (slices 10–12)
- Ordering or checkout, barcode scanning, native mobile apps
- Social features, shared households, meal-plan calendars
- Medical diet advice, languages other than English

## Decisions
- Live prices and stock wait until after version one. A simple store directory comes right after the shopping list.
- Photo and video import are in version one, each with a daily limit per user. Every import goes through review before saving.
- Florida first: Poinciana and Kissimmee. Search uses a radius around the user's location.
