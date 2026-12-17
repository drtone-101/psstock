# PS Stock

## Modes
- **Local** (Phase 1): open `index.html` via any static server (`npx http-server -p 8080`). Data stays in that browser.
- **Remote** (Vercel + Neon): deploy this repo to Vercel with env `DATABASE_URL` (Neon pooled connection string). The page detects `/api/health` and uses the shared database.

## Database
Apply `db/schema.sql` once to a new Neon database. The first request seeds DEMO users/products and the 4 locations.

## Tests
`node tests/core.test.js` (business rules) · `node tests/e2e.smoke.js` (browser flow, needs playwright).

## Security note
There is no login and no access protection (owner's decision, 2026-12-17). Anyone with the URL can read and change stock data.
