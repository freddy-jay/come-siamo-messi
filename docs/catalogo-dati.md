# Catalogo ragionato dei dati BDAP

Analisi dello snapshot delle API ufficiali BDAP acquisito il 3 agosto 2026. Il file macchina completo è in `public/data/catalog.json`; l’atlante degli schemi verificati è in `public/data/atlas.json`.

## Prima distinzione: pubblicazioni e prodotti

Il 3 agosto `package_list` restituiva 3.849 identificatori, mentre `package_search` e il catalogo pubblico restituivano 3.659 dataset. Lo scarto di 190 identificatori sono dataset **privati**: `package_show` li restituisce a chiunque con `private: true` e senza tema, `package_search` anonimo no. Lo si è visto il 30 settembre 2026, quando BDAP ne ha resi privati altri 15 che prima erano pubblici (le Note integrative alla legge di bilancio 2019 e 2022, modificate il 25 settembre): lo scarto è quindi un fatto dichiarato dalla fonte, non una lacuna della ricerca. Da allora `scripts/sync-catalog.ts` legge con `package_show` ogni identificatore che la ricerca non restituisce: se è pubblico entra nel catalogo, se è privato resta fuori, e se non si riesce a leggere lo script si ferma. Il campo `quality` conta i privati lasciati fuori (`unindexedIdentifiers`) e non riempie niente con supposizioni.

Le 3.659 schede non rappresentano altrettanti fenomeni distinti. Molte sono copie mensili, annuali o regionali dello stesso prodotto. Normalizzando i codici prodotto MEF (anno iniziale, mese `Mxx`, trimestre `Txx` e regione `REGxx`) emergono **207 famiglie analitiche**.

| Tema MEF | Pubblicazioni | Famiglie | Cosa contiene davvero |
|---|---:|---:|---|
| Gestione delle spese dello Stato | 1.160 | 21 | Pagamenti mensili per missione/economia/canale e spesa regionalizzata |
| Bilancio finanziario dello Stato | 985 | 109 | DLB, legge, variazioni, assestamento, rendiconto, saldi e note integrative |
| Gestione di cassa degli enti PA | 780 | 3 | Entrate, spese e liquidità SIOPE, replicate per anno e territorio |
| Sanità | 171 | 18 | Conto economico, stato patrimoniale, LEA, farmaceutica e indicatori finanziari |
| Bilanci degli enti PA | 157 | 13 | Bilanci locali e di enti vigilati, ma fermi alle pubblicazioni 2013–2017 |
| Pubblico impiego | 128 | 16 | Organici, anzianità, assunzioni, cessazioni, turnover e lavoro flessibile |
| Opere pubbliche | 127 | 7 | Progetti, costi, pagamenti, gare, partecipanti, titolari e localizzazione |
| Debito degli enti PA | 102 | 6 | Mutui, ammortamenti e obbligazioni in un’indagine regionale aggregata |
| Italia e Unione europea | 36 | 1 | Accrediti trimestrali UE per fonte e intervento |
| Anagrafe enti PA | 13 | 13 | Enti, unità, relazioni e classificazioni necessarie per i raccordi |

## Che cosa mostrano i campi, non solo i titoli

Sono state lette le intestazioni CSV di prodotti rappresentativi di tutti i temi.

### Conti dello Stato

Il rendiconto di spesa a livello capitolo contiene previsioni iniziali, variazioni, previsioni definitive, pagato in residui/competenza/cassa, somme rimaste da pagare, economie e residui al 31 dicembre. Le dimensioni comprendono amministrazione, missione, programma, centro di responsabilità, azione e classificazione economica. L’analogo delle entrate aggiunge versato, riscosso e rimasto da riscuotere. La serie dei saldi copre 2003–2025 e include risparmio pubblico, saldo netto, indebitamento netto, ricorso al mercato e avanzo primario.

Questo rende possibile una lettura seria del conto statale e del percorso previsione → variazione → risultato. La difficoltà principale non è la disponibilità delle misure, ma il raccordo delle classificazioni che cambiano nel tempo.

### Pagamenti e cassa

I pagamenti mensili dello Stato riportano anno/mese, amministrazione, missione, categoria, CE2, codice gestionale e gli importi distinti tra Erario, Tesoreria, esterno e totale. SIOPE scende al singolo ente e codice gestionale, con territorio, mese, popolazione e importo cumulato. Nel campione SIOPE non compare però un `Id_Ente` BDAP: il collegamento anagrafico va verificato e potrebbe richiedere denominazione più territorio.

### Opere pubbliche

MOP è il sistema più relazionale del catalogo. `Codice Locale Progetto` e `CUP` collegano la scheda progetto alle serie annuali di costo e pagamento; `CIG` collega gare e partecipanti. La tabella progetto contiene stato, soggetto titolare, classificazioni CUP, date previste/effettive, costi, finanziamenti per fonte ed economie. È quindi adatta a misurare realizzazione, ritardi, ribassi e distanza tra finanziato, realizzato e pagato. La tabella nazionale supera 419 MB: il prodotto richiede una vera pipeline, non una chiamata dal browser.

### Sanità

Conto economico e stato patrimoniale hanno grana ente–voce–anno, con codici ente BDAP e SSN. Il modello LEA scompone l’importo in personale, consumi, prestazioni, servizi, ammortamenti e altri costi. Esistono serie regionali della farmaceutica dal 2008 al 2024. Questi dati descrivono risorse e contabilità, non esiti clinici.

### Pubblico impiego

Il file analitico per ente contiene codici ente BDAP, comparto, contratto, categoria e conteggi per sesso, tempo pieno, part-time, determinato e lavoro flessibile. La serie per contratto copre 2010–2024. Nel catalogo e negli schemi campionati non emergono campi di stipendio, retribuzione o costo: con la sola BDAP si può descrivere l’occupazione pubblica, non la distribuzione salariale dei cittadini.

### Bilanci locali e debito

I vecchi bilanci locali contengono impegni e pagamenti in competenza/residui per ente, titolo, funzione e intervento, ma il catalogo osservato si ferma al 2017. I dataset sul debito sono esplicitamente un’indagine campionaria e aggregano per regione e classe di ente: sono utili per tendenze territoriali, non per dichiarare il debito di ogni singolo comune.

### Accrediti UE e anagrafe

Gli accrediti UE hanno una struttura semplice e pulita: anno, trimestre, fonte, intervento e importo. Misurano ciò che arriva, non il successivo ciclo di spesa. L’anagrafe è invece la spina dorsale: contiene `Id_Ente`, codici fiscali, codici territoriali e identificatori SIOPE, IPA, MIUR, SSN e ISTAT S13 con date di inclusione/esclusione.

## Collegamenti prioritari

1. **Conto dello Stato:** raccordare DLB, legge approvata, note di variazione, assestamento e rendiconto su esercizio, amministrazione, missione/programma e classificazione economica.
2. **Esecuzione mensile:** collegare stanziamenti/rendiconto ai pagamenti su anno, amministrazione, missione e codici economici, dichiarando le differenze di grana.
3. **Territori:** usare l’anagrafe come ponte verso sanità, pubblico impiego e MOP; per SIOPE costruire un crosswalk controllato quando manca la chiave BDAP.
4. **Investimenti realizzati:** unire progetto, piano costi, pagamenti e gare MOP su codice locale/CUP, aggiungendo CIG per la concorrenza di gara.
5. **Rigidità della spesa:** distinguere personale, interessi, trasferimenti, investimenti e altre categorie; mostrare scenari senza etichettare automaticamente una spesa come “tagliabile”.

## Limiti e anomalie osservate

- Tutti i 3.659 record dichiarano frequenza `Sconosciuta`, nonostante titoli e prodotti rendano spesso evidente una periodicità.
- 3.403 dataset hanno tre risorse, 143 ne hanno due, 111 ne hanno quattro; due schede non espongono una vera risorsa CSV.
- Alcuni allegati PDF/XLS sono dichiarati con formati errati. Il normalizzatore usa estensione URL e nome per distinguere dati e metadati.
- La famiglia mensile `PBS_SPE_MXX_AMCE2_001` non presenta gennaio 2016 e luglio 2021; altre famiglie mensili iniziano a febbraio 2016. La continuità va verificata per famiglia prima di calcolare trend.
- La dimensione nota delle risorse collegate supera 53 GB. Il portale deve selezionare prodotti e colonne, non replicare indiscriminatamente l’intero data lake.
- Le serie storiche aggregate sono molto più pratiche dei file periodici quando esistono; vanno preferite per il primo cruscotto.

## Conseguenza per il prodotto

La prima analisi da implementare dovrebbe essere il **conto dello Stato** basato sulle serie storiche ufficiali di saldi, entrate e spese, con un drill-down controllato verso missioni e classificazione economica. È la domanda meglio coperta, usa file relativamente piccoli e permette di stabilire il modello di raccordo temporale. In parallelo può partire il monitoraggio MOP, che è la connessione nuova più ricca ma richiede una pipeline più pesante.

Famiglie, schemi e limiti sono inferenze documentate del progetto; i metadati e le risorse sottostanti restano sempre raggiungibili tramite l’API BDAP ufficiale.

## Confronti europei

`public/data/europe.json` usa esclusivamente Eurostat (Commissione europea): `gov_10dd_edpt1` (debito Maastricht), `gov_10a_exp` (spesa S13 per COFOG), `spr_exp_pens` (pensioni ESSPROS TOTAL/TOTAL, regimi collettivi pubblici e privati), `demo_gind` (popolazione media annua) e `demo_pjan` (popolazione al 1° gennaio). Percentuali pubblicate dalla fonte; euro per abitante calcolati da MIO_EUR e popolazione dello stesso territorio. Per pensioni il valore pro capite non indica la pensione media. Fonti, date e flag sono conservati nello snapshot.

## Regioni: Conti Pubblici Territoriali e Spesa Statale Regionalizzata

`public/data/territorial-accounts.json` non viene da BDAP: è il catalogo open dei Conti Pubblici Territoriali (Presidenza del Consiglio, Dipartimento per le politiche di coesione, `politichecoesione.governo.it`, CC BY 3.0 IT). Tavole `EN_PA_TS_CETOT` (entrate) e `SP_PA_TS_CETOT` (spese), universo PA consolidato, per 21 territori (Trento e Bolzano separati, codice 04 assente) e tre tipologie di amministrazione (centrali, regionali, locali), 2000–2023, milioni di euro correnti; CSV con separatore `;` e decimali con la virgola, una riga vuota nel file delle entrate. Gli indirizzi dei file cambiano quando il catalogo viene ripubblicato: sono fissati nello script, mai letti dai dati. Il residuo fiscale non è nel file: lo calcola la pagina.

`public/data/state-spending-regions.json` viene da BDAP: la famiglia "Spesa Statale Regionalizzata", tavola "Territorio destinatario finale della spesa consolidata", un dataset per anno dal 2008 (CSV di ~100 righe: territorio, misura, importo). Conserviamo per abitante, valori assoluti in milioni e quota sul PIL regionale per 20 regioni (Trentino-Alto Adige come voce unica), cinque ripartizioni e Italia; la misura per chilometro quadrato resta fuori. È spesa del bilancio dello Stato al netto degli interessi, non spesa pubblica: perimetro diverso dai CPT. Alcune annate chiudono le righe con un `;` in più.
