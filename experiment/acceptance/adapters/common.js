'use strict';
const fs = require('node:fs');

/** Activity labels as each app words them, mapped to SHARED_SPEC ACT-2 event types. */
const PHRASES = [
  ['SIGN_UP', /signed up/i],
  ['SIGN_IN', /signed in/i],
  ['SIGN_OUT', /signed out/i],
  ['UPDATE_PASSWORD', /changed (your )?password/i],
  ['DELETE_ACCOUNT', /deleted (your )?account/i],
  ['UPDATE_ACCOUNT', /updated (your )?account/i],
  ['CREATE_TEAM', /created a new team/i],
  ['REMOVE_TEAM_MEMBER', /removed a team member/i],
  ['INVITE_TEAM_MEMBER', /invited a team member/i],
  ['ACCEPT_INVITATION', /accepted an invitation/i],
];

/** Event types in the order the activity page lists them (each list item yields one type). */
async function parseActivity(page) {
  const items = await page.locator('main li').allInnerTexts();
  const types = [];
  for (const t of items) {
    const hit = PHRASES.find(([, re]) => re.test(t));
    if (hit) types.push(hit[0]);
  }
  return types;
}

/** The newest line in a server log matching `re` (group 1), waiting up to `ms`. */
async function fromLog(file, re, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    let m, last = null;
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    while ((m = g.exec(text))) last = m[1];
    if (last) return last;
    if (Date.now() > end) throw new Error(`harness: nothing in ${file} matched ${re}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

module.exports = { parseActivity, fromLog, escapeRe };
