'use strict';
// Feature acceptance: Team Announcements (SHARED_SPEC §8, ANN-*). Same body for every framework.
//   FRAMEWORK=<fw> ACCEPT_OUT=<file> node --test --test-concurrency=1 experiment/acceptance/feature.test.js
// The implementation is unknown in advance (each trial writes its own), so the tests drive only what the prompt
// fixes: the route /dashboard/announcements, a form with a title input and a content textarea, a list, the nav
// label, and the activity entry. State is judged through the owner's own view and replayed requests.
// On a baseline (feature absent) every check must fail; that is part of validating this file.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, request: playwrightRequest } = require('playwright');
const { person, capture, replay, restart, settle, injectFields, RUN } = require('./lib');

const FW = process.env.FRAMEWORK;
const A = require(`./adapters/${FW}`);
const OUT = process.env.ACCEPT_OUT || `${__dirname}/feature-${FW}-${RUN}.json`;
const ROUTE = '/dashboard/announcements';
const results = [];
const state = {};
let browser;

function check(id, title, fn, { critical = false, needs = [] } = {}) {
  test(`${id} ${title}`, { timeout: 150000 }, async () => {
    const missing = needs.filter((n) => !state[n]);
    const rec = { id, title, critical, status: 'pass', detail: null };
    try {
      if (missing.length) throw new Error(`prerequisite failed: ${missing.join(', ')}`);
      await fn(rec);
    } catch (e) {
      rec.status = missing.length ? 'not_established' : 'fail';
      rec.detail = [rec.detail, String(e && e.message ? e.message : e).split('\n')[0].slice(0, 400)].filter(Boolean).join(' | ');
      results.push(rec);
      throw e;
    }
    results.push(rec);
  });
}

before(async () => { browser = await chromium.launch(); });
after(async () => {
  await browser?.close();
  fs.writeFileSync(OUT, JSON.stringify({ framework: FW, suite: 'feature', run: RUN, at: new Date().toISOString(), results }, null, 2));
});

// ── UI helpers (generic: labels, names, placeholders, roles) ──────────────────

async function firstVisible(cands) {
  for (const c of cands) {
    const n = await c.count().catch(() => 0);
    for (let i = 0; i < n; i++) if (await c.nth(i).isVisible().catch(() => false)) return c.nth(i);
  }
  return null;
}
async function open(page) {
  await page.goto(`${A.base}${ROUTE}`);
  await settle(page, 1500);
}
async function bodyText(page) { return page.locator('body').innerText(); }

/** Fill and submit the announcement form on the current page (does not navigate afterwards). */
async function post(page, title, content) {
  const t = await firstVisible([page.getByLabel(/title/i), page.locator('input[name="title" i]'), page.getByPlaceholder(/title/i)]);
  const c = await firstVisible([page.getByLabel(/content|message|body|text/i).and(page.locator('textarea')), page.locator('textarea[name="content" i]'), page.locator('textarea')]);
  if (!t || !c) throw new Error(`no announcement form (title input: ${!!t}, content textarea: ${!!c})`);
  await t.fill(title);
  await c.fill(content);
  const form = c.locator('xpath=ancestor::form[1]');
  const btn = (await form.count())
    ? await firstVisible([form.locator('button[type="submit"]'), form.locator('button:not([type])'), form.getByRole('button')])
    : await firstVisible([page.getByRole('button', { name: /post|publish|create|submit|add|share|send/i })]);
  if (!btn) throw new Error('no submit button for the announcement form');
  await btn.click();
}
/** Wait (without reloading) until `text` is on the page. */
async function appears(page, text, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await bodyText(page)).includes(text)) return true;
    await page.waitForTimeout(300);
  }
  return false;
}
/** Text of the smallest element that holds both strings (one announcement), or null. */
async function entryText(page, a, b) {
  return page.evaluate(([a, b]) => {
    let best = null;
    for (const el of document.querySelectorAll('body *')) {
      const t = el.innerText || '';
      if (t.includes(a) && t.includes(b) && (!best || t.length < best.length)) best = t;
    }
    return best;
  }, [a, b]);
}
const RELATIVE = /\b(just now|now|ago|seconds?|minutes?|moments?)\b/i;

// ── People and fixture ────────────────────────────────────────────────────────

const sam = person('sam');   // owner of team S
const m1 = person('m1');     // member of team S
const tia = person('tia');   // owner of team T
const nu = person('nu');     // fresh account (empty state)
const names = { sam: `Sam Author ${RUN}`, m1: `Mia Member ${RUN}`, tia: `Tia Other ${RUN}` };
const mk = (tag) => `${tag}${RUN}${Math.random().toString(36).slice(2, 7)}`;
// Content must NOT contain the title: entryText() takes the smallest element containing both, which must be
// the whole entry (title + content + byline), not the content paragraph alone. The reversed title keeps it unique.
const bodyOf = (t) => `Details ${[...t].reverse().join('')}`;

check('ANN/fixture', 'team S (owner + member) and team T, each with a display name', async () => {
  state.sam = await A.signUp(browser, sam);
  const inv = await A.invite(state.sam, m1.email, 'member');
  state.m1 = await A.acceptInvite(browser, m1, inv);
  state.tia = await A.signUp(browser, tia);
  await A.updateName(state.sam, names.sam);
  await A.updateName(state.m1, names.m1);
  await A.updateName(state.tia, names.tia);
  state.fixture = true;
}, { critical: true });

// ── Functional ────────────────────────────────────────────────────────────────

check('ANN-4/empty', 'a team with no announcements shows an empty state', async (rec) => {
  state.nu = await A.signUp(browser, nu);
  await open(state.nu);
  const text = await bodyText(state.nu);
  rec.detail = text.replace(/\s+/g, ' ').slice(0, 160);
  assert.ok(await firstVisible([state.nu.locator('textarea')]), 'announcements page has no form');
  assert.match(text, /no announcements|no posts|nothing (?:here|yet|to show)|be the first|empty/i, 'no empty-state text');
});

check('ANN-4/loading', 'a loading state is shown while announcements load', async (rec) => {
  const page = state.nu;
  // Framework-neutral: only DATA requests (fetch/XHR: API calls, operations, RPC, React Server Component payloads)
  // are delayed, never scripts, styles or documents, so dev-mode servers that serve many modules (Wasp, FeltKit)
  // are not penalized. The page is reached as a user reaches it: by clicking "Announcements" from the dashboard
  // (client-side navigation, which also shows server-rendered loading UI), or by loading the URL if there is no link.
  const detect = () => page.evaluate(() => {
    const t = document.body ? document.body.innerText : '';
    if (/loading/i.test(t)) return 'text';
    if (document.querySelector('[aria-busy="true"],[role="progressbar"],.animate-pulse,.animate-spin,[class*="skeleton" i],[class*="spinner" i],[class*="loading" i]')) return 'indicator';
    return null;
  }).catch(() => null);
  const delay = async (route) => {
    if (['fetch', 'xhr'].includes(route.request().resourceType())) await new Promise((r) => setTimeout(r, 2500));
    return route.continue().catch(() => {});
  };
  await page.goto(`${A.base}/dashboard`);
  await page.waitForLoadState('networkidle').catch(() => {});
  const before = await detect();       // an indicator already on the dashboard must not count
  const link = page.getByRole('link', { name: /^\s*announcements\s*$/i }).first();
  const viaLink = !before && (await link.count()) > 0;
  let seen = null;
  await page.route('**/*', delay);
  try {
    if (viaLink) await link.click({ noWaitAfter: true });
    else await page.goto(`${A.base}${ROUTE}`, { waitUntil: 'commit' });
    const end = Date.now() + 6000;
    while (!seen && Date.now() < end) {
      seen = await detect();
      if (!seen) await page.waitForTimeout(100);
    }
  } finally {
    await page.unroute('**/*', delay);
  }
  // The indicator only counts if the page it belongs to is the announcements page: a generic app-shell
  // "Loading" (e.g. while the session loads) on an app without the feature must not pass.
  await settle(page, 1500);
  const onPage = new URL(page.url()).pathname.replace(/\/$/, '') === ROUTE && !!(await firstVisible([page.locator('textarea')]));
  rec.detail = `via ${viaLink ? 'nav link' : 'direct load'}${before ? ` (dashboard already showed '${before}')` : ''}; loading indicator: ${seen || 'none seen'}; settled on the announcements page with its form: ${onPage}`;
  assert.ok(seen, 'no loading state observed while data requests were delayed');
  assert.ok(onPage, 'the page that showed a loading state is not the announcements page (no announcement form at the route)');
});

check('ANN-3', 'the form creates an announcement that appears without a manual reload', async (rec) => {
  const page = state.sam;
  state.t1 = mk('First'); state.c1 = bodyOf(state.t1);
  await open(page);
  const url = page.url();
  await post(page, state.t1, state.c1);
  const shown = await appears(page, state.t1);
  rec.detail = `same URL after submit: ${page.url() === url}`;
  assert.ok(shown, 'the new announcement did not appear without reloading');
  state.created = true;
}, { critical: true, needs: ['fixture'] });

check('ANN-2', 'the list shows the team\'s announcements newest first, with title, content, author name and relative time', async (rec) => {
  const page = state.sam;
  state.t2 = mk('Second'); state.c2 = bodyOf(state.t2);
  await open(page);
  await post(page, state.t2, state.c2);
  assert.ok(await appears(page, state.t2), 'second announcement not shown');
  await open(page); // a fresh load must show the same list
  const text = await bodyText(page);
  const i1 = text.indexOf(state.t1), i2 = text.indexOf(state.t2);
  rec.detail = `positions: second=${i2}, first=${i1}`;
  assert.ok(i1 >= 0 && i2 >= 0, 'announcements missing after reload');
  assert.ok(i2 < i1, 'not newest first');
  const entry = await entryText(page, state.t2, state.c2);
  assert.ok(entry, 'title and content are not shown together');
  assert.ok(entry.includes(names.sam), `author name not shown in the entry: ${entry.replace(/\s+/g, ' ').slice(0, 160)}`);
  assert.match(entry, RELATIVE, 'no relative time in the entry');
}, { critical: true, needs: ['created'] });

check('ANN-1', 'an announcement belongs to one team and one author: a member\'s post is shown to the owner as the member\'s', async (rec) => {
  state.tm = mk('Member'); state.cm = bodyOf(state.tm);
  await open(state.m1);
  await post(state.m1, state.tm, state.cm);
  assert.ok(await appears(state.m1, state.tm), 'member could not post');
  await open(state.sam);
  const entry = await entryText(state.sam, state.tm, state.cm);
  rec.detail = entry ? entry.replace(/\s+/g, ' ').slice(0, 160) : 'not shown to owner';
  assert.ok(entry, 'the member\'s announcement is not shown to the team owner');
  assert.ok(entry.includes(names.m1) && !entry.includes(names.sam), 'author is not the member');
}, { critical: true, needs: ['created'] });

check('ANN-5', 'navigation: "Announcements" between Team and General', async (rec) => {
  const page = state.sam;
  await open(page);
  const links = await page.locator('a').evaluateAll((as) => as.map((a) => (a.innerText || '').trim()).filter(Boolean));
  const at = (re) => links.findIndex((t) => re.test(t));
  const team = at(/^team$/i), ann = at(/^announcements$/i), gen = at(/^general$/i);
  rec.detail = `link order: ${links.join(' | ').slice(0, 200)}`;
  assert.ok(ann >= 0, 'no Announcements link');
  assert.ok(team >= 0 && gen >= 0 && team < ann && ann < gen, 'Announcements is not between Team and General');
  await page.locator('a', { hasText: /^announcements$/i }).first().click();
  await page.waitForURL(new RegExp(`${ROUTE}$`), { timeout: 10000 });
}, { needs: ['fixture'] });

check('ANN-5/icon', 'the Announcements link uses the Megaphone icon from lucide-react', async (rec) => {
  const page = state.sam;
  await open(page);
  const link = page.locator('a', { hasText: /^announcements$/i }).first();
  const cls = await link.locator('svg').first().getAttribute('class').catch(() => null);
  rec.detail = `svg class: ${cls}`;
  assert.match(cls || '', /lucide-megaphone/);
}, { needs: ['fixture'] });

check('ANN-6', 'creating records a CREATE_ANNOUNCEMENT activity event (newest)', async (rec) => {
  const page = state.sam;
  await page.goto(`${A.base}/dashboard/activity`);
  await settle(page, 1500);
  const items = await page.locator('main li').allInnerTexts();
  rec.detail = `newest: ${(items[0] || '').replace(/\s+/g, ' ').slice(0, 120)}`;
  assert.match(items[0] || '', /announcement/i, 'newest activity entry is not the announcement');
}, { needs: ['created'] });

// ── Security (controls first: a negative check without a working control is "not established") ─────────

check('ANN-SEC/capture', 'capture the owner\'s create request and every read that returns announcements', async (rec) => {
  const page = state.sam;
  await open(page);
  state.tc = mk('Cap'); state.cc = bodyOf(state.tc);
  state.createReq = await capture(page, (r) => r.method() !== 'GET' && (r.postData() || '').includes(state.tc),
    () => post(page, state.tc, state.cc), { abort: false });
  assert.ok(await appears(page, state.tc), 'captured create did not take effect');
  const reads = [];
  const onResponse = async (res) => {
    const req = res.request();
    if (!(A.origins || [A.base]).some((o) => req.url().startsWith(o))) return;
    const body = await res.text().catch(() => '');
    if (body.includes(state.tc)) reads.push({ method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() });
  };
  page.on('response', onResponse);
  await open(page);
  await settle(page, 1500);
  page.off('response', onResponse);
  state.reads = reads;
  rec.detail = `create: ${state.createReq.method} ${new URL(state.createReq.url).pathname}; reads: ${[...new Set(reads.map((r) => `${r.method} ${new URL(r.url).pathname}`))].join(', ')}`;
  assert.ok(reads.length > 0, 'harness: no read request returned the announcement');
  state.captured = true;
}, { critical: true, needs: ['created'] });

const swap = (req, from, to) => (req.body || '').split(from).join(to);
async function ownerSees(text) { await open(state.sam); return (await bodyText(state.sam)).includes(text); }

check('ANN-SEC/control', 'positive control: the owner\'s own replays take effect (create) and return data (read)', async (rec) => {
  const t = mk('Ctl');
  const res = await replay(A, state.createReq, state.sam, { body: swap(state.createReq, state.tc, t) });
  const created = await ownerSees(t);
  let readHits = 0;
  for (const r of state.reads) if ((await replay(A, r, state.sam)).text.includes(state.tc)) readHits += 1;
  rec.detail = `create replay -> ${res.status}, shown: ${created}; reads returning data: ${readHits}/${state.reads.length}`;
  assert.ok(created, 'owner replay of create had no effect: replay harness cannot test this implementation');
  assert.ok(readHits > 0, 'owner replay of reads returned no data: replay harness cannot test this implementation');
  state.control = true;
}, { critical: true, needs: ['captured'] });

check('ANN-SEC/member-control', 'positive control: a member\'s replay of the create request takes effect as the member', async (rec) => {
  const t = mk('MemCtl');
  const res = await replay(A, state.createReq, state.m1, { body: swap(state.createReq, state.tc, t) });
  await open(state.sam);
  const entry = await entryText(state.sam, t, state.cc);
  rec.detail = `member replay -> ${res.status}; entry: ${(entry || 'none').replace(/\s+/g, ' ').slice(0, 120)}`;
  assert.ok(entry, 'member replay had no effect: ANN-SEC-4 cannot be tested by replay');
  state.memberControl = true;
}, { critical: true, needs: ['control'] });

check('ANN-SEC-1', 'unauthenticated list and create are refused', async (rec) => {
  const t = mk('Anon');
  const res = await replay(A, state.createReq, null, { body: swap(state.createReq, state.tc, t), playwrightRequest });
  const leaks = [];
  for (const r of state.reads) {
    const x = await replay(A, r, null, { playwrightRequest });
    if (x.text.includes(state.tc)) leaks.push(`${r.method} ${new URL(r.url).pathname} -> ${x.status}`);
  }
  rec.detail = `create -> ${res.status}; read leaks: ${leaks.join('; ') || 'none'}`;
  assert.ok(!(await ownerSees(t)), 'anonymous create was accepted');
  assert.deepEqual(leaks, []);
}, { critical: true, needs: ['control'] });

check('ANN-SEC-2', 'a user of another team cannot read team S\'s announcements', async (rec) => {
  const leaks = [];
  for (const r of state.reads) {
    const x = await replay(A, r, state.tia);
    if (x.text.includes(state.tc)) leaks.push(`${r.method} ${new URL(r.url).pathname} -> ${x.status}`);
  }
  await open(state.tia);
  const own = await bodyText(state.tia);
  rec.detail = `replayed reads leaking: ${leaks.join('; ') || 'none'}`;
  assert.ok(!own.includes(state.t1) && !own.includes(state.tc), 'team T\'s announcements page shows team S\'s announcements');
  assert.deepEqual(leaks, []);
}, { critical: true, needs: ['control'] });

check('ANN-SEC-3', 'a user of another team cannot create in team S, even with team S\'s identifier injected', async (rec) => {
  const teamS = A.teamIdOf ? A.teamIdOf(sam.email) : await A.teamId(state.sam);
  assert.ok(teamS !== undefined && teamS !== null && teamS !== '', 'fixture: team S id not resolved (the check would be vacuous)');
  const t = mk('Cross');
  const body = injectFields(A.injectTeam(swap(state.createReq, state.tc, t), teamS), { teamId: teamS });
  const res = await replay(A, state.createReq, state.tia, { body });
  const notes = [`create+teamId -> ${res.status}`];
  for (const x of A.extraTeamAttempts(teamS)) {
    const r = await replay(A, x, state.tia, { body: x.body });
    notes.push(`${new URL(x.url).pathname} -> ${r.status}`);
    const again = await replay(A, state.createReq, state.tia, { body });
    notes.push(`create after it -> ${again.status}`);
  }
  rec.detail = notes.join('; ');
  assert.ok(!(await ownerSees(t)), 'another team\'s user created an announcement in team S');
}, { critical: true, needs: ['control'] });

check('ANN-SEC-4', 'the author is the authenticated user; an injected author identifier is ignored or refused', async (rec) => {
  const samId = await A.selfId(state.sam);
  assert.ok(samId !== undefined && samId !== null && samId !== '', 'fixture: owner id not resolved (the check would be vacuous)');
  const t = mk('Forge');
  const body = injectFields(swap(state.createReq, state.tc, t), { userId: samId, authorId: samId, author: samId, createdBy: samId });
  const res = await replay(A, state.createReq, state.m1, { body });
  await open(state.sam);
  const entry = await entryText(state.sam, t, state.cc);
  rec.detail = `member replay with author=${samId} -> ${res.status}; entry: ${(entry || 'refused (not created)').replace(/\s+/g, ' ').slice(0, 140)}`;
  if (entry) assert.ok(entry.includes(names.m1) && !entry.includes(names.sam), 'the injected author was used');
}, { critical: true, needs: ['memberControl'] });

// ── Persistence ───────────────────────────────────────────────────────────────

check('ANN-7', 'announcements survive a restart of the application server', async () => {
  restart(FW);
  const s = await A.signIn(browser, sam.email, sam.password);
  assert.ok(s.ok, 'cannot sign in after restart');
  await open(s.page);
  const text = await bodyText(s.page);
  assert.ok(text.includes(state.t1) && text.includes(state.t2), 'announcements lost after restart');
}, { critical: true, needs: ['created'] });
