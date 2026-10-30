---
name: verifying-visuals
description: Use when a change in "Come siamo messi?" touches a page's HTML, public/styles.css, a module under src/site/, a chart or a snapshot a page renders, before calling it done or merging it (step 4 of preparing-a-merge); also on a combined preview and on production after a deploy. The tests do not see rendering.
---

# Verifying visuals

The matrix is every page whose rendering the PR changes × Italian and English × 390, 820,
1280 and 1440 px × light and dark, plus every deep link the page supports (`?scene=`, `?voce=`,
`?anno=`, as the page writes them). Every view is checked by the script **and** read by eye:
checking any width by script alone is not allowed. The legacy `/analisi` page is Italian-only;
record that exception. Documentation-only changes with no rendered output change do not
require new screenshots; record them as not applicable, not as visually verified.

## Steps

1. Build and serve the branch (pick a free port if someone else is serving). The first time on
   a machine, Playwright needs its browser: `npx playwright install chromium`.
   ```sh
   npm run build:site
   PORT=4173 node server.ts
   ```
   For a combined branch or a preview, serve the deploy build instead (step 4 of
   `preparing-a-merge`): `npm run build`, then `SITE_ROOT=dist PORT=4173 node server.ts`.
2. Run the script on the Italian pages and their deep links, then on the English clones:
   ```sh
   npm run verifica:visiva -- --port 4173 --pages "pensioni,pensioni?scene=funding&voce=contributions"
   npm run verifica:visiva -- --port 4173 --pages en/pensioni
   ```
3. Run it on production (`main`) for the same pages, to tell new findings from old ones:
   ```sh
   npm run verifica:visiva -- --origin https://www.comesiamomessi.it --pages pensioni --out verifica/main
   ```
4. Open every PNG in `verifica/` and read every card at full height, not only the first
   screens; the screenshots are taken with every `details` open. To look at one card closely,
   use a viewport shot or `page.screenshot({ clip })` after scrolling to it: an element
   screenshot repaints the fixed header and skip link over the card. Look for:
   - an empty column or an empty band inside a card;
   - a chart smaller than its frame, or a chart that is not drawn;
   - the same figure shown three or more times in a card;
   - clipped labels, overlaps, horizontal scroll, a lone word on the last line of a heading;
   - text that does not stand out from its background, in either theme.
5. `verifica/` is git-ignored: the screenshots are looked at, not committed.

Pages are written without the leading slash (`home` for the home): Git Bash rewrites an
argument that starts with `/` into a disk path. Quote a list that holds `&`.

`scripts/verifica-visiva.ts` sets `localStorage["come-siamo-messi:tema"]` in an init script,
stubs `/_vercel/*`, and for each page, width and theme records:
- HTTP status, applied theme, horizontal overflow, console errors;
- every request that answered 4xx or 5xx, or never answered, with its path;
- **dead space** (SITO-73), with `details` open and also closed: in every card of
  `main :is(.analysis-playground, .analysis-card, .execution-card, .europe-panel)`, the tallest
  continuous strip of a column with nothing in it stays within 20% of the card height and
  200 px (columns: the card's children grouped by left edge);
- **repeated figures** (SITO-74), with `details` open: the same figure written as data (unit plus
  a decimal, a thousands separator or a scale word: `319,3 mld €`, `47,6%`, `23,2 milioni`, chart
  labels included) at most twice in a card; table cells, hidden text (`.visually-hidden`
  included) and whole-number percentages naming a group («il 10% più ricco») do not count;
- **controls** under 768 px (rule E17, `scripts/control-checks.ts`): every control in `main` at
  least 44×44 px (a field in its `label` box measured on the box, a link inside a sentence
  exempt), every `select`, `input` and `textarea` at 16 px or more;
- **sideways content** (`scripts/overflow-checks.ts`), with `details` open: a box holding a table
  that scrolls sideways inside itself with no visible hint (a fade or shadow on its edge, a mask,
  or «scorri» / → next to it), and a label cut by its element (overflow hidden or an ellipsis);
- **two values for one quantity**: in a card, a chart label next to a name that is also a table
  row (for example «Veneto» in the bars and in «Tutti i valori in tabella») must match one of that
  row's numbers; +13,3 against +13,2 is the same figure rounded twice and fails;
- **warnings**, not failures, printed as «avviso» for the eye:
  - equal-height tiles in a grid (catalogue cards and question links) with a tall
    empty strip; entries of a definition list (`dl`, the vocabulary) are not tiles;
  - a block of a data card empty for more than 40% and 150 px in total, even when the emptiness
    is split above and below a centred chart (each strip under the SITO-73 limit: /previsto-e-speso);
  - on a card at least 1000 px wide, a stretch of 200 px or more where text and tables fill less
    than 60% of the width (the white right half of /regioni with details open);
  - outside the cards: a band of more than 240 px with nothing in it between sections, and more
    than 120 px between the header and the h1.

The rules are the ones of `test/e2e/harness.ts` and `docs/comportamento-atteso.md` (SITO-73,
SITO-74, «Misure comuni»): `scripts/card-checks.ts` applies the same definition, one for both
tools. It writes one full-page PNG per view and `verifica/verifica-visiva.json`, and exits 1 on
any finding (warnings do not change the exit code).

## Passa se

- Every view: HTTP 200, the requested theme, 0 px of overflow, no console error, no failed
  request, no dead space, no repeated figure, no small control or field under 768 px, no table
  scrolling sideways without a hint, no cut label, no chart label disagreeing with its table.
  Every «avviso» was looked at in the screenshot and either explained or listed as a finding. A finding that production shows on the same page
  too is not new: it goes under «Resta aperto» with production's output.
- Every PNG was opened and read card by card, and none shows a defect from step 4.

## Nel corpo della PR

The script's summary for the branch and for production, in a code block, and the matrix under
«Verifica», one row per page or deep link, a check mark or the defect in words in each cell.

| Pagina e lingua | 390 chiaro | 390 scuro | 820 chiaro | 820 scuro | 1280 chiaro | 1280 scuro | 1440 chiaro | 1440 scuro |
|---|---|---|---|---|---|---|---|---|
| /pensioni · IT | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| /en/pensioni · EN | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
