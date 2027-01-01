# PantryRefit

## Product
Import recipes from links, photos or videos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Target user:** home cooks who want to use what they already have, follow nutrition or allergy restrictions, and buy only what is missing. First area: Poinciana and Kissimmee, Florida.

## Stack
Next.js (App Router), TypeScript, PostgreSQL, Prisma, Tailwind CSS. Sign-in uses Better Auth; tests use Vitest.

## Architecture
Full plan: `docs/architecture-plan.md`. If it and this file disagree, ask.
- One Next.js app. Pages read the database directly; API routes handle changes and outside services.
- `src/lib` holds the logic, `src/app` holds pages and routes, `prisma` holds the schema, migrations and seed data.
- Recipe database access goes through `src/lib/recipes.ts` and pantry access through `src/lib/pantry.ts`. Every function there takes the signed-in user's ID.
- Link import lives in `src/lib/import`. Fetch outside pages only through `fetchPage`, which blocks internal addresses and respects `robots.txt`. Drafts are not stored until the user saves.
- Photo import (`src/lib/import/read-photo.ts`): the AI only copies text, and `parseIngredient` splits it. Never store or log the photo or draft. Check files with `checkPhoto` and count them with `takeImport` before calling the AI.
- Video import: `video-link.ts` recognizes links, `youtube.ts` and `apify.ts` fetch, `read-video.ts` has the AI copy each source separately, and `merge-sources.ts` compares them with fixed rules. On a conflict the field stays empty and every version is shown. Never store or log the video, its text or the draft. Delete Apify's copy after every run, even a failed one.
- YouTube only through Google's official API and Gemini. TikTok and Instagram through Apify is an exception to the `robots.txt` rule that the user chose for personal use. It must be off (no `APIFY_API_TOKEN`) before the app is opened to the public.
- Never copy a site's photos or description. Keep unclear ingredient lines whole instead of guessing.
- Pantry matching (`src/lib/matching.ts`) uses fixed rules. Convert only volume to volume or weight to weight, and show it; flag everything else. Similar names are pointed out, never counted.
- Shopping list access goes through `src/lib/shopping-list.ts`, with the signed-in user's ID. Ticking an item never changes the pantry.
- The store directory is files in `src/data`, not a table. Store search is `src/lib/stores.ts`. Show hours only from `checked-stores.ts`, each with a source and date. Never save or log an exact location.
- Nutrition lives in `src/lib/nutrition`. `ingredients.ts` finds each ingredient in the shared `Ingredient` table and asks USDA (`usda.ts`) at most once about each. `grams.ts` and `totals.ts` never guess: what can't be converted isn't counted, and the reason is shown.
- The starter list is `src/data/ingredients.ts`. Take food IDs and weights from USDA only, tag allergens by hand, and set `varies` on any food made from several ingredients. The `Ingredient` table is shared, so never put user information in it.
- Warnings (`warnings.ts`) say "can't verify" for anything unknown. "None found" needs every ingredient verified. Never write "safe" or "allergen free".
- Nutrition rule access goes through `src/lib/nutrition/rules.ts`, with the signed-in user's ID.
- Expiry dates have no time. "Today" is Eastern time for now (`src/lib/expiry.ts`).
- A refit is saved as a copy with `parentRecipeId`; the original recipe is never changed. The logic is in `src/lib/refit`. Preview saves no recipe, and saving works everything out again from the original, never from amounts sent by the browser.
- Scaling (`scale.ts`) uses whole-number fractions. Change a unit only when it is exact, mark rounded amounts, and say what wasn't scaled. Never suggest a substitute or its amount.
- Use it soon (`src/lib/use-soon.ts`) ranks recipes by fixed points and matches only through `matchPantry`. Expired items score there, but never count as stock anywhere else.
- Add database tables only in the slice that needs them.

## Build order
1. Foundation: sign in; type in, save, list and view recipes
2. Pantry stock with expiry dates
3. Link import with review
4. Recipe matching, then a shopping list of missing ingredients
5. Store directory for Poinciana and Kissimmee: Walmart Cypress Parkway, Aldi, Publix and Sprouts, with distance, hours and retailer search links
6. Photo import and video import with AI, each with a daily limit per user
7. Nutrition data, rules and warnings
8. Refit: scale, swap, save as a copy
9. Use it soon (end of version one)
10. Live prices, stock and basket comparison
11. Receipt audits
12. Cultural adaptation

Build one vertical slice at a time, from screen to database. Do not start the next slice until the user says so.

Do not build ahead: no tables, pages, packages or placeholder code for later slices.

## Rules that must never be broken
- Never invent nutrition values, prices, or store stock. Each needs a source and a confidence label.
- Never claim an item is in stock without a source and a last checked time.
- Every imported recipe must go through user review before it is saved.
- Private data (recipes, pantry, receipts, photos, nutrition rules) must be tied to the signed-in user. Take the user ID from the session, never from the request.
- If a record belongs to someone else, respond as if it does not exist (404).
- Allergy checks use fixed rules, not AI. Unknown ingredients say "can't verify", never "safe".
- Photo and video imports need a daily limit per user. Delete uploaded photos after review, and temporary video as soon as it is read.
- Store search covers Florida first. The store directory never claims or hints that an item is in stock; it only links to the retailer's own search.

## Coding rules
- Keep each change small enough to review as one diff.
- Keep TypeScript strict. Avoid `any`.
- Validate all outside input with Zod on the server, even if the form already checks it.
- Keep the ingredient text the user entered alongside the parsed amounts.
- Change the database only through Prisma migrations. Never edit a migration that has been pushed.
- Keep secrets in `.env`, never in git. Add new variables to `.env.example`.
- Ask before adding a paid service or a large dependency.

## Testing rules
- Before saying a slice is done, run `npm run check` (lint, types, tests) and `npm run build`. Report failures honestly.
- Every feature that touches private data needs a test showing another user cannot reach it.
- Tests use the separate `pantryrefit_test` database, never development data.
- Tests must not call real outside services. Use saved samples. `tests/setup.ts` replaces every key and address.

## Commands
- `npm run db:start` starts the local database (leave it running)
- `npm run db:migrate` applies migrations; `npm run db:seed` loads demo data
- `npm run dev` starts the app
- `npm test` runs the tests (the database must be running)
