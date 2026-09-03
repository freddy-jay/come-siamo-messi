# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Come siamo messi?" is a civic-education portal that explains Italy's public accounts using only data from BDAP (Banca Dati delle Amministrazioni Pubbliche, MEF's open data catalog), plus a small number of explicitly declared external sources (ISTAT inflation index, Eurostat household indicators, Banca d'Italia distributional wealth accounts). It's a Node.js static server + vanilla JS frontend — no build step, no UI framework, no npm packages beyond Node itself. The only frontend dependency is Apache ECharts, vendored as a single static file in `public/vendor/echarts.min.js` (loaded via a classic `<script>` tag, exposed as `window.echarts`). All UI copy is Italian.

The product's core discipline: **strictly separate what BDAP actually says from what the portal infers.** Declared inferences (content type, cadence, grouping) are labeled as such in the UI and never silently presented as source data. External sources (ISTAT, Eurostat, Banca d'Italia) are cited separately, everywhere they're used. See `README.md` ("Che cosa è fonte e che cosa è inferenza") and `docs/catalogo-dati.md` for the full reasoning.

## Commands

```sh
npm start              # serve public/ on http://127.0.0.1:4173 (node server.mjs)
npm run dev             # same, with --watch
npm run sync            # re-run all sync scripts in order (catalog → state-account → analyses → inflation → households)
npm run sync:catalog    # re-fetch and normalize the BDAP dataset catalog
npm run sync:accounts   # rebuild state-account.json from catalog.json (no network catalog re-fetch)
npm run sync:analyses   # rebuild analyses.json from catalog.json
npm run sync:inflation  # rebuild inflation.json (hand-curated ISTAT NIC series)
npm run sync:households # rebuild households.json from Eurostat SDMX API
npm run sync:wealth     # rebuild wealth.json from Banca d'Italia's DWA Excel file
npm run enrich          # node scripts/enrich-catalog.mjs
npm test                # node --test (runs test/*.test.mjs)
npm run check           # node --check on every server/script file + npm test — run this before considering work done
```

Run a single test file: `node --test test/state-account.test.mjs`.

Node.js >= 20 required, no install step.

## Architecture

**Pipeline: sync scripts → JSON snapshots → static frontend.**

1. `scripts/sync-catalog.mjs` hits the BDAP CKAN API (`bdap-opendata.rgs.mef.gov.it`), normalizes ~3,659 dataset records into ~207 "families" (grouping monthly/regional/annual copies of the same product), infers a `contentType` per dataset, and writes `public/data/catalog.json`. Every accepted URL is validated against `OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i` — this is the mechanism that keeps unofficial sources out.
2. `scripts/sync-state-account.mjs` reads `catalog.json`, downloads the specific CSV resources for the State's balance sheet (revenue, spending, deficit/surplus series by year, `SOURCE_CODES`), reconciles totals (e.g. `netBalance = finalRevenue - finalSpending`), and writes `public/data/state-account.json`. Exports `parseDelimited` (semicolon-delimited CSV parser, windows-1252 decoded) and `SOURCE_CODES`, reused by `sync-analyses.mjs` and tested directly in `test/state-account.test.mjs`.
3. `scripts/sync-analyses.mjs` builds the deeper cross-cutting datasets (drivers of change, pensions/interest analysis, taxes, rigidity, public works, governments timeline, territories, health, public workforce, EU funds) into `public/data/analyses.json`. It hardcodes `GOVERNMENTS` (Italian cabinets with start/end dates) used to attribute budget years to governments.
4. `scripts/sync-inflation.mjs` and `scripts/sync-households.mjs` write `inflation.json` (hand-maintained ISTAT NIC index, NOT from BDAP) and `households.json` (Eurostat SDMX 2.1 API, NOT from BDAP) — both are explicitly out-of-band sources, kept separate from the MEF pipeline on purpose.
5. `scripts/sync-wealth.mjs` writes `wealth.json` (NOT from BDAP): it scrapes the official Banca d'Italia page for the latest "Conti distributivi sulla ricchezza" Excel file (the filename changes every quarter), parses the .xlsx with zero dependencies (minimal ZIP reader + `inflateRawSync` + sheet XML parsing), and extracts annual series (last published quarter per year), per-instrument totals, per-decile-group breakdowns and the official net-wealth decile thresholds (p20–p90; `p50` must equal the published median — validated). Liabilities are stored positive (the file publishes them negative). Host check: `OFFICIAL_HOST = /(^|\.)bancaditalia\.it$/i`.
6. `scripts/enrich-catalog.mjs` is a small standalone enrichment step over the catalog.

All sync scripts follow the same safe-write pattern: build the new snapshot in memory, validate it, write to a temp file, then `rename()` over the target — so `public/data/*.json` is only ever replaced by a fully-validated snapshot, never partially written. When adding a new sync script, follow this pattern and reuse `officialDataUrl`-style host validation rather than trusting URLs embedded in fetched data.

**Frontend (`public/app.js`, single file, no build):** renders the header/footer as shared components (`renderSiteHeader`/`renderSiteFooter` from `NAV_LINKS`/`NAV_SOURCES`; pages contain only `<header class="site-header" data-source="mef|eurostat">` and `<footer data-footer>` placeholders), fetches the JSON snapshots and renders the pages:
- `index.html` — homepage: interactive Sankey of the State account (`renderSankey`, ECharts `type: "sankey"` with `layoutIterations: 0` to keep editorial lane order; `expandedSankeyItems` still builds the two-level drill-down driven by `openAccountDetail` and URL params), plus history chart, anomaly bubbles, drill-down detail chart.
- `le-mie-tasse.html` — personal tax receipt (`renderTaxReceipt`: IRPEF bracket estimate split across spending missions, plus a separate social-contributions box).
- `analisi.html` (unpublished), `pensioni.html`, `debito-pubblico.html`, `ricchezza.html` — "explorer" scenes, one question at a time, built by the shared `mountPlayground` factory. `ricchezza.html` (data-source `bancaditalia`) also has the "Dove ti collochi?" card: the reader types their family's net wealth and gets a percentile placement from the official DWA decile thresholds — between thresholds the position is linearly interpolated and labeled as a portal estimate; "e senza la casa?" is answered with the official per-group averages (no official ranking exists excluding housing, and the card says so).
- `catalogo.html` — catalog browser + atlas (`renderCatalog`, `renderAtlas`), linked from footers, not from the navbar.

**All charts are Apache ECharts**: time series via `renderEchartsTimeLine` (light/dark palette, "Previsione" band for projected points via `projected`, markLine for series breaks via `flag`, year selection via `updateAxisPointer` feeding `onSelectYear` back into app state, arrow-key support), categorical breakdowns via `mountCategoryBars` (full-row transparent hit series; labels drop to percent-only under 520px), proportion stacks via `mountStackedBar` (HTML legend chips remain the reliable tap targets).

**Absolute vs relative** is a shared, opt-in per-card switch (`mountUnitSwitch` + `unitView(key, baseId)`), not a per-chart special case. The denominator is declared in `SHARE_BASES` — never inferred — and is named on the button itself (`In % delle spese finali`), so two cards either share a base or say which one they use. `shareOf(amount, total)` returns `null` on a non-positive total: a share of a balance (netBalance, saldo primario, "da finanziare") is meaningless, and that guard lives in one place. Share mode keeps `zeroBased: true` on purpose — with an adaptive axis a 12–17% band reads as a rollercoaster when the story is "the share barely moved", and the axis would be deciding the reader's conclusion. The switch renders once and then only flips classes and `aria-pressed`: cards re-render on every pointer move over the chart (`updateAxisPointer` → `onSelectYear`), so rewriting its markup would steal focus from the button just pressed. A share is a ratio between two amounts of the same year scaled by the same inflation factor, so the global "Rivalutato a oggi" toggle leaves it untouched — the note under the switch says so, otherwise the toggle looks broken. % of GDP is deliberately absent: GDP is not published as a series anywhere in the snapshots, and deriving it from `debt.json` (`euro / (gdpShare/100)`) would be a portal inference on a one-decimal field, on a file most pages don't load.

Every `renderEchartsTimeLine` chart supports **drag-to-compare**: pointer-down on one year and drag to another builds `container._compare = {from, to}`, highlights the range with a second `markArea`, and renders a `.timeline-compare` panel injected as the container's next sibling (created on demand, so no page markup needs it). Shift+arrows do the same from the keyboard, Esc clears. Pass `money: true` for series denominated in euros: the panel then adds the real-terms comparison via `realFactor(year)` (raw ISTAT factor, `null` outside index coverage — do not fall back to 1), or states that the values are already revalued when `valueMode === "real"`. The panel refuses to print a percentage when the two values have opposite signs, and reports it against magnitude when both are negative — a deficit that doubles is not "−254%". Scene views may return a `mount(stageEl)` hook; the playground factory keeps the stage DOM when the markup string is unchanged so ECharts instances survive re-renders and update via `setOption`. Charts must fit the viewport width on every device — no horizontal scrolling or clipped labels. After editing `app.js`/`styles.css`, bump the `?v=` query in every page or the browser will serve the cached copy (max-age 300).

Nominal vs. inflation-adjusted values are a global toggle: `scaleAmounts`/`scaleItemList`/`scaleDeepDetails`/`scaleAccountRow` rescale already-rendered data using `inflationFactor(year)` rather than refetching — "Come pubblicato" (nominal, as MEF published it) vs. "Rivalutato a oggi" (real, ISTAT-adjusted) must always be clearly labeled per `README.md`'s source/inference distinction.

`server.mjs` is a minimal static file server (no routing framework): serves `public/`, resolves paths safely (rejects traversal outside `root`), sets `Cache-Control: no-cache` for `.json`/`.html` and `max-age=300` for other static assets.

## Versione inglese (i18n)

The site ships in Italian (source) and English. **Italian is the source text and the translation key**: in `public/app.js` every reader-facing string is written as ``t`Testo italiano con ${valore}` ``; `t` turns it into the key `"Testo italiano con {0}"`, looks it up in `public/i18n/en.js` (loaded only when `<html lang="en">`) and re-inserts the values, so English can reorder them. In Italian `t` is the identity. Internal links go through `localHref("/pensioni")` (`/en/pensioni` in English). Static pages have an English clone under `public/en/` (same ids, classes and data attributes; `lang="en"`, canonical and `hreflang` both ways; the EN home is `/en`, no trailing slash, because `vercel.json` has `trailingSlash: false`). The IT/EN toggle is rendered by `renderSiteHeader`.

Rules enforced by `test/i18n.test.mjs`: every ``t`…` `` key in `app.js` has an entry in `en.js` with the same `{n}` placeholders, `en.js` has no stale keys, only the tagged form is used (`t("…")` would escape the extractor), and every EN page mirrors the ids of its IT page. When you add or change copy in `app.js`: wrap it in ``t`…` ``, then run `node scripts/i18n-keys.mjs --missing` and add the English to `en.js`. When you change a static page, mirror the change in `public/en/`.

## Working in this repo

- Any new claim rendered in the UI must be traceable to either a BDAP dataset (validated via the `rgs.mef.gov.it` host check) or one of the two declared external sources (ISTAT inflation, Eurostat households) — never mix inferred/derived numbers into the UI without labeling them as such.
- **Source labels get rewritten for the reader, never silently.** BDAP publishes labels without accents (`Competitivita'`, `MONDOVI'`): `tidyLabel`/`escapeLabel` restore them at render time (only a/i/o/u — è vs é can't be guessed). Budget missions and economic categories are shown through `MISSION_LABELS` / `BUDGET_CATEGORY_LABELS`, written in plain Italian; wherever a rewritten name appears, the official one must stay reachable (the tax receipt prints "Nel rendiconto: …" when a row is opened, and the boundary text says the names were rewritten).
- **Italian copy is checked as copy, not as strings.** Counters must agree in number (`countLabel(count, singular, plural)` — "1 pubblicazioni" is wrong), computed fractions must never reach the page as bare numerals ("un 3"), and a percentage on a negative or sign-changing base must be suppressed or explained. `"qui sopra"`/`"qui sotto"` must still be true in the single-column mobile layout, where the grid order can differ from the desktop one.
- `test/*.test.mjs` largely test the *output snapshots* in `public/data/*.json` (schema shape, host allowlist, accounting identities like `netBalance = finalRevenue - finalSpending`), not just the sync script logic — running `npm test` requires the JSON snapshots to already exist (run `npm run sync` first if they're missing or stale).
- `docs/catalogo-dati.md` documents catalog quirks worth knowing before touching sync scripts: e.g. all 3,659 records report frequency "Sconosciuta" regardless of actual periodicity, some monthly families have gaps (Jan 2016, Jul 2021 missing for one family), SIOPE resources lack a `Id_Ente` BDAP key for the anagrafe crosswalk, and linked resource data exceeds 53GB total — the portal must select specific products/columns, not replicate the data lake.
- `analyses.md` tracks which analyses are shipped vs. planned; `questions.md` tracks open questions the data may or may not be able to answer. Check both before adding a new analysis to avoid duplicating in-flight work.
