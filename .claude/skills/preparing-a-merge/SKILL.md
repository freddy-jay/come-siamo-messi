---
name: preparing-a-merge
description: Use when a pull request of "Come siamo messi?" is about to be opened, marked ready, updated from its base or merged, or when asked whether a PR is ready to merge. The short gate that runs the other check skills in order; `.github/pull_request_template.md` is the same list as checkboxes.
---

# Preparing a merge

Steps run in order. Each one passes, or the PR body says it failed or was skipped: a partial
pass is not a pass. Why the rules exist: `AGENTS.md`. Commands are POSIX shell (Git Bash on
Windows). `<base>` is the PR's base branch (`main`, or the head branch of the PR it is
stacked on), `<n>` the PR number, `<branch>` its head branch.

## Applicability

Evaluate every step against the actual diff from the PR base. For a stacked PR, distinguish
changes introduced here from inherited changes. Documentation-only changes still run local
`check` and `e2e`; rendering, design, manual interaction and page-readability checks apply only
to pages whose rendered output changes. Record an inapplicable step as “not applicable” with
its scope, never as a pass. A change to a specification requires checking it against the code
and tests even when no browser output changes. Consult `docs/README.md` for document status.

## CI minutes

The October 2026 allowance and measured runs are recorded in `CLAUDE.md`, «Minuti di GitHub
Actions». They are historical billing evidence, not a current runtime or quota guarantee. Three rules:

- **Batch the pushes.** Every push to an open PR runs `check`. Never push
  work-in-progress commits one by one: run `npm run check` locally, then push once per
  verified milestone.
- **The e2e suite runs locally**: `npm run e2e`, before the PR is opened or updated (step 7).
  It never starts in CI on its own.
- **CI e2e runs once, on demand**, right before merging a PR that changes pages, charts or
  shared modules (step 11). Never re-run a workflow to see whether it
  passes this time: reproduce the failure locally.

## Steps

1. **Scope and base.** One feature per PR, never a commit on `main`.
   ```sh
   git log --oneline origin/<base>..HEAD
   git diff --stat origin/<base>...HEAD
   gh pr view <n> --json baseRefName
   ```
   A stacked PR names its base PR in the first line of the body. When that base merges,
   retarget with `gh pr edit <n> --base main`, then inspect the actual commit range and file
   diff before step 10. A squash merge does not preserve the old branch ancestry: merely
   retargeting can retain inherited commits. Preserve the stack's own changes and reconcile
   the base before claiming that the PR contains only its intended work; do not force-push
   or discard commits without authorization.
2. **Check, CI, test count.**
   ```sh
   npm run check
   gh run list --workflow check --branch <base> --limit 1 --json databaseId --jq '.[0].databaseId'
   gh run view <run id> --log | grep -E 'ℹ (tests|pass|fail|skipped|todo) '
   git diff origin/<base>...HEAD -- test/
   gh pr checks <n> --watch
   ```
   Compare against the latest successful base run for the relevant revision. If base CI is
   unavailable, label a local or reported baseline as such; never present it as CI evidence.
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
6. **Readability, the citizen test**: skill `checking-readability`.
7. **Interactions**: skill `testing-interactions`.
8. **Data honesty**: skill `checking-data-honesty`.
9. **Translations, assets, docs, cache.**
   ```sh
   node scripts/i18n-keys.ts --missing
   git diff --name-status origin/<base>...HEAD -- public src/site scripts package.json
   git show origin/main:public/index.html | grep -oE '\?v=[0-9]+' | sort -u
   grep -rhoE '\?v=[0-9]+' public --include=*.html | sort | uniq -c
   ```
   A new page follows the whole list in `AGENTS.md`, "Aggiungere una pagina". `npm test`
   checks `site-assets.json`, `.vercelignore`, the sitemap, the static menu and the EN ids;
   `public/llms.txt` still needs a manual content and link review: `grep -c "<slug>" public/llms.txt`.
10. **Conflicts.** Update with a merge, no force-push, then read every resolved hunk:
    ```sh
    git fetch origin && git merge origin/<base>
    git show --remerge-diff HEAD
    ```
    Then step 2 again, and steps 4 to 7 on the pages the conflicted files render.
11. **Merge**, only with the owner's OK in writing. A PR that changes pages, charts or shared
    modules first gets its one
    CI e2e run, on the commit that will be merged, when every other step is green.
    `.github/workflows/e2e.yml` owns the exact trigger paths (including server, package,
    toolchain and workflow changes); a path matching the filter alone does not run the job
    without the label. A prose-only `public/llms.txt` change matches `public/**` but does not
    change a rendered page or independently require a pre-merge browser run.
    For changes requiring the pre-merge CI e2e run:
    ```sh
    gh pr edit <n> --add-label e2e
    gh pr checks <n> --watch
    gh pr edit <n> --remove-label e2e
    ```
    While the label is on, every push starts the suite again: remove it before pushing more
    commits. `gh workflow run e2e --ref <branch> -f gruppo=<group>` runs one group of files
    instead of the whole suite (the groups are listed in `.github/workflows/e2e.yml`), and is
    the way to run it when all changed paths fall outside the workflow filter (for example,
    repository Markdown or `public/data/`).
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
- **Step 2**: `npm run check` exits 0 with `ℹ fail 0`, `ℹ cancelled 0`, `ℹ skipped 0`, `ℹ todo 0`; `ℹ tests`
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
  first with the same value; `README.md` (source, method, limits) covers every new claim,
  `analyses.md` every shipped analysis, `CLAUDE.md` every added, removed or renamed module,
  snapshot or npm script.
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
