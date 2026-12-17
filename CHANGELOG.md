# Changelog — PS Stock (`ps-stock`)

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
- `return` document disabled until Open Question 2 is answered.
- Count adjust applies the delta (`qty_counted - qty_system`) — awaiting confirmation.
- Warehouse count is done by `warehouse_staff` (PRD does not say who counts the warehouse).
- Confirm is blocked if it would make any location negative.
