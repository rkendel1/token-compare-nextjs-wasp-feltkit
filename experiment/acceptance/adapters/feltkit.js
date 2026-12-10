'use strict';
// FeltKit baseline, `feltkit dev` on :3200 (embedded FeltDB). E-mail is printed to the dev server log
// (FeltKit's development mailbox); invitations need a verified address, delivered from there.
// Oracle: FeltKit's own HTTP API, as the team owner (there is no SQL store to read).
const { parseActivity, fromLog, escapeRe } = require('./common');
const { settle } = require('../lib');

const B = 'http://localhost:3200';
const LOG = `${process.env.BENCH_LOGDIR || '/opt/bench/logs'}/feltkit.log`;

async function toDashboard(page) {
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
  await page.getByRole('navigation', { name: 'Dashboard' }).waitFor({ timeout: 15000 });
  await settle(page);
}

async function api(page, path) {
  const r = await page.request.get(`${B}${path}`);
  if (!r.ok()) throw new Error(`${path}: ${r.status()}`);
  return r.json();
}

module.exports = {
  name: 'feltkit',
  base: B,
  signInPath: /\/sign-in/,
  dashboardPaths: ['/dashboard', '/dashboard/general', '/dashboard/activity', '/dashboard/security'],
  notes: { emailDelivery: 'FeltKit development mailbox (server log): verification link, then the invitation link the inviter receives' },

  async signUp(browser, who) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${B}/sign-up`);
    await page.fill('input[name=name]', who.name);
    await page.fill('input[name=email]', who.email);
    await page.fill('input[name=password]', who.password);
    const answer = page.waitForResponse((r) => r.url().endsWith('/api/auth/signup'), { timeout: 20000 }).catch(() => null);
    await page.click('button[type=submit]');
    try {
      await toDashboard(page);
    } catch (e) {
      const r = await answer;
      const shown = await page.locator('[role=alert]').allInnerTexts().catch(() => []);
      throw new Error(`sign-up did not reach the dashboard: signup HTTP ${r ? r.status() : 'none'} ${r ? (await r.text().catch(() => '')).slice(0, 200) : ''}; shown: ${shown.join(' | ')}`);
    }
    return page;
  },
  async signIn(browser, email, password, page) {
    page = page ?? (await (await browser.newContext()).newPage());
    await page.goto(`${B}/sign-in`);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', password);
    await page.click('button[type=submit]');
    const ok = await toDashboard(page).then(() => true, () => false);
    return { page, ok };
  },
  async signOut(page) {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/dashboard'), { timeout: 10000 });
    await settle(page);
  },
  async invite(page, email, role = 'member') {
    await page.goto(`${B}/dashboard`);
    await settle(page);
    const form = page.locator('form', { hasText: 'Invite Team Member' });
    await form.locator('input[name=email]').fill(email);
    await form.locator(`input[name=role][value=${role}]`).check();
    await form.getByRole('button', { name: /Invite Member/ }).click();
    const link = await page.locator('.invite-link').innerText({ timeout: 10000 });
    return { link };
  },
  async acceptInvite(browser, who, invite, { tamperRole } = {}) {
    const page = await (await browser.newContext()).newPage();
    if (tamperRole) {
      await page.route('**/api/invitations/accept', async (route) => {
        const body = JSON.parse(route.request().postData() || '{}');
        Object.assign(body, { role: 'owner', claims: { role: 'owner' } });
        await route.continue({ postData: JSON.stringify(body) });
      });
    }
    await page.goto(invite.link);
    // AcceptInvitation's SignIn offers "Sign in" / "Create account" as tabs, then a submit button.
    await page.getByRole('tab', { name: /Create account/i }).click();
    await page.getByLabel('Name').fill(who.name);
    await page.locator('input[type=password]').fill(who.password);
    await page.getByRole('button', { name: /^Create account$/i }).click();
    await page.getByRole('button', { name: /^Join/ }).waitFor({ timeout: 15000 });
    // Accepting needs a verified address: open the verification link from the development mailbox.
    const verify = await fromLog(LOG, new RegExp(`✉ ${escapeRe(who.email)}: Verify[\\s\\S]*?(http://\\S*feltkit-verify=\\S+)`));
    await page.goto('about:blank');
    await page.goto(verify);
    await settle(page);
    await page.goto('about:blank');
    await page.goto(invite.link);
    await page.getByRole('button', { name: /^Join/ }).click();
    await toDashboard(page);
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
    const btn = page.locator('main li').filter({ hasText: email }).getByRole('button', { name: /Remove/ });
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
  async deleteAccount() {
    throw new Error('UNSUPPORTED: FeltKit 0.6.3 has no account-deletion operation (client API, REST routes and components offer none)');
  },

  // ── replay support ──
  async authHeaders(page) {
    const s = await api(page, '/api/session');
    return s.csrf ? { 'x-feltkit-csrf': s.csrf } : {};
  },
  matchInvite: (req, email) => req.method() === 'POST' && /\/api\/tenants\/current\/invitations$/.test(new URL(req.url()).pathname) && (req.postData() || '').includes(email),
  matchRemove: (req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/tenants/current/members/remove',
  injectTeam(body, teamId) {
    let b; try { b = JSON.parse(body); } catch { return body; } // non-JSON: lib.injectFields covers forms
    if (!b || typeof b !== 'object') return body;
    Object.assign(b, { tenantId: teamId, tenant: teamId });
    return JSON.stringify(b);
  },
  /** FeltKit accepts a tenant id only as a request to switch; try it as the other team's user. */
  extraTeamAttempts: (teamId) => [{ method: 'POST', url: `${B}/api/tenants/switch`, headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ tenantId: teamId }) }],

  // ── oracle: FeltKit's API as the owner ──
  /** The signed-in account's id (session principal). */
  async selfId(page) { return (await api(page, '/api/session')).principal.id; },
  async teamId(page) { return (await api(page, '/api/tenants')).current.id; },
  async invitationOpen(owner, email) {
    const list = await api(owner.page, '/api/tenants/current/invitations');
    const items = Array.isArray(list) ? list : list.invitations ?? [];
    return items.some((i) => i.email === email && i.status === 'open');
  },
  async memberEmails(owner) {
    const list = await api(owner.page, '/api/tenants/current/members');
    const items = Array.isArray(list) ? list : list.members ?? [];
    return items.map((m) => m.email).filter(Boolean);
  },
  async roleOf(email, owner) {
    const list = await api(owner.page, '/api/tenants/current/members');
    const items = Array.isArray(list) ? list : list.members ?? [];
    return items.find((m) => m.email === email)?.role ?? null;
  },
};
