// Diagnostic on a trial's verification clone (score unchanged): sign up, rename, post, read the entry.
const { chromium } = require('playwright');
const A = require('/home/user/token-compare-nextjs-wasp-feltkit/experiment/acceptance/adapters/feltkit.js');
(async () => {
  const browser = await chromium.launch();
  const id = 'np' + Date.now().toString(36);
  const p = await A.signUp(browser, { email: `${id}@example.test`, password: 'Passw0rd!long', name: `Before ${id}` });
  await A.updateName(p, `After ${id}`);
  const sess = await (await p.request.get('http://localhost:3200/api/session')).json();
  const mem = await (await p.request.get('http://localhost:3200/api/tenants/current/members')).json();
  const list = Array.isArray(mem) ? mem : mem.members;
  await p.goto('http://localhost:3200/dashboard/announcements'); await p.waitForTimeout(1500);
  await p.fill('input[name=title]', `T${id}`); await p.fill('textarea', `C${id}`);
  await p.locator('form button[type=submit], form button').last().click(); await p.waitForTimeout(2000);
  await p.goto('http://localhost:3200/dashboard/announcements'); await p.waitForTimeout(2000);
  const entry = (await p.locator('article').first().innerText()).replace(/\s+/g, ' ');
  console.log(JSON.stringify({ session: sess.principal?.displayName, rest_member: list.find((m) => (m.principalId || m.id) === sess.principal?.id)?.displayName, entry }));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
