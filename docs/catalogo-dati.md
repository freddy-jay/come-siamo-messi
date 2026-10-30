# Catalogo ragionato dei dati e delle fonti

Stato documentale al 30 ottobre 2026. I conteggi qui sotto provengono da `public/data/catalog.json`, acquisito il 29 ottobre 2026 alle 21:20 UTC; descrivono quello snapshot, non un inventario immutabile del portale BDAP. L’atlante curato in `public/data/atlas.json` (traduzione `atlas.en.json`) conserva i campi osservati nel campionamento dei CSV iniziato il 3 agosto 2026. Non certifica che ogni pubblicazione abbia lo stesso schema.

La pagina `/catalogo` non è più soltanto un browser BDAP: apre con la mappa di tutte le fonti usate dalle pagine, generata da `src/site/sources-model.ts` e `scripts/build-sources.ts` nell’HTML italiano e inglese. La mappa distingue misure ufficiali, elaborazioni, perimetri, aggiornamento della fonte e acquisizione del portale. Il browser delle famiglie e l’atlante vengono caricati solo quando si apre il dettaglio; `catalog.json` viene richiesto per le pubblicazioni, mentre `catalog-families.json` contiene lo stesso indice senza le singole schede.

## Prima distinzione: pubblicazioni e prodotti

Lo snapshot del 29 ottobre registra 3.878 identificatori dell’API `package_list`, 3.687 pubblicazioni aperte catalogate e 191 identificatori esclusi, contati in `quality.unindexedIdentifiers`. `scripts/sync-catalog.ts` confronta l’indice con `package_search`, legge con `package_show` ogni identificatore assente e recupera le pubblicazioni aperte mancanti; quelle private o non attive restano fuori. Se una lettura fallisce o restituisce un identificatore diverso, lo script si ferma. Il conteggio non viene completato con supposizioni.

Le pubblicazioni non rappresentano altrettanti fenomeni distinti: molte sono copie mensili, annuali o regionali dello stesso prodotto. Normalizzando anno, mese `Mxx`, trimestre `Txx` e regione `REGxx` dei codici MEF, il portale costruisce **207 famiglie analitiche**, un raggruppamento proprio, non una classificazione ufficiale. La tabella riporta i conteggi nello snapshot del 29 ottobre.

| Tema MEF | Pubblicazioni | Famiglie | Cosa contiene davvero |
|---|---:|---:|---|
| Gestione delle spese dello Stato | 1.184 | 21 | Pagamenti mensili per missione/economia/canale e spesa regionalizzata |
| Bilancio finanziario dello Stato | 989 | 109 | DLB, legge, variazioni, assestamento, rendiconto, saldi e note integrative |
| Gestione di cassa degli enti della PA | 780 | 3 | Entrate, spese e liquidità SIOPE, replicate per anno e territorio |
| Sanità | 171 | 18 | Conto economico, stato patrimoniale, LEA, farmaceutica e indicatori finanziari |
| Bilanci degli enti della PA | 157 | 13 | Bilanci locali e di enti vigilati, ma fermi alle pubblicazioni 2013–2017 |
| Pubblico impiego | 128 | 16 | Organici, anzianità, assunzioni, cessazioni, turnover e lavoro flessibile |
| Opere pubbliche | 127 | 7 | Progetti, costi, pagamenti, gare, partecipanti, titolari e localizzazione |
| Debito degli enti della PA | 102 | 6 | Mutui, ammortamenti e obbligazioni in un’indagine regionale aggregata |
| Italia e Unione europea | 36 | 1 | Accrediti trimestrali UE per fonte e intervento |
| Anagrafe enti della PA | 13 | 13 | Enti, unità, relazioni e classificazioni necessarie per i raccordi |

## Che cosa mostrano i campi, non solo i titoli

Le descrizioni seguenti riassumono i campioni documentati nell’atlante, non funzionalità tutte pubblicate nel sito. Le coperture sono quelle osservate nei file campionati; prima di un nuovo uso vanno ricontrollati schema, classificazioni e anni disponibili.

### Conti dello Stato

Il rendiconto di spesa a livello capitolo contiene previsioni iniziali, variazioni, previsioni definitive, pagato in residui/competenza/cassa, somme rimaste da pagare, economie e residui al 31 dicembre. Le dimensioni comprendono amministrazione, missione, programma, centro di responsabilità, azione e classificazione economica. L’analogo delle entrate aggiunge versato, riscosso e rimasto da riscuotere. La serie dei saldi copre 2003–2025 e include risparmio pubblico, saldo netto, indebitamento netto, ricorso al mercato e avanzo primario.

Questo rende possibile una lettura seria del conto statale e del percorso previsione → variazione → risultato. La difficoltà principale non è la disponibilità delle misure, ma il raccordo delle classificazioni che cambiano nel tempo.

### Pagamenti e cassa

I pagamenti mensili dello Stato riportano anno/mese, amministrazione, missione, categoria, CE2, codice gestionale e gli importi distinti tra Erario, Tesoreria, esterno e totale. SIOPE scende al singolo ente e codice gestionale, con territorio, mese, popolazione e importo cumulato. Nel campione SIOPE non compare però un `Id_Ente` BDAP: il collegamento anagrafico va verificato e potrebbe richiedere denominazione più territorio.

### Opere pubbliche

MOP è il sistema più relazionale del catalogo. `Codice Locale Progetto` e `CUP` collegano la scheda progetto alle serie annuali di costo e pagamento; `CIG` collega gare e partecipanti. La tabella progetto contiene stato, soggetto titolare, classificazioni CUP, date previste/effettive, costi, finanziamenti per fonte ed economie. Può sostenere analisi di realizzazione, ritardi, ribassi e distanza fra finanziato, realizzato e pagato, dopo aver verificato completezza e chiavi. Nel campionamento iniziale la tabella nazionale superava 419 MB: è un rilievo storico, non la dimensione di uno snapshot servito dal sito.

### Sanità

Conto economico e stato patrimoniale hanno grana ente–voce–anno, con codici ente BDAP e SSN. Il modello LEA scompone l’importo in personale, consumi, prestazioni, servizi, ammortamenti e altri costi. Esistono serie regionali della farmaceutica dal 2008 al 2024. Questi dati descrivono risorse e contabilità, non esiti clinici.

### Pubblico impiego

Il file analitico per ente contiene codici ente BDAP, comparto, contratto, categoria e conteggi per sesso, tempo pieno, part-time, determinato e lavoro flessibile. La serie per contratto copre 2010–2024. Nel catalogo e negli schemi campionati non emergono campi di stipendio, retribuzione o costo: con la sola BDAP si può descrivere l’occupazione pubblica, non la distribuzione salariale dei cittadini.

### Bilanci locali e debito

I vecchi bilanci locali contengono impegni e pagamenti in competenza/residui per ente, titolo, funzione e intervento, ma il catalogo osservato si ferma al 2017. I dataset sul debito sono esplicitamente un’indagine campionaria e aggregano per regione e classe di ente: sono utili per tendenze territoriali, non per dichiarare il debito di ogni singolo comune.

### Accrediti UE e anagrafe

Gli accrediti UE hanno una struttura semplice e pulita: anno, trimestre, fonte, intervento e importo. Misurano ciò che arriva, non il successivo ciclo di spesa. L’anagrafe è invece la spina dorsale: contiene `Id_Ente`, codici fiscali, codici territoriali e identificatori SIOPE, IPA, MIUR, SSN e ISTAT S13 con date di inclusione/esclusione.

## Collegamenti individuati nel campionamento

1. **Conto dello Stato:** raccordare DLB, legge approvata, note di variazione, assestamento e rendiconto su esercizio, amministrazione, missione/programma e classificazione economica.
2. **Esecuzione mensile:** collegare stanziamenti/rendiconto ai pagamenti su anno, amministrazione, missione e codici economici, dichiarando le differenze di grana.
3. **Territori:** usare l’anagrafe come ponte verso sanità, pubblico impiego e MOP; per SIOPE costruire un crosswalk controllato quando manca la chiave BDAP.
4. **Investimenti realizzati:** unire progetto, piano costi, pagamenti e gare MOP su codice locale/CUP, aggiungendo CIG per la concorrenza di gara.
5. **Rigidità della spesa:** distinguere personale, interessi, trasferimenti, investimenti e altre categorie; mostrare scenari senza etichettare automaticamente una spesa come “tagliabile”.

## Limiti e anomalie osservate

- Nello snapshot del 29 ottobre tutte le 3.687 schede riportano frequenza `Sconosciuta`. La cadenza ricavata da titoli e codici è un’inferenza distinta.
- Le risorse per scheda sono: 3.431 schede con tre risorse, 143 con due, 111 con quattro, una con una e una con dieci. Due schede non espongono risorse classificate come dati CSV. La presenza di una risorsa non certifica che il servizio di download funzioni.
- Alcuni allegati PDF/XLS sono dichiarati con formati errati. Il normalizzatore usa estensione URL e nome per distinguere dati e metadati.
- Nel campionamento iniziale del 3 agosto 2026, la famiglia mensile `PBS_SPE_MXX_AMCE2_001` non presentava gennaio 2016 e luglio 2021; altre famiglie iniziavano a febbraio 2016. È un rilievo storico: la continuità va verificata sul prodotto e sullo snapshot che si intende usare.
- La somma dei campi `size` delle risorse collegate nello snapshot del 29 ottobre è circa 60,4 GB decimali. È la somma dei metadati delle risorse, non una misura di dati unici né il peso del sito. Il portale seleziona prodotti e colonne, senza replicare il catalogo come archivio di file.
- Le classificazioni del rendiconto cambiano nel tempo. In `state-account.json` una cella CP assente non diventa zero e non viene sostituita con CS: il gruppo incompleto di secondo livello è omesso e annotato in `deepDetailsUnavailable`. I totali ufficiali di primo livello restano; le somme per missione escludono gli anni incompleti e le imposte dei gruppi completi rimangono disponibili.

## Uso corrente e possibilità future

Il conto dello Stato e il confronto fra previsione e pagamenti sono già pubblicati nella home e in `/previsto-e-speso`. Il secondo usa `execution.json`, ritaglio di `analyses.json`, con gli stessi valori di spese e riscossioni. Le analisi su MOP, pagamenti mensili, SIOPE, sanità, pubblico impiego e accrediti UE restano nello snapshot esteso e nel materiale legacy escluso dalla navigazione: i collegamenti individuati sopra non sono una promessa di nuove pagine.

Famiglie, profili dell’atlante e possibili usi sono elaborazioni documentate del progetto; metadati e risorse sottostanti restano collegati alla fonte ufficiale.

## Confronti europei

`public/data/europe.json` usa esclusivamente Eurostat (Commissione europea): `gov_10dd_edpt1` (debito Maastricht), `gov_10a_exp` (spesa S13 per COFOG), `spr_exp_pens` (pensioni ESSPROS TOTAL/TOTAL, regimi collettivi pubblici e privati), `demo_gind` (popolazione media annua) e `demo_pjan` (popolazione al 1° gennaio). La pagina A2 `/europa` usa la spesa COFOG; il confronto del debito in `/debito-pubblico` usa `europe-debt.json`, ritaglio con debito e popolazione al 1° gennaio, mentre le pensioni restano nel file completo. Percentuali pubblicate dalla fonte; euro per abitante calcolati da MIO_EUR e popolazione dello stesso territorio. Per pensioni il valore pro capite non indica la pensione media. Fonti, date e flag sono conservati nello snapshot.

## Regioni: Conti Pubblici Territoriali e Spesa Statale Regionalizzata

`public/data/territorial-accounts.json` non viene da BDAP: è il catalogo open dei Conti Pubblici Territoriali (Presidenza del Consiglio, Dipartimento per le politiche di coesione, `politichecoesione.governo.it`, CC BY 3.0 IT). Tavole `EN_PA_TS_CETOT` (entrate), `SP_PA_TS_CETOT` (spese) e riga degli interessi di `SP_PA_CE`, universo PA consolidato, per 21 territori (Trento e Bolzano separati, codice 04 assente) e tre tipologie di amministrazione (centrali, regionali, locali), 2000–2023, milioni di euro correnti; CSV con separatore `;` e decimali con la virgola, una riga vuota nel file delle entrate. Gli indirizzi dei file cambiano quando il catalogo viene ripubblicato: sono fissati nello script, mai letti dai dati. Lo snapshot aggiunge la popolazione Eurostat al 1° gennaio (`demo_r_d2jan`, NUTS 2). La pagina calcola [entrate − (spese − interessi)] × 1.000.000 / abitanti dello stesso anno, in euro correnti e solo dove la popolazione è disponibile. Non è una misura pubblicata dai CPT né quanto pagano e ricevono i singoli residenti; la serie comune dei 21 territori parte dal 2001.

`public/data/state-spending-regions.json` viene da BDAP: la famiglia "Spesa Statale Regionalizzata", tavola "Territorio destinatario finale della spesa consolidata", un dataset per anno dal 2008 (CSV di ~100 righe: territorio, misura, importo). Conserviamo per abitante, valori assoluti in milioni e quota sul PIL regionale per 20 regioni (Trentino-Alto Adige come voce unica), cinque ripartizioni e Italia; la misura per chilometro quadrato resta fuori. È spesa del bilancio dello Stato al netto degli interessi, non spesa pubblica: perimetro diverso dai CPT. Alcune annate chiudono le righe con un `;` in più. Lo snapshot è ancora prodotto da `sync:regions`, ma la pagina A2 `/regioni` non lo carica e non lo confronta con i CPT.

## Le altre fonti e gli snapshot usati dalle pagine

| File | Fonte e misure | Uso e limiti principali |
|---|---|---|
| `inflation.json` | Indice NIC ISTAT, serie curata a mano | Rivalutazione della home e esempio del vocabolario; il risultato è un calcolo del portale |
| `pensions.json` | Eurostat ESSPROS, beneficiari e occupati | Pensioni in euro e % PIL, composizione e beneficiari per 100 occupati; entrate dell’intera protezione sociale |
| `debt.json` | Eurostat EDP, composizione e interessi PA | Lo stock EDP e il totale delle composizioni appartengono a pubblicazioni separate; il sync conserva e verifica `compositionTotals` senza correggere le componenti per uguagliare EDP |
| `come-va.json` | Eurostat `lfsi_emp_q`, `namq_10_gdp`, `gov_10a_taxag` | Tassi di occupazione/attività, PIL reale, pressione fiscale e imposte societarie; cronologia dei governi citata separatamente dalla Presidenza del Consiglio |
| `income.json` | MEF Finanze, redditi dichiarati per classe ed età | Ammontari in euro e conteggi; celle non pubblicate `null`; intervalli di classi, senza percentili interpolati |
| `irpef.json` | MEF Finanze, «Calcolo dell’IRPEF» | Ammontari in migliaia di euro; rapporti e quote sui totali ufficiali; l’IRPEF dichiarata non è quella incassata |
| `wealth.json` | Banca d’Italia, Conti distributivi | Statistiche sperimentali, patrimonio netto per famiglia, mediana/media, quote e soglie pubblicate; nessuna interpolazione fra soglie |
| `inequality.json` | Eurostat EU-SILC | S80/S20, quote dei quinti, media, rischio di povertà e soglie; redditi dell’anno precedente l’indagine, medie dei quinti stimate dal portale |
| `euro-journey.json` | Eurostat e Bollettino petrolifero DG Energia | Caso fiscale modellato, gettito/consumi e prezzi della benzina; panieri e quote sono elaborazioni, norme su IVA/accise citate separatamente |
| `households.json` | Eurostat, reddito, povertà, casa e lavoro | Rimane sincronizzato per le vecchie analisi; non è il file delle pagine A2 Lavoro, Ricchezza o Disuguaglianza |

Le fonti di dati sono sette famiglie nel modello del catalogo; Normattiva/EUR-Lex e la cronologia dei governi sono riferimenti distinti. Non tutte le serie conservate in un file compaiono oggi nella pagina: per esempio rendimenti BTP e aliquote finanziarie restano in `euro-journey.json`, ma la simulazione del risparmio è ritirata. Per sapere quali file carica ciascuna pagina all’avvio si usa `src/site/page-start.ts`; per i dataset effettivamente citati, `src/site/sources-model.ts`.
