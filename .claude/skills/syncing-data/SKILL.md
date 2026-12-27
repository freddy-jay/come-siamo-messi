---
name: syncing-data
description: Use when adding, changing or running a sync script of "Come siamo messi?", touching a snapshot in public/data/, adding a source or a domain, or refreshing data. What each snapshot holds and its traps, how BDAP fails, what to rebuild afterwards.
---

# Syncing data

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
| `sync-debt` | `debt.json` | Eurostat debt stock, composition, general-government interest; `monthly` is the latest month from the Banca d'Italia series API (`statistiche.bancaditalia.it`, a POST). The figures embedded in that portal's page document are stale: never read them. |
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
| `sync-transaction-tax` | `transaction-tax.json` | Hand-copied, like `inflation.json`: no download. Rates from the law (`www.normattiva.it`) and from the budget bill, revenue from the Dipartimento delle Finanze bulletins (chapter 1211). A rate stays `"bill"`, drawn hatched, until the law is in the Gazzetta Ufficiale; then set it to `"law"`, with its reference, and reread the details, the sources line and the footer of `/tobin-tax`, which are written by hand. December's bulletin closes the year: add it to `YEARLY`. `FORECAST` is the government's estimate for the proposed rate: if Parliament rejects the rate, remove the 2027 row, the estimate and question 6. |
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

## After a sync

`npm run sync` runs every script in order, then `build:leads`, and stops at the first failure.
After a single source:

1. `npm run build:leads`: sentences, search titles, sources, JSON-LD and sitemap dates in the
   HTML. Some `sync:<name>` scripts already run it; running it twice does no harm.
2. `npm run build:social`: the share images, whose figures come from the snapshots. Look at
   them before committing.
3. `npm run build:relief` or `npm run build:world` where the table says so.
4. `npm run check`, then commit snapshot, HTML and images together, with the output of
   `node scripts/snapshot-report.ts --since <ref>` in the message.

The weekly refresh does the same on its own (`scripts/refresh-snapshots.ts`,
`docs/software-factory.md`). Snapshot tests check `public/data/*.json` itself (shape, host
allowlist, identities like `netBalance = finalRevenue - finalSpending`): run `npm run sync` if
snapshots are missing. `docs/catalogo-dati.md` lists the catalogue quirks to know before
touching a sync script. A new or changed number on a page also needs `checking-data-honesty`.
