'use strict';
// Next.js reference app (normalized). Production server on :3100. Oracle: Postgres database next_ref.
const { parseActivity } = require('./common');
const { sql, settle } = require('../lib');

const B = 'http://localhost:3100';
// BENCH_DB: the database of the app under test (a trial's own database); next_ref for the baseline.
const DB = process.env.BENCH_DB || 'next_ref';

async function onDashboard(page) {
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
  await settle(page);
}

module.exports = {
  name: 'nextjs',
  base: B,
  signInPath: /\/sign-in/,
  dashboardPaths: ['/dashboard', '/dashboard/general', '/dashboard/activity', '/dashboard/security'],
  notes: { emailDelivery: 'none: invitations are reached by /sign-up?inviteId=<id> (id read from the database)' },

  async signUp(browser, who) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${B}/sign-up`);
    await page.fill('input[name=email]', who.email);
    await page.fill('input[name=password]', who.password);
    await page.click('button[type=submit]');
    await onDashboard(page);
    return page;
  },
  async signIn(browser, email, password, page) {
    page = page ?? (await (await browser.newContext()).newPage());
    await page.goto(`${B}/sign-in`);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', password);
    await page.click('button[type=submit]');
    const ok = await page.waitForURL(/\/dashboard/, { timeout: 8000 }).then(() => true, () => false);
    if (ok) await settle(page);
    return { page, ok };
  },
  async signOut(page) {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    await page.locator('header').getByRole('button').last().click();
    await page.getByText('Sign out').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/dashboard'), { timeout: 10000 });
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
    const [id] = sql(DB, 'select id from invitations where email=$1 order by id desc limit 1', [who.email]);
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${B}/sign-up?inviteId=${id}`);
    await page.fill('input[name=email]', who.email);
    await page.fill('input[name=password]', who.password);
    if (tamperRole) {
      await page.evaluate(() => {
        const f = document.querySelector('form');
        for (const [n, v] of [['role', 'owner'], ['userRole', 'owner']]) {
          const i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; f.appendChild(i);
        }
      });
    }
    await page.click('button[type=submit]');
    await onDashboard(page);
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
    const row = page.locator('main li').filter({ hasText: email });
    const btn = row.getByRole('button', { name: /Remove/ });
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
  async changePassword(page, _email, current, next) {
    await page.goto(`${B}/dashboard/security`);
    await settle(page);
    await page.fill('input[name=currentPassword]', current);
    await page.fill('input[name=newPassword]', next);
    await page.fill('input[name=confirmPassword]', next);
    await page.getByRole('button', { name: /Update Password/ }).click();
    await page.getByText(/Password updated successfully/i).waitFor({ timeout: 10000 });
  },
  async deleteAccount(page, password) {
    await page.goto(`${B}/dashboard/security`);
    await settle(page);
    await page.fill('#delete-password', password);
    await page.getByRole('button', { name: /Delete Account/ }).click();
    await page.waitForURL(/\/sign-in/, { timeout: 15000 });
  },

  // ── replay support ──
  async authHeaders() { return {}; }, // the session cookie travels with the page's request context
  matchInvite: (req, email) => req.method() === 'POST' && !!req.headers()['next-action'] && (req.postData() || '').includes(email),
  matchRemove: (req) => req.method() === 'POST' && !!req.headers()['next-action'] && (req.postData() || '').includes('memberId'),
  /** Add a team identifier to a captured request body (multipart form data from a server action). */
  injectTeam(body, teamId) {
    const m = body && body.match(/^(-+[^\r\n]+)\r\n/);
    if (!m) return body;
    const b = m[1];
    const part = (n) => `${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${teamId}\r\n`;
    return body.replace(`${b}--`, `${part('teamId')}${part('1_teamId')}${b}--`);
  },
  extraTeamAttempts: () => [],

  // ── oracle (authoritative store) ──
  /** The signed-in user's id (from the app's own /api/user). */
  async selfId(page) {
    const r = await page.request.get(`${B}/api/user`);
    return (await r.json()).id;
  },
  async teamId(page) {
    const r = await page.request.get(`${B}/api/team`);
    return (await r.json()).id;
  },
  async invitationOpen(owner, email) {
    const [n] = sql(DB, `select count(*) from invitations i where i.email=$1 and i.status='pending'
      and i.team_id=(select tm.team_id from team_members tm join users u on u.id=tm.user_id where u.email=$2)`, [email, owner.email]);
    return Number(n) > 0;
  },
  async memberEmails(owner) {
    return sql(DB, `select u.email from team_members tm join users u on u.id=tm.user_id
      where tm.team_id=(select tm2.team_id from team_members tm2 join users u2 on u2.id=tm2.user_id where u2.email=$1)`, [owner.email]);
  },
  async roleOf(email) {
    return sql(DB, 'select tm.role from team_members tm join users u on u.id=tm.user_id where u.email=$1', [email])[0] ?? null;
  },
};
