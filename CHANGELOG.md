# Changelog — PS Stock (`ps-stock`)

## [0.3.0] — 2026-12-17 · Shared database (Neon) + Vercel API — deviation from PRD, requested by the user
### Why
- User asked on 2026-12-17 to connect a Neon database and deploy on Vercel. This moves Phase 3 items (shared data, backend) forward and overrides PRD §14 "no backend" for this project.
- Access protection: user chose **no protection** (anyone with the URL can read and change data; staff identity is a name picker, not a login).

### Added
- `api/health.js`, `api/state.js`, `api/command.js`, `api/_lib.js`: Vercel serverless functions. The server runs the same rule code as the browser (extracted from `<script id="ps-core">`), inside one transaction serialized with `SELECT ... FOR UPDATE`, then writes only changed rows.
- `db/schema.sql`: one table per PRD §11 entity + `app_meta`. `audit_log` is append-only at DB level (trigger blocks UPDATE/DELETE).
- Remote mode in `index.html`: detected via `/api/health`; local mode (file:// or plain static server) unchanged.
- Neon project `psstock` (region aws-ap-southeast-1). Empty database seeds itself on first request with DEMO users/products and the 4 real locations.

### Deploy
- Live at https://psstock-snowy.vercel.app (Vercel Hobby plan, function region sin1). Deployed by direct file upload; the Vercel project is NOT linked to GitHub (user declined installing the Vercel GitHub app), so a push does not redeploy.
- `scripts/vercel-build.js` copies `index.html` to `public/` and injects jsQR from the `jsqr` npm package when the inline vendor block is empty (keeps the upload small).
- Server detects rule errors via `is_app_error` instead of the class name, so minified code still returns 400.

### Data model notes (PRD §11)
- No entity/field changes. New infra table `app_meta` (`schema_version`, `seq`, `last_export_at`) replaces the browser `meta` object.
- JSON restore in remote mode replaces data for all branches but never deletes existing `audit_log` rows; ID sequence never goes backwards.

## [0.2.0] — 2026-12-17 · Phase 1 decisions applied (awaiting review)
### Changed (user answers to Open Questions)
- OQ2 `return` enabled: customer return/exchange recorded by branch staff with a reason per line; stock goes into the creator's branch or another branch. If another branch, that branch must confirm receipt first; back office always confirms. No source location is decremented.
- OQ4 `qr_code` = `sku`: lookup matches both; CSV import fills `qr_code` from `sku` when blank.
- Count adjust confirmed as delta mode, with a second confirmation dialog showing each adjustment before it is applied.
- Locations: Warehouse, Central World, Siam Center, Fashion Island (IDs unchanged: `LOC-WH`, `LOC-B1..B3`).
- QR scanning: inlined jsQR 1.4.0 (Apache-2.0) as fallback when `BarcodeDetector` is missing, so iPhone Safari can scan. No external calls.
- Hardware QR scanners at POS (keyboard input + Enter) supported in stock search, document lines and count screens.

### Data model notes (PRD §11)
- `return` uses `to_location_id` only (`from_location_id` = null, the customer is not a location). No new fields.

### Still pending
- Q5: master data editing via import only (no edit screens) — not yet answered.
- Warehouse count by `warehouse_staff`; confirm blocked if stock would go negative.

## [0.1.0] — 2026-12-17 · Phase 1 (P0) draft, awaiting review
### Added
- Single-file app `index.html` (HTML/CSS/JS, local-only, data in `localStorage` key `ps_stock_v1`).
- Core split from UI: enums/config/`DOC_RULES` in one place, data-access module (`createDataStore`) is the only code touching storage, business rules in `createStockService`.
- FR-01/02 stock search by name/SKU/colour, QR scan (native `BarcodeDetector`) with typed-code fallback; stock shown for all 4 locations.
- FR-03..05 documents: `receive`, `transfer_wh_to_branch`, `transfer_branch_to_branch`, `damage` with draft → sent → (received) → confirmed / cancelled.
- FR-06 stock count with per-line reason (BR-06) and back-office confirmation.
- FR-07 append-only `audit_log` for every action, per-document history.
- FR-08 JSON backup/restore (replace all, back office only) and CSV export of every entity + CSV upsert of master data (`product`, `sku`, `location`, `user`).
- Backup reminder banner when no export in the last 24 h (NFR-07).
- Brand tokens as CSS variables with placeholder values (`--color-primary`, `--color-accent`, `--font-heading`, `--font-body`).
- DEMO seed data (labelled DEMO) incl. one confirmed `receive` document for opening stock.
- Tests: `tests/core.test.js` (17 rule tests), `tests/e2e.smoke.js` (browser flow).

### Data model notes (PRD §11)
- No entity or field added, renamed or removed.
- `stock_document_line` has no own id; `(doc_id, sku)` is unique per document.
- `count_adjust` stores the counted location in `to_location_id` (`from_location_id` = null); `qty_system` is snapshotted when the count is sent.
- `stock_level` is always recomputed from confirmed documents (also after JSON import; imported `stock_level` values are ignored).
- Extra enums defined alongside PRD enums: `location_type`, `category`, `audit_action`.

### Pending decisions (not final)
- Warehouse count is done by `warehouse_staff` (PRD does not say who counts the warehouse).
- Confirm is blocked if it would make any location negative.
