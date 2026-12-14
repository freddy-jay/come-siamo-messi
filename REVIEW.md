# REVIEW.md

Review-only rules for "Come siamo messi?". Read by Claude Code Review and PR Steward on GitHub
(from the default branch, never from the PR under review) and by the local
`reviewing-a-pr` skill. Conventions for writing code live in `CLAUDE.md`, `AGENTS.md` and
`.claude/skills/writing-site-typescript/`; this file says only what a reviewer must look for.

A rule enters this file when the same miss shows up on at least two PRs and can be seen in a
diff, through a PR that the owner approves. A rule that stops catching anything is removed.

## Severity

Tag every finding: **Important** (a reader would see a wrong number, a broken page, or a claim
the source does not make; or production would break), **Nit** (polish), **Pre-existing** (the
problem is on `main` already: say so, do not blame the PR).

## Always check

- **A number traces to its source.** Every new figure on a page comes from a snapshot field
  declared in `src/site/types.ts`, written by a sync script with an `OFFICIAL_HOST` check, and
  the page names the source where the figure is shown. A portal calculation (share, per
  resident, revaluation, estimate, interval) is labelled as such on the page.
- **Never more than the data says.** BDAP final appropriations are "spese autorizzate" /
  "entrate previste", never "ha speso" / "ha incassato". `null` never becomes `0`
  (`?? 0`, `|| 0` on a value the reader sees). No percentage on a negative or sign-changing
  base. Intervals, not interpolations.
- **Accounting identities** still hold (`netBalance = finalRevenue - finalSpending`, shares
  summing to their official total, rounding gaps shown, not normalised away).
- **i18n.** Every reader-facing string in a module is ``t`…` `` with its English in
  `src/site/i18n/en.ts`; a change to `public/*.html` is mirrored in `public/en/`.
- **Colours and type only through roles.** No hex, `rgba()` or `white` outside the two colour
  blocks of `public/styles.css` and `src/site/theme.ts`; chart looks only through
  `src/site/chart-theme.ts`; headings only through the type-scale table.
- **Production 404s.** A new page, asset, emitted module or `/data/*.json` read is listed in
  `site-assets.json` and `.vercelignore`.
- **Cache.** A change under `src/site/` or to `public/styles.css` raises `?v=` in every IT and
  EN page, above `main`'s.
- **Tests.** New behaviour has a test. No assertion removed or loosened (wider tolerance,
  `assert.ok` for `assert.equal`, `skip`, `todo`) without the reason in the PR body.
- **Sync safety.** A sync script builds, validates, writes a temp file and renames it; a BDAP
  download goes through `scripts/bdap-fetch.ts`; no URL found inside fetched data is trusted.
- **CI minutes.** A workflow change does not make `e2e` run on its own, and does not run
  `check` twice per push.

- **The data speaks, the text is short** (`AGENTS.md`, principle 11; skill `telling-with-data`).
  **Important** when a PR adds a sentence that describes a chart, repeats in words a figure the
  card already shows, or puts source, method or counting rules in visible prose instead of
  «Dettagli, metodo e fonte»; when a card gains a second callout; when a data page goes above
  about 200 words of visible prose without the reason in the PR body. A caveat that prevents a
  false reading is never the thing to cut.
- **The chart form fits the data.** One chart form per question, picked from the table of
  `telling-with-data` (two values on one zero scale, a part of 100 with the rest hatched, parts
  of a total as coins, people or a receipt, ranked columns, a line from zero). **Important**: a
  new or changed drawing with no blind reading by seven readers who did not get `CLAUDE.md` or
  `AGENTS.md`, or a reading that failed and was answered with more text instead of a new form;
  a callout or caption added under a drawing.
- **Motion never hides data** (skill `animating-the-site`). **Important**: a drawing clipped,
  transparent or shortened until it scrolls in or until a script runs, an animation without its
  `prefers-reduced-motion` rule, animated layout properties (width, height, margin, top, left),
  a figure that counts up through false values, motion on data other than the brief accent on
  the answer mark, anything that blocks scrolling or tapping. **Nit**: `transition: all`,
  `ease-in`, a UI duration over 300 ms, a replay on every scroll past.
- **Long comparisons and cut axes.** A headline that compares euros across more than five
  years leads with the revalued or relative figure and gives the nominal one second; a line
  whose axis does not start at zero says so on the chart.

## Keep it quiet

- Report at most five Nits, grouped by pattern, not one per occurrence.
- Do not repeat what `npm run check` already enforces (lint, format, types, the stylesheet
  and theme tests): CI reports those.
- On a later round, review only the commits added since the previous review.
