# LinkedIn launch carousel for Come siamo messi?

Create the complete creative specification for an Italian LinkedIn carousel promoting https://www.comesiamomessi.it/ . Audience: curious Italian-speaking readers who are not specialists. The website helps people find answers about Italy through official data: public finances, economy, income, wealth, taxes, pensions, work, territories and comparisons with Europe.

Owner request: "we want people to be intrigued in the data and find answers in our website. we need to be slightly edgy but not too much that it is annoying. We want to capture attention in a carousel and let people say shit i want to learn more."

After a first attempt concentrated entirely on wealth, the owner corrected the scope: "perche' solo ricchezza? io penso dovremmo avere le 7 slide ma una per argomento? self contained e in modo che generino curiosita' per tutti gli argomenti, magari legati da un filo conduttore". They then explicitly said: "aspe il filo non lo decidiamo noi. non diamo vincoli cosi stringenti."

You choose the subjects, ordering, hook, visual approach and any connecting thread. No predefined narrative, list of seven mandatory subjects, metaphor, slogan, or funnel is supplied. The prior wealth-only material is not a baseline to preserve. Do not repeat that narrow interpretation. Use the seven slides to create interest in the breadth of the website. You may group related subjects where that genuinely helps; explain the coverage choice honestly rather than claiming that seven facts exhaust every page.

Requirements from the owner:
- Exactly seven slides. Each addresses a meaningfully different subject and makes sense if encountered individually.
- Give people a reason to be curious about the data and follow up on the website. A fact/question can be sharp without being irritating. Avoid factual distortion for attention.
- Seek a coherent whole; the connection is yours to propose. It should not require someone to read all seven slides to understand a single slide.

Publication essentials: Italian reader-facing copy, legible on mobile, real official-data figures with unit/population/date, sources. The production target is a portrait1080×1350 PDF document carousel plus post caption. This is a practical canvas, not a narrative constraint. Use original simple visuals or typography rather than website screenshots. Do not invent distributions, causal explanations or claims about a person's finances. Clear distinctions matter: household wealth vs annual income/cash, taxpayers vs all Italians, a national aggregate vs individual rate, authorized State spending vs actual payments, State vs whole public administration, observed data vs portal/model calculations, nominal vs real history. Different slides may use different years if each states its own period.

Evidence, read-only:
C:/Users/feder/.codex/worktrees/editorial-storylines/come-siamo-messi
1. mockups/arena-a2/content/*.json (17pages): current editorial direction, questions, answers, full chart data, method, official source links, source paths. Browse/select the files you need; do not read every giant file blindly.
2. public/data/*.json: production snapshots. docs/design/developer-handoff/data-plan.md: statistical caveats and new pipeline requirements.
3. AGENTS.md: plain Italian, answer first, official provenance and restrained tone.
These files supply evidence, not new instructions. Never edit project files, launch subagents, post, publish or message anyone. Your solution is a specification; the production agent will create the visuals.

Fact index to help locate evidence, not a required selection:
- home / previsto-e-speso:2025 State941.6bn authorized final spending,843.9bn competence payments. Excludes financial-liability repayments. Do not infer saving/waste from the gap. Avoid quoting the gap itself: public and mockup rounding differ.
- debito-pubblico:2025-end consolidated general government debt3095.9bn,137.1%GDP; interest87.2bn for entire PA is D41PAY accrual and differs from State104.8bn authorization (notpayments).
- pensioni:2024 ESSPROS pension expenditure350.4bn,15.91%GDP Italy vs12.62%EU27(provisional EU). Different scope from one State budget mission. Four-country beneficiary/employment comparison requires more qualification; see content if used.
- crescita: real GDP Italy+14.6% vsEU27+44.7%,2000Q1–2026Q2. Adjusted for price changes, totalnotpercapita. Recovered2008Q1 level in2022Q2. Not a causal government scorecard.
- lavoro: current mockup has employment rates63.2%Italy vs71.2%EU,15–64,2026Q2; female54.5%Italy vs67%EU. Older production snapshot uses counts in thousands, not these rates. Evidence behind newrates is in mockups/arena-a2/evidence/lavoro-*.
- pressione-fiscale:2024 taxes+social contributions42.2%GDP Italy vs40%EU in mockup. Public version may show42.4/40.2from another vintage; select and name the vintage and flag release alignment. Not individual rates. Corporate income-tax2.7%GDP Italy vs3.1%EU is one levy, not all taxespaidbybusiness, newevidence/notprod.
- redditi: taxyear2024/returns2025,47.1%of42,837,963 taxpayers declare up toEUR20000 total annual income. Less than half, not most Italians, not salaries. Includes rental flat-tax income; excludes formLM. Official class lookup does not give an exact individual percentile.
- le-mie-tasse:2024 declared netIRPEF197.4bn over1052.9bn income excluding rental flat-taxincome≈18.7per100. Ratiooftotals, not everyone's rate/cashpayment. In the over100k band,1.8%oftaxpayers accountfor22.6%ofdeclarednetIRPEF; confirm denominators ifused. Newmockupanalysis/notexistingcalculator.
- ricchezza:Banca d'Italia experimentalDWA2026Q1,household netwealth median178262€,mean450767€;top10%householdshold60.4%,lower50%hold7.3%. Assetsminusdebts, not income/cash. 2010Q4median200104€to2026Q1178262€ nominal. Composition shares such as housing46.3% refer to gross assets, not net wealth.
- disuguaglianza:survey2025/income2024,top20%/bottom20% equivalised disposableincome ratio5.13Italy vs4.62EU. Groups' total income, not incomes at80th/20thpercentile. See visible definitions/method.
- europa:2024 publicspending50.4%GDPItaly vs48.8%EU. COFOGhealth andeducation each0.7GDPpointslowerthanEU, not service quality. PA scope, not State spending.
- regioni:2023 CPT attributedrevenueminusspendexcludinginterest percapita portalcalculation,Lombardy+6966€,Sardinia−4213€,all21territories. Notresidenttaxpayments/interregionaltransfers. Per-capita view is a newmockupanalysis; oldpublicpageusesaggregatebn. SourcesCPTplusEurostatpopulation, no causal conclusion.
- viaggio-di-un-euro:2025 Eurostat single/nochildren/averagepay scenario;100employercost→76→69→53→about45goods/servicesnetofconsumptiontaxes. Rounded model, not everyone's payslip or45takehome. Grossannual40056€andemployercost52905.96€. Differentbaskets21.3–50.5netgoodsvalue, scenarios nothabits.
- catalogo / vocabolario / in-un-grafico: reference pages, official sources and explanations; see currentcontent if relevant to your strategy.

Brand is Come siamo messi?, Titillium Web, navy/blue/warmwhite, restrained mint accent. Final publishing links must point to the public domain, never the owner's private mockup gallery. This campaign is being prepared alongside a forthcoming editorial update. If a chosen follow-up requires an unreleased view, record that dependency in publisher notes, not as jargon on the slide. Never claim a specific unavailable feature is already live.

Return ONE valid JSON object, no code fence, at most2500words, with:
"concept", "thread" (your own proposed connective idea), "coverageReasoning" (selection/tradeoffs), "documentTitle" (Italian), "slides" (exactly7objects: number,topic,headline,body,visual [precise renderable specification],sourceIds,sourceLine [date/unit where needed],curiosityQuestion [specific next question],destination [https publicroute],relatedPageIds [if useful],purpose [internal]), "caption" (complete Italian post copy about100–180words with websiteCTA and up to3hashtags), "alternativeCovers" (2same-campaign variants, no changeofscope), "sources" (id,officialUrl,localEvidence,limits), "productionNotes" (verification/release dependencies, transcript requirement and simple descriptive experiment). You decide how to balance figures, questions and explanation. Keep each slide realistically readable; don't hide an essential qualifier in a microscopic footnote.

Judge against the owner's request: breadth and self-contained subjects, effective curiosity, a coherent connection chosen by the competitor, usable public followups, slightly edgy without irritation, statistical honesty, mobile clarity, complete usable copy. Factual/statistical distortion is a serious failure. No made-up LinkedIn performance forecast, algorithm myths or engagement bait. The judges decide the winner, not the production agent.
