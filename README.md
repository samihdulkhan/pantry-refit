# PantryRefit

Import recipes from links, photos or videos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Status:** version one, slices 1 to 9 of the [plan](docs/architecture-plan.md). After signing in, you can:

- Add, view, edit and delete recipes, each with an optional picture
- Import a recipe from a link, then check and correct it before saving. This works on sites that publish schema.org recipe data, and respects `robots.txt`
- Import a recipe from a photo (JPG, PNG or WebP, up to 10 MB), then check and correct it before saving. This needs an AI key, see [Photo import](#photo-import)
- Import a recipe from a YouTube video, YouTube Short, TikTok or Instagram Reel, see where each part came from, and settle anything the sources disagree on before saving. This needs free keys, see [Video import](#video-import)
- Track what is in your pantry, fridge and freezer, with the soonest expiry first. Items are marked when they expire within 7 days or have already expired (Eastern time)
- See what expires soonest, and which of your recipes use it up. See [Use it soon](#use-it-soon)
- See what you have, partly have or are missing for each recipe
- Send missing ingredients and shortfalls to a shopping list, and tick them off
- See estimated calories, protein, carbs and fat for each recipe, set your own limits, allergens and excluded ingredients, and get warnings on recipes that break them. The values need a free key, see [Nutrition and warnings](#nutrition-and-warnings)
- Refit a recipe: change the servings, swap ingredients, compare before and after, and save the result as a copy. See [Refit](#refit)
- Find Walmart, Aldi, Publix and Sprouts stores near a Florida ZIP code or your location, with links that search each chain's own site for your list

## How pantry matching works

- **Names must match.** Capitals, simple plurals and preparation words after a comma are ignored, so "onion, chopped" matches "Onions". "Rice" doesn't count as "long-grain rice", but the recipe page points it out.
- **Units convert only when the math is exact:** volume to volume (US measures) or weight to weight. Anything else, such as cups and packages, is marked "Check units".
- **Expired items don't count,** except on the [Use it soon](#use-it-soon) page.
- **Each recipe is checked on its own.** If two recipes both need your last 2 eggs, both show "Have".
- **The list doesn't update by itself.** After changing your pantry or recipe, press **Update shopping list** on the recipe page. Ticking an item doesn't add it to your pantry.

## Setup

You need [Node.js](https://nodejs.org) (the LTS version). PostgreSQL is downloaded with the project. No API keys are needed, except for photo import, video import and nutrition values.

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

## Video import

Without keys, everything else still works and the video page says it isn't set up. Put each key in `.env`, then restart the app. Never put them in `.env.example` or commit them.

| Key | What it is for | Where to get it |
| --- | --- | --- |
| `GEMINI_API_KEY` | Reading any video or pasted text | [aistudio.google.com](https://aistudio.google.com/apikey) |
| `YOUTUBE_API_KEY` | YouTube links | [console.cloud.google.com](https://console.cloud.google.com): turn on "YouTube Data API v3", then create an API key |
| `APIFY_API_TOKEN` | TikTok and Instagram links | [console.apify.com](https://console.apify.com): Settings, then API & Integrations |

- **What is read:** the title, description or caption, the creator's own comments, the speech and the on-screen text. An Instagram Reel's on-screen text is only read if you ask, because it costs more. YouTube doesn't say which comment is pinned.
- **Nothing is guessed:** the AI copies each source separately, and fixed rules compare them. When sources disagree on an amount, the servings, the time or the steps, that field stays empty until you choose. 1 tbsp and 3 tsp count as the same.
- **Limit:** 5 videos a day for each user, starting again at midnight Eastern time. Pasted text counts too. Blocked videos and outages don't.
- **Size:** up to 30 minutes, and 50 MB for TikTok and Instagram.
- **Blocked videos:** private, deleted or restricted videos can't be read. Paste the caption or transcript instead.
- **Cost:** Gemini and YouTube are used on their free plans. Apify's free plan includes $5 of credit a month and stops when it runs out. A TikTok is estimated at 1 to 4 cents, a Reel at 5 cents per minute of speech, and a Reel's on-screen text at 10 to 30 cents.
- **Privacy:** the app never stores the video or the draft. A TikTok or Reel is held in memory while it is read, and Apify's copy is deleted before that. On Gemini's free plan, Google can use what it reads to improve its products, and people may review it.
- **Before opening the app to the public:** TikTok and Instagram don't allow automated copying without permission. Remove `APIFY_API_TOKEN` to turn those links off, and check YouTube's rules on storing its data.

## Nutrition and warnings

Values come from [USDA FoodData Central](https://fdc.nal.usda.gov) (public domain). Get a free key at [fdc.nal.usda.gov/api-key-signup](https://fdc.nal.usda.gov/api-key-signup), put it in `.env` as `USDA_API_KEY`, then restart the app. Without it, allergen and exclusion checks still work, but there are no totals.

- **Starter list:** `src/data/ingredients.ts` has common ingredients with their other names, USDA food IDs, weights and allergen tags. The IDs and weights are USDA's. The allergen tags were assigned by hand.
- **Other ingredients:** USDA is searched, and a food is only used when its name matches exactly. Its allergens stay "can't verify".
- **Lookups are saved:** USDA is asked about each ingredient once, including when it has no match. It allows about 1,000 requests an hour.
- **Totals are estimates:** weights such as grams and ounces convert exactly. Cups, spoons and pieces use a typical weight. Cans, packages and ingredients without an amount aren't counted. Bones, peel and shells are counted as food when given by weight, so those totals can be too high.
- **Limits:** one serving is compared with each limit. While any ingredient isn't counted, a limit that isn't already broken shows "can't verify".
- **Allergens:** the FDA's nine. Foods whose recipe depends on the brand, such as bread or broth, can't be verified beyond what they always contain. Wheat isn't gluten: barley and rye aren't flagged. Coconut isn't counted as a tree nut, so exclude it by name if you need to.
- **Never relied on alone:** fixed rules make these checks, not AI, and only the ingredient list is read. With an allergy, always read the labels.
- **Privacy:** USDA receives short ingredient names only. Your rules are only visible to you.

## Refit

Open a recipe and choose **Refit**. The preview saves no recipe, and the original is never changed.

- **Scaling is exact:** 1/3 cup doubled is 2/3 cup. An amount with no clean fraction is rounded and marked "about".
- **Units change only when the result is exact and easier to measure,** such as 1/8 cup to 2 tbsp. This covers teaspoons, tablespoons and cups, and ounces and pounds.
- **Not scaled:** ingredients to taste or without one clear amount, such as "2 to 3 eggs". Numbers inside an ingredient's name don't change either. The preview says so.
- **Swaps:** you choose the replacement and its amount for the original servings. The app doesn't suggest substitutes or check whether a swap will cook well.
- **Nutrition change:** shows "can't verify" when a swapped ingredient isn't counted, because the totals would look lower than they are.
- **Steps are copied as they are,** including any amounts, times and pan sizes. Steps that may mention a swapped ingredient are pointed out.
- **The copy** keeps the picture, description, time and source link, and links to the original. It stays if the original is deleted.

## Use it soon

Lists pantry items that have an expiry date, expired ones first, then ranks your saved recipes by how well they use them up.

- **Points:** each matched ingredient scores by the days left on its pantry item. Expired or up to 2 days left is 3 points, 3 to 5 days is 2, and 6 to 7 days is 1. Anything else is 0, and recipes that score 0 aren't shown.
- **Ties** go to the recipe with more matched ingredients, then by title.
- **Matching** follows the same rules as the recipe page. Have, Partial and Check units all count as matched. When several items match, the one that expires first counts.
- **Expired items score here** so they aren't forgotten, but recipe pages still don't count them as stock. The app can't tell if food is still good, so check it before you cook.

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
