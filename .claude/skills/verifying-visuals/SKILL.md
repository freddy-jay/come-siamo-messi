---
name: verifying-visuals
description: Use when a change in "Come siamo messi?" touches a page's HTML, public/styles.css, a module under src/site/, a chart or a snapshot a page renders, before calling it done or merging it (step 4 of preparing-a-merge); also on production after a deploy. The tests do not see rendering.
---

# Verifying visuals

## Steps

1. Build and serve the branch (pick a free port if someone else is serving). The first time on
   a machine, Playwright needs its browser: `npx playwright install chromium`.
   ```sh
   npm run build:site
   PORT=4173 node server.ts
   ```
2. Every page the PR touches, Italian, at 390, 820 and 1280 px, light and dark:
   ```sh
   npm run verifica:visiva -- --port 4173 --pages pensioni,debito-pubblico
   ```
3. The English clones at 390 px:
   ```sh
   npm run verifica:visiva -- --port 4173 --pages en/pensioni,en/debito-pubblico --widths 390 --themes light
   ```
4. Open every PNG in `verifica/` and look at it (an agent reads it with its image tool). Look
   for clipped labels, horizontal scroll, overlaps, text that does not stand out from its
   background, empty or half-drawn charts, a lone word on the last line of a heading.
5. `verifica/` is git-ignored: the screenshots are looked at, not committed.

Pages are written without the leading slash (`home` for the home): Git Bash rewrites an
argument that starts with `/` into a disk path. `scripts/verifica-visiva.ts` sets
`localStorage["come-siamo-messi:tema"]` in an init script before the page loads, stubs
`/_vercel/*` so no fake visit is counted, waits for the network and the fonts, and saves one
full-page PNG per page, width and theme, plus `verifica/verifica-visiva.json` with the applied
theme, the horizontal overflow and the console errors of each view. Other options: `--widths`,
`--themes`, `--out`, and `--origin https://www.comesiamomessi.it` in place of `--port`.

## Passa se

- The script exits 0: every view answers HTTP 200, takes the requested theme, overflows by
  0 px and logs no console error.
- Every PNG was opened, and none shows a defect from step 4.

## Nel corpo della PR

The matrix under «Verifica», one row per page, a check mark or the defect in words in each
cell; a defect that stays also goes under «Resta aperto».

| Pagina | 390 chiaro | 390 scuro | 820 chiaro | 820 scuro | 1280 chiaro | 1280 scuro | EN 390 |
|---|---|---|---|---|---|---|---|
| /pensioni | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
