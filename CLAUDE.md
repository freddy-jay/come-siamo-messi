# CLAUDE.md

The one instruction file for every agent that works in this repository. Principles first, then
the checklist for a new page, how work flows, commands, architecture and the house rules.
What each page draws is not described here: read the page's model in `src/site/*-model.ts`
and its numbered checks in `docs/comportamento-atteso.md`. Code comments and docs cite the
principles as «CLAUDE.md p.N» and the sections below by their titles: keep both stable.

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

Under `public/` edit only `.html`, `.css` and `data/*.json`: every `.js` there is emitted by
`npm run build:site` and gitignored. `npm test` flags each item forgotten.

1. `public/<name>.html` and `public/en/<name>.html`: same ids, `lang`, crossed canonical and
   `hreflang`; `<header class="site-header" data-source="…">` with the full static menu (copy
   of `NAV_LINKS`) and `<footer data-footer>` with static links; same `?v=` as the other pages.
2. An entry in `NAV_LINKS`; a new source also needs an entry in `NAV_SOURCES` and its footer
   branch.
3. A module `src/site/<name>.ts` exporting `startPage(context, data)` (contract:
   `src/site/page-module.ts`; `preparePage` and `showUnavailable` optional), its entry in
   `src/site/page-start.ts` (selector, snapshots as `get => get(SNAPSHOTS.<name>)`, charts,
   module) and one line in `src/site/pages.ts` binding entry to module. `app.ts` is not
   touched. A `/data/*.json` path is written only in `src/site/snapshots.ts`. Run
   `npm run build:preloads`; the opening sentence goes into the HTML through
   `scripts/build-leads.ts` (`data-lead`); containers filled later keep their place while
   `aria-busy="true"`.
4. The `<h1>` is the `NAV_LINKS` question word for word (in `public/en/`, its translation).
5. `public/sitemap.xml` (IT and EN) and `public/llms.txt`.
6. `site-assets.json` (alphabetical) and `.vercelignore`: the page, every emitted `.js` it
   loads, every `data/*.json` it reads. Missing means 404 in production.
7. Copy in ``t`…` ``, English in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`).
8. A TypeScript sync script with an official-host check, snapshot types in
   `src/site/types.ts`, the snapshot in `public/data/`, a snapshot test, and in `package.json`
   both `sync:<name>` and its link in the `sync` chain (`test/sync-chain.test.ts`).
9. A share image of its own: `scripts/social-cards/<name>.ts` and its line in `registry.ts`, then
   `npm run build:social`. No two pages share a look; figures come from the snapshot; colours and
   fonts are free (`@fontsource` dev packages, never downloaded by a page).
10. `docs/metodo.md` (source, method, limits) and `docs/analyses.md`.
11. Visual check at 390, 820 and 1280 px, Italian and English, light and dark.
12. Data pages follow «Il modello A2» below.
13. Text, chart form and motion follow principle 11.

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

Committed skills under `.claude/skills/`:

- **`writing-site-typescript`**: before editing any `.ts` or `.js` file.
- **`telling-with-data`**: before adding or changing a page, a card, a chart or copy.
- **`animating-the-site`**: before adding, changing or reviewing any motion.
- **`preparing-a-merge`**: before opening, updating or merging a PR. It runs, in order,
  `reviewing-a-pr`, `verifying-visuals`, `reviewing-design`, `checking-readability`,
  `testing-interactions`, `checking-data-honesty`. `.github/pull_request_template.md` is the
  same list as checkboxes.
- **`blind-reading-a-page`**: when a page is added, or its sections are added, removed or
  reordered.
- **`steward`** (not user-invocable): the rules `/ship`, `/steward` and PR Steward follow.

Plugins enabled in `.claude/settings.json`: **`emil@emilkowalski`** (design engineering; start
design work with `/emil:apple-design`) and **`modularity@vladikk-modularity`** (run
`/modularity:review` before a large refactor and before each public release; first run in
`docs/modularity-review/2026-12-14/`). Where a plugin conflicts with a rule a test enforces,
the test wins.

Hooks: `session-start.sh` (cloud sessions: Node 24, `npm install` when the lockfile changed)
and `format-edited.sh` (Prettier on each edited TypeScript file). Do not add a `PreToolUse` or
`PermissionRequest` hook on Bash: it stops `/ship` and `/steward` from starting.

## Commands

Node.js 24. `npm ci` installs the dev toolchain. Vercel runs `npm ci --omit=dev`, which is why
`typescript` sits in `dependencies` (the deploy needs `tsc`); `@vercel/analytics` is there for
the platform's tooling only.

```sh
npm start                 # build:site, then serve public/ on http://127.0.0.1:4173
npm run dev               # server only, --watch; does NOT rebuild: run dev:site next to it
npm run check             # build:site, typecheck, lint, format:check, check:escapes, test: run before calling work done
npm test                  # node --test "test/**/*.test.ts" (pretest runs build:site)
node --test test/x.test.ts  # one file, skips pretest: reads whatever public/ holds
npm run build             # build:site + scripts/build-site.ts: dist/ from the site-assets.json allowlist
SITE_ROOT=dist node server.ts   # serve dist/, the tree Vercel publishes
npm run build:preloads    # rewrite preloads and the module loader in every page head
npm run build:leads       # write answer sentences, search titles, sources and Dataset JSON-LD into the HTML, then the sitemap lastmods; run after every sync, commit the HTML
npm run build:social      # the share image of every page, IT and EN (public/social/, drawn by scripts/social-cards/<page>.ts from the snapshots), and the og:/twitter: image metas; run after every sync or change of a drawing, look at the images, commit them
npm run build:sitemap     # sitemap lastmod = last commit that changed a page's content (not ?v= bumps); needs full git history (`git fetch --unshallow`), skips in a shallow clone; on a PR, CI runs it with `--since HEAD^1` and fails if a changed page kept its old date
npm run sync              # every sync script in order, then build:leads; stops at the first failure
npm run sync:<name>       # one source: catalog, accounts, analyses, inflation, households, pensions, debt, wealth, europe, income, irpef, come-va, tax-items, euro-journey, inequality, savings-debt, wages, public-spending, growth-rates, inactivity, regions, comuni, population-grid, income-map, italians-abroad
node scripts/snapshot-report.ts [--since <ref>]   # acquisition date and latest period per snapshot; paste in a data-refresh commit
node scripts/refresh-snapshots.ts --out <dir> [--only sync-debt]   # what refresh-data.yml runs every Monday: each sync on its own, a failed one keeps its old snapshot; then leads, share images, check and the PR text
npm run e2e               # Playwright click-through against docs/comportamento-atteso.md; not part of check
npm run e2e:smoke         # short development check; does not replace e2e
npm run verifica:visiva -- --port 4173 --pages pensioni,en/pensioni   # full-page PNGs at 390/820/1280/1440 x light/dark, exits 1 on any finding
npm run misura:pagina -- --port 4173 --pages pensioni   # first-screen readability at 390x844
npm run misura:cls -- --port 4173 --pages home,pensioni # layout shift, limit 0.05
npm run misura:seo -- --port 4173 --pages tutte         # Lighthouse SEO, exits 1 below 100
node scripts/contrast.ts <light|dark> --name --other    # WCAG contrast from the real stylesheets
node scripts/i18n-keys.ts --missing                     # translation keys without English
node scripts/prune-en.ts                                # drop English keys no module uses
```

Focused e2e regression: build once, then
`node --test --test-name-pattern='CAT-09' --test-global-setup=test/e2e/global-setup.ts test/e2e/<file>.e2e.ts`.
CI runs the suite in eight shards (`E2E_SHARD=<i>/8`, reproduce with
`E2E_SHARD=<i>/8 npm run e2e`) plus a Lighthouse job. `testOptions()` in `test/e2e/harness.ts`
registers every check and skips those of other shards: skipped checks must stay registered, or a
file with no test never runs its `after()` and keeps its browser open.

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

**Pipeline: sync scripts → JSON snapshots → static frontend.**

Each `scripts/sync-*.ts` builds its snapshot in memory, validates it, writes a temp file and
`rename()`s it over the target, so `public/data/*.json` is only ever replaced by a validated
snapshot. Every accepted URL passes an official-host check (`OFFICIAL_HOST`-style); never trust
URLs found in fetched data. Every sync script is reachable from `npm run sync`
(`test/sync-chain.test.ts`). The wire format of every snapshot is declared once, in
`src/site/types.ts`, and imported by both writer and reader: add a field there first.

| Script | Snapshot | Source and notes |
| --- | --- | --- |
| `sync-catalog` | `catalog.json` | BDAP CKAN API, ~3,659 records into ~207 families, inferred `contentType`. Private datasets are read with `package_show` and left out, counted in `quality.unindexedIdentifiers`. |
| `sync-state-account` | `state-account.json` | BDAP balance sheet. These are *previsioni definitive di competenza* (authorised spending, expected revenue), never payments: the UI says «spese autorizzate», «entrate previste». Exports `parseDelimited` and `SOURCE_CODES`. |
| `sync-analyses` | `analyses.json`, `execution.json` | BDAP execution (impegni, pagato, accertato, versato, from 2011), Title I tax types, `GOVERNMENTS` (cabinet dates shared with `sync-come-va`, a test keeps them identical). |
| `sync-inflation` | `inflation.json` | Hand-curated ISTAT NIC index. |
| `sync-households` | `households.json` | Eurostat SDMX. |
| `sync-pensions` | `pensions.json` | Eurostat ESSPROS, beneficiaries, employed. |
| `sync-debt` | `debt.json` | Eurostat debt stock, composition, general-government interest. |
| `sync-wealth` | `wealth.json` | Banca d'Italia DWA Excel, found through the API of its statistics portal (`statistiche.bancaditalia.it`) and refused if it stops before the quarter the page declares; parsed with no dependencies; liabilities stored positive; `p50` must equal the published median. |
| `sync-europe` | `europe.json`, `europe-debt.json` | Eurostat JSON-stat, 27 states, compact wire form (`europe-wire.ts`). |
| `sync-income` | `income.json` | MEF Finanze CSV by income band and age; amounts in **euros**; unpublished cells stay `null`. |
| `sync-irpef` | `irpef.json` | MEF Finanze «Calcolo dell'IRPEF»; amounts in **thousands of euros**; a hidden «***» cell in a read column stops the sync. |
| `sync-come-va` | `come-va.json` | Eurostat labour, GDP index, tax burden, corporate taxes. |
| `sync-tax-items` | `tax-items.json` | Eurostat `gov_10a_taxag`: total taxes and contributions and four items, Italy and EU-27 (`/pressione-fiscale`). Same dataset as the tax burden of `come-va.json`: refresh both together. |
| `sync-euro-journey` | `euro-journey.json` | Eurostat earnings and taxes, public spending by function, net pay in the 27 EU countries, Weekly Oil Bulletin (host exactly `energy.ec.europa.eu`), hand-curated legal rates each with article and official URL. |
| `sync-inequality` | `inequality.json` | Eurostat EU-SILC from 2004. |
| `sync-savings-debt` | `savings-debt.json` | Eurostat sector accounts, household saving rate (`nasa_10_ki`, Italy, EU-27 and countries), household income and spending (`nasa_10_nf_tr`, must give the published saving) with consumer prices (`nama_10_gdp`), government bonds held by households at year end from 2012 (`nasq_10_f_cp`, market value: not comparable with the holders in `debt.json`), interest as % of GDP (`gov_10a_main`, Italy and EU-27); the four sector balances must add up to zero. |
| `sync-comuni` | `comuni.json`, `comuni-elenco.json`, `comuni-voci-01…20.json`, `comuni-transfers.json` | SIOPE open data (hosts `www.siope.it`, ISTAT, Eurostat): municipal payments, titles 1 and 2, and receipts, titles 0 to 4 and 6 grouped by who pays (`incomeSource`), latest closed year; regions missing from any year's file are left out of the whole series (`seriesWithout`). Every SIOPE body with payments must match an ISTAT comune. Eurostat GISCO municipal borders (`gisco-services.ec.europa.eu`), brought to the year's comuni with the mergers from ISTAT's SITUAS API (`situas-servizi.istat.it`), give each comune its neighbours and its place on the grid of `population-grid.json`. `comuni-transfers.json` counts, for `/regioni`, the comuni that got more than half of titles 1 to 3 from other public bodies. After a change run `npm run build:relief` for the maps of `/comuni` and `/regioni`. |
| `sync-wages` | `wages.json` | Eurostat average full-time-equivalent gross wage (`nama_10_fte`) and HICP (`prc_hicp_aind`), Italy and EU-27; read only at build time by `/italia-in-numeri`. |
| `sync-public-spending` | `public-spending.json` | Eurostat general-government spending by function (`gov_10a_exp`: total, old age, survivors, health, education) and interest (`gov_10a_main`), Italy and EU-27; read only at build time by `/italia-in-numeri`. |
| `sync-growth-rates` | `growth-rates.json` | Eurostat real GDP per person (`nama_10_pc`, 27 states and EU-27) and output per hour worked (`nama_10_lp_ulc`, Italy and EU-27), yearly from 2000 (`/crescita`). |
| `sync-inactivity` | `inactivity.json` | ISTAT (`esploradati.istat.it`): inactive people aged 15-64 by reason given, thousands, not seasonally adjusted; Eurostat unemployment rate (`une_rt_q`, 15-74). Read only at build time by `/lavoro`. |
| `sync:regions` | `territorial-accounts.json`, `state-spending-regions.json` | CPT plus Eurostat population (shown on `/regioni`); BDAP state spending by region (synced, not shown). |
| `sync-population-grid` | `population-grid.json` | Eurostat GISCO 2021 census grid, 1 km squares (`/mappa-italia`); host exactly `gisco-services.ec.europa.eu`, read with Range requests. After a change run `npm run build:relief` for the two still images. |
| `sync-income-map` | `income-map.json` | MEF Finanze tax returns by municipality (host exactly `www1.finanze.gov.it`) and ISTAT municipal borders (`www.istat.it`): average income and salary per comune on the squares of `population-grid.json`, so run it after that sync. |
| `sync-italians-abroad` | `italians-abroad.json` | ISTAT (`www.istat.it`, `demo.istat.it`): Italian citizens abroad by country and Italian region, births, moves since 2022 and age of leavers (`/italiani-nel-mondo`); graduates among leavers copied by hand from a figure in an ISTAT PDF (update with each yearly report); region residents and resident graduates from Eurostat; country points from GISCO only to draw the islands too small for the borders; `npm run build:world` rebuilds the country shapes (`public/data/world-shapes.json`, GISCO borders, same host) and the still images. They are registered citizens, not emigrants. |

**BDAP downloads go through `scripts/bdap-fetch.ts`.** BDAP sometimes answers 200 with a JSON
error body, or hangs until a 502. `fetchBdapCsv`/`fetchBdapJson` retry those (2, 4, 8, 16 s),
then throw `SourceUnavailableError` with the URL and the start of the body. A valid body of the
wrong shape is a schema change (`SnapshotShapeError`, no retry). On the first failure siblings
stop through an `AbortSignal` (`mapLimit`, `cancelOnFailure`); the direct-run `.catch` is
`exitOnFailure`. Redirects are not followed (`redirect: "manual"`): a redirect would bypass the
host check. Tests pass a `fetchImpl` stub and never touch the network.

**Frontend.** `src/site/app.ts` is the entry every page loads, inserted with its module preloads
by the inline loader `scripts/build-preloads.ts` writes before `</body>`. It renders header and
footer, creates the `AppContext` (`src/site/context.ts`: state, elements, passed explicitly) and
starts the page through `src/site/pages.ts`, the one start-up runner. `page-start.ts` declares
each page's snapshots and module; `snapshots.ts` names every snapshot path and guard.

- `src/site/app/`: `i18n`, `format`, `state`, `inflation`, `inflation-note`, `nav`
  (`NAV_LINKS`, `NAV_GROUPS`, `NAV_SOURCES`), `theme-switch`, `charts`, `chart-controls`,
  `chart-state` (a card's state in the URL), `playground`, `budget`, `catalog`.
- One page module and one pure model per page (`<page>-page.ts`, `<page>-model.ts`). Models
  write every sentence, figure, width, height and class; `scripts/build-leads.ts` writes them
  into the HTML and `lead-writer.ts` rewrites them in the browser from the arrived snapshot.
- DOM-free leaves shared by pages, build scripts and tests: `leads.ts`, `search-heads.ts`,
  `chart-notes.ts`, `series-break.ts`, `unit-grid.ts`, `coin-piles.ts`, `people-rows.ts`,
  `class-position.ts`, `comuni-neighbours.ts`, `treemap.ts`, `rank-bars.ts`, `scale-bars.ts`, `gap-columns.ts`,
  `breakdown.ts`, `glossary.ts`, `budget-items.ts`, `irpef.ts`, `csv.ts`, `card-table.ts`,
  `country-name.ts`, `population-relief.ts`, `regioni-transfers.ts`, `world-relief.ts`, `reveal.ts`.
- `place-search.ts`: the comune search field with its own suggestion list, on `/comuni` and
  `/mappa-italia`. No `<datalist>`: on phones it is clipped by the keyboard.
- `types.ts` (snapshots and `AppState`), `errors.ts` (`PortalError`, `SnapshotError`,
  `MissingElementError`, `assertNever`, `must`), `theme.ts`, `chart-theme.ts`,
  `chart-frame.ts`, `echarts.ts` (the one declaration of the vendored ECharts API), `text.ts`
  (`escapeHtml`, `tidyLabel`, and `numberFormat`, the only way to format a number: it prints
  the true minus U+2212; `test/numbers.test.ts` rejects any other `Intl.NumberFormat`).
- ECharts (`public/vendor/echarts.min.js`) is injected once by `echartsReady()` in
  `src/site/echarts.ts`. Pages without an ECharts chart (`charts: false` in `page-start.ts`) must
  not call it: the call alone downloads 1.1 MB.
- `scripts/version-modules.ts` (last step of `build:site`) writes the pages' `?v=` into every
  import of the emitted modules: Safari reuses unversioned modules from memory without asking
  the server, so a returning reader got new HTML with old code. After raising `?v=`, run
  `npm run build:preloads`.
- `server.ts`: minimal static server, rejects path traversal, `no-cache` for `.json`, `.html`,
  `.js`, `max-age=300` otherwise. Redirects for retired pages (`/in-un-grafico` → the source
  catalogue) live here and in `vercel.json`.
- `scripts/build-site.ts` builds `dist/` from the allowlist `site-assets.json` (`.vercelignore`
  mirrors it); `test/site-assets.test.ts` checks every page, asset, import and `/data/*.json`.

## House rules

### Charts

All charts are Apache ECharts or plain HTML written by build-leads. Time series use
`renderEchartsTimeLine` (projected band, series-break markLine, year selection, arrow keys,
drag-to-compare stored in `ctx.chartCompare`; with `money: true` the compare panel adds the
real-terms comparison via `realFactor(year)`, `null` outside index coverage, never 1; no
percentage across opposite signs). Every chart takes its looks from `src/site/chart-theme.ts`:
page modules pass data and pick a role, never a number. Geometry lives in the `--chart-*`
variables of `:root`. `test/chart-theme.test.ts` forbids numeric font sizes, weights, symbol
sizes, bar widths, radii and line widths outside it, hand-written font families, animation
without `animation: false`, and ECharts legends in the canvas (legends are HTML). Charts fit
the viewport on every device.

### Colours

Colours live in exactly two blocks of `public/styles.css`, `:root` and
`:root[data-theme="dark"]`, pointing at `public/vendor/tokens-italia.css`
(`--primary: var(--it-color-blue-40)`); only the declared derogations (tricolour stripe, brand
mark, country tints, translucent tints) are literal hex. CSS uses `var(--…)`; modules use
`siteTheme()` from `src/site/theme.ts`, a function because the theme changes; `refreshTheme()`
re-reads the palette once per theme change (the one allowed module-level `let`, declared in
`eslint.config.js`). `test/theme.test.ts`: no hex, no `rgba()` and no keyword `white` outside
the two blocks and `theme.ts`, in sources and emitted JS (comments included); text over a solid
fill goes through `--on-primary`, `--on-selected` or `--stack-*-text`.

### One colour, one meaning

The answer of a card is one figure in `--primary` (`--on-dark-accent` on dark cards); every
other figure stays in the ink. A pick among the data turns `--selected`; `--primary` is also
the state of controls. A negative value is `--negative-ink` with the true minus and a word; a
change is never coloured. A drawing that splits a total into groups with a key gives the answer
`--primary`, then `--part-1…4`, then `--aggregate-grey` («all the others together»); ordered
groups take `--group-other`. **A group keeps one colour across a page**: pin it with a `tone-*`
class, which sets `--tone`, read by every component. `test/colour-meaning.test.ts` holds these.

### The dark theme

`:root[data-theme="dark"]` redefines roles only, always as `var(--it-color-…)`. No
`prefers-color-scheme` in the stylesheet: an inline script in every `<head>` writes
`data-theme` before the stylesheets load. Two states: automatic, or a choice stored in
`localStorage` under `come-siamo-messi:tema`. On change: `refreshTheme()`, then `themechange`
on `document`; `app.ts` repaints, pages with their own module re-mount (ECharts bakes colours
in at `setOption`).

### Type, controls, stylesheet

- Headings take their size from a role token (`--type-display`, `--type-title-1…4`,
  `--type-lead`), stepped down under 768 px. The «titoli per ruolo» table is the only place a
  heading gets `font`, line height and tracking. One `h1` per page. `test/type-scale.test.ts`.
- One focus ring (`:focus-visible` on design-system tokens, `--focus-inverse` on surfaces dark
  in both themes). A field is a box with its label inside (`.field-box`, `.field-number`).
  Round means pressable: pills for one-word buttons, 44 px circles for single glyphs,
  `--radius` for anything holding content. `test/controls.test.ts`.
- Every custom property is read and every class exists. A page-scoped rule (`#id …`) only
  places and sizes; a different look is a variant on the component's class. Callouts use
  `--callout-rule`; fonts come from `--font-sans|display|mono`; tracking is `0` or a
  `--tracking-*` token; no figure above 48 px. `test/stylesheet.test.ts`.
- After editing anything under `src/site/` or `styles.css`, bump `?v=` in every page, IT and EN
  (`test/i18n.test.ts` checks they match).

### Il modello A2

The template of the home and every data page, approved on 28 October 2026: the answer drawn in
the opening; the question thread (`.question-thread`, «Domanda n di N», each question picking up
the previous answer's figure); drawings whole from their first visible pixel; at most one dark
card (`.analysis-card-dark`), only on a break the code computes from the snapshot
(`seriesBreak` in `src/site/series-break.ts`), with figures and no causes («covid», «crisi»,
«perché» are inferences the sources do not publish). Rows that open use
`<details class="bar-row-more">`. The «Il bilancio in 4 domande» strip stays on
`/previsto-e-speso` and `/debito-pubblico`.

### Il dato parla da sé

Principle 11 applied (PR 90, 14 December 2026): one figure, one sentence and one drawing per
card. Where an older doc or comment speaks of `.bar-row` rows, a callout per card or a sentence
under every chart, this section wins. The honesty rules never give way to brevity.

- **Chart forms.** Two values on one zero scale (`.scale-bars.is-pair`), a part of 100
  (`.scale-bars.is-share`, unit squares only where a reader counts one part of 100 once), parts
  of a total as coin piles (`.coin-stacks`, 100 coins), a grid of 100 people (`.crowd-grid`) or
  a receipt (`.receipt`, where items are many and names long), named ranked rows
  (`.rank-bars`, the page's subject in primary, a dashed line at the EU), signed year columns
  (`.rank-strip.is-columns.is-signed`, the crossing year marked), a line from zero. A gap
  between a total and its published sum is never spread over the parts: the drawing holds less
  than 100 and the details say the difference. Printed figures of a summed part are 100 minus
  the other printed figures, so they add up; lengths stay on full values. Under a pile, one icon
  per person or household, never one worth ten.
- **One width rule.** A drawing takes the full width of its card on every screen; no drawing
  component has its own `max-width`; where wider would lose sense it changes shape, not width.
  No side-by-side variant. `verifica:visiva` fails on empty slots (SITO-95) and on content
  within 16 px of the details line (SITO-96).
- **Reveals.** `data-reveal="pending"` hides nothing. When a drawing can be read whole
  (`READABLE_SHARE` in `src/site/reveal.ts`), `data-reveal="in"` gives the answer mark one
  0.8 s `mark-emphasis` accent (SITO-98). Every page controller with drawings calls
  `bindReveals` from `bind()`. Under reduced motion `bindReveals` does nothing.
- **Shares and units.** A share is drawn on its own declared base, never on a non-positive
  total. % of GDP is absent from the State account: GDP is not published as a series in the
  snapshots. «Come pubblicato» (nominal) vs «Rivalutato a oggi» (ISTAT-adjusted, via
  `inflationFactor(year)`) is a global toggle, always labelled.
- **Composition and axes.** A genuine disjoint breakdown shows the official total first and its
  components below (`waterfallRows`). Every HTML scale has a visible unit label, baseline and
  ticks; time charts name the time basis. Inventory and exceptions: `docs/chart-inventory.md`.
- **Exports.** `src/site/csv.ts` serialises portal CSVs (BOM, quoting, unrounded numbers, blank
  for missing, distinct from zero). The sync never substitutes cash (CS) for missing
  commitment-basis forecasts (CP); mission consumers refuse partial sums.

### How much the reading counts are worth

Counts of blind readings dated before 14 December 2026 came from readers who could also read
this file: they overstate. Run blind readers as agents that do not receive `CLAUDE.md` or the
skills, seven per drawing. Method: skill `telling-with-data`, «The blind reading»; reader tests:
`docs/prove-lettori/`.

### Versione inglese (i18n)

Italian is the source text and the translation key: ``t`Testo con ${valore}` `` becomes the key
`"Testo con {0}"`, looked up in `src/site/i18n/en.ts` (loaded only when `<html lang="en">`).
Internal links go through `localHref`; catalogue labels through `dataLabel`; `public/data/atlas.en.json` is the atlas twin. Official BDAP names
stay Italian. `test/i18n.test.ts`: every key has English with the same placeholders, no stale
keys, only the tagged form, every EN page mirrors its IT page's ids. EN home is `/en`, no
trailing slash.

### Copy and labels

- Source labels are rewritten for the reader, never silently: `tidyLabel`/`escapeLabel` restore
  BDAP accents (a/i/o/u only); missions go through `missionLabels(t)` (`src/site/budget-items.ts`); the official name stays
  reachable.
- Counters agree in number (`countLabel`), computed fractions never reach the page as bare
  numerals, a percentage on a negative or sign-changing base is suppressed or explained.
- Snapshot tests check `public/data/*.json` itself (shape, host allowlist, identities like
  `netBalance = finalRevenue - finalSpending`): run `npm run sync` if snapshots are missing.
- `docs/catalogo-dati.md` lists catalogue quirks to know before touching sync scripts.
  `docs/analyses.md` (shipped and planned analyses) and `docs/questions.md` (open questions):
  check both before adding an analysis.

## Frontend aesthetics

Added by the owner on 28 October 2026. Where it conflicts with a rule enforced by a test (the
type scale, the two colour blocks, the design-system tokens, reduced motion), the test wins
until the rule is changed on purpose.

```
<frontend_aesthetics>
You tend to converge toward generic, "on distribution" outputs. In frontend design, this creates what users call the "AI slop" aesthetic. Avoid this: make creative, distinctive frontends that surprise and delight. Focus on:

Typography: Choose fonts that are beautiful, unique, and interesting. Avoid generic fonts like Arial and Inter; opt instead for distinctive choices that elevate the frontend's aesthetics.

Color & Theme: Commit to a cohesive aesthetic. Use CSS variables for consistency. Dominant colors with sharp accents outperform timid, evenly-distributed palettes. Draw from IDE themes and cultural aesthetics for inspiration.

Motion: Use animations for effects and micro-interactions. Prioritize CSS-only solutions for HTML. Use Motion library for React when available. Focus on high-impact moments: one well-orchestrated page load with staggered reveals (animation-delay) creates more delight than scattered micro-interactions.

Backgrounds: Create atmosphere and depth rather than defaulting to solid colors. Layer CSS gradients, use geometric patterns, or add contextual effects that match the overall aesthetic.

Avoid generic AI-generated aesthetics:
- Overused font families (Inter, Roboto, Arial, system fonts)
- Clichéd color schemes (particularly purple gradients on white backgrounds)
- Predictable layouts and component patterns
- Cookie-cutter design that lacks context-specific character

Interpret creatively and make unexpected choices that feel genuinely designed for the context. Vary between light and dark themes, different fonts, different aesthetics. You still tend to converge on common choices (Space Grotesk, for example) across generations. Avoid this: it is critical that you think outside the box!
</frontend_aesthetics>
```
