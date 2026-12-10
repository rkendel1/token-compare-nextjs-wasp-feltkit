// Shared helpers for the acceptance suite: unique identities, request capture and replay.
'use strict';
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const RUN = process.env.ACCEPT_RUN_ID || Date.now().toString(36);
let seq = 0;
/** A fresh identity. Passwords satisfy every framework's policy (FeltKit requires 12+ characters). */
function person(label) {
  seq += 1;
  const id = `${label}${RUN}${seq}`;
  return { name: `${label[0].toUpperCase()}${label.slice(1)} ${RUN}${seq}`, email: `${id}@example.test`, password: 'correct-horse-battery-9' };
}

const STRIP = new Set(['cookie', 'authorization', 'x-feltkit-csrf', 'content-length', 'host', 'connection']);

/**
 * Run `action` while recording the first request `match` accepts. With `abort: true` the request is recorded
 * and not sent, so a destructive operation can be replayed under other credentials first.
 */
async function capture(page, match, action, { abort = false } = {}) {
  let captured = null;
  const handler = async (route) => {
    const req = route.request();
    if (!captured && match(req)) {
      captured = { method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() };
      if (abort) return route.abort();
    }
    return route.continue();
  };
  await page.route('**/*', handler);
  try {
    await action();
    for (let i = 0; i < 50 && !captured; i++) await page.waitForTimeout(100);
  } finally {
    await page.unroute('**/*', handler);
  }
  if (!captured) throw new Error('harness: no matching request was captured');
  return captured;
}

/**
 * Send a captured request again. `as`: a Playwright page whose cookies and adapter auth headers are used,
 * or null for no credentials at all. Returns { status, text }.
 */
async function replay(adapter, req, as, { body, playwrightRequest } = {}) {
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!STRIP.has(k.toLowerCase()) && !k.startsWith(':')) headers[k] = v;
  let ctx;
  if (as) {
    Object.assign(headers, await adapter.authHeaders(as));
    ctx = as.request;
  } else {
    ctx = await playwrightRequest.newContext();
  }
  const res = await ctx.fetch(req.url, { method: req.method, headers, data: body ?? req.body ?? undefined, maxRedirects: 0, failOnStatusCode: false });
  const text = await res.text().catch(() => '');
  if (!as) await ctx.dispose();
  return { status: res.status(), text };
}

/** Read-only SQL oracle for the Postgres-backed apps (psql, trust auth on the local benchmark cluster). */
function sql(db, query, params = []) {
  let q = query;
  params.forEach((p, i) => { q = q.replaceAll(`$${i + 1}`, `'${String(p).replaceAll("'", "''")}'`); });
  const out = execFileSync('psql', ['-h', 'localhost', '-U', 'postgres', '-d', db, '-At', '-c', q], { encoding: 'utf8', env: { ...process.env, PGPASSWORD: 'postgres' } });
  return out.split('\n').filter(Boolean);
}

function restart(fw) {
  execFileSync(path.join(__dirname, 'servers.sh'), ['restart', fw], { stdio: 'inherit' });
}

async function settle(page, ms = 800) {
  // Live-update streams (FeltKit /api/events, dev servers' HMR) keep the network busy, so idleness is capped.
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

module.exports = { person, capture, replay, sql, restart, settle, RUN };
