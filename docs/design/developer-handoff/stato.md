# Stato della consegna editoriale

Ricognizione del 30 ottobre 2026 sul commit `3093f16c` della PR 70. Questo documento collega la consegna accettata del 29 ottobre all'implementazione del ramo. Non dichiara la PR unita, il deploy pubblico verificato o nuove esecuzioni dei test.

## Decisioni attuate

- Il rifacimento non riguarda più soltanto la home: `app.ts` monta i controller A2 elencati sotto; `page-start.ts` registra snapshot e moduli iniziali. Le schede originali di [pages.md](pages.md) descrivono gli ancoraggi e i file della consegna, non una lista di file ancora da creare.
- «In un grafico» è ritirata come pagina autonoma. [vercel.json](../../../vercel.json) reindirizza `/in-un-grafico` a `/catalogo` e la rotta inglese a `/en/catalogo`. Il PIL resta in Crescita. `debtEducationComparison` in [debt-model.ts](../../../src/site/debt-model.ts) confronta interessi e missioni 022/023 usando autorizzazioni dello Stato dello stesso anno; gli interessi D41PAY di tutta la PA restano una misura distinta. I vecchi HTML e il modulo `in-un-grafico.ts` non sono file correnti da ripristinare.
- Catalogo e Vocabolario sono pagine di riferimento, fuori dal registro delle domande `NAV_LINKS`. Il Catalogo è costruito da [sources-model.ts](../../../src/site/sources-model.ts) e [build-sources.ts](../../../scripts/build-sources.ts); il dettaglio BDAP mantiene il proprio caricamento su richiesta.
- La home conserva quattro domande e la sezione finale «Altre domande che puoi fare». Le continuazioni verso Previsto e speso e Debito sono rimandi, non altre domande numerate. Il titolo generale della home e le aperture delle pagine di riferimento sono eccezioni documentate al modello delle pagine di dati.

## Moduli correnti

Le rotte mantengono la versione inglese. I nomi dei controller si verificano nel montaggio lazy di [app.ts](../../../src/site/app.ts); snapshot e precarichi sono dichiarati in [page-start.ts](../../../src/site/page-start.ts).

| Pagina | Controller o generatore corrente |
| --- | --- |
| Home | `src/site/home-page.ts` |
| Debito pubblico | `src/site/debt-page.ts` |
| Crescita | `src/site/growth-page.ts` |
| Previsto e speso | `src/site/execution-page.ts` |
| Lavoro | `src/site/labour-page.ts` |
| Pressione fiscale | `src/site/tax-burden-page.ts` |
| Disuguaglianza | `src/site/inequality-page.ts` |
| Pensioni | `src/site/pensions-page.ts` |
| Ricchezza | `src/site/wealth-page.ts` |
| Redditi | `src/site/income-page.ts` |
| Europa | `src/site/europe-page.ts` |
| Le mie tasse | `src/site/taxes-page.ts` |
| Regioni | `src/site/regioni-page.ts` |
| Viaggio di un euro | `src/site/euro-journey-page.ts` |
| Vocabolario | `src/site/vocabolario.ts` |
| Catalogo | `scripts/build-sources.ts`, `src/site/app/catalog.ts` |

`come-va.json` e `come-va-model.ts` restano condivisi, ma il vecchio controller `come-va.ts` non è il punto di ingresso delle tre pagine. Non trasferire i percorsi del prototipo nel montaggio corrente.

## Estensioni dati integrate

Le attività della prima tabella di [data-plan.md](data-plan.md) erano necessarie al momento della consegna. Nel ramo sono presenti questi ingressi; i valori aggiornati vanno letti dagli snapshot e i limiti metodologici della consegna restano validi.

| Estensione | Riscontro nel codice |
| --- | --- |
| Interessi PA D41PAY | `scripts/sync-debt.ts`, serie `interestPaid` |
| Tassi di occupazione e attività, per sesso, Italia/UE | `scripts/sync-come-va.ts`, `employmentRate` e `activityRate`, `PC_POP`, 15–64 anni |
| Imposte sui redditi/profitti delle società | `scripts/sync-come-va.ts`, `corporateTaxes`, `D51B_C2` |
| S80/S20, quinti, reddito medio e soglia monetaria | `scripts/sync-inequality.ts`, `ilc_di11`, `ilc_di01`, `ilc_di03`, `ilc_li01` |
| Beneficiari e occupati dei quattro paesi | `scripts/sync-pensions.ts`, `PENSION_COUNTRIES` e anno comune |
| Ammontari MEF per età | `scripts/sync-income.ts`; `groupMean` in `src/site/income-model.ts` restituisce `null` quando conteggi o importi sono incompleti |
| IRPEF dichiarata per classe | `scripts/sync-irpef.ts`, `src/site/taxes-model.ts`; distinta dal simulatore di imposta personale |
| Riscossione per tipologia tributaria | `scripts/sync-analyses.ts`, `aggregateTaxTypes` e `reconcileTaxTypes` |
| Popolazione dei 21 territori | `scripts/sync-territorial-accounts.ts`, `demo_r_d2jan` e corrispondenza NUTS |

L'ultimo periodo comune e la completezza delle pubblicazioni sono condizioni da ricalcolare a ogni sync, non decisioni ancora in attesa né valori da congelare. I file `evidence/` dei mockup restano prove della progettazione, non ingressi della build pubblica.

## Accettazione e limiti delle prove

I criteri di [acceptance.md](acceptance.md) descrivono ciò che va preservato; le caselle non sono un registro aggiornato delle esecuzioni. Il [rapporto tecnico della PR 70](../../superpowers/reviews/2026-10-30-pr70-verifica.md) distingue la prima verifica dalle correzioni successive e riporta controlli locali, limiti della verifica online e blocco CI osservato allora. Consultare la PR per lo stato attuale di CI e merge.

La [revisione Arena](../../superpowers/reviews/2026-10-30-arena-all-pages.md) è conservata come giudizio sul campione ricevuto. Le proposte più ampie di disposizione e presentazione non diventano automaticamente lavoro approvato. Per modifiche nuove valgono le indicazioni del proprietario, le regole correnti e la procedura di preparazione della PR.
