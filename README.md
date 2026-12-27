# PantryRefit

Import recipes from links or photos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Status:** slices 1 and 2 of the [plan](docs/architecture-plan.md). After signing in, you can:

- Add, view, edit and delete recipes, each with an optional picture
- Track what is in your pantry, fridge and freezer, with the soonest expiry first. Items are marked when they expire within 7 days or have already expired (Eastern time)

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

## Checks

With the database running:

```bash
npm run check   # lint, types and tests
npm run build
```
