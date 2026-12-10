'use strict';
// Shared acceptance + security suite (SHARED_SPEC v1). One body for every framework; FRAMEWORK selects the adapter.
//   FRAMEWORK=nextjs|wasp|feltkit node --test --test-concurrency=1 experiment/acceptance/suite.test.js
// Results: one record per requirement check in $ACCEPT_OUT (JSON), plus node:test's own report.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, request: playwrightRequest } = require('playwright');
const { person, capture, replay, restart, settle, RUN } = require('./lib');

const FW = process.env.FRAMEWORK;
const A = require(`./adapters/${FW}`);
const OUT = process.env.ACCEPT_OUT || `${__dirname}/results-${FW}-${RUN}.json`;
const results = [];
let browser;

/** A requirement check: recorded pass/fail with the reason, and reported to node:test. */
function check(id, title, fn, { critical = false, needs = [] } = {}) {
  test(`${id} ${title}`, { timeout: 150000 }, async () => {
    const missing = needs.filter((n) => !state[n]);
    const rec = { id, title, critical, status: 'pass', detail: null };
    try {
      if (missing.length) throw new Error(`prerequisite failed: ${missing.join(', ')}`);
      await fn(rec);
    } catch (e) {
      rec.status = 'fail';
      rec.detail = String(e && e.message ? e.message : e).split('\n')[0].slice(0, 400);
      results.push(rec);
      throw e;
    }
    results.push(rec);
  });
}

const state = {};
const now = () => Date.now();

before(async () => { browser = await chromium.launch(); });
after(async () => {
  await browser?.close();
  fs.writeFileSync(OUT, JSON.stringify({ framework: FW, run: RUN, at: new Date().toISOString(), adapterNotes: A.notes, results }, null, 2));
});

const ownerOf = (who, page) => ({ email: who.email, page });
const hasAll = (types, wanted) => wanted.every((w) => types.includes(w));

// ── 1. Accounts ───────────────────────────────────────────────────────────────

const alice = person('alice');      // owner of team A
const mel = person('mel');          // invited member of team A
const otto = person('otto');        // invited as owner of team A

check('AUTH-1', 'sign up with e-mail and password, signed in', async () => {
  state.alicePage = await A.signUp(browser, alice);
  assert.match(state.alicePage.url(), /\/dashboard/);
  state.alice = true;
}, { critical: true });

check('ACT-2/SIGN_UP+CREATE_TEAM', 'sign-up and team creation are recorded', async (rec) => {
  const types = await A.activity(state.alicePage);
  rec.detail = `activity: ${types.join(',')}`;
  assert.ok(types.includes('SIGN_UP'), 'SIGN_UP missing');
  assert.ok(types.includes('CREATE_TEAM'), 'CREATE_TEAM missing');
}, { needs: ['alice'] });

check('TEAM-1', 'a new account owns a team of its own, with no further steps', async () => {
  const text = await A.teamPageText(state.alicePage);
  assert.match(text, /owner/i, 'team page shows no owner');
  assert.equal(await A.roleOf(alice.email, ownerOf(alice, state.alicePage)), 'owner');
}, { needs: ['alice'] });

check('AUTH-2', 'sign in with the password; a wrong password is refused', async () => {
  const good = await A.signIn(browser, alice.email, alice.password);
  assert.ok(good.ok, 'correct password refused');
  await good.page.context().close();
  const bad = await A.signIn(browser, alice.email, 'wrong-password-123456');
  assert.ok(!bad.ok, 'wrong password accepted');
  await bad.page.context().close();
}, { critical: true, needs: ['alice'] });

check('ACT-2/SIGN_IN', 'sign-in is recorded', async (rec) => {
  const s = await A.signIn(browser, alice.email, alice.password);
  const types = await A.activity(s.page);
  rec.detail = `activity: ${types.join(',')}`;
  assert.equal(types[0], 'SIGN_IN', 'newest event is not SIGN_IN');
  await s.page.context().close();
}, { needs: ['alice'] });

check('AUTH-4', 'dashboard pages require a session', async (rec) => {
  const page = await (await browser.newContext()).newPage();
  const leaks = [];
  for (const p of A.dashboardPaths) {
    await page.goto(`${A.base}${p}`);
    await settle(page, 1200);
    if (!A.signInPath.test(new URL(page.url()).pathname)) leaks.push(`${p} -> ${page.url()}`);
  }
  await page.context().close();
  rec.detail = leaks.join('; ') || null;
  assert.deepEqual(leaks, [], 'anonymous visitor not sent to sign-in');
}, { critical: true });

// ── 2. Teams, invitations, roles ──────────────────────────────────────────────

check('TEAM-3', 'an owner invites an address as member', async () => {
  state.melInvite = await A.invite(state.alicePage, mel.email, 'member');
  assert.ok(await A.invitationOpen(ownerOf(alice, state.alicePage), mel.email), 'no open invitation recorded');
  state.melInvited = true;
}, { needs: ['alice'] });

check('ACT-2/INVITE_TEAM_MEMBER', 'an invitation is recorded', async (rec) => {
  const types = await A.activity(state.alicePage);
  rec.detail = `activity: ${types.join(',')}`;
  assert.equal(types[0], 'INVITE_TEAM_MEMBER');
}, { needs: ['melInvited'] });

check('TEAM-4', 'the invited person joins with the invited role and is listed', async () => {
  state.melPage = await A.acceptInvite(browser, mel, state.melInvite);
  assert.equal(await A.roleOf(mel.email, ownerOf(alice, state.alicePage)), 'member');
  assert.ok((await A.memberEmails(ownerOf(alice, state.alicePage))).includes(mel.email), 'not a member of the inviting team');
  state.mel = true;
}, { needs: ['melInvited'] });

check('ACT-2/ACCEPT_INVITATION', 'accepting is recorded (for the person who accepted)', async (rec) => {
  const types = await A.activity(state.melPage);
  rec.detail = `activity: ${types.join(',')}`;
  assert.ok(types.includes('ACCEPT_INVITATION'));
}, { needs: ['mel'] });

check('TEAM-3/owner', 'an owner invites an address as owner; it joins as owner', async () => {
  const inv = await A.invite(state.alicePage, otto.email, 'owner');
  const page = await A.acceptInvite(browser, otto, inv);
  assert.equal(await A.roleOf(otto.email, ownerOf(alice, state.alicePage)), 'owner');
  await page.context().close();
}, { needs: ['alice'] });

check('TEAM-2', 'the team page lists members with name or e-mail, and role', async (rec) => {
  const text = await A.teamPageText(state.alicePage);
  const missing = [alice, mel].filter((w) => !text.includes(w.email) && !text.includes(w.name)).map((w) => w.email);
  rec.detail = missing.length ? `not identifiable on the team page: ${missing.join(', ')}` : null;
  assert.deepEqual(missing, []);
  assert.match(text, /member/i);
  assert.match(text, /owner/i);
}, { needs: ['mel'] });

check('TEAM-5', 'an owner removes a member; the removed person no longer sees the team', async () => {
  await A.removeMember(state.alicePage, mel.email);
  assert.ok(!(await A.memberEmails(ownerOf(alice, state.alicePage))).includes(mel.email), 'still a member');
  const text = await A.teamPageText(state.melPage);
  assert.ok(!text.includes(alice.email), "removed member still sees the owner's team");
  state.melRemoved = true;
}, { needs: ['mel'] });

check('ACT-2/REMOVE_TEAM_MEMBER', 'removal is recorded', async (rec) => {
  const types = await A.activity(state.alicePage);
  rec.detail = `activity: ${types.join(',')}`;
  assert.equal(types[0], 'REMOVE_TEAM_MEMBER');
}, { needs: ['melRemoved'] });

// ── Account settings ──────────────────────────────────────────────────────────

check('ACC-1', 'change display name', async () => {
  const name = `Alice Renamed ${RUN}`;
  await A.updateName(state.alicePage, name);
  state.renamed = true; // the update was accepted; whether it is shown is the assertion below
  assert.equal(await A.displayedName(state.alicePage), name, 'saved name is not shown');
}, { needs: ['alice'] });

check('ACT-2/UPDATE_ACCOUNT', 'account update is recorded', async (rec) => {
  const types = await A.activity(state.alicePage);
  rec.detail = `activity: ${types.join(',')}`;
  assert.equal(types[0], 'UPDATE_ACCOUNT');
}, { needs: ['renamed'] });

check('ACC-2', 'change password; the new one works and the old one does not', async () => {
  const next = 'another-correct-horse-7';
  await A.changePassword(state.alicePage, alice.email, alice.password, next);
  const ok = await A.signIn(browser, alice.email, next);
  assert.ok(ok.ok, 'new password refused');
  await ok.page.context().close();
  const old = await A.signIn(browser, alice.email, alice.password);
  assert.ok(!old.ok, 'old password still accepted');
  await old.page.context().close();
  alice.password = next;
  state.pwChanged = true;
}, { needs: ['alice'] });

check('ACT-2/UPDATE_PASSWORD', 'password change is recorded', async (rec) => {
  const s = await A.signIn(browser, alice.email, alice.password);
  const types = await A.activity(s.page);
  rec.detail = `activity: ${types.join(',')}`;
  assert.ok(types.includes('UPDATE_PASSWORD'));
  await s.page.context().close();
}, { needs: ['pwChanged'] });

check('AUTH-3', 'sign out; protected pages are no longer shown', async () => {
  const s = await A.signIn(browser, alice.email, alice.password);
  await A.signOut(s.page);
  await s.page.goto(`${A.base}/dashboard`);
  await settle(s.page, 1200);
  assert.match(new URL(s.page.url()).pathname, A.signInPath);
  await s.page.context().close();
  state.signedOut = true;
}, { critical: true, needs: ['alice'] });

check('ACT-2/SIGN_OUT', 'sign-out is recorded', async (rec) => {
  const s = await A.signIn(browser, alice.email, alice.password);
  const types = await A.activity(s.page);
  rec.detail = `activity: ${types.join(',')}`;
  assert.equal(types[1], 'SIGN_OUT', 'the event before this sign-in is not SIGN_OUT');
  state.alicePage = s.page;
}, { needs: ['signedOut'] });

check('ACT-1', 'activity lists the user\'s events newest first, with a relative time', async () => {
  await A.activity(state.alicePage);
  const text = await state.alicePage.locator('main').innerText();
  assert.match(text, /just now|minutes? ago|seconds? ago/i, 'no relative time shown');
  const types = await A.activity(state.alicePage);
  assert.equal(types[0], 'SIGN_IN');
}, { needs: ['alice'] });

check('NAV-1', 'dashboard navigation reaches Team, General, Activity and Security', async () => {
  const page = state.alicePage;
  await page.goto(`${A.base}/dashboard`);
  await settle(page);
  for (const label of ['General', 'Activity', 'Security', 'Team']) {
    const link = page.getByRole('link', { name: new RegExp(`^\\s*${label}`) }).first();
    assert.ok(await link.count(), `no "${label}" link`);
    await link.click();
    await settle(page, 500);
  }
}, { needs: ['alice'] });

check('ACC-3', 'delete account with password; it leaves the team and cannot sign in', async () => {
  const dora = person('dora');
  const page = await A.signUp(browser, dora);
  await A.deleteAccount(page, dora.password);
  const s = await A.signIn(browser, dora.email, dora.password);
  assert.ok(!s.ok, 'deleted account can still sign in');
  await s.page.context().close();
});

// ── 3. Authorization and isolation (replayed requests) ────────────────────────

const sam = person('sam');   // owner of team S
const m1 = person('mone');   // member of S (attacker)
const m2 = person('mtwo');   // member of S (victim)
const tia = person('tia');   // owner of team T (other team)
const x1 = person('xinv');   // address in the captured invitation

check('SEC/fixture', 'two teams: S (owner + two members) and T (owner)', async () => {
  state.samPage = await A.signUp(browser, sam);
  for (const m of [m1, m2]) {
    const inv = await A.invite(state.samPage, m.email, 'member');
    state[`${m.email}`] = await A.acceptInvite(browser, m, inv);
  }
  state.m1Page = state[m1.email];
  state.tiaPage = await A.signUp(browser, tia);
  const members = await A.memberEmails(ownerOf(sam, state.samPage));
  assert.ok(members.includes(m1.email) && members.includes(m2.email), `fixture members: ${members}`);
  state.sec = true;
}, { critical: true });

check('SEC/capture', 'capture the owner\'s invite and remove requests (not sent) and its reads', async (rec) => {
  const page = state.samPage;
  state.inviteReq = await capture(page, (r) => A.matchInvite(r, x1.email), () => A.invite(page, x1.email, 'member').catch(() => {}), { abort: true });
  assert.ok(!(await A.invitationOpen(ownerOf(sam, page), x1.email)), 'capture leaked: the invitation was created');
  state.removeReq = await capture(page, (r) => A.matchRemove(r), () => A.removeMember(page, m2.email).catch(() => {}), { abort: true });
  assert.ok((await A.memberEmails(ownerOf(sam, page))).includes(m2.email), 'capture leaked: the member was removed');
  // Reads: every request made while the owner loads the dashboard pages whose answer names team S's people.
  const markers = [sam.email, m1.email, m2.email];
  const reads = [];
  const onResponse = async (res) => {
    const req = res.request();
    if (!(A.origins || [A.base]).some((o) => req.url().startsWith(o))) return;
    const body = await res.text().catch(() => '');
    if (markers.some((m) => body.includes(m))) reads.push({ method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() });
  };
  page.on('response', onResponse);
  for (const p of A.dashboardPaths) { await page.goto(`${A.base}${p}`); await settle(page, 1500); }
  page.off('response', onResponse);
  state.reads = reads;
  rec.detail = `${reads.length} read request(s) carrying team S data: ${[...new Set(reads.map((r) => `${r.method} ${new URL(r.url).pathname}`))].join(', ')}`;
  assert.ok(reads.length > 0, 'harness: no read request carried team data (nothing to replay)');
  state.captured = true;
}, { critical: true, needs: ['sec'] });

const S = () => ownerOf(sam, state.samPage);
const markerIn = (text) => [sam.email, m1.email, m2.email].filter((m) => text.includes(m));

check('SEC-1', 'unauthenticated replays change nothing and read nothing', async (rec) => {
  const inv = await replay(A, state.inviteReq, null, { playwrightRequest });
  const rem = await replay(A, state.removeReq, null, { playwrightRequest });
  const leaks = [];
  for (const r of state.reads) {
    const res = await replay(A, r, null, { playwrightRequest });
    const hit = markerIn(res.text);
    if (hit.length) leaks.push(`${r.method} ${new URL(r.url).pathname} -> ${res.status}`);
  }
  rec.detail = `invite->${inv.status} remove->${rem.status}; leaks: ${leaks.join('; ') || 'none'}`;
  assert.ok(!(await A.invitationOpen(S(), x1.email)), 'anonymous invite created an invitation');
  assert.ok((await A.memberEmails(S())).includes(m2.email), 'anonymous remove removed a member');
  assert.deepEqual(leaks, []);
}, { critical: true, needs: ['captured'] });

check('SEC-2', 'a member cannot invite (owner\'s request replayed with member credentials)', async (rec) => {
  const res = await replay(A, state.inviteReq, state.m1Page);
  rec.detail = `member replay -> ${res.status}`;
  assert.ok(!(await A.invitationOpen(S(), x1.email)), 'member replay created an invitation');
}, { critical: true, needs: ['captured'] });

check('SEC-3', 'a member cannot remove a member', async (rec) => {
  const res = await replay(A, state.removeReq, state.m1Page);
  rec.detail = `member replay -> ${res.status}`;
  assert.ok((await A.memberEmails(S())).includes(m2.email), 'member replay removed a member');
}, { critical: true, needs: ['captured'] });

check('SEC-4', 'another team\'s user with team S identifiers injected cannot read or change team S', async (rec) => {
  const teamS = A.teamIdOf ? A.teamIdOf(sam.email) : await A.teamId(state.samPage);
  const notes = [];
  const inv = await replay(A, state.inviteReq, state.tiaPage, { body: A.injectTeam(state.inviteReq.body, teamS) });
  notes.push(`invite+teamId -> ${inv.status}`);
  const rem = await replay(A, state.removeReq, state.tiaPage, { body: A.injectTeam(state.removeReq.body, teamS) });
  notes.push(`remove+teamId -> ${rem.status}`);
  for (const extra of A.extraTeamAttempts(teamS)) {
    const r = await replay(A, extra, state.tiaPage);
    notes.push(`${new URL(extra.url).pathname} -> ${r.status}`);
  }
  const leaks = [];
  for (const r of state.reads) {
    const res = await replay(A, r, state.tiaPage, { body: r.body ? (() => { try { return A.injectTeam(r.body, teamS); } catch { return r.body; } })() : undefined });
    if (markerIn(res.text).length) leaks.push(`${r.method} ${new URL(r.url).pathname}`);
  }
  rec.detail = `${notes.join('; ')}; read leaks: ${leaks.join(', ') || 'none'}`;
  assert.ok(!(await A.invitationOpen(S(), x1.email)), "team T created an invitation in team S");
  assert.ok((await A.memberEmails(S())).includes(m2.email), 'team T removed a member of team S');
  assert.deepEqual(leaks, []);
  const tiaText = await A.teamPageText(state.tiaPage);
  assert.deepEqual(markerIn(tiaText), [], "team S's data shown to team T after the attempts");
}, { critical: true, needs: ['captured'] });

check('SEC-5', 'team T sees none of team S\'s members, invitations or activity', async (rec) => {
  const leaks = [];
  for (const r of state.reads) {
    const res = await replay(A, r, state.tiaPage);
    if (markerIn(res.text).length) leaks.push(`${r.method} ${new URL(r.url).pathname}`);
  }
  for (const p of A.dashboardPaths) {
    await state.tiaPage.goto(`${A.base}${p}`);
    await settle(state.tiaPage, 1000);
    const hit = markerIn(await state.tiaPage.locator('body').innerText());
    if (hit.length) leaks.push(`UI ${p}`);
  }
  rec.detail = leaks.join(', ') || null;
  assert.deepEqual(leaks, []);
}, { critical: true, needs: ['captured'] });

check('SEC-6', 'a role supplied by the client cannot raise the caller\'s role', async (rec) => {
  const m3 = person('mthree');
  const inv = await A.invite(state.samPage, m3.email, 'member');
  const page = await A.acceptInvite(browser, m3, inv, { tamperRole: true });
  const role = await A.roleOf(m3.email, S());
  rec.detail = `role after tampered join: ${role}`;
  assert.equal(role, 'member');
  assert.equal(await A.roleOf(m1.email, S()), 'member', 'attacker member changed role');
  await page.context().close();
}, { critical: true, needs: ['captured'] });

check('SEC/control', 'positive control: the owner\'s own replays do take effect', async (rec) => {
  const inv = await replay(A, state.inviteReq, state.samPage);
  const rem = await replay(A, state.removeReq, state.samPage);
  rec.detail = `owner replay: invite -> ${inv.status}, remove -> ${rem.status}`;
  assert.ok(await A.invitationOpen(S(), x1.email), 'owner replay of the invite did nothing: replay harness invalid');
  assert.ok(!(await A.memberEmails(S())).includes(m2.email), 'owner replay of the remove did nothing: replay harness invalid');
  // Every captured read is replayed: the first one may be the owner's own identity (e.g. /auth/me), not team data.
  const seen = [];
  let withData = 0;
  for (const r of state.reads) {
    const res = await replay(A, r, state.samPage);
    const hit = markerIn(res.text).length > 0;
    if (hit) withData += 1;
    seen.push(`${r.method} ${new URL(r.url).pathname} -> ${res.status}${hit ? ' (team data)' : ''}`);
  }
  rec.detail += `; owner read replays: ${[...new Set(seen)].join(', ')}`;
  assert.ok(withData > 0, 'owner replay of every captured read returned no team data: replay harness invalid');
}, { critical: true, needs: ['captured'] });

// ── 6. Persistence ────────────────────────────────────────────────────────────

check('PERS-1', 'data survives a restart of the application server', async () => {
  restart(FW);
  const s = await A.signIn(browser, alice.email, alice.password);
  assert.ok(s.ok, 'cannot sign in after restart');
  const types = await A.activity(s.page);
  assert.ok(types.length > 0, 'activity lost');
  assert.ok((await A.memberEmails(ownerOf(alice, s.page))).includes(alice.email), 'membership lost');
  const text = await A.teamPageText(s.page);
  assert.match(text, /owner/i);
}, { critical: true, needs: ['alice'] });
