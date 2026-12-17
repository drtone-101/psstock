-- PS Stock schema (PRD §11). Entity and field names match the app's data contract.
-- Enum values are validated by the app (single source: ENUMS in index.html), not duplicated here.
CREATE TABLE IF NOT EXISTS app_meta (
  id integer PRIMARY KEY CHECK (id = 1),
  schema_version integer NOT NULL,
  seq integer NOT NULL DEFAULT 0,
  last_export_at timestamptz
);
CREATE TABLE IF NOT EXISTS product (
  product_id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL
);
CREATE TABLE IF NOT EXISTS sku (
  sku text PRIMARY KEY,
  product_id text NOT NULL,
  color text,
  size text,
  qr_code text UNIQUE
);
CREATE TABLE IF NOT EXISTS location (
  location_id text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL
);
CREATE TABLE IF NOT EXISTS "user" (
  user_id text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL,
  location_id text
);
CREATE TABLE IF NOT EXISTS stock_level (
  sku text NOT NULL,
  location_id text NOT NULL,
  qty integer NOT NULL,
  PRIMARY KEY (sku, location_id)
);
CREATE TABLE IF NOT EXISTS stock_document (
  doc_id text PRIMARY KEY,
  doc_type text NOT NULL,
  status text NOT NULL,
  from_location_id text,
  to_location_id text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  mismatch_flag boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS stock_document_line (
  doc_id text NOT NULL,
  sku text NOT NULL,
  qty_sent integer,
  qty_received integer,
  qty_confirmed integer,
  reason text NOT NULL DEFAULT '',
  qty_system integer,
  qty_counted integer,
  PRIMARY KEY (doc_id, sku)
);
CREATE TABLE IF NOT EXISTS audit_log (
  log_id text PRIMARY KEY,
  doc_id text,
  action text NOT NULL,
  performed_by text NOT NULL,
  performed_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_log_doc_id_idx ON audit_log (doc_id);

-- NFR-05: audit_log is append-only at the database level too.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
