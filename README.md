# PantryRefit

Import recipes from links or photos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Status:** slices 1 to 4 of the [plan](docs/architecture-plan.md). After signing in, you can:

- Add, view, edit and delete recipes, each with an optional picture
- Import a recipe from a link, then check and correct it before saving. This works on sites that publish schema.org recipe data, and respects `robots.txt`
- Track what is in your pantry, fridge and freezer, with the soonest expiry first. Items are marked when they expire within 7 days or have already expired (Eastern time)
- See what you have, partly have or are missing for each recipe
- Send missing ingredients and shortfalls to a shopping list, and tick them off

## How pantry matching works

- **Names must match.** Capitals, simple plurals and preparation words after a comma are ignored, so "onion, chopped" matches "Onions". "Rice" doesn't count as "long-grain rice", but the recipe page points it out.
- **Units convert only when the math is exact:** volume to volume (US measures) or weight to weight. Anything else, such as cups and packages, is marked "Check units".
- **Expired items don't count.**
- **Each recipe is checked on its own.** If two recipes both need your last 2 eggs, both show "Have".
- **The list doesn't update by itself.** After changing your pantry or recipe, press **Update shopping list** on the recipe page. Ticking an item doesn't add it to your pantry.

## Setup

You need [Node.js](https://nodejs.org) (the LTS version). PostgreSQL is downloaded with the project, and no API keys are needed.

1. Install the packages:
   ```bash
   npm install
   ```
2. Create your settings file with a random sign-in secret:
   ```bash
   sed "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=\"$(openssl rand -base64 32)\"|" .env.example > .env
   ```
3. Start the database and leave it running:
   ```bash
   npm run db:start
   ```
4. In a second terminal, create the tables, add demo data and start the app:
   ```bash
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
5. Open http://localhost:3000 and sign in with `demo@example.com` and `demo-password`.

After getting a newer version, run `npm install`, `npm run db:migrate` and `npm run db:seed`, then restart `npm run dev`. Seeding only adds demo data that is missing.

To use your own PostgreSQL instead, skip step 3, create `pantryrefit` and `pantryrefit_test` databases, and change the two database URLs in `.env`.

## Blocking a site from imports

`robots.txt` doesn't cover a site's written terms. If a site's terms forbid importing, add its address to `src/lib/import/blocked-sites.ts`. Site photos and descriptions are never copied, because they are usually copyrighted.

## Checks

With the database running:

```bash
npm run check   # lint, types and tests
npm run build
```
