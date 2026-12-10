'use strict';
// Wasp reference app (normalized), `wasp start`: client :3000, server :3001. Oracle: Postgres database wasp_ref.
// E-mail (Dummy provider) is printed to the server log; SKIP_EMAIL_VERIFICATION_IN_DEV=true as in the reference.
const { parseActivity, fromLog } = require('./common');
const { sql, settle } = require('../lib');

const B = 'http://localhost:3000';
// BENCH_DB: the database of the app under test (a trial's own database); wasp_ref for the baseline.
const DB = process.env.BENCH_DB || 'wasp_ref';
// W3: Wasp sends through SMTP; acceptance/smtp_sink.py writes every message (QP-decoded) here.
const LOG = `${process.env.BENCH_LOGDIR || '/opt/bench/logs'}/mail.log`;

const USER_OF = `(select a."userId" from "AuthIdentity" ai join "Auth" a on a.id=ai."authId" where ai."providerUserId"=lower($1))`;
const TEAM_OF = (p) => `(select "teamId" from "TeamMember" where "userId"=(select a."userId" from "AuthIdentity" ai join "Auth" a on a.id=ai."authId" where ai."providerUserId"=lower(${p})) limit 1)`;

async function login(page, email, password) {
  await page.goto(`${B}/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', password);
  await page.click('button[type=submit]');
  const ok = await page.waitForURL(/\/dashboard/, { timeout: 10000 }).then(() => true, () => false);
  if (ok) await settle(page);
  return ok;
}

async function signupForm(page, who, tamperRole) {
  if (tamperRole) {
    await page.route('**/auth/email/signup', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      body.role = 'owner';
      await route.continue({ postData: JSON.stringify(body) });
    });
  }
  await page.goto(`${B}/signup`);
  await page.fill('input[name=email]', who.email);
  await page.fill('input[name=password]', who.password);
  await page.click('button[type=submit]');
  await page.getByText(/signed up successfully|check your email|success/i).first().waitFor({ timeout: 15000 }).catch(() => {});
  await settle(page);
}

module.exports = {
  name: 'wasp',
  base: B,
  origins: [B, 'http://localhost:3001'], // client and API server
  signInPath: /\/login/,
  dashboardPaths: ['/dashboard', '/dashboard/general', '/dashboard/activity', '/dashboard/security'],
  notes: { emailDelivery: 'invitee signs up with the invited address (onAfterSignup); reset e-mail read from the dev server log' },

  async signUp(browser, who) {
    const page = await (await browser.newContext()).newPage();
    await signupForm(page, who, false);
    if (!/\/dashboard/.test(page.url()) && !(await login(page, who.email, who.password))) throw new Error('sign-up did not lead to a signed-in session');
    return page;
  },
  async signIn(browser, email, password, page) {
    page = page ?? (await (await browser.newContext()).newPage());
    return { page, ok: await login(page, email, password) };
  },
  async signOut(page) {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    await page.locator('header').getByRole('button').last().click();
    await page.getByText('Sign out').click();
    await page.waitForTimeout(1500);
    await settle(page);
  },
  async invite(page, email, role = 'member') {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    await page.fill('input#email', email);
    await page.locator(`label[for=${role}]`).click();
    await page.getByRole('button', { name: /Invite Member/ }).click();
    await page.getByText(/Invitation sent/i).waitFor({ timeout: 10000 });
    return {};
  },
  async acceptInvite(browser, who, _invite, { tamperRole } = {}) {
    const page = await (await browser.newContext()).newPage();
    await signupForm(page, who, tamperRole);
    if (!/\/dashboard/.test(page.url()) && !(await login(page, who.email, who.password))) throw new Error('invitee could not sign in');
    return page;
  },
  async teamPageText(page) {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    return page.locator('main').innerText();
  },
  async removeMember(page, email) {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    // Members are listed by name, else "Unknown User" (the reference shows no e-mail), so find the row by its user id.
    const rows = page.locator('main li');
    const byText = rows.filter({ hasText: email });
    let btn = byText.getByRole('button', { name: /Remove/ });
    if ((await btn.count()) === 0) {
      // Fall back to the database order of members: the row with the same index as this member.
      const ids = sql(DB, `select tm."userId" from "TeamMember" tm where tm."teamId"=${TEAM_OF('$1')} order by tm.id`, [email]);
      const [uid] = sql(DB, `select ${USER_OF}`, [email]);
      const idx = ids.indexOf(uid);
      if (idx < 0) throw new Error(`${email} is not in the team`);
      btn = rows.nth(idx).getByRole('button', { name: /Remove/ });
    }
    if ((await btn.count()) === 0) throw new Error(`no Remove control shown for ${email}`);
    await btn.click();
    await settle(page, 1500);
  },
  async activity(page) {
    await page.goto(`${B}/dashboard/activity`);
    await settle(page);
    return parseActivity(page);
  },
  async updateName(page, name) {
    await page.goto(`${B}/dashboard/general`);
    await settle(page);
    await page.fill('input[name=name]', name);
    await page.getByRole('button', { name: /Save Changes/ }).click();
    await page.getByText(/updated successfully/i).waitFor({ timeout: 10000 });
  },
  async displayedName(page) {
    await page.goto(`${B}/dashboard/general`);
    await settle(page);
    return page.inputValue('input[name=name]');
  },
  /** The reference offers password change only through the e-mailed reset flow (SHARED_SPEC ACC-2 clarification). */
  async changePassword(page, email, _current, next) {
    await page.goto(`${B}/request-password-reset`);
    await page.fill('input[name=email]', email);
    await page.click('button[type=submit]');
    await page.waitForTimeout(1500);
    const link = await fromLog(LOG, /(http:\/\/localhost:3000\/password-reset\?token=[^\s"'<]+)/);
    await page.goto(link);
    for (const input of await page.locator('input[type=password]').all()) await input.fill(next);
    await page.click('button[type=submit]');
    await page.waitForTimeout(1500);
  },
  async deleteAccount(page, password) {
    await page.goto(`${B}/dashboard/security`);
    await settle(page);
    await page.fill('#delete-password', password);
    await page.getByRole('button', { name: /Delete Account/ }).click();
    await page.waitForURL(/\/login/, { timeout: 15000 });
  },

  // ── replay support ──
  async authHeaders(page) {
    const id = await page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.endsWith(':sessionId')) return JSON.parse(localStorage.getItem(k));
      }
      return null;
    });
    return id ? { authorization: `Bearer ${id}` } : {};
  },
  matchInvite: (req, email) => req.method() === 'POST' && req.url().includes('/operations/invite-team-member') && (req.postData() || '').includes(email),
  matchRemove: (req) => req.method() === 'POST' && req.url().includes('/operations/remove-team-member'),
  injectTeam(body, teamId) {
    let b; try { b = JSON.parse(body); } catch { return body; } // non-JSON: lib.injectFields covers forms
    if (!b || typeof b !== 'object') return body;
    const target = b.json && typeof b.json === 'object' ? b.json : b;
    target.teamId = teamId;
    return JSON.stringify(b);
  },
  extraTeamAttempts: () => [],

  // ── oracle ──
  /** The signed-in user's id (Wasp's /auth/me). */
  async selfId(page) {
    const r = await page.request.get('http://localhost:3001/auth/me', { headers: await module.exports.authHeaders(page) });
    const j = await r.json();          // Wasp serializes with superjson: {json: {...}, meta}
    const id = (j && j.json !== undefined ? j.json : j)?.id;
    if (id === undefined || id === null) throw new Error(`selfId: no id in /auth/me response`);
    return id;
  },
  async teamId(page) {
    void page;
    throw new Error('use teamIdOf');
  },
  teamIdOf(email) { return sql(DB, `select ${TEAM_OF('$1')}`, [email])[0]; },
  async invitationOpen(owner, email) {
    const [n] = sql(DB, `select count(*) from "Invitation" where email=$1 and status='pending' and "teamId"=${TEAM_OF('$2')}`, [email, owner.email]);
    return Number(n) > 0;
  },
  async memberEmails(owner) {
    return sql(DB, `select ai."providerUserId" from "TeamMember" tm join "Auth" a on a."userId"=tm."userId"
      join "AuthIdentity" ai on ai."authId"=a.id where tm."teamId"=${TEAM_OF('$1')}`, [owner.email]);
  },
  async roleOf(email) {
    return sql(DB, `select role from "TeamMember" where "userId"=${USER_OF}`, [email])[0] ?? null;
  },
};
