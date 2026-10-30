---
name: checking-readability
description: Use when a PR of "Come siamo messi?" adds a page or changes a page's title, opening sentence, copy or the controls near the top (step 6 of preparing-a-merge). The citizen test, measured on a 390×844 phone and compared between main and the PR.
---

# Checking readability (the citizen test, measured)

## Steps

1. Serve the PR build (step 1 of `verifying-visuals`).
2. Measure the pages the PR touches on the PR and on production, which is `main` once its
   deploy is green:
   ```sh
   npm run misura:pagina -- --port 4173 --pages pensioni,en/pensioni
   npm run misura:pagina -- --origin https://www.comesiamomessi.it --pages pensioni,en/pensioni
   ```
3. Grep the added copy for em dashes:
   ```sh
   git diff origin/<base>...HEAD -U0 -- public src/site | grep -nE '^\+.*—'
   ```
4. Read each changed page once, at 390 px, as someone who is not an expert (`AGENTS.md`,
   principles 1 and 4).

`scripts/misura-pagina.ts` opens each page at 390×844 and prints the `h1`; the page's
question as the menu shows it (`NAV_LINKS`, in the page's language) and whether the two match;
the first sentence after the `h1`, whether it holds a digit and whether it comes before the
first control; controls on the first screen and in the page; charts on the first screen; page
height in 844 px screens; horizontal overflow. A control is a visible `button`, `select`,
`input`, `textarea`, `summary` or element with role `button`, `tab`, `switch` or `slider`
inside `main`, at least half inside the window; links do not count.

## Passa se

- `h1 uguale alla domanda: sì` (the `NAV_LINKS` question word for word; in English its
  translation) for pages registered in `NAV_LINKS`. The home keeps «Come siamo messi?»
  (its menu entry points to `/#conti`). Catalogo, Vocabolario and 404 have their own clear
  titles and answers; they are outside that registry.
- On data pages the first sentence answers with a real number from the snapshot, before
  any control. Catalogo answers with provenance, Vocabolario with a definition and the 404
  with the missing-page explanation; do not invent a statistic to satisfy the digit check.
- At most one chart on the first screen; horizontal overflow 0 px.
- Each figure has one home in a card: it appears at most twice, as the answer and in one place
  of the chart (not again in a legend, a callout and a readout). The page's opening sentence
  may also give it, as the first card's answer (rule D12). `npm run verifica:visiva` counts
  repeats inside a card as «cifra ripetuta».
- Controls on the first screen and page height are not higher than on main, or the PR body
  says why.
- One reading at 390 px is enough: short sentences, jargon glossed in brackets the first time
  ("mediana (il valore a metà classifica)"), counters that agree ("1 pubblicazione"), no marketing
  verbs, "qui sopra" and "qui sotto" still true in one column, no em dash in reader-facing text.
- No new way to navigate and no second place for the same answer: grouped menu, no chips or
  tab strip in the bar, no search in the menu, IT/EN toggle in the bar.

## Nel corpo della PR

Under «Verifica»: the two outputs of step 2 in a code block (main first, then the PR), and one
line on the reading: what a first-time reader understands from the first screen.
