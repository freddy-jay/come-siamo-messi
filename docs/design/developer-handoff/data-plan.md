# Dati, formule e integrazione delle fonti

> **Consegna accettata del 29 ottobre 2026, base `30b80d54`.** Le sequenze, i vincoli e i criteri restano il riferimento progettuale; percorsi del mockup, file allora esistenti, attività «da integrare», conteggi e valori descrivono quella base. La PR 70 ne ha già integrato il seguito: leggere lo [stato di integrazione e la mappa dei moduli correnti](stato.md) prima di intervenire. Le prove qui riportate non sono nuove esecuzioni sulla versione corrente.

Riferimento: i valori del mockup e le evidenze in `mockups/arena-a2/`, al commit `30b80d54`. Le evidenze servono per riprodurre e collaudare l’analisi; la produzione deve usare snapshot tipizzati generati dai sync ufficiali. Unità, popolazioni e periodo di ogni nuova colonna sono parte del contratto.

## Estensioni necessarie

| Pagina/analisi | Già presente nella produzione del worktree | Da portare o estendere | Fonte/evidenza di riferimento |
| --- | --- | --- | --- |
| Home | `state-account.json`, `home-model.ts`, `home-page.ts`, lead statici A2 | Allineare il confronto e le domande al contenuto corrente, senza rifare la base A2 | `content/home.json` |
| Interessi PA | Stock, detentori e quote in `debt.json`; autorizzazioni Stato in `state-account.json` | Serie annuale `gov_10a_main`, voce `D41PAY`, settore `S13`, unità `MIO_EUR`; estendere il sync debito e il tipo o uno snapshot collegato con dipendenza esplicita | `evidence/debito-pubblico/eurostat-gov_10a_main-D41PAY-IT.csv` |
| Crescita | `come-va.json`, serie PIL reale e periodi dei governi | Modello per recupero T1 2008, classifica completa e schede di variazione; nessuna fonte nuova | `content/crescita.json`, `come-va-model.ts` |
| Lavoro | `sync-come-va.ts` scarica `lfsi_emp_q` **THS_PER** solo Italia; altre due serie sono conteggi | Aggiungere `PC_POP`, stessa età `Y15-64`, `SA`, Italia/UE e sesso T/F/M; aggiungere attività `ACT` per la composizione, non ricavare tassi dai vecchi conteggi | `evidence/lavoro-rate-*.csv`, `lavoro-rate-eu-*.json`, `lavoro-activity-rate-2026-Q2.json` |
| Imprese | Pressione fiscale totale in `come-va.json` | `gov_10a_taxag`, `D51B_C2`, `S13`, `PC_GDP`, anno comune; aggancio a `sync-come-va.ts` o snapshot dedicato tipizzato | `evidence/social/gov_10a_taxag-d51bc2-2024.csv` |
| Disuguaglianza | `inequality.json` contiene Gini e rischio di povertà | Estendere `sync-inequality.ts` con S80/S20 `ilc_di11`, quote `ilc_di01`, reddito medio `ilc_di03`, soglia monetaria `ilc_li01`; conservare rischio `ilc_li02` e flags | `evidence/eurostat-*`, `evidence/social/ilc_di*` |
| Pensioni UE | `sync-pensions.ts` scarica beneficiari e occupati annui per Italia; spesa %PIL anche in `europe.json` | Estendere beneficiari `spr_pns_ben` e occupati `lfsi_emp_a` a FR/DE/ES; selezionare anno comune, metadati e contrassegni | `evidence/social/spr_pns_ben-2023.csv`, `lfsi_emp_a-2023.csv`, `pension-comparison-2024.json` |
| Redditi per età | `income.json` ha classi e conteggi per età; `income-model.ts` gestisce celle soppresse | Conservare anche gli ammontari ufficiali e la completezza; derivare intervalli P10/Q1/Q2/Q3/P90 e media soltanto con dati completi | `evidence/income/mef-income-classes-2025.csv`, `age-income-mean-audit.json` |
| IRPEF osservata | `/le-mie-tasse` usa il calcolo per scaglioni in `irpef.ts` e la vista `app/tax-receipt.ts` | Ingestione MEF delle classi con numero contribuenti, redditi, imposta netta, totale ufficiale; modelli di aggregazione e ricerca classe separati dal simulatore | `evidence/mef-irpef-classes-2025.csv`, 34 classi in `content/le-mie-tasse.json` |
| Riscossione per imposta | `execution.json` ha categorie di spesa e titoli d’entrata | Estendere la derivazione in `sync-analyses.ts` mantenendo tipologia e codice degli articoli tributari; aggiungere il dettaglio di 13 gruppi allo snapshot usato dalla pagina | `evidence/revenue-2025-source.csv`, `revenue-detail-2025.json` |
| Regioni pro capite | CPT in `territorial-accounts.json`; `regioni-model.ts` lavora sugli importi totali | Join annuale con popolazione Eurostat `demo_r_d2jan`, 21 territori/NUTS2, al 1° gennaio; la popolazione del dataset BDAP di spesa statale non va sostituita a questa | `evidence/regioni-eur-pro-capite.json` |
| Viaggio, Ricchezza, Europa | Snapshot e modelli già presenti | Nuova composizione visiva, ordinamento e note, senza una seconda fonte per i numeri già disponibili | `euro-journey-model.ts`, `wealth.json`, `europe-wire.ts` e contenuti delle tre pagine |

I nomi dei CSV delle pensioni contengono «2023», ma includono anche osservazioni 2024: il mockup corrente usa **2024**. Non dedurre il periodo dal nome del file. La nuova sezione del lavoro richiede tassi: il valore in migliaia `employed` del vecchio snapshot non può essere rinominato percentuale.

## Formule e vincoli numerici

### Stato, PA e interessi

- `87,2 mld €` nel 2025: interessi PA Eurostat `D41PAY`, competenza economica e perimetro consolidato `S13`.
- `104,8 mld €`: autorizzazioni definitive Stato per interessi e altri oneri finanziari. Il campo `state-account.actual.interestSpending` non indica pagamenti perché si chiama `actual`.
- `95,2 mld €`: pagamenti in conto competenza della categoria 9 nel 2025.
- Il primo numero non è la somma del secondo più interessi di regioni/enti locali. Non riconciliarli per sottrazione: differiscono per perimetro, registrazione e contenuto della voce.
- Debito in euro e debito/PIL hanno due grafici e due unità. Per detentori, importi e quote devono riferirsi allo stesso stock e anno; mantenere i contrassegni di provvisorietà.

### Esecuzione e riscossione

Spesa finale: escludere il rimborso di passività finanziarie, codice 61. Le tre grandezze 2025 sono iniziale `915,769 mld`, definitivo `941,566 mld`, pagato in conto competenza `843,926 mld`. Il grafico degli scostamenti mostra `pagato − iniziale`; il confronto di esecuzione mostra `pagato / definitivo`. Superare l’iniziale non significa superare il tetto definitivo, modificato durante l’anno. Una differenza non basta a dichiarare risparmio o spreco.

Riscossione per articolo:

```text
riscosso CP = Versato CP + Rimasto da Versare CP
scostamento = riscosso CP − Previsioni Definitive CP
```

Aggregare per `Codice Tipologia` e `Tipologia`, senza confondere omonimi o livelli della classificazione. Le 13 tipologie del Titolo I sommano 515 articoli e devono tornare ai totali: `651.975.240.057 €` previsti e `631.498.831.309,37 €` riscossi. La differenza è negativa per il minor riscosso; il file di evidenza usa anche `gap = previsto − riscosso`, segno opposto: convertirlo esplicitamente nel modello.

Il grafico mette in evidenza gli otto scarti assoluti maggiori; tabella e CSV comprendono tutti i 13. IVA e IRPEF sono sotto la previsione definitiva; altre voci sono sopra. Non usare l’accertato come sinonimo di previsto o riscosso e non chiamare automaticamente evasione il divario. Il Titolo IV (prestiti) è escluso dalle entrate finali.

### Lavoro

Confronti trimestrali: stesso trimestre comune, popolazione 15–64 anni, definizione e destagionalizzazione. Italia/UE e donne/uomini condividono unità e denominatore. Il tasso 63,2% del mockup viene da `PC_POP`, non da una divisione arbitraria dei conteggi esistenti.

```text
occupati su 100 persone = EMP_LFS, PC_POP
in cerca di lavoro su 100 persone = ACT, PC_POP − EMP_LFS, PC_POP
inattivi su 100 persone = 100 − ACT, PC_POP
```

Non usare il tasso di disoccupazione, che ha come base la popolazione attiva, nella somma su tutta la popolazione. Non sommare conteggi di disoccupati 15–74 a occupati/inattivi 15–64. Differenza di tassi = punti percentuali, non percentuale di crescita. Per la discontinuità italiana 2018-Q1 interrompere il segmento ma conservare l’osservazione; i flags futuri devono essere guidati dai dati.

### S80/S20, quinti e povertà

S80/S20 è il rapporto tra reddito totale del quinto più ricco e di quello più povero. Non sono redditi delle persone all’80° e al 20° percentile. Il reddito disponibile equivalente considera imposte/trasferimenti e dimensione/composizione della famiglia: non coincide con reddito fiscale MEF o stipendio netto.

I 100 euro del grafico sono una normalizzazione di tutto il reddito, diviso fra cinque gruppi della stessa numerosità; non sono 100 euro ricevuti da ognuno. Le quote pubblicate arrotondate a un decimale non devono ricostruire esattamente il rapporto S80/S20 pubblicato con più precisione.

```text
media stimata di un quinto = media nazionale × (quota percentuale / 100) × 5
```

Il confronto reddituale 2013→2024 corrisponde alle indagini 2014→2025. Le stime nominali sono circa `6.091→9.379 €` per il quinto inferiore e `35.201→48.396 €` per quello superiore. Sono medie derivate da quote arrotondate: non minimo/massimo, importi puntuali individuali o crescita del potere d’acquisto. La nota di elaborazione e di euro correnti è visibile.

Rischio di povertà: soglia relativa al 60% della mediana nazionale del reddito equivalente dopo trasferimenti; la soglia monetaria del mockup (`13.237 €`) è annuale per un adulto solo, indagine 2025/redditi 2024. Non è una soglia universale per ogni famiglia o paese. La percentuale di rischio non misura povertà assoluta.

### Pensioni fra paesi

```text
beneficiari per 100 occupati = beneficiari PER / (occupati THS_PER × 1.000) × 100
```

Anno comune del mockup: 2024. Italia 68,3; Francia 73,3; Germania 57,7; Spagna 48,7. Beneficiari registrati al 31 dicembre, anche residenti all’estero; occupati medi annui di 15–64 anni. Beneficiari tedeschi stimati; occupati francesi/spagnoli con flag di definizione nazionale. L’aggregato UE non è benchmark perché può duplicare beneficiari transfrontalieri. Non dedurre il finanziamento delle prestazioni da questo rapporto.

Spesa pensionistica ESSPROS: confrontare la stessa definizione (`spr_exp_pens`, totale) e anno con l’UE; la storia principale è in %PIL. Le tre categorie presenti non esauriscono il totale: il residuo di circa 39 miliardi è un calcolo senza un nome ufficiale verificato, non una nuova categoria da inventare.

### MEF: distribuzione, medie e IRPEF

Contribuenti, non tutti i residenti. Per Redditi il reddito complessivo include la cedolare secca ed esclude il quadro LM. Cinque fasce disgiunte: fino a 20mila; oltre 20 fino a 35; oltre 35 fino a 50; oltre 50 fino a 100; oltre 100. Non affiancare quote cumulative come se fossero una distribuzione sommabile.

Celle soppresse: mantenere i bounds del conteggio e il vincolo dato dal totale del gruppo. Assegnare il residuo una volta all’insieme delle celle sconosciute, non una volta a ciascuna cella. P10, Q1, mediana, Q3 e P90 sono classi possibili con limiti, non importi interpolati. La classe superiore è aperta: non inventare massimo, baffi min/max o valori da punti medi delle classi.

Media per età = somma degli ammontari ufficiali in euro / numero dei contribuenti del gruppo, soltanto se ammontari e denominatore sono completi. Oggi è disponibile per 25–44 (`21.101,97 €`) e 45–64 (`29.192,40 €`); tre gruppi restano mancanti. Il parser deve usare `Ammontare in euro` per questo CSV, non moltiplicare per 1.000 come nel CSV IRPEF.

Nel CSV IRPEF gli ammontari sono invece in **migliaia di euro**. Il rapporto nazionale usa la riga ufficiale TOTALE:

```text
197.394.111 / 1.052.889.309 × 100 = circa 18,7 € di IRPEF netta ogni 100 € di reddito
```

Il denominatore è reddito complessivo **al netto della cedolare secca**: non sostituirlo con il totale inclusivo usato in Redditi. È un rapporto fra totali, non la media semplice delle aliquote dei contribuenti. La media di classe è imposta netta della classe / tutti i contribuenti della classe; non solo quelli con imposta positiva.

Fasce statistiche distinte dagli scaglioni legali. L’imposta netta è dichiarata, non riscossa. La somma dei dati di classe arrotondati differisce dal totale MEF di 3.000 euro: non correggere artificialmente una classe. La ricerca restituisce la classe e la sua media, non l’imposta personale del lettore. Conservare le regole esatte dei confini, compresi reddito negativo, zero e valori sulle soglie.

### Regioni e ricchezza

```text
residuo pro capite = [entrate CPT − (spese CPT − interessi CPT)] × 1.000.000 / popolazione Eurostat al 1° gennaio
```

Stesso anno per importi e popolazione, corrispondenza esplicita dei 21 territori (Trento/Bolzano separati), valori nominali. Mostrare solo gli anni con join valido; non interpolare la popolazione o sostituire uno zero se manca. Arrotondare dopo la divisione: la differenza fra componenti già arrotondate può divergere di 1 euro dal saldo arrotondato a parte. Il saldo non misura versamenti dei residenti, trasferimenti fra regioni o qualità dei servizi.

In Ricchezza, mediana e media sono patrimonio netto, non reddito. DWA è sperimentale. Le soglie percentile danno intervalli ufficiali senza posizione interpolata. Lo schema che illustra due metà rappresenta posizioni ordinate, non quote strettamente sotto/sopra la mediana quando ci sono valori uguali. Il 40% centrale della quota patrimoniale è il complemento di top10 e bottom50, elaborazione del portale.

### Viaggio dei 100 euro

Profilo Eurostat `P1_NCH_AW100`, single senza figli, 2025: salario annuo lordo 40.056 euro e costo aziendale 52.905,96. È un caso modellato, non stipendio mediano né famiglia rappresentativa.

La vista arrotondata segue `100→76→69→53→45`, con trattenute `24/7/16/8` e beni finali come residuo. I calcoli partono dai valori non arrotondati; la chiusura dei valori visualizzati usa il residuo dichiarato, non una riconciliazione al centesimo. Nei diversi panieri il valore finale è ordinato dal maggiore al minore, con lo stesso profilo e costo del lavoro. Pane/latte e solo benzina sono scenari estremi del modello, non abitudini osservate.

## Contratto di acquisizione e aggiornamento

Ogni estensione deve dichiarare URL/dataset, unità, popolazione, date di acquisizione e copertura, flags e formula. Validare dominio prima della richiesta e dopo ogni redirect; i sync BDAP seguono le regole di `bdap-fetch.ts`. Validare lo snapshot e scriverlo in modo atomico. Non rendere ambiguo l’aggiornamento di una fonte rispetto all’ultimo periodo coperto.

Nomi ufficiali e nomi riscritti restano collegati. Preservare dataset codes e flags nella tabella/nota; quelli che cambiano l’interpretazione vanno anche nel testo visibile. Mai zero per una cella mancante, percentuali su basi negative o serie unite attraverso una discontinuità.

I numeri del mockup sono fixture verificabili. Al prossimo refresh ricalcolare apertura, confronti, periodi comuni, completezza delle medie e bounds: non congelare la fotografia 2026 nei moduli di rendering.
