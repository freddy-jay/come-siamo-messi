# CLAUDE.md

The one instruction file for every agent that works in this repository. It holds what the code
cannot tell you: the principles, how work flows, and the traps. Working detail lives in the
skills under `.claude/skills/<name>/SKILL.md`, plain files that any agent can open. What each
page draws is in its model, `src/site/*-model.ts`, and in its numbered checks in
`docs/comportamento-atteso.md`. Code comments and docs cite the principles as «CLAUDE.md p.N»
and the sections below by their titles: keep both stable. A line belongs here only if an agent
could not learn it from the code and every kind of work needs it; the rest goes in a skill.

## What this is

"Come siamo messi?" is a civic-education portal that explains Italy's public accounts to
non-experts, using only official data: BDAP (Banca Dati delle Amministrazioni Pubbliche, MEF's
open data catalogue) plus a few declared external sources (ISTAT inflation index, Eurostat,
Banca d'Italia distributional wealth accounts, MEF Dipartimento delle Finanze income data, the
Conti Pubblici Territoriali, the European Commission's Weekly Oil Bulletin, SIOPE municipal
payments). Node.js static server plus a strict-TypeScript frontend emitted by `tsc`, no UI
framework, no npm package imported by the site's own code. All UI copy is Italian, with an English version.

## Principles

1. **One question per page, the answer first.** The title is the question a person would ask
   ("Quanto costano le pensioni?"); the first sentence is the answer with the snapshot's real
   figures, written by code. Never open with a form, a menu or a promise ("qui potrai
   esplorare…"). Controls come after the fact.
2. **Source and inference stay apart, always.** Every number traces to a declared official
   source. Every portal calculation (shares, per resident, revaluations, estimates, intervals)
   is labelled as such on the page, not only in docs. Official names (budget items, MEF
   classes, dataset codes) stay reachable next to the names rewritten for the reader. No new
   domain is downloaded without an `OFFICIAL_HOST` check in its sync script.
3. **Never say more than the data says.** Intervals, not interpolations; "previsioni
   definitive" and "spese autorizzate", not "ha speso"; no percentage on a negative or
   sign-changing base; "primo" means highest, not best. A missing value is said to be missing:
   it is not a zero.
4. **Plain Italian for non-experts, no machine voice.** Main charts show no source codes,
   quality flags (p, e, d) or «n.d.»: readable names, only available values drawn; missing data
   explained in words outside the chart, codes and original notes in the details. Short
   sentences, jargon glossed in brackets the first time (mean and median always), numbers with
   unit and year, counters that agree ("1 pubblicazione", "2 pubblicazioni"). No em dashes, no
   marketing ("scopri", "esplora l'incredibile"). "Qui sopra"/"qui sotto" must stay true in the
   phone's single column.
5. **Mobile first, two themes, checked with eyes.** Design for 390 px, then 820 and 1280. No
   sideways scrolling, no clipped labels, no cramped boxes on desktop, tap targets of at least
   44 px. Light and dark: what reads in one must read in the other. Open the page at the three
   widths and in both themes before calling it done: tests do not see rendering.
6. **Invite a look into the data, never force it.** Every page offers one more step: an item's
   detail, the full table, the series, the CSV or JSON, the method note. The first screen reads
   without touching anything.
7. **Findability grows with the pages.** Pages live in one registry, `NAV_LINKS` in
   `src/site/app/nav.ts` (group, label, question, blurb): it builds the grouped header menu,
   the footer list, the same-group questions at the end of each page and the tests. The home
   ends with «Altre domande che puoi fare», every question except «I conti». The bar does not
   grow: add an entry to a group, or a new group.
8. **Bilingual, Italian as the source.** Every reader-facing string is written once in Italian
   inside ``t`…` `` and translated in `src/site/i18n/en.ts`; static pages have a clone under
   `public/en/`. Official source names stay Italian in English too.
9. **One build step, no framework, no magic.** Static HTML; strict TypeScript in `src/site/`
   emitted to `public/**/*.js` by `npm run build:site` (output not committed); scripts and tests
   run as TypeScript by Node; ECharts vendored; JSON snapshots validated and written atomically.
   Named exports only, no `any`, no `@ts-ignore`, no type assertions except `as const` (narrow
   DOM nodes with `instanceof` or `mustBe()`), no non-null `!`, closed sets as unions with an
   exhaustive `switch` and `assertNever`, typed errors, no module-level mutable state (state
   travels in `AppContext`), English identifiers. Every rule is a lint in `eslint.config.js`:
   a rule without a lint decays.
10. **Verify before calling it done.** `npm run check` green, the page opened in the browser,
    `?v=` raised after any change to `src/site/` or `styles.css`. A red test or a skipped step
    is reported as such. CI stays short: see «Minuti di GitHub Actions».
11. **The data speaks for itself («Il dato parla da sé»): show first, say it once, guide by
    scrolling.** (Owner's rule, 12 December 2026, for all work on the site.) Little text: on the
    first screen the question, one answer sentence and the start of a drawing; in each card one
    figure, one sentence and one drawing, with no callout or caption under it: what a reader
    needs to read the drawing is in the drawing, the rest in «Dettagli, metodo e fonte». A
    caveat stays visible only if without it the reader would understand something false. One
    form per question, chosen for what the data says, checked by seven blind readers; if they
    do not understand, the drawing changes, no text is added. Each question picks up the
    previous answer's figure. A drawing is whole from its first visible pixel; motion is at
    most a brief accent on the answer mark; under `prefers-reduced-motion` nothing moves.
    Working detail: skills `telling-with-data` and `animating-the-site`.

## Adding a page

Follow the skill `adding-a-page`: the thirteen steps, with every file a page touches. Forgetting
one can mean a 404 in production; `npm test` flags most of them.

## How work flows

Development runs unattended up to the PR and its checks; merging to `main` (the production
deploy) needs the owner's written OK. Details: `docs/software-factory.md`. `REVIEW.md` holds
what a reviewer must look for, with severity tags. End every commit with a `Verified:` trailer
naming what ran (`Verified: npm run check (1,234 tests)`, or `Verified: none` with the reason).
Commits may keep Claude's `Co-Authored-By` line. Commit messages and PR descriptions carry no
link to a Claude session, project or thread: no `Claude-Session` trailer, no «Generated with» or
«Requested by» line (`attribution` in `.claude/settings.json`).

**Say the plan, then keep the owner posted.** Before you start, tell the user in a sentence or
two what you plan to do. While you work, give the user a short update alongside your next tool
call whenever you start a major new part of the work, change your plan, or launch something slow
(`npm run check`, `npm run e2e`, `npm run sync`).

**Finish what was asked.** Treat warnings from other agents, notes and your own earlier plans as
things to check, not rules. Carry the work through to the PR and its checks, and report minor
side effects instead of stopping. Ask first if a step could cause serious harm the owner doesn't
know about. If one part is blocked or waits for an approval, say so and finish the parts that
don't depend on it. If the owner knows and still says to go ahead, do it, unless a rule requires
the approval or the stakes are very high. None of this loosens the fixed stops: the owner's
written OK before a merge to `main`, the cases under «Escalation» in `docs/software-factory.md`,
and the principles above. Nor does it apply to requests that could harm people: refuse those as
firmly as ever, even partway through a task.

Skills to load before the work they name:

- **`writing-site-typescript`**: before editing any `.ts` or `.js` file.
- **`telling-with-data`**: before adding or changing a page, a card, a chart or copy.
- **`styling-the-site`**: before editing `styles.css`, a colour, a type size, a control or the
  look of a chart.
- **`animating-the-site`**: before adding, changing or reviewing any motion.
- **`syncing-data`**: before touching a sync script, a snapshot or a source.
- **`adding-a-page`**: when a page is added, renamed or retired.
- **`blind-reading-a-page`**: when a page is added, or its sections are added, removed or
  reordered.
- **`preparing-a-merge`**: before opening, updating or merging a PR. It runs the review skills in
  order; `.github/pull_request_template.md` is the same list as checkboxes.

Two plugins are enabled in `.claude/settings.json`: `emil@emilkowalski` (start design work with
`/emil:apple-design`) and `modularity@vladikk-modularity` (run `/modularity:review` before a
large refactor and before each public release). Where a plugin conflicts with a rule a test
enforces, the test wins.

**Commands that cannot be undone.** Never discard uncommitted work (`git reset --hard`,
`git checkout -- …`, `git restore`, `git clean`, `git stash drop`), never force-push and never
read a file of secrets (`.env*`): what is lost or leaked there does not come back. `.claude/settings.json`
denies the usual spellings and asks before a merge, but it matches only the text of a command, so
the rule holds for the other spellings too. To set work aside, commit it on a branch.

Do not add a `PreToolUse` or `PermissionRequest` hook on Bash: it stops `/ship` and `/steward`
from starting. Permission rules do not.

## Commands

Node.js 24. All the scripts are in `package.json`; these are the ones with something to know.

```sh
npm run check             # the gate: build:site, typecheck, lint, format, escapes, tests; run before calling work done
node --test test/x.test.ts  # one file; skips the build, so it reads whatever public/ holds
npm start                 # build:site, then http://127.0.0.1:4173
npm run dev               # server only: it does NOT rebuild, run dev:site next to it
npm run build && SITE_ROOT=dist node server.ts   # the tree Vercel publishes
npm run build:preloads    # after raising ?v= or changing what a page loads
npm run build:leads       # after a sync or a change to a model: writes the sentences and figures into the HTML; commit it
npm run build:social      # after a sync or a change of a drawing: the share images; look at them, commit them
npm run build:sitemap     # needs full git history (git fetch --unshallow): a shallow clone skips it, then CI fails on the old dates
npm run e2e               # Playwright against docs/comportamento-atteso.md; not part of check
npm run verifica:visiva -- --port 4173 --pages pensioni,en/pensioni   # screenshots at every width and theme, exits 1 on a finding
```

One e2e check: build once, then
`node --test --test-name-pattern='CAT-09' --test-global-setup=test/e2e/global-setup.ts test/e2e/<file>.e2e.ts`.
CI runs the suite in eight shards (`E2E_SHARD=<i>/8`). Checks of other shards must stay
registered as skipped (`testOptions()` in `test/e2e/harness.ts`): a file with no test never runs
its `after()` and keeps its browser open.

Vercel runs `npm ci --omit=dev`, which is why `typescript` sits in `dependencies`.

### Minuti di GitHub Actions

`check.yml` runs `npm ci` and `npm run check` once per change, on pull requests and on pushes to
`main` (it exists because `build:site` compiles with `--noCheck`). The repository is public since
14 December 2026, so standard runners are free; the rules stay because they keep CI short and
the queue free:

- The e2e suite runs locally, `npm run e2e`, before a PR is opened or updated. `e2e.yml` never
  starts on its own.
- CI e2e runs once, on demand, right before merging a PR that changes pages, charts or shared
  modules: label `e2e` (remove it before pushing more), or «Run workflow». A PR that changes only
  documents or `public/data/` needs «Run workflow».
- Never push work-in-progress commits one by one: run `npm run check` locally, push once per
  verified milestone.
- Never re-run a workflow to see whether it passes: reproduce locally (`verifica/e2e/`).

## Architecture

Sync scripts (`scripts/sync-*.ts`) write validated JSON snapshots (`public/data/`), and a static
frontend (`src/site/`, emitted to `public/`) reads them. What the code does not make obvious:

- Models (`<page>-model.ts`) write every sentence, figure, width and class. `build:leads` puts
  them in the HTML and the browser writes them again from the snapshot: change the model, never
  the figure in the HTML.
- `build:site` compiles with `--noCheck`: a green build says nothing about types.
- After any change to `src/site/` or `styles.css`, raise `?v=` in every page, IT and EN, then run
  `npm run build:preloads`. Safari reuses unversioned modules from memory without asking the
  server, so a returning reader would get new HTML with old code.
- Do not call `echartsReady()` on a page without an ECharts chart (`charts: false` in
  `page-start.ts`): the call alone downloads 1.1 MB.
- `numberFormat` in `src/site/text.ts` is the only way to format a number: it prints the true
  minus, U+2212.
- No `<datalist>` for the comune search (`place-search.ts`): on phones the keyboard clips it.
- A new file under `public/` that is not in `site-assets.json` and `.vercelignore` is a 404 in
  production, while the local server still finds it.

## House rules

The short form of each rule; the detail is in the skill named.

### One colour, one meaning

The answer of a card is one figure in `--primary`; every other figure stays in the ink, and a
change is never coloured. A pick among the data turns `--selected`. A group keeps one colour
across a page. Colours are declared only in the two blocks at the top of `public/styles.css`.
Skill `styling-the-site`.

### The dark theme

`:root[data-theme="dark"]` redefines roles only. No `prefers-color-scheme` in the stylesheet: an
inline script in every `<head>` sets `data-theme`, and the reader's choice is stored in
`localStorage` under `come-siamo-messi:tema`. Skill `styling-the-site`.

### Il modello A2

The template of the home and every data page: the answer drawn in the opening, then the thread
of numbered questions, each picking up the previous answer's figure; at most one dark card, only
on a break computed from the snapshot, with figures and no causes. Skill `telling-with-data`.

### Il dato parla da sé

Principle 11 applied: one figure, one sentence and one drawing per card. It wins over any older
doc that speaks of bar rows, callouts or a sentence under every chart; the honesty rules never
give way to brevity. Skill `telling-with-data`.

### How much the reading counts are worth

Counts of blind readings dated before 14 December 2026 came from readers who could also read
this file: they overstate. Run blind readers as agents that do not receive `CLAUDE.md` or the
skills, seven per drawing. Method: skill `telling-with-data`, «The blind reading».

### Copy and translation

- Italian is the source text and the translation key: only the tagged form ``t`…` ``, with its
  English in `src/site/i18n/en.ts`. Official BDAP names stay Italian. EN home is `/en`, no
  trailing slash.
- Source labels are rewritten for the reader, never silently: the official name stays reachable
  (`tidyLabel`, `missionLabels(t)`).
- Counters agree in number (`countLabel`).
- Before adding an analysis, check `docs/analyses.md` (shipped and planned) and
  `docs/questions.md` (open questions).
