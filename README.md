# PantryRefit

Import recipes from links or photos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Status:** slices 1 to 6 of the [plan](docs/architecture-plan.md). After signing in, you can:

- Add, view, edit and delete recipes, each with an optional picture
- Import a recipe from a link, then check and correct it before saving. This works on sites that publish schema.org recipe data, and respects `robots.txt`
- Import a recipe from a photo (JPG, PNG or WebP, up to 10 MB), then check and correct it before saving. This needs an AI key, see [Photo import](#photo-import)
- Track what is in your pantry, fridge and freezer, with the soonest expiry first. Items are marked when they expire within 7 days or have already expired (Eastern time)
- See what you have, partly have or are missing for each recipe
- Send missing ingredients and shortfalls to a shopping list, and tick them off
- Find Walmart, Aldi, Publix and Sprouts stores near a Florida ZIP code or your location, with links that search each chain's own site for your list

## How pantry matching works

- **Names must match.** Capitals, simple plurals and preparation words after a comma are ignored, so "onion, chopped" matches "Onions". "Rice" doesn't count as "long-grain rice", but the recipe page points it out.
- **Units convert only when the math is exact:** volume to volume (US measures) or weight to weight. Anything else, such as cups and packages, is marked "Check units".
- **Expired items don't count.**
- **Each recipe is checked on its own.** If two recipes both need your last 2 eggs, both show "Have".
- **The list doesn't update by itself.** After changing your pantry or recipe, press **Update shopping list** on the recipe page. Ticking an item doesn't add it to your pantry.

## Setup

You need [Node.js](https://nodejs.org) (the LTS version). PostgreSQL is downloaded with the project. No API keys are needed, except for photo import.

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

## Photo import

Photos are read by Anthropic's Claude, which is a paid service. Without a key, everything else still works and the photo page says it isn't set up.

1. Create an account at [platform.claude.com](https://platform.claude.com), add credit and create an API key. Leave auto-reload off so it can't spend more than you added.
2. Put the key in `.env` as `ANTHROPIC_API_KEY`, then restart the app. Never put it in `.env.example` or commit it.

- **Cost:** an estimated 5 to 7 cents a photo. The model is set in `src/lib/import/read-photo.ts`.
- **Limit:** 10 photos a day for each user, starting again at midnight Eastern time. A photo counts once the AI has tried to read it, even if you cancel. Rejected files and AI outages don't count.
- **Nothing is guessed:** the AI only copies the text, and fixed rules split the amounts. Lines that are hard to read are kept whole and marked "Check this line".
- **Privacy:** the app never stores the photo or the draft. They stay in the browser tab until you save, cancel or leave. Anthropic receives the photo without its hidden details, such as location, and [normally deletes it within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).

## Store directory

The app never knows prices or what is in stock. It only links to each chain's own website.

- **Stores** are in `src/data/stores.json`, from [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors, [ODbL](https://opendatacommons.org/licenses/odbl/) license). To refresh them, run `npm run stores:update`, then `npm test`, and look over the changes.
- **Hours and missing stores** are in `src/data/checked-stores.ts`. Hours only show for stores checked by hand on the chain's own website, with the date. OpenStreetMap's hours are not used, because several were wrong.
- **ZIP codes** are in `src/data/florida-zips.json`, from the US Census Bureau's 2026 ZIP Code Tabulation Areas. PO box ZIP codes are not included.
- **Privacy:** the last ZIP code and distance are saved to the account until the user forgets them. An exact location is used for one search and never saved.

## Blocking a site from imports

`robots.txt` doesn't cover a site's written terms. If a site's terms forbid importing, add its address to `src/lib/import/blocked-sites.ts`. Site photos and descriptions are never copied, because they are usually copyrighted.

## Checks

With the database running:

```bash
npm run check   # lint, types and tests
npm run build
```
