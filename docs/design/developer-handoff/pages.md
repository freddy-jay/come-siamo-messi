# Schede delle 17 pagine

> **Consegna accettata del 29 ottobre 2026, base `30b80d54`.** Le sequenze, i vincoli e i criteri restano il riferimento progettuale; percorsi del mockup, file allora esistenti, attività «da integrare», conteggi e valori descrivono quella base. La PR 70 ne ha già integrato il seguito: leggere lo [stato di integrazione e la mappa dei moduli correnti](stato.md) prima di intervenire. Le prove qui riportate non sono nuove esecuzioni sulla versione corrente.

Il contenuto puntuale IT/EN vive nei JSON collegati. Le risposte qui non vengono ricopiate come costanti: vanno calcolate dagli snapshot di produzione. Le ancore indicate sono quelle del mockup; preservare o migrare in modo esplicito eventuali ancore pubbliche già usate.

## Home

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/home.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/home.json)

**Percorso di produzione:** `/` e versione EN. HTML: `public/index.html`, `public/en/index.html`.

**File esistenti da esaminare:** `src/site/app.ts`, `src/site/home-page.ts`, `src/site/home-model.ts`, `src/site/app/home.ts`.

**Indicazione di integrazione:** La base A2 è già nel worktree. Conservare i dettagli nativi, le larghezze scritte dai lead e i collegamenti. Le ancore della preview non sostituiscono automaticamente le ancore pubbliche storiche della home.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#gap`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/home.html#gap) | Le entrate bastano per le spese? | bars · 2 righe |
| 2. [`#missions`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/home.html#missions) | E dove vanno le spese autorizzate? | bars · 8 righe |
| 3. [`#taxes`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/home.html#taxes) | E da dove arrivano le entrate previste? | bars · 5 righe |
| 4. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/home.html#history) | È sempre stato così? | line |

**Provenienza dei passaggi:**
- `#gap` → `public/data/state-account.json#/series/22/actual`.
- `#missions` → `public/data/state-account.json#/series/22/deepDetails`.
- `#taxes` → `public/data/state-account.json#/series/22/deepDetails/taxRevenue`.
- `#history` → `public/data/state-account.json#/series`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Debito pubblico

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/debito-pubblico.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/debito-pubblico.json)

**Percorso di produzione:** `/debito-pubblico` e versione EN. HTML: `public/debito-pubblico.html`, `public/en/debito-pubblico.html`.

**File esistenti da esaminare:** `src/site/app/debt.ts`, `scripts/sync-debt.ts`.

**Indicazione di integrazione:** Nuovo D41PAY per tutta la PA. I 104,8 miliardi Stato sono autorizzazioni, non pagamenti. Due unità separate per le storie del debito, stock e detentori nello stesso anno.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#stock`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/debito-pubblico.html#stock) | Quanto debito abbiamo? | bars · 2 righe |
| 2. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/debito-pubblico.html#history) | È sempre stato così? | panels · pannelli: line, line |
| 3. [`#holders`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/debito-pubblico.html#holders) | Chi detiene il debito? | bars · 6 righe |
| 4. [`#interest`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/debito-pubblico.html#interest) | Quanto costano gli interessi? | panels · pannelli: line, line |

**Provenienza dei passaggi:**
- `#stock` → `public/data/debt.json#/stock + evidence/debito-pubblico/europe.json#/series/debt/PC_GDP`.
- `#history` → `public/data/debt.json#/stock`.
- `#holders` → `public/data/debt.json#/holders/5`.
- `#interest` → `evidence/debito-pubblico/eurostat-gov_10a_main-D41PAY-IT.csv; evidence/debito-pubblico/state-account.json#/series`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Crescita

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/crescita.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/crescita.json)

**Percorso di produzione:** `/crescita` e versione EN. HTML: `public/crescita.html`, `public/en/crescita.html`.

**File esistenti da esaminare:** `src/site/come-va.ts`, `src/site/come-va-model.ts`, `scripts/sync-come-va.ts`.

**Indicazione di integrazione:** Le barre iniziali confrontano lo stesso intervallo. Recupero rispetto al T1 2008. Classifica: otto paesi espliciti, expander di tutti i 27, tabella/CSV completi. Governi cronologici e periodi parziali, senza causalità.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#italia-ue`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/crescita.html#italia-ue) | Cresciamo quanto gli altri? | bars · 2 righe |
| 2. [`#recupero-2008`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/crescita.html#recupero-2008) | Quando siamo tornati al livello del 2008? | line |
| 3. [`#paesi`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/crescita.html#paesi) | E gli altri paesi? | dots · 8 righe · 27 in tabella · 27 espandibili |
| 4. [`#governi`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/crescita.html#governi) | Il divario cambia nei periodi dei governi? | government-changes · 12 righe · 12 in tabella |

**Provenienza dei passaggi:**
- `#italia-ue` → `public/data/come-va.json#/gdp`.
- `#recupero-2008` → `public/data/come-va.json#/gdp`.
- `#paesi` → `public/data/come-va.json#/gdp/series`.
- `#governi` → `public/data/come-va.json#/gdp + #/governments`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Previsto e speso

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/previsto-e-speso.json)

**Percorso di produzione:** `/previsto-e-speso` e versione EN. HTML: `public/previsto-e-speso.html`, `public/en/previsto-e-speso.html`.

**File esistenti da esaminare:** `src/site/app/execution.ts`, `src/site/app/analyses.ts`, `src/site/budget-totals.ts`, `scripts/sync-analyses.ts`.

**Indicazione di integrazione:** Distinguere iniziale, definitivo e pagato. Le barre degli scostamenti sono pagato meno iniziale. La riscossione per titolo conduce a 13 tipologie tributarie, con riconciliazione al Titolo I e fonte completa.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#execution`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html#execution) | Quanto è stato pagato dell’autorizzato? | bars · 3 righe |
| 2. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html#history) | E negli altri anni? | line |
| 3. [`#categories`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html#categories) | Dove i pagamenti superano o restano sotto il bilancio iniziale? | bars · 8 righe · 20 in tabella |
| 4. [`#revenue`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html#revenue) | E delle entrate previste, quanto è stato riscosso? | bars · 3 righe · 3 in tabella |
| 5. [`#tax-collection`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/previsto-e-speso.html#tax-collection) | Da quali imposte viene lo scarto rispetto alle previsioni? | bars · 8 righe · 13 in tabella |

**Provenienza dei passaggi:**
- `#execution` → `public/data/execution.json#/budgetExecution/14`.
- `#history` → `public/data/execution.json#/budgetExecution`.
- `#categories` → `public/data/execution.json#/budgetExecution/14/categories`.
- `#revenue` → `public/data/execution.json#/revenueCollection/14`.
- `#tax-collection` → `evidence/revenue-detail-2025.json#/rows`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Lavoro

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/lavoro.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/lavoro.json)

**Percorso di produzione:** `/lavoro` e versione EN. HTML: `public/lavoro.html`, `public/en/lavoro.html`.

**File esistenti da esaminare:** `src/site/come-va.ts`, `src/site/come-va-model.ts`, `scripts/sync-come-va.ts`.

**Indicazione di integrazione:** Il vecchio snapshot contiene THS_PER. Acquisire PC_POP per sesso/paese e ACT sulla stessa popolazione 15–64. Primo dato autonomo dai governi; storia con aumento in punti; distanza donne/uomini rispetto al rispettivo dato UE.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#level`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/lavoro.html#level) | Quante persone lavorano in Italia? | bars · 2 righe |
| 2. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/lavoro.html#history) | È sempre stato così? | panels · pannelli: line, line |
| 3. [`#sex`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/lavoro.html#sex) | Dove si concentra la distanza? | panels · pannelli: line, line |
| 4. [`#groups`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/lavoro.html#groups) | E chi non lavora? | stack · 3 righe |

**Provenienza dei passaggi:**
- `#level` → `evidence/lavoro-rate-total.csv`.
- `#history` → `evidence/lavoro-rate-total.csv`.
- `#sex` → `evidence/lavoro-rate-female.csv; evidence/lavoro-rate-male.csv; evidence/lavoro-rate-eu-female.json; evidence/lavoro-rate-eu-male.json`.
- `#groups` → `evidence/lavoro-rate-total.csv; evidence/lavoro-activity-rate-2026-Q2.json`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Pressione fiscale

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/pressione-fiscale.json)

**Percorso di produzione:** `/pressione-fiscale` e versione EN. HTML: `public/pressione-fiscale.html`, `public/en/pressione-fiscale.html`.

**File esistenti da esaminare:** `src/site/come-va.ts`, `src/site/come-va-model.ts`, `scripts/sync-come-va.ts`.

**Indicazione di integrazione:** Apertura e paesi sul 2024, ultimo anno comune del mockup; i periodi italiani dei governi possono arrivare al 2025, dichiarandolo. Le imposte societarie D51B_C2 sono una sola voce, non tutti i prelievi sulle imprese.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#livello`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html#livello) | Quanto pesano tasse e contributi sul PIL? | bars · 2 righe |
| 2. [`#storia`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html#storia) | È sempre stata sopra l’UE-27? | line |
| 3. [`#paesi`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html#paesi) | E negli altri paesi? | dots · 8 righe · 27 in tabella |
| 4. [`#governi`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html#governi) | Come cambia nei periodi dei governi? | government-changes · 12 righe · 12 in tabella |
| 5. [`#imprese`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pressione-fiscale.html#imprese) | Quanto pesano le imposte sui redditi delle società? | dots · 5 righe |

**Provenienza dei passaggi:**
- `#livello` → `public/data/come-va.json#/taxes`.
- `#storia` → `public/data/come-va.json#/taxes`.
- `#paesi` → `public/data/come-va.json#/taxes/series`.
- `#governi` → `public/data/come-va.json#/taxes + #/governments`.
- `#imprese` → `evidence/social/gov_10a_taxag-d51bc2-2024.csv#/na_item=D51B_C2,unit=PC_GDP,sector=S13,time=2024`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Disuguaglianza

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/disuguaglianza.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/disuguaglianza.json)

**Percorso di produzione:** `/disuguaglianza` e versione EN. HTML: `public/disuguaglianza.html`, `public/en/disuguaglianza.html`.

**File esistenti da esaminare:** `src/site/app/inequality.ts`, `scripts/sync-inequality.ts`.

**Indicazione di integrazione:** S80/S20 e reddito equivalente spiegati nel contenuto visibile. Le medie dei quinti sono stime nominali, non minimi/massimi. Distinguere anno di indagine e di reddito; soglia di povertà annuale per adulto solo.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#distanza`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/disuguaglianza.html#distanza) | Quanto distano i redditi alti da quelli bassi? | bars · 2 righe · 27 in tabella |
| 2. [`#storia`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/disuguaglianza.html#storia) | Questa distanza si sta riducendo? | panels · pannelli: line, line |
| 3. [`#quinti`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/disuguaglianza.html#quinti) | Come si dividono 100 euro di reddito? | bars · 5 righe |
| 4. [`#poverta`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/disuguaglianza.html#poverta) | Quanti sono a rischio di povertà? | panels · pannelli: line, line |

**Provenienza dei passaggi:**
- `#distanza` → `evidence/eurostat-ilc_di11-all.json#/freq=A,age=TOTAL,sex=T,unit=RAT,time=2025`.
- `#storia` → `evidence/eurostat-ilc_di11.json; evidence/social/ilc_di03-mean-income-IT-2014-2025.csv; evidence/social/ilc_di01-qu1-share-history.csv; evidence/social/ilc_di01-qu5-share-history.csv`.
- `#quinti` → `evidence/eurostat-ilc_di01.json#/time=2025,statinfo=SHARE,quant_inc=QU1..QU5`.
- `#poverta` → `evidence/eurostat-ilc_li02-it-rate-below60.json#/; evidence/eurostat-ilc_li02-eu-rate-below60.json#/; evidence/eurostat-ilc_li01-it-threshold-below60.json#/`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Pensioni

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pensioni.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/pensioni.json)

**Percorso di produzione:** `/pensioni` e versione EN. HTML: `public/pensioni.html`, `public/en/pensioni.html`.

**File esistenti da esaminare:** `src/site/app/pensions.ts`, `src/site/app/pensions-workers.ts`, `src/site/pensions-model.ts`, `scripts/sync-pensions.ts`.

**Indicazione di integrazione:** Spesa %PIL ESSPROS, storia, categorie non esaustive, poi quattro paesi con beneficiari per 100 occupati. Anno 2024, beneficiari a fine anno e occupati medi annui: non è un rapporto di finanziamento. Non usare l’aggregato UE come benchmark dei beneficiari.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#peso`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pensioni.html#peso) | Quanto pesano le pensioni? | dots · 2 righe |
| 2. [`#storia`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pensioni.html#storia) | Come è cambiato questo peso? | line |
| 3. [`#composizione`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pensioni.html#composizione) | Quali pensioni formano il totale? | bars · 3 righe |
| 4. [`#persone`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/pensioni.html#persone) | Quanti pensionati e quanti occupati? | dots · 4 righe |

**Provenienza dei passaggi:**
- `#peso` → `public/data/europe.json#/series/pensions/PC_GDP`.
- `#storia` → `public/data/europe.json#/series/pensions/PC_GDP`.
- `#composizione` → `public/data/pensions.json#/expenditure/34`.
- `#persone` → `evidence/social/spr_pns_ben-2023.csv; evidence/social/lfsi_emp_a-2023.csv`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Ricchezza

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/ricchezza.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/ricchezza.json)

**Percorso di produzione:** `/ricchezza` e versione EN. HTML: `public/ricchezza.html`, `public/en/ricchezza.html`.

**File esistenti da esaminare:** `src/site/app/wealth.ts`, `scripts/sync-wealth.ts`.

**Indicazione di integrazione:** Schema concettuale mediana/media, storia nominale seconda, concentrazione e ricerca facoltativa. Nessuna distribuzione inventata o percentile interpolato. Esplicitare DWA sperimentale e complemento del 40% centrale.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#mediana`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/ricchezza.html#mediana) | Quanto possiede una famiglia italiana? | median-mean |
| 2. [`#storia`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/ricchezza.html#storia) | È più o meno che nel 2010? | line |
| 3. [`#concentrazione`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/ricchezza.html#concentrazione) | Quanto patrimonio ha il 10% più ricco? | stack · 3 righe |
| 4. [`#soglie`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/ricchezza.html#soglie) | E la tua famiglia, dove si colloca? | placement · 7 righe |

**Provenienza dei passaggi:**
- `#mediana` → `public/data/wealth.json#/series/16/medianWealth`.
- `#storia` → `public/data/wealth.json#/series`.
- `#concentrazione` → `public/data/wealth.json#/series/16/top10Share`.
- `#soglie` → `public/data/wealth.json#/thresholds/16`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Redditi

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/redditi.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/redditi.json)

**Percorso di produzione:** `/redditi` e versione EN. HTML: `public/redditi.html`, `public/en/redditi.html`.

**File esistenti da esaminare:** `src/site/redditi.ts`, `src/site/income-model.ts`, `scripts/sync-income.ts`.

**Indicazione di integrazione:** Cinque fasce disgiunte nella prima scheda. Intervalli di classe per i quantili; medie solo per dati completi. La ricerca non disegna barre delle soglie né stima una posizione nella fascia.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#apertura`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/redditi.html#apertura) | Come si distribuiscono i redditi dichiarati? | bars · 5 righe |
| 2. [`#eta`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/redditi.html#eta) | Come cambia il reddito dichiarato con l’età? | quantile-intervals · 5 righe |
| 3. [`#posizione`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/redditi.html#posizione) | In quale classe rientra un reddito dichiarato? | placement · 4 righe |

**Provenienza dei passaggi:**
- `#apertura` → `public/data/income.json#/groups`.
- `#eta` → `public/data/income.json#/groups`.
- `#posizione` → `public/data/income.json#/bands`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Europa

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/europa.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/europa.json)

**Percorso di produzione:** `/europa` e versione EN. HTML: `public/europa.html`, `public/en/europa.html`.

**File esistenti da esaminare:** `src/site/europe.ts`, `src/site/europe-spending.ts`, `src/site/europe-wire.ts`, `scripts/sync-europe.ts`.

**Indicazione di integrazione:** Confronto fra paesi prima della storia; scostamenti COFOG Italia meno UE con zero centrale e unità punti di PIL. La spesa dello Stato non è sostituto della PA armonizzata.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#level`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/europa.html#level) | La spesa pubblica italiana è più alta che negli altri paesi UE? | dots · 8 righe · 27 in tabella |
| 2. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/europa.html#history) | È sempre stato così? | line |
| 3. [`#functions`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/europa.html#functions) | In quali voci si concentra la differenza? | bars · 8 righe · 10 in tabella |

**Provenienza dei passaggi:**
- `#level` → `public/data/europe.json#/series/TOTAL/PC_GDP/IT`.
- `#history` → `public/data/europe.json#/series/TOTAL/PC_GDP`.
- `#functions` → `public/data/europe.json#/series`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Le mie tasse

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/le-mie-tasse.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/le-mie-tasse.json)

**Percorso di produzione:** `/le-mie-tasse` e versione EN. HTML: `public/le-mie-tasse.html`, `public/en/le-mie-tasse.html`.

**File esistenti da esaminare:** `src/site/app/tax-receipt.ts`, `src/site/irpef.ts`, `scripts/sync-income.ts`.

**Indicazione di integrazione:** Nuova pagina di dati osservati: rapporto nazionale, fasce, quote, ricerca classe. Il simulatore per scaglioni non produce questi numeri; conservare irpef.ts per gli altri usi pertinenti senza confonderlo con la nuova analisi.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#classe`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/le-mie-tasse.html#classe) | Quanto pesa l’IRPEF sui redditi dichiarati? | bars · 2 righe |
| 2. [`#rapporto`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/le-mie-tasse.html#rapporto) | Quanto risulta di IRPEF ogni 100 euro di reddito? | bars · 5 righe |
| 3. [`#quote`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/le-mie-tasse.html#quote) | Quali fasce rappresentano più contribuenti e più IRPEF dichiarata? | paired · 5 righe |
| 4. [`#fascia`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/le-mie-tasse.html#fascia) | Qual è la media nella classe che comprende il tuo reddito? | placement · 32 righe · 34 in tabella |

**Provenienza dei passaggi:**
- `#classe` → `evidence/mef-irpef-classes-2025.csv#TOTALE`.
- `#rapporto` → `evidence/mef-irpef-classes-2025.csv#Classi%20di%20reddito%20complessivo`.
- `#quote` → `evidence/mef-irpef-classes-2025.csv#Classi%20di%20reddito%20complessivo`.
- `#fascia` → `evidence/mef-irpef-classes-2025.csv#Classi%20di%20reddito%20complessivo`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Regioni

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/regioni.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/regioni.json)

**Percorso di produzione:** `/regioni` e versione EN. HTML: `public/regioni.html`, `public/en/regioni.html`.

**File esistenti da esaminare:** `src/site/regioni.ts`, `src/site/regioni-model.ts`, `scripts/sync-territorial-accounts.ts`, `scripts/sync-state-spending-regions.ts`.

**Indicazione di integrazione:** Tutti i 21 territori; residuo spiegato e per abitante. Il selettore mantiene una scala componenti comune e aggiorna ogni vista/CSV, incluso lo storico. Join con popolazione ufficiale al 1° gennaio, non il denominatore del dataset di sola spesa statale.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#residual`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/regioni.html#residual) | Quali territori versano più di quanto ricevono? | bars · 21 righe · 21 in tabella |
| 2. [`#components`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/regioni.html#components) | E nel territorio scelto? | bars · 2 righe |
| 3. [`#history`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/regioni.html#history) | È sempre stato così? | line |

**Provenienza dei passaggi:**
- `#residual` → `evidence/regioni-eur-pro-capite.json#/ranking2023`.
- `#components` → `evidence/regioni-eur-pro-capite.json#/territories`.
- `#history` → `evidence/regioni-eur-pro-capite.json#/territories/*/series`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## In un grafico · da accorpare

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/in-un-grafico.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/in-un-grafico.json)

**Percorso di produzione:** `/in-un-grafico` e versione EN. HTML: `public/in-un-grafico.html`, `public/en/in-un-grafico.html`.

**File esistenti da esaminare:** `src/site/in-un-grafico.ts`.

**Indicazione di integrazione:** Pagina di proposta di accorpamento, non una nuova pagina dati da portare così com’è in produzione. Definire la migrazione del PIL e la verifica interessi/istruzione prima di eliminare la rotta o applicare un redirect.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#pil`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/in-un-grafico.html#pil) | Che fine fa «In un grafico»? | definition |
| 2. [`#interessi`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/in-un-grafico.html#interessi) | Interessi e istruzione | definition |

**Provenienza dei passaggi:**
- `#pil` → `public/data/come-va.json#/gdp`.
- `#interessi` → `docs/design/arena-2026-10-28/storylines.json#in-un-grafico`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Vocabolario

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/vocabolario.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/vocabolario.json)

**Percorso di produzione:** `/vocabolario` e versione EN. HTML: `public/vocabolario.html`, `public/en/vocabolario.html`.

**File esistenti da esaminare:** `src/site/vocabolario.ts`, `src/site/glossary.ts`.

**Indicazione di integrazione:** Conservare le 23 voci e gli accessi diretti; definizione prima, esempio e fonti. Non obbligare il lettore a un percorso di quattro grafici o a un gioco.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#meaning`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/vocabolario.html#meaning) | Che cosa significa questa parola? | definition |
| 2. [`#steps`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/vocabolario.html#steps) | Un esempio concreto | definition |
| 3. [`#spending`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/vocabolario.html#spending) | Dove lo incontro e qual è la fonte? | table · 2 righe |

**Provenienza dei passaggi:**
- `#meaning` → `src/site/vocabolario.ts#accertato`.
- `#steps` → `src/site/vocabolario.ts#riscosso`.
- `#spending` → `src/site/vocabolario.ts#impegno`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Da dove vengono i numeri?

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/catalogo.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/catalogo.json)

**Percorso di produzione:** `/catalogo` e versione EN. HTML: `public/catalogo.html`, `public/en/catalogo.html`.

**File esistenti da esaminare:** `src/site/app/catalog.ts`, `src/site/app/nav.ts`.

**Indicazione di integrazione:** Mappa completa fonte→pagina, perimetri e file verificabili. Distinguere Eurostat per il debito da Banca d’Italia per la ricchezza; link di ogni fonte/dataset coerenti con la misura mostrata.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#sources`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/catalogo.html#sources) | Da dove vengono i numeri del sito? | table · 6 righe |
| 2. [`#scope`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/catalogo.html#scope) | Che cosa misurano, e che cosa resta fuori? | table · 6 righe |
| 3. [`#download`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/catalogo.html#download) | Come posso controllarli? | table · 6 righe |

**Provenienza dei passaggi:**
- `#sources` → `public/data/*#/source`.
- `#scope` → `public/data/*#/source`.
- `#download` → `public/data/*#/source`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

## Il viaggio di un euro

[Mockup completo](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/viaggio-di-un-euro.html) · [Contenuto IT/EN](../../../mockups/arena-a2/content/viaggio-di-un-euro.json)

**Percorso di produzione:** `/viaggio-di-un-euro` e versione EN. HTML: `public/viaggio-di-un-euro.html`, `public/en/viaggio-di-un-euro.html`.

**File esistenti da esaminare:** `src/site/euro-journey.ts`, `src/site/euro-journey-model.ts`, `scripts/sync-euro-journey.ts`.

**Indicazione di integrazione:** Caso Eurostat single senza figli, salario medio e costo annuo dichiarati. Waterfall con restante a ogni passaggio; valore dei beni ordinato per paniere. Rounding e residuo espliciti, non busta paga osservata.

| Passaggio / ancora del mockup | Domanda | Rappresentazione |
| --- | --- | --- |
| 1. [`#journey`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/viaggio-di-un-euro.html#journey) | Quanto resta nel carrello da 100 euro di costo del lavoro? | waterfall · 6 righe |
| 2. [`#assumptions`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/viaggio-di-un-euro.html#assumptions) | Che cosa significa «stipendio medio»? | table · 4 righe |
| 3. [`#baskets`](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/viaggio-di-un-euro.html#baskets) | Quanto resta in carrelli diversi? | dots · 5 righe |

**Provenienza dei passaggi:**
- `#journey` → `public/data/euro-journey.json#/cases/1/years/23`.
- `#assumptions` → `public/data/euro-journey.json#/cases/1/years/23`.
- `#baskets` → `public/data/euro-journey.json`.

**Collaudo specifico:** applicare i casi di questa pagina in [acceptance.md](acceptance.md), oltre ai controlli comuni e alla parità IT/EN.

