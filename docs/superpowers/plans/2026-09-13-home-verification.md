# Homepage verification, 13 September 2026

The homepage opens with a selectable comparison of household shares and wealth
shares, then debt/GDP, real GDP and tax burden charts. Each comparison links to
its lesson and complete data. The existing 13-topic catalogue and both reading
paths remain available. Design, explanation and final review were handled by
Astra 6; Luna workers implemented CSS from a precise specification and English
translations, both reviewed by the parent.

- `npm run check`: all stages passed, 186 tests, no skips. Six new tests cover
  updated observations, missing wealth shares, euro conversion, quality flags,
  common periods, line gaps and valid target lessons.
- `npm run build`: 117 published assets; source modules and home CSS included
  in the Vercel manifest and allowlist. Cache version 199 on production pages.
- Visually inspected home at 390, 820 and 1280 px, Italian and English, light
  and dark themes. No horizontal overflow. Group buttons have 44 px targets.
  Inspected chart axes, proportional bars, labels and currency units.
- Changed all three wealth groups; values and highlighted families updated
  without changing the proportions. Tested the direct data catalogue and its
  12 topic links plus the source catalogue.
- Followed wealth/debt lesson links in Italian and growth/tax links in English;
  confirmed the intended steps and loaded complete data views. Tested direct
  data links with retained lesson query parameters.
- A temporary localhost proxy returned a null wealth share: “Not published”
  stayed readable at 390 px and no zero was fabricated. A simulated HTTP 503
  kept all three other charts and the catalogue available. Fixed duplicated
  error-state links, then checked recovery. The only browser console errors
  came from these deliberate 503 responses.

The subsequent [snapshot refresh](../../data-refresh-2026-09-13.md) passed all
188 tests and brought the wealth headline to Q1 2026 (60.4%). It also corrected
the homepage source badge to Banca d’Italia and raised the cache version to 200.
Observation periods must not be confused with acquisition dates. The main lessons verification remains in
`2026-09-13-site-lessons-verification.md`.
