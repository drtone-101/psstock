// Browser smoke test (needs playwright + Chrome). Run: node tests/e2e.smoke.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'));
const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(html); }).listen(5179);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto('http://localhost:5179/');
  const login = async uid => { await pg.goto('http://localhost:5179/#/login'); await pg.click(`[data-uid="${uid}"]`); await pg.waitForSelector('#q'); };
  await login('U-WH1');
  await pg.fill('#q', 'loafer'); const cells = await pg.locator('.loc-cell').count(); console.log('stock cells', cells);
  await pg.fill('#q', 'zzz'); console.log('notfound:', (await pg.textContent('#results')).trim());
  await pg.screenshot({ path: require('os').tmpdir() + '/stock.png' });
  // create transfer
  await pg.goto('http://localhost:5179/#/doc/new?type=transfer_wh_to_branch');
  await pg.fill('#lpQ', 'DLF-BLK-37'); await pg.click('[data-add="DLF-BLK-37"]');
  await pg.fill('input[data-f="qty_sent"]', '5'); await pg.locator('input[data-f="qty_sent"]').dispatchEvent('change');
  await pg.click('#saveSend'); await pg.waitForURL(/#\/doc\/DOC/);
  const docUrl = pg.url(); console.log('doc', docUrl.split('#')[1]);
  await login('U-B1A'); await pg.goto(docUrl);
  await pg.fill('[data-recv="DLF-BLK-37"]', '4'); await pg.click('#actRecv'); await pg.waitForTimeout(200);
  console.log('mismatch badge:', await pg.locator('.badge.mismatch').count());
  await login('U-BO1'); await pg.goto('http://localhost:5179/#/confirm'); console.log('confirm list:', await pg.locator('a.list-item').count());
  await pg.goto(docUrl); await pg.click('#actConf'); await pg.waitForTimeout(200);
  console.log('err shown:', (await pg.textContent('#err')).includes('BR-02'));
  await pg.fill('[data-reason="DLF-BLK-37"]', 'short 1'); await pg.click('#actConf'); await pg.waitForTimeout(200);
  console.log('status:', await pg.textContent('.badge.confirmed'));
  await pg.screenshot({ path: require('os').tmpdir() + '/doc.png', fullPage: true });
  await login('U-B1A'); await pg.goto('http://localhost:5179/#/count');
  await pg.fill('[data-c="DLF-BLK-37"]', '3'); await pg.locator('[data-c="DLF-BLK-37"]').dispatchEvent('change');
  await pg.click('#csend'); await pg.waitForTimeout(300); console.log('count w/o reason url:', pg.url().split('#')[1]);
  await pg.goto('http://localhost:5179/#/data'); const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#exJson')]); console.log('download', dl.suggestedFilename());
  await pg.setViewportSize({ width: 1280, height: 800 }); await login('U-BO1'); await pg.goto('http://localhost:5179/#/audit'); await pg.screenshot({ path: require('os').tmpdir() + '/audit-desktop.png' });
  console.log('errors:', errs);
  await b.close(); srv.close();
})();
