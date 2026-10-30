# Evidence for social mockup edits

Official Eurostat API extracts were requested directly from `ec.europa.eu`. Each request host and final URI after redirects were checked against the official-host allowlist. All requests returned HTTP 200. Retrieval date: 2026-10-29.

## Inequality (C3/C4/C5)

- `eurostat-ilc_di01-existing.json`: existing complete Eurostat response for `ilc_di01` (Distribution of income by quantiles), updated 2026-10-23.
- `ilc_di01-qu1-share-history.csv` and `ilc_di01-qu5-share-history.csv`: Italy annual `statinfo=SHARE`, `quant_inc=QU1/QU5`. Shares in the survey year: 2014, bottom 6.8% / top 39.3%; 2025, bottom 7.5% / top 38.7%. These describe relative shares.
- `ilc_di03-mean-income-IT-2014-2025.csv`: `ilc_di03`, age TOTAL, sex T, MEAN_EI, EUR, Italy. National mean equivalised disposable income was €17,914 in survey 2014 and €25,011 in survey 2025. EU-SILC survey years correspond to incomes of the preceding year: 2013 and 2024 respectively.
- Portal estimate formula for average income of each fifth: national mean × 5 × published quintile share ÷ 100. This uses the same year and population, but is approximate because the shares are rounded to one decimal. Estimated nominal mean: QU1 €6,091 (2013) to €9,379 (2024), +54%; QU5 €35,201 to €48,396, +38%. Current euros, not inflation-adjusted, so nominal growth does not establish growth in purchasing power. No causal explanation is claimed.
- S80/S20 values from existing `ilc_di11`: Italy 5.78 (survey 2014) to 5.13 (2025); EU-27 4.89 to 4.62.

## Pensions/employment (C11)

- `spr_pns_ben-2023.csv`: `spr_pns_ben/A.TOTAL.TOTAL.TOTAL.T.PER.IT+FR+DE+ES+EU27_2020`. 2023 counts: IT 15,760,850; FR 22,067,142; DE 23,411,811 (estimated flag e); ES 10,215,287; EU-27 123,086,531 (provisional flag p).
- `lfsi_emp_a-2023.csv`: `lfsi_emp_a/A.EMP_LFS.T.Y15-64.THS_PER...`, annual average employed ages 15–64, in thousands. 2023: IT 22,835,000; FR 28,321,000 (national definition flag d); DE 40,816,000; ES 20,851,000 (national definition flag d); EU-27 199,326,000.
- Portal calculation: pension beneficiaries / employed persons ages 15–64 × 100, rounded one decimal: IT 69.0; FR 77.9; DE 57.4; ES 49.0; EU-27 61.7. It is a descriptive ratio, not a financing measure.

## Corporate income taxes (C14)

- `gov_10a_taxag-d51bc2-2024.csv`: `gov_10a_taxag/A.PC_GDP.S13.D51B_C2...`, official values for general government, percentage of GDP. D51B_C2 covers taxes on corporate income/profits including holding gains.
- 2024: Italy 2.7%; France 2.9%; Germany 2.9% (provisional); Spain 3.0%; EU-27 3.1%. This is a revenue share, not a corporate tax rate or a measure of all business contributions.

The main comparison uses the 2024 observations in the saved CSVs: IT68.3, FR73.3, DE57.7, ES48.7 per100 employed. EU aggregate excluded as a reference because national counts may contain cross-border duplicates. See pension-comparison-2024.json.
