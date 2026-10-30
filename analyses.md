# Registro delle analisi

Stato della documentazione al 30 ottobre 2026, sul ramo che completa il modello editoriale A2 della PR 70. Questo registro descrive ciò che il codice pubblica e distingue le scelte superate. Le domande ancora aperte sono in `questions.md`; fonti, formule e limiti sono nel `README.md` e in `docs/catalogo-dati.md`. La presenza di uno snapshot non implica che tutti i suoi indicatori siano mostrati.

## Regole comuni

- Una domanda per pagina, con la risposta e i numeri prima dei controlli. Le pagine A2 sviluppano una sequenza di domande, con dati e fonti nei dettagli.
- Fonti e calcoli restano distinti. Quote, differenze, medie stimate, selezioni e rivalutazioni sono elaborazioni dichiarate del portale.
- Confronti fra territori usano lo stesso periodo e perimetro. Le differenze fra tassi sono punti percentuali. Un residuo che cambia segno non riceve una variazione percentuale.
- Un dato mancante non è zero. Non si interpolano percentili o anni assenti; i flag e le interruzioni di serie rimangono visibili.
- La rivalutazione ISTAT è disponibile dove la pagina la propone, a partire dalla home. Le serie A2 di debito, ricchezza e pensioni dichiarano le proprie unità; non ereditano un interruttore globale dal vecchio mazzo di analisi.
- Il confronto fra periodi di governo descrive variazioni osservate, senza attribuire cause. Non è una classifica dei governi.

## Pagine correnti

I percorsi di dati sono registrati in `NAV_LINKS` (`src/site/app/nav.ts`); ogni pagina qui elencata ha la versione inglese sotto `/en`. Catalogo e vocabolario sono pagine di riferimento, fuori dai gruppi del registro e raggiungibili dal piè di pagina.

### Home: le entrate bastano per le spese?

La home risponde a «Come siamo messi?» con il conto dello Stato, poi quattro domande: entrate rispetto a spese, destinazione delle spese, origine delle entrate e storia del fabbisogno dal 2003. Mostra le otto missioni e le cinque imposte più grandi, con i nomi ufficiali accanto a quelli riscritti quando si apre una riga. Le cifre sono previsioni definitive del rendiconto BDAP: entrate previste e spese autorizzate, non incassi e pagamenti. Il fabbisogno non è il nuovo debito emesso.

La storia si può leggere come pubblicata o rivalutata con ISTAT; la didascalia segue l’unità scelta, mentre la frase narrativa dichiara i valori nominali. In fondo, «Altre domande che puoi fare» riprende le domande del menu tranne «I conti». Il Sankey e il radar delle anomalie non sono più l’apertura della home.

### Previsto e speso: quanto è stato pagato dell’autorizzato?

`/previsto-e-speso` usa `execution.json`, ritaglio di `analyses.json` prodotto dallo stesso sync. Cinque domande sul rendiconto: bilancio iniziale, autorizzazione definitiva e pagato delle spese finali; quota pagata dal 2011; pagato meno bilancio iniziale per categoria economica; riscosso meno previsione definitiva per titolo delle entrate finali; lo stesso scarto per le 13 tipologie di imposta del Titolo I.

Il confronto della spesa usa le colonne CP: pagamenti delle spese dell’anno, esclusi quelli su impegni degli anni precedenti (residui). Le tipologie si riconciliano al Titolo I. Gli scarti non sono chiamati risparmio, spreco o evasione; accertato, riscosso e versato restano misure distinte. Il dettaglio per imposta offre un CSV del portale con tutte le righe e gli importi non arrotondati, separato dai collegamenti ai file ufficiali. Il vecchio percorso a tappe con selettore Spesa/Entrate resta solo nella pagina legacy `/analisi`.

### Pensioni: quanto pesano le pensioni?

`/pensioni` usa Eurostat ESSPROS e forze di lavoro (`pensions.json`): peso delle pensioni sul PIL di Italia e UE-27 nello stesso anno, storia dal 1995, categorie che formano il totale, beneficiari per 100 occupati in Italia, Francia, Germania e Spagna. Vecchiaia, superstiti e invalidità non esauriscono il totale; la somma e il resto sono calcoli del portale.

Il rapporto divide i beneficiari al 31 dicembre (anche residenti all’estero e di ogni età) per gli occupati da 15 a 64 anni, media dell’anno. È un confronto fra popolazioni diverse, non un rapporto di finanziamento. Le entrate, nei dettagli, riguardano l’intera protezione sociale. Gli importi `MIO_NAC` conservano per gli anni della lira la conversione al cambio fisso dell’euro. Il vecchio grafico della missione BDAP «Politiche previdenziali», le proiezioni demografiche e la scheda degli occupati per pensionato sono ritirati; il nome ufficiale della missione resta nella nota che distingue il bilancio dello Stato dal perimetro ESSPROS.

### Debito pubblico: quanto debito abbiamo e chi lo possiede?

`/debito-pubblico` usa `debt.json`, `state-account.json` ed `europe-debt.json`: stock e rapporto sul PIL, storia dal 1995, detentori e interessi. Gli interessi Eurostat (`gov_10a_main`, `D41PAY`) coprono tutte le amministrazioni pubbliche e sono registrati quando maturano. Il confronto separato con BDAP riguarda gli interessi e altri oneri finanziari autorizzati dal solo Stato centrale: le due cifre hanno perimetri e regole diversi e non si sottraggono.

Nei dettagli: confronto fra interessi e scuola/università, strumenti e durata originaria del debito. Interessi e istruzione usano entrambi previsioni definitive BDAP dello stesso anno; l’istruzione è la somma delle missioni 022 e 023, calcolata dal portale. La durata originaria descrive l’emissione, non il tempo che resta al rimborso. Il confronto europeo comprende classifica, misure e serie storica.

Stock EDP (`gov_10dd_edpt1`) e composizioni (`gov_10dd_ggd`) possono essere revisionati in date diverse. Ogni composizione è verificata sul proprio totale ufficiale (`compositionTotals`); quote e flag sono dichiarati. Le didascalie riportano entrambi i totali quando differiscono. I vecchi parametri `scene`, `anno` e `voce` vengono rimossi dall’indirizzo; i parametri correnti dei confronti fra anni restano condivisibili.

### Le mie tasse: quanto pesa l’IRPEF sui redditi dichiarati?

`/le-mie-tasse` usa `irpef.json`, MEF Dipartimento delle Finanze, distinto da BDAP. Mostra l’IRPEF netta osservata nelle dichiarazioni ogni 100 euro di reddito complessivo al netto della cedolare secca, poi il rapporto nelle cinque fasce, le quote dei contribuenti e dell’imposta per fascia e la media nella classe ufficiale di un reddito scritto dal lettore.

I rapporti nazionali e le quote usano la riga ufficiale TOTALE; gli ammontari del CSV sono in migliaia di euro. La media di classe divide l’imposta per tutti i contribuenti, anche quelli senza imposta. Non è una stima dell’IRPEF personale né una ripartizione delle proprie tasse fra le missioni dello Stato. Lo scontrino fiscale a scaglioni è stato ritirato; `src/site/irpef.ts` resta per l’esempio del vocabolario.

### Il viaggio di un euro: quanto resta nel carrello da 100 euro di costo del lavoro?

`/viaggio-di-un-euro` usa `euro-journey.json`: il caso Eurostat `P1_NCH_AW100` (single senza figli con il salario medio), la distinzione fra costo del lavoro e salario medio, cinque panieri con lo stesso caso e anno. La sequenza passa per contributi del datore e del lavoratore, imposta sul reddito, IVA e accise. Ogni uscita è arrotondata separatamente all’euro; il carrello è il residuo, con i valori annui e le quote non arrotondate all’euro nella tabella.

È un caso modellato, non una busta paga reale; il carrello è il valore dei beni comprati spendendo tutto il netto, non denaro ricevuto. Gettito IVA/accise diviso consumi è una stima dichiarata con i suoi limiti. Per la benzina si usa il Bollettino petrolifero settimanale della Commissione europea; per gli altri panieri valgono le aliquote di legge citate. Dal 2024 cambia il modello Eurostat: la pagina lo dichiara nei dettagli e non confronta i due modelli. Serie storica, giorno di liberazione e simulazione del risparmio sono stati ritirati; rendimenti e aliquote finanziarie restano nello snapshot.

### Redditi: come si distribuiscono i redditi dichiarati?

`/redditi` usa `income.json`, MEF Dipartimento delle Finanze: cinque fasce disgiunte, classi che contengono P10, quartili, mediana e P90 per età, media soltanto dove i conteggi e gli importi sono completi, ricerca della classe ufficiale di un reddito. Le celle non pubblicate restano `null`; il residuo rispetto al totale ufficiale delimita intervalli senza ricostruire le singole celle.

Lo snapshot conserva 34 classi per cinque fasce d’età. Gli ammontari sono in euro, diversamente dal CSV dell’IRPEF. La pagina conta contribuenti, non residenti, e non interpola un percentile personale nella classe. La tabella a calore e «quanti dichiarano meno di te» sono state sostituite da questa lettura.

### Ricchezza: quanto possiede una famiglia italiana?

`/ricchezza` usa `wealth.json`, Conti distributivi della Banca d’Italia, statistiche sperimentali: patrimonio netto mediano e medio, mediana dal 2010 in euro correnti, quota del 10% più ricco con metà meno ricca e 40% centrale, ricerca dell’intervallo fra le soglie pubblicate p20, p40, p50, p60, p70, p80 e p90. Il 40% centrale è calcolato come 100 meno le due quote pubblicate. Non si inventano soglie mancanti o percentili fra due soglie.

Attività meno passività riconcilia il patrimonio netto; le passività pubblicate col segno negativo sono normalizzate in positivo. Composizione, rincaro delle case, patrimonio senza casa, conti e depositi e primo gradino non sono più viste della pagina; il file conserva le serie necessarie ad altre letture.

### Disuguaglianza: quanto distano i redditi alti da quelli bassi?

`/disuguaglianza` usa `inequality.json`, Eurostat EU-SILC: rapporto S80/S20 di Italia e UE-27 e posizione fra i 27 Stati, storia del rapporto con medie stimate dei quinti estremi, quote dei cinque quinti e rischio di povertà con soglia per tipo di famiglia. Il rapporto confronta il reddito totale dei quinti, non il reddito dei percentili 80 e 20.

La media di un quinto è stimata dal portale con media nazionale × 5 × quota / 100, su quote arrotondate. Le posizioni sono calcoli; prima significa rapporto più alto. L’anno dell’indagine è distinto dall’anno precedente cui si riferiscono i redditi. L’indice di Gini del reddito è uscito dalla pagina e dallo snapshot; resta in `households.json` per le vecchie analisi.

### Regioni: quali territori versano più di quanto ricevono?

`/regioni` usa `territorial-accounts.json`: entrate e spese dei CPT, interessi di `SP_PA_CE`, abitanti Eurostat al 1° gennaio. Il residuo per abitante è [entrate − (spese − interessi)] × 1.000.000 / abitanti dello stesso anno, arrotondato dopo la divisione: calcolo del portale, in euro correnti, senza percentuale.

Tre domande: i 21 territori sulla stessa scala, entrate e spese senza interessi per abitante del territorio scelto, storia dal 2001. La selezione usa `?regione=`; tabelle e CSV seguono il modello comune. I criteri territoriali CPT non misurano ciò che i singoli residenti pagano e ricevono, trasferimenti fra regioni o qualità dei servizi. Lo snapshot BDAP `state-spending-regions.json` resta sincronizzato ma è uscito dalla pagina: solo Stato, perimetro diverso.

### Europa: la spesa pubblica italiana è più alta che negli altri paesi UE?

`/europa` usa `europe.json` e la spesa Eurostat `gov_10a_exp`, settore S13, in % del PIL: confronto nello stesso anno fra Italia, UE-27 e i 27 Stati, storia dal 2000, differenze in punti di PIL per le dieci funzioni COFOG. Otto righe o voci nella prima vista, insieme completo nei dettagli; selezioni e differenze sono calcoli dichiarati. Il confronto del debito vive in `/debito-pubblico` e carica il ritaglio `europe-debt.json`. Le pensioni restano nello snapshot europeo, ma non sono un selettore della pagina A2 della spesa.

### Lavoro, crescita e pressione fiscale

Le tre pagine condividono `come-va.json`, con modelli e moduli di pagina separati. `src/site/come-va.ts` è stato rimosso; `come-va-model.ts` conserva le funzioni comuni.

- `/lavoro`: tassi destagionalizzati di occupazione e attività, 15–64 anni, Italia e UE-27, totale/donne/uomini (`lfsi_emp_q`, `PC_POP`). La storia parte dal 2009. Su 100 persone, in cerca di lavoro = attività meno occupazione e inattive = 100 meno attività. La quota in cerca di lavoro non è il tasso di disoccupazione. La rottura del T1 2018 italiano interrompe la linea senza eliminare il valore. Non ci sono più conteggi in migliaia né fasce dei governi.
- `/crescita`: PIL reale trimestrale (`namq_10_gdp`), crescita di Italia e UE-27 sullo stesso tratto, ritorno al livello del T1 2008, confronto fra i 27 Stati e differenze nei periodi di governo. Il periodo usa l’ultimo trimestre concluso prima dell’insediamento e prima della fine; le schede sono in ordine cronologico, senza annualizzazione o cause. I dettagli offrono CSV del portale distinti dalle fonti.
- `/pressione-fiscale`: imposte e contributi in % del PIL (`gov_10a_taxag`, `D2_D5_D91_D61_M_D995`), storia dal 1995, 27 Stati, periodi dei governi e imposte sui redditi o profitti delle società (`D51B_C2`, plusvalenze comprese) per Italia, Germania, Francia, Spagna e UE-27. Ogni confronto trova il proprio anno comune; i governi usano l’ultimo dato annuale non successivo all’anno d’insediamento/fine. La pressione fiscale non è un’aliquota personale; la voce societaria non è tutto il prelievo sulle imprese.

### Catalogo e vocabolario

`/catalogo` risponde a «Da dove vengono i numeri?» con una mappa fonte → misura → pagina → file. `sources-model.ts` distingue sette famiglie di dati e i riferimenti normativi e cronologici; `build-sources.ts` scrive la mappa statica italiana e inglese dai metadati degli snapshot. Il browser BDAP è facoltativo: apertura per famiglie (`catalog-families.json` e atlante), catalogo completo solo per le pubblicazioni. L’acquisizione del portale resta distinta dall’aggiornamento dichiarato dalla fonte.

`/vocabolario` raccoglie definizioni del portale con fonti ufficiali e collegamenti alle pagine. Quattro esempi facoltativi: inflazione (`inflation.json`), IRPEF (gli scaglioni di `irpef.ts`, non il rapporto osservato di `/le-mie-tasse`), mediana (`wealth.json`) e versato (`execution.json`). I dati vengono richiesti quando si apre l’esempio.

## Dati disponibili, viste escluse dalla navigazione e pagine ritirate

`analisi.html` resta nel repository e nel manifest di pubblicazione: il suo URL è ancora servito, ma non figura in menu, sitemap o percorsi pubblici. Le analisi su rigidità, imposte, confronti politici, famiglie, pagamenti mensili, opere, SIOPE, sanità, pubblico impiego e accrediti UE appartengono a questo materiale legacy. Non descrivono la home corrente e non sono nuove funzionalità da annunciare.

`/in-un-grafico` e `/en/in-un-grafico` sono ritirati, con redirect permanenti localizzati al Catalogo in Vercel e nel server locale. HTML e moduli dedicati sono rimossi dal prodotto. Il PIL è in Crescita; il confronto interessi/istruzione è nei dettagli del Debito, con lo stesso perimetro BDAP e anno. La scheda degli occupati per pensionato e quella del residuo totale non restano attive altrove.

Il dettaglio BDAP non sostituisce una cella CP assente con CS o con zero. Un gruppo incompleto di secondo livello è omesso e registrato in `deepDetailsUnavailable`; le somme per missione rifiutano anni incompleti, mentre le imposte dei gruppi completi restano utilizzabili. I totali del primo livello rimangono quelli ufficiali.

## Storia editoriale, non descrizione corrente

- **Prima del 30 settembre 2026:** la home e Analisi usavano Sankey, radar e mazzi di schede, con accorpamenti del percorso Spesa/Entrate e delle domande su rigidità e pensioni future. I percorsi tematici furono poi rimossi dalla home; l’esistenza dei dati non ne garantiva una lettura pubblica pronta.
- **30 settembre 2026:** una revisione alleggerì la home, con carosello e conto dello Stato. Questa composizione è stata a sua volta superata dalla consegna A2 del 28 ottobre.
- **Prima del 29 ottobre 2026:** Le mie tasse stimava l’IRPEF a scaglioni e la distribuiva fra missioni; Pensioni mostrava anche la missione BDAP e proiezioni demografiche; Ricchezza e Viaggio di un euro proponevano scenari oggi ritirati. Questi esperimenti non sono il comportamento attuale delle rispettive pagine.
- **28–30 ottobre 2026, PR 70:** passaggio alle domande A2, IRPEF osservata da MEF Finanze, rapporti e intervalli con limiti espliciti, Catalogo come mappa delle fonti, ritiro di In un grafico, CSV delle elaborazioni e controlli su dati incompleti e revisioni separate del debito. I dettagli delle vecchie implementazioni restano nella cronologia Git; le consegne editoriali sono in `docs/design/developer-handoff/`.


## Registro originario: dieci domande e stato attuale

Questa numerazione conserva i riferimenti del primo registro, verificati anche da `test/analyses.test.ts`. Non è l’elenco delle pagine correnti: le implementazioni originarie erano scene o sezioni, alcune ritirate e altre rimaste soltanto nella pagina legacy. Le descrizioni A2 sopra indicano le risposte oggi offerte.

### 1. Da dove arriva e dove va il denaro?

Il Sankey originario è ritirato dalla home. La home A2 risponde con quattro domande, barre e storia del fabbisogno; resta la distinzione fra previsioni definitive e pagamenti.

### 2. Dove sono finiti i soldi in più (o in meno)?

La vecchia apertura sui contributi alla variazione non è l’apertura della home A2. I dati di analisi estesa restano in `analyses.json`; non equivalgono a una nuova pagina pubblica.

### 3. Quanto pesano le pensioni?

Il grafico della missione BDAP è ritirato dalla pagina Pensioni. La pagina corrente usa ESSPROS e forze di lavoro; conserva il nome ufficiale «Politiche previdenziali» per spiegare la differenza di perimetro.

### 4. Quanto ci costa il debito?

La pagina Debito usa stock e interessi delle amministrazioni pubbliche da Eurostat. Il confronto con BDAP rimane separato, sul solo Stato centrale; la vecchia scena non definisce l’apertura corrente.

### 5. Lo Stato fa quello che promette, in spesa e in entrata?

La scena `budget` resta nel mazzo legacy di `/analisi`. La pagina corrente Previsto e speso segue cinque domande sul rendiconto; non eredita il selettore Spesa/Entrate della scena.

### 6. Quali movimenti meritano attenzione?

Il radar delle anomalie è ritirato dalla home e dal mazzo minimo di Analisi. Non si presenta il suo punteggio come un giudizio sulla spesa.

### 7. Quali imposte sostengono maggiormente le entrate?

La scena `taxes` resta nel mazzo legacy. La home mostra le principali imposte previste; Previsto e speso confronta previsioni e riscossioni per tipologia. Sono misure distinte.

### 8. Quali spese sono più rigide?

La scena `rigidity` resta nel mazzo legacy, come scenario contabile. Non è una misura del costo futuro delle pensioni né una classificazione dei servizi da tagliare.

### 9. Come si confrontano governi o periodi politici?

La scena `governments` resta nel mazzo legacy. Crescita e Pressione fiscale hanno propri confronti cronologici, senza annualizzazione né attribuzione causale; i criteri dei periodi sono descritti nelle rispettive pagine.

### 10. Come stanno famiglie, occupazione e redditi?

La scena `households` resta nel mazzo legacy e usa `households.json`. Le pagine correnti Lavoro, Redditi, Ricchezza e Disuguaglianza usano i propri snapshot e perimetri; non sono tutte misure BDAP né tutte ferme all’anno citato nel primo registro.
