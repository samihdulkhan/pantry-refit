# PantryRefit

Import recipes from links or photos, refit them to pantry stock and nutrition goals, and find missing ingredients at nearby stores.

**Status:** slice 1 of the [plan](docs/architecture-plan.md). You can sign in and add, view, edit and delete recipes, each with an optional picture.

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

To use your own PostgreSQL instead, skip step 3, create `pantryrefit` and `pantryrefit_test` databases, and change the two database URLs in `.env`.

## Checks

With the database running:

```bash
npm run check   # lint, types and tests
npm run build
```
