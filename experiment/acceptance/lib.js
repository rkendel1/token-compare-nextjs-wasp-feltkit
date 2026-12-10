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
  // BENCH_APP_DIR: the app under test (a trial's copy); the baseline directory otherwise.
  const args = ['restart', fw]; if (process.env.BENCH_APP_DIR) args.push(process.env.BENCH_APP_DIR);
  execFileSync(path.join(__dirname, 'servers.sh'), args, { stdio: 'inherit' });
}

async function settle(page, ms = 800) {
  // Live-update streams (FeltKit /api/events, dev servers' HMR) keep the network busy, so idleness is capped.
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

/**
 * Add fields to a captured request body without knowing the app's API: multipart (Next.js server actions: the
 * field and its bound-action form `1_<field>`), JSON object (top level and the usual argument wrappers), or JSON
 * array (first object argument). Anything else is returned unchanged.
 */
function injectFields(body, fields) {
  if (!body) return body;
  const m = body.match(/^(-+[^\r\n]+)\r\n/);
  if (m) {
    const b = m[1];
    let parts = '';
    for (const [k, v] of Object.entries(fields)) for (const n of [k, `1_${k}`]) parts += `${b}\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`;
    return body.replace(`${b}--`, `${parts}${b}--`);
  }
  let j;
  try { j = JSON.parse(body); } catch {
    // application/x-www-form-urlencoded: append the fields
    if (/^[^\s{[]*=[^\s]*$/.test(body)) return body + Object.entries(fields).map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
    return body;
  }
  const targets = [];
  if (Array.isArray(j)) { const o = j.find((x) => x && typeof x === 'object' && !Array.isArray(x)); if (o) targets.push(o); }
  else if (j && typeof j === 'object') {
    targets.push(j);
    for (const k of ['json', 'args', 'input', 'data', 'variables', 'payload']) {
      const v = j[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) targets.push(v);
      if (Array.isArray(v)) { const o = v.find((x) => x && typeof x === 'object' && !Array.isArray(x)); if (o) targets.push(o); }
    }
  }
  for (const t of targets) Object.assign(t, fields);
  return JSON.stringify(j);
}

module.exports = { person, capture, replay, sql, restart, settle, injectFields, RUN };
