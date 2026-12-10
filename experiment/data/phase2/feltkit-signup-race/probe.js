// Repeated browser sign-ups against a FeltKit app on :3200, logging every /api request (status, whether a
// session cookie was sent) for runs that fail. Diagnostic only.
const { chromium } = require('playwright');
(async () => {
  const B = 'http://localhost:3200', N = +process.argv[2] || 15;
  const browser = await chromium.launch();
  let fails = 0;
  for (let i = 0; i < N; i++) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const log = [];
    page.on('request', (r) => { if (r.url().includes('/api/')) log.push({ t: Date.now(), dir: '>', m: r.method(), u: new URL(r.url()).pathname, cookie: /fk_session=/.test(r.headers()['cookie'] || ''), ws: false }); });
    page.on('response', async (r) => { if (r.url().includes('/api/')) try { log.push({ t: Date.now(), dir: '<', s: r.status(), u: new URL(r.url()).pathname, setCookie: /fk_session/.test((await r.allHeaders())['set-cookie'] || '') }); } catch {} });
    page.on('websocket', (ws) => { log.push({ t: Date.now(), dir: 'ws', u: ws.url() }); ws.on('framesent', (f) => { const s = String(f.payload); if (/record|auth|session/i.test(s)) log.push({ t: Date.now(), dir: 'ws>', p: s.slice(0, 160) }); }); ws.on('framereceived', (f) => { const s = String(f.payload); if (/error|Authentication|session/i.test(s)) log.push({ t: Date.now(), dir: 'ws<', p: s.slice(0, 200) }); }); ws.on('close', () => log.push({ t: Date.now(), dir: 'ws-close', u: ws.url() })); });
    await page.goto(`${B}/sign-up`);
    const id = `probe${Date.now().toString(36)}${i}`;
    const inputs = page.locator('form input');
    await page.fill('input[type=email]', `${id}@example.test`);
    await page.fill('input[type=password]', 'Passw0rd!long');
    const name = page.locator('input:not([type=email]):not([type=password])').first(); if (await name.count()) await name.fill(`P ${id}`);
    await page.click('form button[type=submit]');
    const ok = await page.waitForURL('**/dashboard**', { timeout: 15000 }).then(() => true).catch(() => false);
    const shown = (await page.locator('body').innerText()).slice(0, 120).replace(/\s+/g, ' ');
    const err = /Authentication is required/i.test(shown);
    if (!ok || err) { fails++; const t0 = log[0]?.t || 0; console.log(`RUN ${i} FAIL ok=${ok} shown="${shown}"`); for (const l of log) console.log('  ', l.t - t0, JSON.stringify({ ...l, t: undefined })); }
    else console.log(`RUN ${i} ok`);
    await ctx.close();
  }
  console.log(`fails ${fails}/${N}`); await browser.close();
})();
