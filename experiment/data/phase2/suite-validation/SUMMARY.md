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
