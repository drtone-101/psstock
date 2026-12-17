// Unit tests for the PS Stock core (business rules). Run: node tests/core.test.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.match(/<script id="ps-core">([\s\S]*?)<\/script>/)[1];

function fresh() {
  const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
  const C = ctx.PSCore;
  const mem = {}; const storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
  let t = Date.parse('2026-12-17T03:00:00Z'); const clock = () => new Date(t += 1000);
  const store = C.createDataStore(storage); const svc = C.createStockService(store, clock);
  C.seedDemo(store, svc);
  const u = id => svc.getUser(id);
  return { C, store, svc, u, WH: u('U-WH1'), B1: u('U-B1A'), B2: u('U-B2A'), BO: u('U-BO1'), BO2: u('U-BO2') };
}
const throwsMsg = (fn, re) => { try { fn(); } catch (e) { const all = e.message + ' ' + (e.details || []).join(' '); assert.match(all, re); return; } assert.fail('expected throw ' + re); };
let pass = 0; const tests = [];
const test = (n, f) => tests.push([n, f]);

test('US-01 search by name shows all 4 locations; unknown -> empty', () => {
  const { svc } = fresh();
  const r = svc.search('loafer'); assert.equal(r.length, 1); assert.equal(r[0].skus.length, 3);
  assert.equal(svc.stockBySku('DLF-BLK-37').length, 4);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20);
  assert.equal(svc.search('zzzz').length, 0);
  assert.equal(svc.findByCode(' dlf-blk-37 ').sku, 'DLF-BLK-37');
  assert.equal(svc.findByCode('nope'), null);
});

test('US-02 / BR-01 transfer wh->branch: no stock change until confirmed', () => {
  const { svc, WH, B1, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 5 }] });
  svc.sendDocument(WH, id);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20);
  assert.equal(svc.receiveDocument(B1, id, { 'DLF-BLK-37': 5 }), false);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-B1'), 0);
  svc.confirmDocument(BO, id, {});
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 15);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-B1'), 5);
});

test('BR-02 mismatch flag + reason required before confirm', () => {
  const { svc, WH, B1, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 5 }] });
  svc.sendDocument(WH, id);
  assert.equal(svc.receiveDocument(B1, id, { 'DLF-BLK-37': 4 }), true);
  assert.equal(svc.getDoc(id).mismatch_flag, true);
  throwsMsg(() => svc.confirmDocument(BO, id, {}), /BR-02/);
  svc.confirmDocument(BO, id, { lines: { 'DLF-BLK-37': { reason: '1 pair missing in box' } } });
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 16);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-B1'), 4);
});

test('BR-03 only destination branch staff can receive', () => {
  const { svc, WH, B2, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 2 }] });
  svc.sendDocument(WH, id);
  throwsMsg(() => svc.receiveDocument(B2, id, { 'DLF-BLK-37': 2 }), /BR-03/);
  throwsMsg(() => svc.receiveDocument(BO, id, { 'DLF-BLK-37': 2 }), /BR-03/);
});

test('BR-03 branch staff count only own branch; cannot create from other branch', () => {
  const { svc, B1 } = fresh();
  assert.deepEqual(svc.allowedCountLocations(B1).map(l => l.location_id), ['LOC-B1']);
  throwsMsg(() => svc.createDocument(B1, { doc_type: 'count_adjust', to_location_id: 'LOC-B2', lines: [{ sku: 'DLF-BLK-37', qty_counted: 1 }] }), /สิทธิ์/);
  throwsMsg(() => svc.createDocument(B1, { doc_type: 'damage', from_location_id: 'LOC-B2', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1, reason: 'x' }] }), /สิทธิ์/);
});

test('BR-04 non back-office cannot confirm', () => {
  const { svc, WH } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'receive', to_location_id: 'LOC-WH', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1 }] });
  svc.sendDocument(WH, id);
  throwsMsg(() => svc.confirmDocument(WH, id, {}), /BR-04/);
});

test('BR-05 self confirm warns and logs but does not block', () => {
  const { svc, WH, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'receive', to_location_id: 'LOC-WH', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1 }] });
  svc.sendDocument(WH, id);
  // Same person later promoted to back_office (only reachable via master-data change in v1).
  svc.importCSV(BO, 'user', 'user_id,name,role,location_id\r\nU-WH1,DEMO Warehouse 1,back_office,\r\n');
  const me = svc.getUser('U-WH1');
  svc.confirmDocument(me, id, {});
  const acts = svc.auditFor(id).map(a => a.action);
  assert.ok(acts.includes('self_confirm_warning'));
  assert.equal(svc.getDoc(id).status, 'confirmed');
});

test('BR-06 count diff requires reason; delta applied on confirm', () => {
  const { svc, WH, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'count_adjust', to_location_id: 'LOC-WH', lines: [{ sku: 'DLF-BLK-37', qty_counted: 18 }, { sku: 'DLF-BLK-38', qty_counted: 20 }] });
  throwsMsg(() => svc.sendDocument(WH, id), /BR-06/);
  assert.equal(svc.getDoc(id).status, 'draft');
  assert.equal(svc.getLines(id)[0].qty_system, null); // reverted snapshot
  svc.updateDraft(WH, id, { to_location_id: 'LOC-WH', lines: [{ sku: 'DLF-BLK-37', qty_counted: 18, reason: 'not found on shelf' }, { sku: 'DLF-BLK-38', qty_counted: 20 }] });
  svc.sendDocument(WH, id);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20); // BR-01
  svc.confirmDocument(BO, id, {});
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 18);
  assert.equal(svc.qtyAt('DLF-BLK-38', 'LOC-WH'), 20);
});

test('BR-07 cannot send more than source balance', () => {
  const { svc, WH, B1 } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 9 }] });
  throwsMsg(() => svc.sendDocument(WH, id), /BR-07/);
  const id2 = svc.createDocument(B1, { doc_type: 'damage', from_location_id: 'LOC-B1', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 1, reason: 'torn' }] });
  throwsMsg(() => svc.sendDocument(B1, id2), /BR-07/);
});

test('BR-08 no delete; cancel keeps history, needs reason', () => {
  const { svc, WH, BO } = fresh();
  assert.equal(typeof svc.deleteDocument, 'undefined');
  const id = svc.createDocument(WH, { doc_type: 'receive', to_location_id: 'LOC-WH', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1 }] });
  svc.sendDocument(WH, id);
  throwsMsg(() => svc.cancelDocument(WH, id, 'x'), /สิทธิ์/); // creator cannot cancel after send
  throwsMsg(() => svc.cancelDocument(BO, id, ''), /เหตุผล/);
  svc.cancelDocument(BO, id, 'duplicate');
  assert.equal(svc.getDoc(id).status, 'cancelled');
  throwsMsg(() => svc.confirmDocument(BO, id, {}), /สถานะ/);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20);
});

test('BR-09 / US-05 every action logged with performer and time; audit_log immutable', () => {
  const { svc, store, WH, B1, BO } = fresh();
  const id = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1 }] });
  svc.sendDocument(WH, id); svc.receiveDocument(B1, id, { 'DLF-BLK-37': 1 }); svc.confirmDocument(BO, id, {});
  const h = svc.auditFor(id);
  assert.deepEqual(h.map(a => a.action), ['created', 'sent', 'received', 'confirmed']);
  assert.deepEqual(h.map(a => a.performed_by), ['U-WH1', 'U-WH1', 'U-B1A', 'U-BO1']);
  h.forEach(a => assert.ok(a.performed_at));
  throwsMsg(() => store.update('audit_log', () => true, { note: 'x' }), /audit_log/);
});

test('US-03 branch-to-branch, damage: sent and no stock change until confirm', () => {
  const { svc, WH, B1, B2, BO } = fresh();
  const t = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DBF-CRM-36', qty_sent: 6 }] });
  svc.sendDocument(WH, t); svc.receiveDocument(B1, t, { 'DBF-CRM-36': 6 }); svc.confirmDocument(BO, t, {});
  const b = svc.createDocument(B1, { doc_type: 'transfer_branch_to_branch', from_location_id: 'LOC-B1', to_location_id: 'LOC-B2', lines: [{ sku: 'DBF-CRM-36', qty_sent: 2 }] });
  svc.sendDocument(B1, b);
  assert.equal(svc.getDoc(b).status, 'sent');
  assert.equal(svc.qtyAt('DBF-CRM-36', 'LOC-B2'), 0);
  svc.receiveDocument(B2, b, { 'DBF-CRM-36': 2 }); svc.confirmDocument(BO, b, {});
  assert.equal(svc.qtyAt('DBF-CRM-36', 'LOC-B1'), 4); assert.equal(svc.qtyAt('DBF-CRM-36', 'LOC-B2'), 2);
  const d = svc.createDocument(B1, { doc_type: 'damage', from_location_id: 'LOC-B1', lines: [{ sku: 'DBF-CRM-36', qty_sent: 1 }] });
  throwsMsg(() => svc.sendDocument(B1, d), /เหตุผล/);
  svc.updateDraft(B1, d, { from_location_id: 'LOC-B1', lines: [{ sku: 'DBF-CRM-36', qty_sent: 1, reason: 'sole broken' }] });
  svc.sendDocument(B1, d);
  assert.equal(svc.qtyAt('DBF-CRM-36', 'LOC-B1'), 4);
  svc.confirmDocument(BO, d, {});
  assert.equal(svc.qtyAt('DBF-CRM-36', 'LOC-B1'), 3);
});

test('return (OQ2): customer return into own branch, reason required, BO confirms', () => {
  const { svc, B1, BO } = fresh();
  assert.ok(svc.allowedDocTypes(B1).includes('return'));
  const id = svc.createDocument(B1, { doc_type: 'return', to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1 }] });
  throwsMsg(() => svc.sendDocument(B1, id), /เหตุผล/);
  svc.updateDraft(B1, id, { to_location_id: 'LOC-B1', lines: [{ sku: 'DLF-BLK-37', qty_sent: 1, reason: 'exchange size 37->38' }] });
  svc.sendDocument(B1, id);
  assert.equal(svc.needsReceive(svc.getDoc(id)), false);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-B1'), 0); // BR-01
  svc.confirmDocument(BO, id, {});
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-B1'), 1);
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20); // no source location decremented
});

test('return to another branch needs that branch to receive first', () => {
  const { svc, B1, B2, BO } = fresh();
  const id = svc.createDocument(B1, { doc_type: 'return', to_location_id: 'LOC-B2', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 1, reason: 'customer return' }] });
  svc.sendDocument(B1, id);
  assert.equal(svc.canConfirm(BO, svc.getDoc(id)), false);
  throwsMsg(() => svc.receiveDocument(B1, id, { 'DMT-BLK-OS': 1 }), /BR-03/);
  svc.receiveDocument(B2, id, { 'DMT-BLK-OS': 1 });
  svc.confirmDocument(BO, id, {});
  assert.equal(svc.qtyAt('DMT-BLK-OS', 'LOC-B2'), 1);
  throwsMsg(() => svc.createDocument(B1, { doc_type: 'return', to_location_id: 'LOC-WH', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 1, reason: 'x' }] }), /ที่เก็บ/);
});

test('OQ4: CSV sku without qr_code defaults qr_code to sku', () => {
  const { svc, BO } = fresh();
  svc.importCSV(BO, 'sku', 'sku,product_id,color,size\nDLF-GRN-40,P-001,Green,40\n');
  assert.equal(svc.findByCode('DLF-GRN-40').qr_code, 'DLF-GRN-40');
});

test('Edge 3 duplicate SKU / QR rejects import; JSON round trip recomputes stock', () => {
  const { svc, BO } = fresh();
  const dump = JSON.parse(svc.exportJSON(BO));
  const bad = JSON.parse(JSON.stringify(dump)); bad.sku.push(Object.assign({}, bad.sku[0]));
  throwsMsg(() => svc.importJSON(BO, JSON.stringify(bad)), /SKU ซ้ำ/);
  const badQr = JSON.parse(JSON.stringify(dump)); badQr.sku[1].qr_code = badQr.sku[0].qr_code;
  throwsMsg(() => svc.importJSON(BO, JSON.stringify(badQr)), /QR ซ้ำ|QR ชน/);
  const tampered = JSON.parse(JSON.stringify(dump)); tampered.stock_level.forEach(s => { s.qty = 999; });
  svc.importJSON(BO, JSON.stringify(tampered));
  assert.equal(svc.qtyAt('DLF-BLK-37', 'LOC-WH'), 20);
  throwsMsg(() => svc.importJSON(svc.getUser('U-WH1'), JSON.stringify(dump)), /หลังบ้าน/);
});

test('CSV export/import master data (upsert, dup rejected)', () => {
  const { svc, BO } = fresh();
  const csv = svc.exportCSV(BO, 'sku');
  assert.ok(csv.startsWith('\uFEFFsku,product_id,color,size,qr_code'));
  const n = svc.importCSV(BO, 'sku', 'sku,product_id,color,size,qr_code\r\nDLF-RED-39,P-001,"Red, Wine",39,QR-RED-39\r\n');
  assert.equal(n, 1); assert.equal(svc.findByCode('QR-RED-39').color, 'Red, Wine');
  throwsMsg(() => svc.importCSV(BO, 'sku', 'sku,product_id,color,size,qr_code\nX1,P-001,Red,1,Q\nX1,P-001,Red,2,Q2\n'), /ซ้ำ/);
  throwsMsg(() => svc.importCSV(BO, 'sku', 'sku,product_id,color,size,qr_code\nX2,P-001,Red,1,DLF-BLK-37\n'), /QR/);
  throwsMsg(() => svc.importCSV(BO, 'stock_level', 'sku,location_id,qty\nA,B,1\n'), /เฉพาะ/);
});

test('Confirm cannot drive stock negative', () => {
  const { svc, WH, B1, BO } = fresh();
  const a = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 8 }] });
  const b = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 8 }] });
  svc.sendDocument(WH, a); svc.sendDocument(WH, b);
  svc.receiveDocument(B1, a, { 'DMT-BLK-OS': 8 }); svc.receiveDocument(B1, b, { 'DMT-BLK-OS': 8 });
  svc.confirmDocument(BO, a, {});
  throwsMsg(() => svc.confirmDocument(BO, b, {}), /ติดลบ/);
});

test('Edge 4 pending docs detected for count location', () => {
  const { svc, WH } = fresh();
  const a = svc.createDocument(WH, { doc_type: 'transfer_wh_to_branch', from_location_id: 'LOC-WH', to_location_id: 'LOC-B1', lines: [{ sku: 'DMT-BLK-OS', qty_sent: 1 }] });
  svc.sendDocument(WH, a);
  assert.equal(svc.pendingDocsForLocation('LOC-B1').length, 1);
});

(async () => {
  for (const [n, f] of tests) { try { f(); pass++; console.log('ok   ' + n); } catch (e) { console.log('FAIL ' + n + '\n     ' + e.message); process.exitCode = 1; } }
  console.log(pass + '/' + tests.length + ' passed');
})();
