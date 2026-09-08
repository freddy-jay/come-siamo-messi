---
name: preparing-a-merge
description: Use when work on a branch of "Come siamo messi?" looks finished and is about to be committed, pushed, merged or opened as a pull request — or when asked whether a change is ready to ship.
---

# Preparing a merge

## Overview

The gate before any branch of this repository is merged. Nothing here is optional and
nothing here is inferred: every step names a command that exists in `package.json` or a
file that exists in the tree. A step that fails is reported as failed — a partial pass is
not a pass.

Generic branch-finishing mechanics (worktree cleanup, merge vs. PR menu) live in
`superpowers:finishing-a-development-branch`. This skill is the project-specific delta
that runs **before** it.

## Checklist

Create one todo per item and work through them in order.

### 1. `npm run check` is green

```sh
npm run check
```

It runs, in order: `build:site` (`tsc -p tsconfig.site.json --noCheck`) → `typecheck`
(`tsc -b --noEmit`) → `lint` (`eslint .`) → `format:check` (`prettier --check`) →
`check:escapes` (`node scripts/check-no-any.ts`) → `test` (`node --test "test/**/*.test.ts"`).

The same command runs in CI on every push and pull request
(`.github/workflows/check.yml`, Node 24). Red here is red in CI.

If the tests need snapshots that are missing or stale, run `npm run sync` first — the
tests under `test/` assert on the real `public/data/*.json` files. `npm run sync` does
**not** cover the two snapshots of `/regioni`: for those run
`node scripts/sync-territorial-accounts.ts` and `node scripts/sync-state-spending-regions.ts`
by hand, because neither is wired to an npm script yet.

### 2. Code follows the house rules

Read `.claude/skills/writing-site-typescript/SKILL.md` and check the change against it.
The mechanical rules are already lints; that skill covers what no lint catches.

### 3. Copy and translations

- Every reader-facing string in `src/site/**/*.ts` is written as ``t`Testo italiano` ``,
  never `t("…")` — the extractor only sees the tagged form.
- `node scripts/i18n-keys.ts --missing` prints nothing. Anything it prints goes into
  `src/site/i18n/en.ts` with the same `{n}` placeholders.
- A change to a static page under `public/` is mirrored in `public/en/`.
- Italian copy read as copy: counters agree in number (`countLabel`), no bare numerals for
  computed fractions, no percentage on a negative or sign-changing base, `"qui sopra"` /
  `"qui sotto"` still true in the single-column mobile layout.

### 4. `?v=` bumped

After any edit under `src/site/` or to `public/styles.css`, raise the `?v=` query on
**every** page, Italian and English. `test/i18n.test.ts` only checks that IT and EN carry
the *same* value — it cannot tell you that you forgot to raise it. Forgetting it serves a
stale `styles.css` (cached 300 s) to readers.

### 5. Registration files, if the change adds something

| Added | Must also appear in |
|---|---|
| A page | `NAV_LINKS` in `src/site/app/nav.ts`; the static menu and footer in the IT and EN HTML; the "Le altre domande" grid in `public/index.html` and `public/en/index.html`; `public/sitemap.xml`; `public/llms.txt` |
| A page, an emitted `.js`, or a `data/*.json` it reads | `site-assets.json` (alphabetical) and `.vercelignore` — missing there means **404 in production**; `test/site-assets.test.ts` checks it against the emitted output, so run it after `build:site` |
| A page module with its own file | The mounting branch in `src/site/app.ts` (`await import("./<name>.ts")` behind an element or attribute check) — without it the page loads and does nothing |
| A sync script | `sync:<name>` in `package.json` **and** its link in the `sync` chain; a snapshot type in `src/site/types.ts`; a test on the snapshot |
| A new external host | An `OFFICIAL_HOST` check in the sync script |

### 6. Documentation

- `README.md` — source, method, limits, for any new claim shown to the reader.
- `analyses.md` — shipped vs. planned.
- `CLAUDE.md` — the architecture section, when a module, snapshot or npm script was added
  or renamed. `AGENTS.md` when a shared rule changed.

### 7. Visual verification

Open the page in the browser at **390, 820 and 1280 px**, in Italian and in English. No
horizontal scrolling, no clipped labels, tap targets at least 44 px. The tests do not see
the rendering.

### 8. Git

- Conventional Commits for the message and the pull-request title.
- Never commit to the repository's default branch (`main` here — confirm with
  `git remote show origin | grep "HEAD branch"`); branch first.
- Squash and merge.
- Commit and push only when the user asks.

## Red flags

- "The tests were green before my last edit" — run `npm run check` again.
- "`site-assets.json` is only for new files" — an existing page that starts reading a new
  JSON snapshot needs the line too.
- "I bumped `?v=` on the Italian pages" — the English clones under `public/en/` are pages too.
- "I edited `public/app.js`" — every `.js` under `public/` except `public/vendor/` is
  `tsc` output and gitignored; the next build overwrites it. Edit `src/site/**/*.ts`.
  `public/vendor/echarts.min.js` is the opposite case: committed, vendored, not regenerable.
- "The typecheck passes so the build is fine" — `build:site` compiles with `--noCheck`;
  `typecheck` is the only thing standing between a type error and production.
