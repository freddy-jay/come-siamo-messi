---
name: checking-data-honesty
description: Use when a PR of "Come siamo messi?" shows a new number, rewrites a sentence that states a figure, adds a snapshot field or a sync script, or downloads from a new domain (step 8 of preparing-a-merge).
---

# Checking data honesty

## Steps

1. List what the PR adds to the pages and to the data:
   ```sh
   git diff --stat origin/<base>...HEAD -- public src/site scripts
   ```
2. Grep the added lines for the common slips; read every hit:
   ```sh
   git diff origin/<base>...HEAD -U0 -- public src/site | grep -niE '^\+.*\b(ha|hanno|abbiamo) (speso|incassato)'
   git diff origin/<base>...HEAD -U0 -- src/site | grep -nE '^\+.*(\?\?|\|\|) ?0\b'
   git diff origin/<base>...HEAD -U0 -- src/site | grep -nE '^\+.*(%|shareOf|changePercent)'
   git diff origin/<base>...HEAD -U0 -- scripts | grep -nE '^\+.*https?://'
   ```
3. For every new number on a page, follow it back: page, module, snapshot field in
   `src/site/types.ts`, sync script, official dataset or table.

## Passa se

- Every number traces to a declared source (BDAP/MEF, ISTAT, Eurostat, Banca d'Italia, MEF
  Dipartimento delle Finanze, CPT), and the page names it where the number is shown.
- A new domain has a host check in its sync script before the first download (an
  `OFFICIAL_HOST` pattern, or the explicit `url.hostname` test of `scripts/sync-europe.ts`),
  throwing `OfficialHostError` otherwise; no URL found inside fetched data is trusted.
- Every portal calculation (share, per capita, revaluation, estimate, interval) is labelled
  where it is shown: "calcolo del portale", "stima del portale".
- Missing data is explained in full words, never rendered as 0. Main charts omit missing rows and never show "n.d." or technical source codes; official codes and quality flags remain in the details. No `?? 0` or `|| 0` hides a missing value.
- No percentage on a negative or sign-changing base: `shareOf` returns `null` there, keep it.
- Budget figures say "spese autorizzate", "entrate previste", "previsione definitiva"; never
  "ha speso" or "ha incassato".
- A rewritten official name keeps the official one reachable ("Nel rendiconto: …",
  `missionLabels(t)`, `BUDGET_CATEGORY_LABELS`).
- A new snapshot field is declared in `src/site/types.ts` first and covered by a test on the
  snapshot.

## Nel corpo della PR

Under «Verifica»: one line per new number (figure, source dataset or table code, where the
page names the source), and each grep hit from step 2 with why it is fine.
