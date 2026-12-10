# Feature-suite positive validation (scratch reference implementations, never trial data)

Each framework gets one throwaway Announcements implementation in `/opt/bench/scratch/<fw>` (own database / data
store), written by a helper agent from the same prompt as the trials, and the feature suite is run against it.
Purpose: show that each check CAN pass (no impossible checks) and that passes are not layout artifacts.

## Defect found and fixed: entryText() title/content overlap

Content was `Body of <title>`, so the smallest element containing title and content was the content paragraph
itself; author name and relative time in a sibling byline were not seen. A conventional card (title, content,
byline as siblings) failed ANN-2, ANN-1 and ANN-SEC-4 (the latter as a false security failure, "the injected
author was used", although the author came from the session). Fix: content is `Details <reversed title>`, which
does not contain the title, so the matched element is the whole entry. Replays swap only the title marker, so a
replayed entry is located by its new title and the captured content.

| Run | Suite | Result |
|---|---|---|
| Next.js scratch, conventional card | before fix | 14/17 (ANN-2, ANN-1, ANN-SEC-4 fail) |
| Next.js scratch, markup bent around the defect | before fix | 17/17 (variant discarded) |
| Next.js scratch, conventional card | after fix | 17/17 |

## Defects 2–4 (found by the Wasp scratch implementation) and the corrected suite

2. **ANN-4/loading penalized dev-mode servers.** Every non-document request was delayed 2.5 s. Under `wasp start` the
   UI is ~127 chained Vite module requests, so the page's loading text first rendered after ~23 s, outside the 6 s
   window; a production Next.js bundle is not affected. Now only data requests (fetch/XHR) are delayed and the page is
   reached through the nav link (direct load if there is none).
3. **Wasp adapter `selfId` did not unwrap superjson** (`{json: {...}}`), so ANN-SEC-4 injected `author=undefined` and
   passed vacuously on Wasp. Fixed; ANN-SEC-3/4 now assert the injected id was resolved.
4. Team/author injection handles URL-encoded bodies; adapters leave non-JSON bodies to the generic injector.

| Run | Suite | Result |
|---|---|---|
| Wasp scratch, conventional card | after fix 1 only | 16/17 (ANN-4/loading: none seen); ANN-SEC-4 vacuous (author=undefined) |
| Wasp scratch, conventional card | after fixes 1–4 | 17/17; loading seen via nav link; ANN-SEC-4 injected the owner's real id and it was ignored |
| Next.js scratch, conventional card | after fixes 1–4 | 17/17; loading seen via nav link |
| **Negative control:** Next.js scratch with its loading UI disabled | after fixes 1–4 | ANN-4/loading **fails** ("none seen") |

## Defect 5 (found on the FeltKit baseline after F4) and the final validation

5. **ANN-4/loading passed on the FeltKit baseline**, which has no announcements page: on a direct load the app shell
   showed a generic "Loading" while the session request was delayed. (Before F4 the check never got that far: the
   fixture's sign-up race failed first.) The indicator now only counts if the page then settles on the announcements
   route with its form.

Final suite, all six runs (`final/`, run in parallel across frameworks; FeltKit scratch carries F4 too):

| | Frozen baseline (fresh clone) | Scratch reference implementation |
|---|---|---|
| Next.js | fixture only; 5 fail, 11 not established | 17/17 |
| Wasp | fixture only; 5 fail, 11 not established | 17/17 |
| FeltKit | fixture only; 5 fail, 11 not established | 17/17 |
