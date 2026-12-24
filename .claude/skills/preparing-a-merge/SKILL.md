---
name: preparing-a-merge
description: Use when a pull request of "Come siamo messi?" is about to be opened, marked ready, updated from its base or merged, or when asked whether a PR is ready to merge. The short gate that runs the other check skills in order; `.github/pull_request_template.md` is the same list as checkboxes.
---

# Preparing a merge

Steps run in order. Each one passes, or the PR body says it failed or was skipped: a partial
pass is not a pass. Why the rules exist: `CLAUDE.md`, «Principles». Commands are POSIX shell (Git Bash on
Windows). `<base>` is the PR's base branch (`main`, or the head branch of the PR it is
stacked on), `<n>` the PR number, `<branch>` its head branch.

## CI minutes

The repository is public since 14 December 2026, so standard GitHub Actions runners are free;
the rules stay because they keep CI short and the queue free. The numbers are in `CLAUDE.md`,
«Minuti di GitHub Actions». Three rules:

- **Batch the pushes.** Every push to an open PR runs `check` (2 to 3 minutes). Never push
  work-in-progress commits one by one: run `npm run check` locally, then push once per
  verified milestone.
- **The e2e suite runs locally**: `npm run e2e`, before the PR is opened or updated (step 7).
  It never starts in CI on its own.
- **CI e2e runs once, on demand**, right before merging a PR that changes pages, charts or
  shared modules (step 11): about 47 minutes a run. Never re-run a workflow to see whether it
  passes this time: reproduce the failure locally.

## Steps

1. **Scope and base.** One feature per PR, never a commit on `main`.
   ```sh
   git log --oneline origin/<base>..HEAD
   git diff --stat origin/<base>...HEAD
   gh pr view <n> --json baseRefName
   ```
   A stacked PR names its base PR in the first line of the body. When that base merges:
   `gh pr edit <n> --base main`, then step 10.
2. **Check, CI, test count.**
   ```sh
   npm run check
   gh run list --workflow check --branch <base> --limit 1 --json databaseId --jq '.[0].databaseId'
   gh run view <run id> --log | grep -E 'ℹ (tests|pass|fail|skipped|todo) '
   git diff origin/<base>...HEAD -- test/
   gh pr checks <n> --watch
   ```
3. **Code review**: skill `reviewing-a-pr`.
4. **Rendering**: skill `verifying-visuals`. A preview and a combined branch (several PRs
   merged together) are checked on the deploy build, the same tree Vercel serves:
   ```sh
   npm run build
   SITE_ROOT=dist PORT=4173 node server.ts
   ```
   `npm run verifica:visiva` against it logs every request that answered 4xx or 5xx, with its
   path (`/_vercel/insights/script.js` is stubbed and never counts).
5. **Design**: skill `reviewing-design`, on the same build.
6. **Readability, the citizen test**: skill `checking-readability`. If the PR adds a page, or
   adds, removes or reorders its sections, also skill `blind-reading-a-page`.
7. **Interactions**: skill `testing-interactions`.
8. **Data honesty**: skill `checking-data-honesty`.
9. **Translations, assets, docs, cache.**
   ```sh
   node scripts/i18n-keys.ts --missing
   git diff --name-status origin/<base>...HEAD -- public src/site scripts package.json
   git show origin/main:public/index.html | grep -oE '\?v=[0-9]+' | sort -u
   grep -rhoE '\?v=[0-9]+' public --include=*.html | sort | uniq -c
   ```
   A new page follows the whole list in the skill `adding-a-page`. `npm test`
   checks `site-assets.json`, `.vercelignore`, the sitemap, the static menu and the EN ids;
   nothing checks `public/llms.txt`: `grep -c "<slug>" public/llms.txt`.
10. **Conflicts.** Update with a merge, no force-push, then read every resolved hunk:
    ```sh
    git fetch origin && git merge origin/<base>
    git show --remerge-diff HEAD
    ```
    Then step 2 again, and steps 4 to 7 on the pages the conflicted files render.
11. **Merge**, only with the owner's OK in writing. A PR that changes pages, charts or shared
    modules (`src/site/`, `public/` outside `public/data/`, `test/e2e/`) first gets its one
    CI e2e run, on the commit that will be merged, when every other step is green:
    ```sh
    gh pr edit <n> --add-label e2e
    gh pr checks <n> --watch
    gh pr edit <n> --remove-label e2e
    ```
    While the label is on, every push starts the suite again: remove it before pushing more
    commits. The suite runs as eight parallel shards (`E2E_SHARD`, about 3 minutes each) plus
    a Lighthouse SEO job. `gh workflow run e2e --ref <branch>` runs it by hand, and is the only
    way to run it on a PR that changes only documents or `public/data/`;
    `-f file=test/e2e/<file>.e2e.ts` runs one file instead of the whole suite.
    ```sh
    gh pr ready <n>
    gh pr merge <n> --squash --subject "<type>(<scope>): <title> (#<n>)" --match-head-commit <sha checked in step 2>
    gh pr list --base <branch>
    gh pr edit <m> --base main
    git push origin --delete <branch>
    gh api 'repos/{owner}/{repo}/commits/<merge sha>/status' --jq '.statuses[] | select(.context=="Vercel") | .state'
    ```
    `--subject` is needed: for a one-commit PR the repository's default squash title is the
    commit message, not the PR title. Retarget every stacked PR (`gh pr edit`, one per PR
    listed) before deleting the branch. When the status prints `success`, run
    `verifying-visuals` on production (`--origin https://www.comesiamomessi.it --widths 390`)
    for every changed page.

## Passa se

- **Step 1**: every commit and file serves the PR title; a stacked PR names its base.
- **Step 2**: `npm run check` exits 0 with `ℹ fail 0`, `ℹ skipped 0`, `ℹ todo 0`; `ℹ tests`
  is not lower than the base's, or each removed test is named with its reason; no assertion
  in `test/` removed or loosened (wider tolerance, shorter expected list, `assert.ok` in place
  of `assert.equal`, `skip`, `todo`); `gh pr checks` shows `pass` on every row: one `check`
  (pull_request), `Vercel`, `Vercel Preview Comments`. An `e2e` row that says `skipping` is
  the suite not running because the PR has no `e2e` label: that is the normal state until
  step 11.
- **Steps 3 to 8**: the «Passa se» of each skill; on a preview or a combined branch, also no
  request answering 4xx or 5xx on the deploy build.
- **Step 9**: `--missing` prints `{}`; every changed IT page has its `public/en/` twin changed
  the same way; after any change under `src/site/` or to `public/styles.css`, `uniq -c`
  prints one `?v=` line, higher than main's, raised again before merging if another PR merged
  first with the same value; `docs/metodo.md` (source, method, limits) covers every new claim,
  `docs/analyses.md` every shipped analysis, the skill `syncing-data` every added, removed or renamed
  sync script and snapshot, and the skill that owns it every new house rule. `CLAUDE.md` grows only by
  what the code cannot show and all work needs.
- **Step 10**: check green again, every resolved hunk read, steps 4 to 7 green on the pages the
  conflict touched.
- **Step 11**: for a PR that changes pages, charts or shared modules, the CI e2e run is green
  on the merged commit and ran once, not once per push; squash-merged with a Conventional
  Commits title; no PR left on the deleted
  branch; `git ls-remote --heads origin <branch>` prints nothing; the production pages pass at
  390 px.

## Nel corpo della PR

Use `.github/pull_request_template.md`. Under «Verifica»: the `ℹ tests`, `ℹ pass`, `ℹ fail`
lines of `npm run check` next to the base's count, what each check skill asks for, and one
line per conflicted file saying what each side wanted and what was kept. Under «Resta
aperto»: every failed or skipped step, and each removed test with its reason.
