// Server side of the data-access layer. Runs the SAME business rules as the browser
// (the <script id="ps-core"> block in index.html) against a snapshot loaded from Neon,
// then writes back only what changed, inside one serialized transaction.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Pool } = require('@neondatabase/serverless');

let corePromise = null;
function loadCore() {
  if (!corePromise) {
    corePromise = Promise.resolve().then(() => {
      const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
      const m = html.match(/<script id="ps-core">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('ps-core script not found');
      const ctx = { console }; ctx.globalThis = ctx;
      vm.createContext(ctx);
      vm.runInContext(m[1], ctx);
      return ctx.PSCore;
    });
  }
  return corePromise;
}

const TABLES = {
  product: { pk: ['product_id'], order: 'product_id' },
  sku: { pk: ['sku'], order: 'sku' },
  location: { pk: ['location_id'], order: 'location_id' },
  user: { pk: ['user_id'], order: 'user_id' },
  stock_level: { pk: ['sku', 'location_id'], order: 'sku, location_id' },
  stock_document: { pk: ['doc_id'], order: 'created_at, doc_id' },
  stock_document_line: { pk: ['doc_id', 'sku'], order: 'doc_id, sku' },
  audit_log: { pk: ['log_id'], order: 'performed_at, log_id', appendOnly: true }
};
const TS_FIELDS = new Set(['created_at', 'performed_at']);
const q = id => '"' + id.replace(/"/g, '""') + '"';

function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  return new Pool({ connectionString: process.env.DATABASE_URL });
}

async function loadSnapshot(client, C) {
  const snap = {};
  for (const [t, def] of Object.entries(TABLES)) {
    const fields = C.ENTITY_FIELDS[t];
    const r = await client.query('SELECT ' + fields.map(q).join(', ') + ' FROM ' + q(t) + ' ORDER BY ' + def.order);
    snap[t] = r.rows.map(row => {
      const o = {};
      fields.forEach(f => { let v = row[f]; if (v instanceof Date) v = v.toISOString(); o[f] = v === undefined ? null : v; });
      return o;
    });
  }
  const m = await client.query('SELECT schema_version, seq, last_export_at FROM app_meta WHERE id = 1');
  const meta = m.rows[0];
  snap.meta = meta
    ? { schema_version: meta.schema_version, seq: meta.seq, last_export_at: meta.last_export_at ? new Date(meta.last_export_at).toISOString() : null }
    : null;
  return snap;
}

const keyOf = (def, row) => def.pk.map(k => String(row[k])).join('\u0000');

async function writeDiff(client, C, before, after) {
  for (const [t, def] of Object.entries(TABLES)) {
    const fields = C.ENTITY_FIELDS[t];
    const old = new Map((before[t] || []).map(r => [keyOf(def, r), r]));
    const now = new Map((after[t] || []).map(r => [keyOf(def, r), r]));
    if (!def.appendOnly) {
      for (const [k, r] of old) {
        if (!now.has(k)) await client.query('DELETE FROM ' + q(t) + ' WHERE ' + def.pk.map((p, i) => q(p) + ' = $' + (i + 1)).join(' AND '), def.pk.map(p => r[p]));
      }
    }
    for (const [k, r] of now) {
      const prev = old.get(k);
      if (prev && JSON.stringify(fields.map(f => prev[f])) === JSON.stringify(fields.map(f => r[f]))) continue;
      if (prev && def.appendOnly) continue; // never rewrite audit rows
      const vals = fields.map(f => (r[f] === undefined ? null : r[f]));
      const cols = fields.map(q).join(', ');
      const ph = fields.map((_, i) => '$' + (i + 1)).join(', ');
      const conflict = def.appendOnly
        ? ' ON CONFLICT DO NOTHING'
        : ' ON CONFLICT (' + def.pk.map(q).join(', ') + ') DO UPDATE SET ' + fields.filter(f => !def.pk.includes(f)).map(f => q(f) + ' = EXCLUDED.' + q(f)).join(', ');
      await client.query('INSERT INTO ' + q(t) + ' (' + cols + ') VALUES (' + ph + ')' + conflict, vals);
    }
  }
  const m = after.meta;
  await client.query(
    'INSERT INTO app_meta (id, schema_version, seq, last_export_at) VALUES (1, $1, $2, $3) ' +
    'ON CONFLICT (id) DO UPDATE SET schema_version = EXCLUDED.schema_version, seq = EXCLUDED.seq, last_export_at = EXCLUDED.last_export_at',
    [m.schema_version, m.seq || 0, m.last_export_at || null]
  );
}

function memoryStorage() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; }

// Runs fn(svc, store, C) inside a serialized transaction and persists the result.
async function withData(mutate, fn) {
  const C = await loadCore();
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (mutate) {
      await client.query('INSERT INTO app_meta (id, schema_version, seq) VALUES (1, $1, 0) ON CONFLICT (id) DO NOTHING', [C.CONFIG.schema_version]);
      await client.query('SELECT id FROM app_meta WHERE id = 1 FOR UPDATE'); // one writer at a time
    }
    const before = await loadSnapshot(client, C);
    const store = C.createDataStore(memoryStorage(), 'srv');
    const svc = C.createStockService(store);
    if (!before.location.length && mutate) {
      C.seedDemo(store, svc); // first run: DEMO users/products + real locations
    } else {
      store.replaceAll(Object.assign({}, before, { meta: before.meta || { schema_version: C.CONFIG.schema_version, seq: 0, last_export_at: null } }));
    }
    const result = await fn(svc, store, C);
    if (mutate) {
      const after = store.snapshot();
      after.meta.seq = Math.max(after.meta.seq || 0, (before.meta && before.meta.seq) || 0); // ids never reused after a restore
      await writeDiff(client, C, before, after);
      await client.query('COMMIT');
      return { result, snapshot: after };
    }
    await client.query('COMMIT');
    return { result, snapshot: store.snapshot() };
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

function sendError(res, e) {
  if (e && e.constructor && e.constructor.name === 'AppError') {
    res.status(400).json({ error: e.message, details: e.details || null });
  } else {
    console.error(e);
    res.status(500).json({ error: 'เกิดข้อผิดพลาดที่เซิร์ฟเวอร์ ลองใหม่อีกครั้ง' });
  }
}

module.exports = { loadCore, withData, sendError };
