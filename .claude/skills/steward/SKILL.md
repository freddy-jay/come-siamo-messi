---
name: steward
description: House rules for keeping an open pull request of "Come siamo messi?" ready to land (conflicts, failing checks, review findings). Read by /steward, /ship and PR Steward.
user-invocable: false
disable-model-invocation: true
---

# Stewarding a PR

The watch keeps a PR mergeable; it never approves or merges. Merging to `main` deploys to
production on Vercel, and that step belongs to the owner alone.

Escalating or stopping on one item stops that item only: report it once, then carry on with the
other findings, checks and conflicts that don't depend on it. A reviewer's or another agent's
warning is something to check against the code, not a reason to stop.

## Before every push

1. `npm run check` green (build, typecheck, lint, format, escapes, tests). Never push to see
   whether CI passes.
2. Batch: one push per verified fix, never a commit at a time. Every push to an open PR costs
   a `check` run on a private repository with 2,000 Actions minutes a month.
3. A change under `src/site/` or `public/styles.css` raises `?v=` in every IT and EN page
   above `main`'s (`preparing-a-merge`, step 9).

## Failing checks

- `check` failed: reproduce with `npm run check` locally, fix, push once. Never re-run the
  workflow.
- `e2e` failed: reproduce the failing shard locally (`E2E_SHARD=<i>/8 npm run e2e`, the shard
  is in the job name «e2e (<i>)»), or the failing test alone with `--test-name-pattern`;
  `verifica/e2e/` holds the screenshots (artifact `verifica-e2e-<i>`). Never
  re-run, never skip, sleep or retry a test. If the label `e2e` is on, remove it before
  pushing the fix and leave it off: the owner puts it back for the pre-merge run.
- A test that fails without a root cause after three rounds: stop and report what was tried.
- `Vercel` failed: run `npm run build` and read `test/site-assets.test.ts`; a missing entry in
  `site-assets.json` is the usual cause.

## Conflicts

Update with a merge from the base, never a rebase or force-push. Read every resolved hunk with
`git show --remerge-diff HEAD`, run `npm run check`, and write one line per conflicted file
in the PR body (what each side wanted, what was kept). Snapshots under `public/data/`: take
the newer acquisition, then `npm run build:leads` and commit the HTML it rewrites.

## Review findings

Fix Important findings in their own `fix(<area>): …` commit. A finding that does not hold
gets a reply with the evidence. A redesign, a new data source, a change to a page's question
or anything touching `.github/`, `vercel.json`, `CLAUDE.md`, `REVIEW.md` or
`.claude/` is escalated to the owner, not fixed by the watch.

## Dependency PRs

`package-lock.json` is regenerated with `npm install`, never edited by hand. A Dependabot PR
that only touches dev dependencies is fine once `npm run check` is green; one that touches
`dependencies` (what Vercel installs) is escalated.
