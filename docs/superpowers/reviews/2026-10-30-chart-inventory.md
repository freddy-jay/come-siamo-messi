# Global chart semantics and axes inventory

Read-only source audit, 30 Oct 2026. Covers every public user page, including legacy `/analisi`; all modern rows apply to their EN clone. Read AGENTS.md, CLAUDE.md A2/theme rules, developer-handoff acceptance/pages. No build, tests, browser review or repository edits performed. Line references are the inspected working tree, before concurrent implementation. CSS observations below are source-based risk sites, not claims of fresh visual verification.

## Shared implementation contract

- Genuine composition: full total row first, separately named parts below at cumulative offsets on that total's domain; retain direct figures and official labels. Not a single stacked strip. Negative components need a signed waterfall, not width clamping. A time series, rank, rate, mean, median or percentile is never additive merely because rows share units.
- Existing model is `public/viaggio-di-un-euro.html:83`, `src/site/euro-journey-model.ts:226,506`: total, floating deductions, final remainder; `.waterfall-track/.waterfall-gap`. For unordered composition use neutral part labels rather than claiming a chronological deduction.
- HTML bar axes: `.bar-scale` at `public/styles.css:1537` usually has only two endpoint numbers. Add a visible measure/denominator title, actual tick marks and intermediate values, tied to the same model domain. A title in `aria-label` alone is not a visible axis. Category names already supply the categorical axis: do not waste mobile width adding a redundant rotated title.
- Diverging HTML axes: `.gap-scale` at CSS:1527 has negative/zero/positive numbers but no named measure and no tick marks. Keep zero and both signs; title the change and unit explicitly. Same domain across repeated government panels.
- Shared ECharts `chart-theme.ts:335,370`: numeric labels, unit on top label and grid lines already exist, but axis line/tick marks explicitly hidden; no measure name. `app/charts.ts:681` time axis shows years but no “Anno”. Add named time and measured axes, preserve readable unit placement and adaptive-scale warning. Do not describe these charts as wholly lacking ticks: **numeric tick labels exist**, small physical ticks are hidden.
- Page-specific time renderers repeat unnamed time axes: `growth-page.ts:198`, `tax-burden-page.ts:169`, `europe-page.ts:168`, `pensions-page.ts:185`, `labour-page.ts:209`, `inequality-page.ts:201`. Shared formatting changes alone will not name their x axes. Growth and Labour require “Trimestre”; inequality must distinguish “Anno d’indagine” from “Anno del reddito”.
- Hidden axes are especially acute in `europe.ts:541` ranking (numeric labels hidden), `app/charts.ts:1075` stacked strips (both axes hidden), `app/charts.ts:1303` category bars (numeric axis hidden). Audit active call sites before retaining obsolete renderers.
- Source models, static HTML (`build-leads`) and browser redraw must share offsets/domains/ticks. Update IT/EN and tables/notes with any newly visible residual row. Do not normalize independently published rounded parts to 100 or erase a reconciliation gap.

## Per-page inventory

### `/` — `public/index.html`, `home-model.ts`

1. Q1 budget coverage (`index.html:81`, `home-model.ts:72`): spending = revenue + amount to finance for current deficit. Convert to full spending total plus distinct revenue and funding-gap rows. Current second row embeds dashed remainder on revenue track. Guard surplus years: revenue can exceed spending; do not clamp into a false composition. Unit mld €, year and authorization/forecast basis.
2. Q2 missions (`index.html:109`, `home-model.ts:115`): **composition**, eight largest + all remaining missions. Add total spending and “Altre N missioni” part (currently only caption). Same total as spending. Verified latest mission sum 941,566,015,259.0001 vs official 941,566,015,259: only floating error. Preserve detail names/examples and reject partial deepDetails.
3. Q3 taxes (`index.html:134`, `home-model.ts:153`): **composition**, five selected taxes + other taxes + non-tax final revenue, total final revenue. Both residuals already calculated in model, currently caption only. Do NOT use sum(stateTaxes) as total: latest 645.193bn vs official taxRevenue 651.975bn. Keep explicit official base and inferred remainders.
4. Q4 `home-history-chart` (`index.html:153`, `home-page.ts:97`): annual amount to finance, **time series**, no composition; Anno / Da finanziare (mld €, nominal or revalued as selected). Q1–3 currently lack any numerical scale.

### `/debito-pubblico` — `debt-model.ts`, `debt-page.ts`

Update, 13 December 2026: `/debito-pubblico` follows «Il dato parla da sé», like `/pensioni`. Its four questions are: 1 a dot strip (Italy and EU, euros of debt per 100 euros produced, the distance written), 2 one line (debt per 100 euros produced; the yearly euros are a table in the details), 3 tiles in proportion, stacked (`.treemap.is-rows`: the same declared exception to the total-first waterfall rule as `/pensioni`, awaiting the owner's decision; the total is written above and the waterfall rows stay in the details), 4 one line (all-PA interest; the State's authorised interest is a sentence in the details, never subtracted). The notes below describe the page before that date; items 5 to 7 are unchanged.

1. Italy/EU debt/GDP (`html:81`, model:50): **comparison**, EU contains Italy; never sum. Add named 0→domain scale (% PIL).
2. Debt histories euro and GDP (`html:102,110`): two independent line charts; name Anno and Debito (mld € / % PIL), keep separate domains.
3. Six holders (`html:131`, model:132): **composition**, add full total and cumulative offsets. Current widths relative to largest holder. Keep definition and flags. Holder sum is composition release total, not automatically same as historical stock series; `compositionReleaseNote` at model:125 already explains difference.
4. Interest histories PA/State (`html:154,162`): **nonadditive separate bases**; no subtraction, no common composition. Label Eurostat accrued all-PA interest vs BDAP authorized State interest, mld €, Anno.
5. Interest vs school/university (`html:185`, model:190) currently prose, not a graph. Do not invent interest+education total. School + university are valid subparts only within education.
6. Instruments (`html:192`, model:236) and maturity (`html:205`, model `debtMaturity`): **two independent complete compositions**, each with its own composition total and offsets. Never combine holders/instruments/maturities into one set. Maturity means at issuance, not remaining term. Preserve flags. Latest each sums 3,095.8876bn.
7. Optional European ranking/history (`html:228`, `europe.ts:541,657`): **comparison/time series**, no sum. Ranking currently numeric x labels hidden; add selected unit title/ticks and country axis identification. History name Anno / selected metric-unit. Handle chosen per-capita/% units and rank gaps.

### `/pensioni` — `pensions-model.ts`

Update, 12 December 2026: `/pensioni` is the prototype of «Il dato parla da sé». Its four questions no longer use bar rows: 1 is a dot strip, 2 the line with the peak marked, 3 a treemap (a declared exception to the total-first waterfall rule, awaiting the owner's decision), 4 unit squares. The notes below describe the page before that date; item 5 (receipts) is unchanged. Update, 13 December 2026, after seven rounds of blind readings (seven fresh readers per round, 390px screenshots only): the share of GDP is written as euros per 100 euros the country produces; the gap between the two dots carries its own figure; the treemap is introduced by «Il riquadro intero è il totale» and its tiles are named by who receives the pension; the unit squares keep the 100 hollow squares of the people in work (without them six readers of seven lost the drawing), one grid per country with its pensioners filled in on the same squares and one line above saying what hollow and filled squares are (a single hollow block on top read as an unloaded placeholder to the owner, and two strips per country were too complicated); the treemap is as wide as its card at every width; no callout sits under a drawing, the caveats are in the answer note or in the details.

1. Weight Italy/EU (`html:82`, model:46): comparison, % PIL; current only endpoint scale.
2. History (`html:105`, `pensions-page.ts:139`): annual time series, % PIL; name both axes.
3. Composition (`html:126`, model:115): **composition with necessary remainder**. Existing total + old-age/survivors/disability are NOT exhaustive: 350.367bn total; 246.052 + 51.839 + 13.503 = 311.394bn; remainder **38.973bn**. Add separately labeled “Resto rispetto al totale, calcolo del portale”; do not invent official category name. Total full span, four parts cumulative. Keep money source precision.
4. Beneficiaries per 100 employed (`html:149`, model:155): **country ratio comparison**, cannot sum; axis must say beneficiaries per 100 employed aged 15–64 (not percent of population). Numerator Dec 31 incl nonresidents vs annual-average denominator; not financing ratio.
5. Social protection receipts (`html:173`, model:204): **composition**, contributions + general government + other = 670.340bn. Total 100% + parts offsets. Broader social protection, NOT pension financing; preserve visible scope caveat. Current endpoints 0/100 only.

### `/lavoro` — `labour-model.ts`

Update, 13 December 2026: `/lavoro` follows «Il dato parla da sé», like `/pensioni` and `/debito-pubblico`, after four rounds of blind readings (seven fresh readers per round, 390px screenshots only). Its four questions are: 1 unit squares (100 squares per block, Italy and the EU, the filled ones the employment rate rounded to the unit), 2 one line from zero (Italy solid, the EU dashed; the gap history is no longer drawn, its values stay in the table), 3 two dot strips on one 0–100 scale (women and men, each against its own EU figure, the distance written in words as «su 100 in meno dell’UE»: readers did not know «punti»; the two histories by sex are no longer drawn), 4 tiles in rows (`.treemap.is-rows`: the same declared exception to the total-first waterfall rule as `/pensioni`, awaiting the owner's decision; the answer's note says the sum, that the unemployed are not the unemployment rate is in the details). The 2018-Q1 break in series is a sentence in the details, a flag in the table and a line in the tooltip, not a mark on the line. The notes below describe the page before that date.

1. Italy/EU employed rate (`html:81`): comparison, % of same-age population; missing scale entirely.
2. Total and gap histories (`html:102,106`, page:245): line series; Trimestre / occupati su 100, and Trimestre / UE−Italia (punti percentuali), not percent change.
3. Four women/men Italy/EU bars (`html:125`) and two histories (`134,138`): **comparisons**, no sums; denominators differ by sex/country. Add scale to bars, named axes to histories.
4. Employed/unemployed/inactive (`html:157`, model:104,248): **complete composition of 100 people aged 15–64**; add total row then 63.2 + 3.9 + 32.9 parts with offsets. Disoccupate=(ACT−EMP), inattive=(100−ACT), not standard unemployment-rate denominator. Missing any scale presently.

### `/crescita` — `growth-model.ts`, `growth-page.ts`

1. Opening Italy/EU growth (`html:81`): comparison of changes over same period; missing numeric axis. Use signed zero domain if future growth negative, % change.
2. GDP recovery (`html:101`, page:105): line series with base T1 2008=100; Trimestre / PIL reale (indice T1 2008=100). Baseline 100 must remain visible, not composition.
3. 8-country preview / full 27 (`html:121,136`): ranked comparisons, missing axis; full and preview domain can differ only with visible updated ticks. Negative growth cannot become positive width. EU aggregate not a constituent country.
4. 12 government periods (`html:180–311`): paired signed comparisons; endpoint/zero numbers exist, add “Variazione del PIL reale (%)” and real ticks. Rates across periods do not sum and durations differ; no causal inference.

Update, 13 December 2026: `/europa` follows «Il dato parla da sé», like the pages above, after three rounds of blind readings (seven fresh readers per round, 390px screenshots only; all three rounds 7 of 7 on the four drawings; the third round tried the rows within 0.1 of the EU written «quasi come l’UE» instead of three equal «+0,1 €»). Its four questions are: 1 a dot strip (Italy and EU, euros of public spending per 100 euros produced, the distance in words), 2 a rank strip of 27 equal squares with Italy's place (the eight bar rows and the declared selection of countries are gone; all 27 stay in the table), 3 one zero-based line chart (Italy from 2000, EU dashed from 2010; the answer is the first year of the unbroken run above the EU, not a count of years), 4 signed rows around zero for all ten COFOG functions in euros (no longer the eight largest of ten; six names carry a line of examples). The callout about the State budget moved to the line under the opening sentence and to the details; captions under the drawings moved to the details. The signed rows remain a comparison, not a breakdown.

Update, 14 December 2026: `/disuguaglianza` follows «Il dato parla da sé», like the pages above, after two rounds of blind readings (seven fresh readers per round, 390px screenshots only; both rounds 7 of 7 on the four drawings). Its four questions are: 1 countable squares (`.ratio-blocks`: one square is one euro, one to the poorest 20% and the published S80/S20 ratio to the richest 20%, Italy and EU, the last square cut at the decimal, eight squares of scale; the two bars and the rank note are gone, the rank is a sentence in the details), 2 one zero-based line chart by income year (Italy solid, EU dashed; the answer is the two ends of the Italian line; the chart of the estimated quintile means is gone, the estimates stay in a details table), 3 five stacked tiles in proportion (`.treemap.is-rows`, richest 20% on top in primary, heights are the published shares without rescaling: one more exception to «total first, components below»), 4 unit squares (`.unit-blocks`, 100 people, the filled ones at risk of poverty, rounded to the unit; the two bars are gone and the two history charts stay inside the details). Items 1 to 4 of the `/disuguaglianza` section below describe the page before this change.

Update, 14 December 2026: `/redditi` follows «Il dato parla da sé», after three rounds of blind readings (seven fresh readers per round, 390px screenshots only; the third 7 of 7). Question 1 is one box of 100 taxpayers split into five stacked bands (`.treemap.is-rows`), each as tall as its published counts over the official total: no midpoint, no assigned residual, the 957 suppressed taxpayers stay an invisible gap at the bottom and a sentence in the details; band names are shortened in the drawing and the two bands under a tenth of the box are named in the line below it. This replaces the total-plus-waterfall rows (another declared exception to «total first, components below»). Question 2 no longer draws the quantile intervals: readers got the facts but five of seven said they did not understand a range for a median. It now shows, for each age group, 100 squares with the filled ones being taxpayers who reported more than 20,000 euros (published counts over the age total, rounded to the unit, a declared portal calculation); the quantile classes and the means stay in the details table, never interpolated. Question 3 opens with the field; its result is three lines.

Update, 13 December 2026: `/crescita` follows «Il dato parla da sé», like `/pensioni`, `/debito-pubblico`, `/lavoro` and `/pressione-fiscale`, after fifteen rounds of blind readings (seven fresh readers per round, 390px screenshots only). No bar rows and no ECharts chart are left on the page. (1) Italy and the EU are each 100 countable squares plus the ones added since 2000 (`.unit-blocks`, `unitGrowthRows`). (2) The line rebased to Q1 2008 kept losing readers in four rounds (a percentage of a level, a zero line that is not zero output), so the question is drawn as two time strips on one scale of years (`.time-strips`): filled from January to March 2008 to the return quarter, the duration in years and months next to the name, the return date where the fill ends, three year ticks and the last year under them. The EU's single quarter below the 2008 level in 2020 is not drawn (seven of seven readers could not say what the sliver was, with or without its date): a sentence in the details says it, and the table and CSV keep every quarter since Q1 2008 as % against that quarter. (3) Italy's place among the 27 is a row of 27 equal squares (`.rank-strip`), as on `/pressione-fiscale`; the «Mostra tutti i 27 paesi» toggle is gone, all 27 stay in the details table. (4) The twelve paired signed rows kept losing one reader per round, and then readers failed when the big number counted the grey squares while the one highlighted square was the exception: the card is now one row of twelve equal squares (`.rank-strip.is-short`), primary where Italy grew less than the EU (the eleven the answer counts), grey for the exception named under its square; every figure per government stays in the details table. Exceptions to the axis rule: no drawing of the page encodes a value as a length except the time strips, which have their scale of years.

### `/pressione-fiscale` — `tax-burden-model.ts`

Update, 13 December 2026: `/pressione-fiscale` follows «Il dato parla da sé», like `/pensioni`, `/debito-pubblico` and `/lavoro`, after three rounds of blind readings (seven fresh readers per round, 390px screenshots only). In the cards the ratio to GDP is said as euros per 100 euros the country produces and a change as euros with its sign; «% del PIL» and «punti» stay in the detail tables. Its five questions are: 1 a dot strip (Italy and the EU on one zero-based scale, the distance written in words), 2 one line chart from zero (Italy solid, the EU dashed; the answer is the year since which Italy has stayed above the EU, with the count of years below before it), 3 27 equal squares in order of the ratio (`.rank-strip`: a rank, so no length encodes a value; Italy in primary with its name and value, the two extremes named above the ends; the eight bars and the EU reference line are gone, all 27 values stay in the table), 4 one signed row per government around zero on one scale (`.gap-rows-named`, replacing the twelve cards; dates, months and the sentences that rule out causes, annualisation and rankings are in the details), 5 a dot strip (taxes on company profits, Italy and the EU; Germany, France and Spain and the provisional flag are in the details). The notes below describe the page before that date.

1. Italy/EU (`html:81`), 8 selected countries (`123`), corporate income tax countries/EU (`273`): **comparisons**, endpoint scales exist; add measure titles/intermediate ticks. % PIL. Corporate tax ratios are not a component decomposition of GDP or overall tax burden here.
2. History (`html:102`, `tax-burden-page.ts:99`): annual comparison; Anno / Tasse e contributi (% PIL).
3. Government periods (`html:148–256`): differences in **percentage points**, not percent changes; shared signed axis. No adding periods/countries. Name and tick axis.

### `/europa` — `europe-page-model.ts`

1. 7 countries + EU (`html:83`, model:106): comparison with aggregate overlap; % PIL endpoint scale only.
2. History (`html:111`, `europe-page.ts:103`): Anno / Spesa pubblica (% PIL), preserve uneven series coverage.
3. COFOG difference (`html:133`, model:233): signed **additive-contribution candidate**, currently eight of ten functions, not complete. To show total difference with offsets include both omitted functions (individually or “Altre due funzioni”), and reconcile independently rounded %GDP data with total-series difference. Do not label current eight as total. Best signed waterfall if reconciliation documented; otherwise retain explicitly partial signed comparison. Unit punti di PIL, Italia−UE; not euro, not % change.

### `/previsto-e-speso` — `execution-model.ts`

1. Initial/definitive/paid (`html:83`, model `spendingFigures`): **overlapping stages**, cannot sum as parts. Valid sequential waterfall: initial + variations = definitive; definitive − unpaid competence balance = paid, or definitive full total followed by paid and authorization-minus-paid parts, with initial separately contextual. Do not call unpaid saving or assume unpaid liabilities; preserve pagamenti in conto competenza and exclude repayment.
2. History (`html:105`, page uses shared timeline): two overlapping annual series, Anno / Spese finali (mld €), no sum.
3. Categories paid−initial (`html:128`, model:151): **signed additive contributions** only after all 20 included, or eight + “Altre 12”; current eight-largest partial. Total gap can be negative; signed waterfall, not normal share stack. Category payment may exceed definitive; do not clamp.
4. Revenue titles collected−definitive (`html:156`, model `revenueFigures`): disjoint final-revenue titles, **complete signed difference decomposition** (exclude new borrowing). Total gap + signed title contributions; maintain accounting basis.
5. Tax types collected−definitive (`html:179`, model:269): **signed additive contributions**; 8 shown of 13 requires remaining five as residual part. Current source reconciliation 13 groups / 515 articles, 651.975240057bn definitive vs 631.498831309bn collected. No evasion claim. All three difference axes currently ±bound/zero only, title mld €, explicitly name subtraction.

### `/le-mie-tasse` — `taxes-model.ts`

1. Income and net IRPEF totals (`html:65`, model:181): **overlapping amounts, not additive**. Retain comparison; title mld € and accounting definition. Do not label income−tax as disposable income (other taxes/contributions not represented).
2. Net IRPEF per 100 income for five bands (`html:88`, model:199): **ratios on distinct band denominators**, no sum. Named axis € IRPEF / 100 € reddito fascia; endpoint scale → intermediate ticks.
3. Taxpayer shares and tax shares (`html:111`, model:67,236): **TWO compositions** with same band order; full taxpayers 100% + five parts, full net tax 100% + five parts. Never sum all ten interleaved bars. Latest taxpayer totals reconcile exactly; published class tax sum **197,394,108 thousand €**, official total **197,394,111 thousand €** (3,000 € difference). Preserve official denominator and explicit rounding discrepancy, do not silently renormalize or pretend an exact 100 closure. Paired panels on desktop can preserve comparison.
4. Class lookup: text/table, no scaled chart.

### `/redditi` — `income-model.ts`

1. Five taxpayer bands (`html:65`, model:46,385): disjoint classes, **conditional composition with uncertainty**, not an exact five-part waterfall. National total 42,837,963. Bounds currently: 20,188,865–20,189,693; 14,604,142 exact; 4,764,833 exact; 2,528,859–2,529,694; 750,429–751,264. Suppressed residual cannot be assigned independently to every band (income-counts.ts:20). Existing widths use lower bounds. Safe exact geometry: full total, known parts plus explicitly unallocated suppressed-count residual; keep possible band ranges visible. Or cumulative uncertainty intervals computed with nationalBounds over unions. Never use midpoint guesses or sum all upper bounds.
2. Age quantile intervals (`html:92`, model:84,118,385): **overlapping quantile uncertainty intervals**, cannot sum. Name age axis and annual declared income (€) with ticks. Preserve class intervals/open ends, no interpolated P10/median/P90; mean only with complete amounts. Existing interval scale at HTML:99 already labels 0/30,000/60,000 €; add physical tick marks and a visible axis title. All plotted marks share model agesLimit.
3. Lookup: text/table only.

### `/ricchezza` — `wealth-model.ts`

1. Median/mean (`html:82`, model:163): **comparison**, not two parts; euro axis title/ticks. Median-halves is a definition diagram, not observed distribution: no fake quantitative axis required.
2. Median history (`html:109`, model:42): Anno / Patrimonio netto mediano per famiglia (€ correnti); latest year may be partial quarter.
3. Bottom50/middle40/top10 (`html:129`, model:58,213): **complete composition**, total 100% + 7.3/32.3/60.4 offsets. Middle is residual calculation from two published rounded shares; keep this visible. Do not substitute another overlapping top-share series.
4. Seven thresholds (`html:156`, model:78): numeric **list**, no tracks, not a chart or composition. Keep columns, do not add pointless chart axes.

### `/disuguaglianza` — `inequality-model.ts`, `inequality-page.ts`

1. S80/S20 Italy/EU (`html:82`): ratio comparison, not additive and not percent; axis “Rapporto S80/S20 (volte)” with ticks.
2. Ratio history (`106`): Anno d’indagine / rapporto (volte).
3. Estimated poorest/richest quintile mean history (`114`): Anno del reddito / reddito equivalente medio stimato (€ correnti). Means of two groups cannot sum to aggregate income; neither minima nor maxima.
4. Five quintile shares (`136`, model `inequalityWidths`): **composition**, total 100 € equivalent income + five offset shares. Use observed published shares without rescaling; check rounding closure each snapshot (latest 7.5+13.2+17.7+22.9+38.7=100). Current 0→40 scale is largest-part comparison.
5. Poverty rate history (`161`): Anno d’indagine / popolazione sotto soglia (%); Italy/EU overlapping comparison.
6. Poverty threshold history (`169`): Anno d’indagine / soglia annua persona sola (€); not additive with rates or household thresholds. All four timelines via page:159–259.

### `/viaggio-di-un-euro`

1. Q1 (`html:83`, model:226,506): **existing correct sequential waterfall**, preserve total and offsets. Add named scale € per 100 € costo del lavoro and ticks at sensible intervals. Rounded deductions are deliberate and final residual makes closure; do not independently round every intermediate amount.
2. Salary mean case (`html:104`): narrative/table, no chart.
3. Basket comparison (`html:132`, model:261): **alternative scenarios, mutually exclusive**, not parts of a total. Keep ranked zero bars, title goods/services € per 100 labour-cost €, intermediate ticks. Same profile/year; fuel week and modeled VAT/excise limits remain.

### `/vocabolario` — dynamic examples `vocabolario.ts`

- Inflation (`:706`, helper `barsMarkup:683`): two dates' purchasing power comparison; no composition. Helper has no axis at all; add € scale and title. Year slider is a control, not a time-axis substitute.
- Median vs mean (`:828`): comparison; no axes presently. Same shared bars helper, € per household.
- IRPEF brackets (`:759`): **true disjoint decomposition of taxable income by brackets**, currently a single stacked strip with only threshold labels 28k/50k. Candidate full taxable-income total + bracket slices offset on a visibly stated domain; keep marginal rate associated with each slice, separate tax amount from taxable base. Add 0/end/intermediate tick labels and € title. Zero income valid. Do not confuse simulated gross tax with observed net tax page.
- Collection (`:886`): overlapping assessed/collected/paid stages currently zero-origin bars. **sequential waterfall candidate**: assessed total minus awaitingCollection = collected; minus awaitingTransfer = paid. Sources offer those differences. Name € per 100 € assessed; verify nonnegative differences for all slider years or support signed changes rather than clamp.
- Other vocabulary entries are definitions, examples, or tables without quantitatively scaled graphics. No axes needed for plain text.

### `/analisi` legacy (IT only, noindex but present)

- Driver changes (`html:67`, `app/home.ts:1258,1280`): **complete signed contribution decomposition**, largest four + “all others”; can be waterfall from previous total through deltas to current total, or total-change headline + signed contributions. Existing widths have forced minimum 1.5% and no axes, not metrically faithful for zero/tiny changes. Verify source components reconcile before asserting closure; absent category currently becomes zero. Unit mld €, actual selected years/value mode.
- Budget spending scene (`app/analyses.ts:163`): numerical flow cards, initial + changes = definitive; **sequential waterfall candidate**, not additive initial+definitive+paid. Keep residual-payment scope distinct.
- Revenue scene (`:241`): numerical stage cards definitive→assessed→collected→paid; **sequential waterfall candidate** with signed assessed−forecast then unpaid deductions. Do not add stage totals.
- Tax scene (`:395,426`): single stacked strip; **composition candidate** only after netting classes and reconciling displayed tax items to official taxRevenue. Add total and residual if needed; do not lose category selection interaction. Shared strip currently recomputes its own sum.
- Rigidity scene (`:459,495`): single stacked strip; **composition candidate** only if current+capital spending categories and “other” reconcile to finalSpending. `filter(value>0)` can hide negatives: check every selectable year. Portal grouping/scenario is inference, not source.
- Health (`:731,753`): single stacked strip; five cost groups, **composition candidate** after reconciliation to region.total. Existing `Math.max(0, value)` and positive-only filter may change source sum. Do not force total to sum of clipped values. Named euro axis, preserve selection.
- Households (`:800,820`): line history selected rate/index; shared timeline named Anno / selected actual unit; nonadditive.
- Territories (`:678`): percentile marker; **position, not composition**. Axis needs 0/50/100 percentile ticks and explicit comparison population. Marker clamps to 1..99; do not mistake this for exact source position at extremes.
- Governments (`:558`) and public works (`:603`): **numeric flow cards, not scaled plots**; no chart axes needed unless turned into charts. Funding/planned cost/realized/paid overlap and do not sum; governments' endpoint spending values do not sum either.
- Older Sankey/account-ledger/detail/history code in `app/home.ts` has no corresponding containers in current public home/analisi HTML; distinguish dormant helpers from active user graphs. Do not change dead renderers as a substitute for auditing actual pages.

### `/catalogo`, `/404`, retired pages

Catalog is source map, counts, tables and expandable publication browser, no current quantitative graph; 404 is navigation, no graph. `/in-un-grafico` retired and redirects, no remaining graph to redraw. No EN analisi file in tree.

## Desktop density risks (preserve readable prose measure)

- CSS:1431 makes hero/question-thread up to 1320px; :1445 makes every step-card single-column. `.playground-answer`/notes remain capped to prose measure; result is broad empty right side before full-width bar tracks. Most exposed: home Q2/Q3, debt holders, pension mix/people, labour groups, wealth concentration, inequality quintiles, IRPEF ten paired rows and journey five-basket rank. Use related chart+answer/details layout with aligned measure column, or separate two true comparison panels where useful. Do not widen prose lines to fill space.
- `.bar-row` CSS:1404 places name far left and number far right above a full-width short bar; long rows of tiny parts across 1200px look sparse. Total+offset chart can use a compact fixed label/value structure and a continuous plot column, without giving every paragraph the plot width.
- Single full-width histories (home, wealth, regions, execution, growth recovery, tax, pension, Europe) warrant sensible chart aspect ratio and named axes; adjacent concise answer/metadata can occupy desktop width. Paired timelines already use `.chart-panels` columns at 992px (CSS:1583), do not nest new narrow cards within those columns.
- Government cards already use desktop heading/plot columns (CSS:1563) and wealth threshold list already uses auto-fill columns (CSS:1554). Preserve these good uses of width; avoid broad global max-width changes that undo them.
- Legacy analysis flow cards can look sparse but are unscaled numeric stages; axis invention would imply geometry they do not currently encode.

## Verification priorities after implementation

Arithmetic tests: exact closure, residual/rounding exceptions, negative/surplus/zero/null, domain/tick alignment. Check every selectable year for legacy views and uncertainty bounds for income; modern snapshot-only happy path is insufficient. Then deploy build browser checks 390/820/1280, IT/EN, light/dark, including deep details and optional debt ranking/vocabulary sliders. Readability/categorical label preservation, 44px details/select targets and no clipped axis labels matter more than filling width. Full repo check/e2e and cache version remain parent's integration tasks.


## Final disposition after implementation

This inventory above records the initial audit, not the final UI. The approved rule now applies sitewide: main charts contain readable names and available values; technical identifiers and source flags belong in details. Missing rows never become zero and are explained in words outside the main chart.

- Converted genuine compositions: home coverage/missions/revenue; pension expenditure and funding; debt holders/instruments/maturity; labour population; wealth shares; inequality quintiles; separate taxpayer and tax compositions; income counts with the published-count residual; vocabulary tax brackets; legacy tax/rigidity/health. Journey retains its sequential deductions. Signed revenue-title differences use a total-first signed waterfall.
- Retained comparisons: country rankings, average/median, seven wealth thresholds, household baskets, government periods and partial ranked differences. These are not partitions. Time series keep their time basis and selected unit.
- Added named scales, baseline and ticks to HTML bars and legacy comparisons; enabled numeric ranking axes and named time axes. Zero and negative values retain their true position and size.
- Pension expenditure now imports all seven official categories. Six published 2024 components sum exactly to 350,367 million euros; partial pensions remain missing. Codes, provisional flags and reconciliation are available in details.
- Rounded parts remain published values: inequality can sum to 99.9/100.1%; tax classes retain the 3,000-euro discrepancy; suppressed income counts retain bounds and the 957-person residual. No invented allocation or normalization.
- Card introductions share a header above full-width charts on desktop. Wealth thresholds retain a balanced form/list pairing; the CSS specificity issue found by the layout test was corrected. Existing outer page-hero columns remain separate from this card fix.

Evidence and final verification: `2026-10-30-chart-composition-verification.md` in this directory.
