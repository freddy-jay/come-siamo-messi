---
name: reviewing-a-pr
description: Use when a pull request of "Come siamo messi?" needs its code review before merging (step 3 of preparing-a-merge), and again after new commits land on a PR that was already reviewed.
---

# Reviewing a PR

## Steps

1. Run `/code-review high <n>` (the user-level `code-review` skill; `<n>` is the PR number).
   Without Claude Code, read `gh pr diff <n>` against the list in step 4.
2. Triage every finding against `REVIEW.md` (severity tags and what to look for):
   confirmed, refuted with the evidence, or out of scope.
3. Fix each confirmed finding in its own commit (`fix(<area>): …`), then `npm run check`.
4. Read the diff once more against this list; a finding of your own goes through step 2 too.
   - **Correctness**: accounting identities still hold (`netBalance = finalRevenue - finalSpending`),
     years and units line up, `null` never reaches the page as 0, `shareOf` is not bypassed.
   - **Data honesty**: skill `checking-data-honesty`.
   - **House rules**: skill `writing-site-typescript` (the lints and what no lint sees).
   - **i18n**: every reader-facing string in ``t`…` ``, its English in `src/site/i18n/en.ts`,
     static page changes mirrored in `public/en/`.
   - **Design system**: colours only through the roles in `public/styles.css` and
     `siteTheme()`, no hex, `rgba()` or `white` elsewhere; fonts and radii through the tokens
     (`--font-sans`, `--font-mono`, `--radius`, `--radius-pill`); tap targets at least 44 px.
   - **Tests**: new behaviour has a test; no test loosened to pass.
   - **Accessibility**: every control has a name, a visible focus and a keyboard path; `aria-*`
     states follow the control; a new colour pair is measured with
     `node scripts/contrast.ts <light|dark> --<name> --<other-name>`.

## Passa se

No confirmed finding left unfixed, and `npm run check` green after the fixes.

## Nel corpo della PR

Under «Verifica»: "`/code-review high`: N rilievi, N corretti (commit), N respinti", then one
line per refuted finding with the reason it does not hold.
