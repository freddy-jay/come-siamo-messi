# Modularity Review

**Scope**: the whole repository on `main` at `7c43741` (after PR 90): `scripts/` (sync and build), `src/site/` (pure models, page modules, the `app/` shell), `test/`, `server.ts`.
**Date**: 2026-12-14

## Executive Summary

"Come siamo messi?" turns official open data (BDAP, Eurostat, Banca d'Italia, MEF Finanze, CPT, ISTAT, the Commission's Oil Bulletin) into static, question-led pages; the questions, their drawings and their wording are the [core subdomain](https://coupling.dev/posts/dimensions-of-coupling/volatility/) and change every week, while the sync scripts are a [supporting subdomain](https://coupling.dev/posts/dimensions-of-coupling/volatility/) that changes when a source does. The [modularity](https://coupling.dev/posts/core-concepts/modularity/) is healthy where it matters most: every snapshot crosses from the sync scripts to the pages through one explicit, type-checked contract (`src/site/types.ts`), and every page splits into a DOM-free model and a thin page module. The imbalances sit in the most volatile layer, the pages, where the same UI knowledge had been copied into each page module instead of living behind one contract, and in the start-up shell `app.ts`, which knows every page's private lifecycle. The first was fixed in the same pull request as this review; the second is the main recommendation.

**Context assumed for the analysis** (the plugin asks these interactively; the answers below come from `AGENTS.md`, `CLAUDE.md` and `docs/software-factory.md`): one owner, with most changes written by agent sessions that start without the previous session's context. That makes socio-technical [distance](https://coupling.dev/posts/dimensions-of-coupling/distance/) higher than the single-repository layout suggests: every file a change touches must be found and read again by a reader with no memory of it, so cross-module knowledge costs about what it would cost between two teams. One deployable (a static site on Vercel), no runtime services.

## Coupling Overview

| Integration | [Strength](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) | [Distance](https://coupling.dev/posts/dimensions-of-coupling/distance/) | [Volatility](https://coupling.dev/posts/dimensions-of-coupling/volatility/) | [Balanced?](https://coupling.dev/posts/core-concepts/balance/) |
| --- | --- | --- | --- | --- |
| Sync scripts → snapshots → page models (`types.ts`) | [Contract](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (one declared wire format, both sides type-checked, atomic writes) | High (separate pipelines, run months apart) | Medium (a source changes its schema) | Yes |
| Page models → `build-leads.ts` → HTML `data-lead` → page modules (`writeLeads`) | [Contract](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (string keys, drift-checked by `test/leads.test.ts`) | Medium | High | Yes, held by the drift test |
| Page modules → details-table markup | [Functional](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (ten private copies of the same HTML and ARIA rules) | High (ten modules) | High (accessibility and design passes) | **No, fixed in this PR** |
| Page models → country naming (Eurostat `EL` is Greece) | [Functional](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (one rule duplicated in five models) | High | Low | No, tolerable; **fixed in this PR** |
| `app.ts` → page modules (start-up lifecycle) | [Functional](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (snapshot paths, guards, call order, ECharts re-render, error fallback per page) | High | High | **No** (Issue 1) |
| `test/preloads.test.ts` → `app.ts` source text | [Intrusive](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (reads function bodies by name) | Medium | High | **No** (Issue 1) |
| `leads.ts` ↔ its importers | [Model](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (general formatters mixed with debt- and home-only helpers) | Low | Medium | Low cohesion (Issue 3) |
| `app/home.ts`, `app/playground.ts`, `app/state.ts` ↔ the unpublished `/analisi` | [Model](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) | Low | Low | Low cohesion (Issue 4), **page and modules removed in this PR** |
| Italian copy ↔ `i18n/en.ts` (Italian text is the key) | [Model](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) (connascence of value) | Medium | High | Yes, held by `test/i18n.test.ts` and `prune-en` |

## Issue: The start-up shell knows every page's private lifecycle

**Integration**: `src/site/app.ts` → the seventeen page modules (`pensions-page.ts`, `debt-page.ts`, …), plus `test/preloads.test.ts` → `app.ts`
**Severity**: Significant (fixed in a follow-up PR)

### Knowledge Leakage

For each page, `app.ts` holds an `initialize<Page>` function that knows which snapshots the page reads and with which guard, the page module's export names, the order its controller expects (`render` then `bind`, or `bind` then `render`; `restoreLocation` before or after the controller exists), whether to re-render when ECharts arrives, and what to show when data fails. That is [functional coupling](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/): the page's own requirements, written far from the page. The snapshot paths are written twice, in `app.ts` and in `page-start.ts`, and `test/preloads.test.ts` keeps them aligned by reading `app.ts` as text and slicing out functions by name, which is [intrusive coupling](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/) on a private detail.

### Complexity Impact

Changing how one page starts means editing two modules and knowing a third (the test) depends on the exact function name and on `"/data/…"` literals staying inside it. Four functions carried the same fallback for unavailable charts, and two more a variant of it. A reader has to hold the page module, `app.ts`, `page-start.ts` and the test at once: more than the four units of working memory the model budgets for.

### Cascading Changes

Adding a page, giving a page a second snapshot, or moving a page to ECharts each touch `app.ts`, `page-start.ts` and, if the function is renamed, the test. Pages are the [core subdomain](https://coupling.dev/posts/dimensions-of-coupling/volatility/) here: most of them were rebuilt on 13 and 14 December alone.

### Recommended Improvement

Reduce strength with an explicit [integration contract](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/): each page module exports one `startPage(context): Promise<void>` (or a `PageModule` object) that owns its fetches, order and fallback, and `page-start.ts` maps each `MainPageId` to `() => import("./<page>.ts")`. `app.ts` then only recognises the page and calls `start`. The preload test can read the snapshot list from `page-start.ts` and assert, in a browser test or by stubbing `fetch`, that the page requests exactly those paths, instead of parsing `app.ts`. Trade-off: one more exported function per page and a one-time move of about 450 lines; worth it because it puts the knowledge that changes with a page inside that page. Done in this PR: the four identical fallbacks became `showChartsUnavailable`. Done in the follow-up PR: every snapshot is named once, with its path and guard, in `src/site/snapshots.ts`; `page-start.ts` declares each page's snapshots as a function of a getter, which the browser calls with `fetchSnapshot` and `build-preloads` with a recorder, so the preload list and the requests cannot drift; each page module exports `startPage(context, data)` (plus optional `preparePage` and `showUnavailable`, the contract in `src/site/page-module.ts`); and `src/site/pages.ts` runs the same start-up for every page, with the data type carried from `page-start.ts` to `startPage` and checked by `tsc`. `app.ts` went from about 900 to about 260 lines, and `test/preloads.test.ts` no longer reads it.

## Issue: The details table was written ten times

**Integration**: ten page modules → the details-table markup (`.card-table`, `.scroll-table-caption`, ARIA region and label)
**Severity**: Significant (fixed in this PR)

### Knowledge Leakage

`chart-frame.ts` already exported `cardTableMarkup`, but ten page modules kept a private `tableMarkup` with the same HTML, and thirteen models each declared an identical `…Table` interface. The accessibility rules of the table (row headers, a named scrollable region, the caption outside the scroll box) were [duplicated knowledge](https://coupling.dev/posts/dimensions-of-coupling/integration-strength/), implicit because nothing tied the copies together.

### Complexity Impact

A fix to the table's accessibility or design had to be found and repeated in ten files, and a missed copy would silently keep the old behaviour on one page only. `/crescita` already had drifted (its caption is inside the table).

### Cascading Changes

Design reviews and the HIG audit touch exactly these tables; every one of those passes paid the cost ten times.

### Recommended Improvement

Done: a DOM-free leaf, `src/site/card-table.ts`, holds `CardTable` and `cardTableMarkup(table, whole)`; the ten copies are gone and the models' table types are aliases of `CardTable`. `/crescita` keeps its own variant on purpose until a design pass decides whether its caption should move out like the others. Similar, smaller duplicates remain in the three line-chart pages (`endLabelRoom`, `segments` in `pensions-page.ts`, `labour-page.ts`, `inequality-page.ts`): worth moving to `chart-frame.ts` next time one of them changes.

## Issue: `leads.ts` mixes general formatting with page-specific helpers

**Integration**: `src/site/leads.ts` ↔ its 19 importers
**Severity**: Minor

### Knowledge Leakage

The module holds the translator, the money formatters and `percentArticle`, which every model needs, next to helpers only `/debito-pubblico` and the home use (`debtLead`, `debtHolderShort`, `spendingPerResident`). Eight of its exports were dead (old debt cards).

### Complexity Impact

[Low cohesion](https://coupling.dev/posts/core-concepts/balance/): a reader looking for the money formatter wades through debt rules, and a debt change lands in a file every page imports.

### Cascading Changes

Low, because the helpers are pure and typed.

### Recommended Improvement

Done: the eight dead exports were removed. Next: move `moneyFormatters`, `compactMoney`, `billions`, `translator` into a `money-format.ts` leaf and the debt helpers into `debt-model.ts`, where their only caller lives. Low [volatility](https://coupling.dev/posts/dimensions-of-coupling/volatility/) makes this opportunistic.

## Issue: The old home and the unit switch survive only for an unpublished page

**Integration**: `app/home.ts` (about 1,500 lines), `app/playground.ts`, `app/state.ts`, `AppContext.units` ↔ `/analisi` (not linked from anywhere)
**Severity**: Minor

### Knowledge Leakage

After the A2 rebuild the home and the data pages stopped using the explorer scenes, the euro/share switch and the account details, but the code stayed. About 600 lines were unreachable: `renderAccounts`, `createAccountsController`, `mountUnitSwitch`, `unitView`, `SHARE_BASES`, the mission breakdowns of `app/budget.ts`, three inflation notes, three chart-theme helpers. `CLAUDE.md` still described the switch as live.

### Complexity Impact

Dead code is read by every agent session that opens these files, and documentation that describes it sends the next change in the wrong direction.

### Cascading Changes

None at run time; the cost is reading and misdirection.

### Recommended Improvement

Done: the unreachable code and its English strings were deleted and `CLAUDE.md` updated. The owner then confirmed that `/analisi` never shipped, so the page went too, with `app/home.ts`, `app/analyses.ts`, about 300 English strings, 90 CSS rules and the tests that only covered them. `analyses.json` stays: `sync-analyses.ts` cuts `execution.json` from it. Still left, for a later pass: the data-unit click handler in `app.ts`, `AppContext.units`, the `UnitKey`/`UnitMode` types and the page elements in `context.ts` that only `/analisi` had (`#detail-copy`, the Sankey nodes).

## What is balanced and should stay as it is

- **The snapshot contract.** Sync scripts and pages are far apart in time and in code, and they share only the declared wire format in `types.ts`, validated before an atomic write. That is [loose coupling](https://coupling.dev/posts/core-concepts/balance/) in its textbook form.
- **Pure models, thin page modules.** Each model is DOM-free and is imported both by the browser and by `scripts/build-leads.ts`, so the sentence a reader sees first and the sentence the page rewrites come from one function. High strength, low distance: [high cohesion](https://coupling.dev/posts/core-concepts/balance/).
- **Tests as contracts.** Several string-keyed seams (lead keys, translation keys, the asset manifest, the sync chain) would be implicit coupling without their drift tests; with them they behave as explicit contracts.

## Also fixed while reviewing

- A `node_modules` symlink pointing to a path on another machine was committed to the repository; it is removed from the index and `.gitignore` now matches the link as well as the folder.

---

_This analysis was performed using the [Balanced Coupling](https://coupling.dev) model by [Vlad Khononov](https://vladikk.com)._
