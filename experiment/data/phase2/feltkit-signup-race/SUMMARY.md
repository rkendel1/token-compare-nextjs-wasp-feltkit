# FeltKit sign-up session race (found during suite validation)

Symptom: after a browser sign-up the page shows "Authentication is required" and stays on the sign-up form.
First reported by the FeltKit scratch implementation; reproduced on the unmodified baseline.

| Measurement | Baseline 171f334 (F2 sign-up) | After F4 (85060fb) |
|---|---|---|
| Browser sign-ups, `probe.js` | 2/15 and 2/40 failed (4/55) | 0/40 failed |
| Acceptance fixture (3 sign-ups + invite), 10 runs | 2/10 failed | `fixture-10-runs-F4.txt` |

Mechanism (network capture in `probe-unpatched-15.txt`, times in ms from page load):
`POST /api/auth/signup` 201 (Set-Cookie) at 283 → FeltKit's React auth layer starts `GET /api/session` at 284 →
the app's `POST /api/tenants` at 285 → 201 with Set-Cookie (session rotated, AUTH.md) at 301 → the session read
returns at 303 **with Set-Cookie**, restoring the ended session → `POST /api/mutation/activity:record` 401 at 311.
(`cookie:false` in the capture is a Playwright artifact: `request.headers()` omits cookies.)

Classification: a race in FeltKit 0.6.3 (a session read that started before a rotation can re-set the ended
session), triggered by this baseline's sign-up code calling `createTenant()` right after `signUp()`. FeltKit was
not patched. The baseline was corrected in app code (normalization F4: let a session read finish first; if the
session is lost anyway, sign in again). The recovery branch handles the failure by construction; the race itself
was not forced in a test, so its exercise is not directly evidenced.

Next.js and Wasp, same fixture, 10 runs each: no fixture failure (`fixture-10-runs-pre-F4.txt`, all three frameworks).
