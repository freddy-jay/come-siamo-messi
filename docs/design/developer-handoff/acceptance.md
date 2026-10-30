# Sequenza di integrazione e criteri di accettazione

> **Consegna accettata del 29 ottobre 2026, base `30b80d54`.** Le sequenze, i vincoli e i criteri restano il riferimento progettuale; percorsi del mockup, file allora esistenti, attività «da integrare», conteggi e valori descrivono quella base. La PR 70 ne ha già integrato il seguito: leggere lo [stato di integrazione e la mappa dei moduli correnti](stato.md) prima di intervenire. Le prove qui riportate non sono nuove esecuzioni sulla versione corrente.

## Stato di partenza verificato

Riferimento mockup `30b80d54`: 17 pagine, 62 passaggi, IT/EN e due temi. `npm run check` è passato con 486 test. La revisione dei mockup ha verificato 204 combinazioni (390/820/1280 × due lingue × due temi × 17), poi controlli mirati dopo correzioni e 12 viste aggiuntive per l’espansione Crescita 8→27 paesi.

Sono verificati anche 42 cambi territorio, 26 confini delle classi IRPEF e 46 ancore del vocabolario. I rapporti sono `mockups/arena-a2/verification.json`, `controls-verification.json`, `growth-country-verification.json` e `data-verification.json`. Sono verifiche del prototipo e della base esistente: la futura implementazione di produzione va collaudata sul proprio build di deploy.

Due Arena hanno selezionato rappresentazioni condivise, con 14 job Luna/low e nessun fallimento: confronti con asse e valori diretti; schede cronologiche per governi. La documentazione completa resta in `review-arena/`. Nessun altro torneo è necessario per iniziare queste attività.

## Ordine di lavoro consigliato

Le fasi sono pacchetti revisionabili, non un obbligo di produrre molte PR o avviare CI a ogni salvataggio. Non aggiornare gli snapshot con dati inventati per permettere una fase UI.

| Fase | Risultato atteso | Dipendenza e prova principale |
| --- | --- | --- |
| 1. Baseline | Confronto del worktree con il ramo di destinazione, elenco delle sovrapposizioni e rispetto delle istruzioni correnti | Non sostituire il lavoro parallelo del proprietario; eseguire la suite sulla base scelta |
| 2. Modelli e fonti | Tipi, guardie, sync, metadati, flags e test per le fonti mancanti | Riconciliazione contabile; dimensioni Eurostat; completezza MEF e join popolazione |
| 3. Componenti | Confronti, schede dei governi, intervalli, waterfall, note/dettagli e controlli condivisi | Un esempio reale per variante; zero/negativi/nulli/nomi lunghi; tastiera e temi |
| 4. Economia e conti | Crescita, Lavoro, Pressione fiscale, Debito, Previsto e speso, Europa | Periodi comuni, unità e baseline; scarti in entrambi i versi; nessuna causalità implicita |
| 5. Persone | Redditi, IRPEF, Pensioni, Ricchezza, Disuguaglianza | Denominatori e classe fiscale; quantili limitati; dati osservati distinti dalle elaborazioni |
| 6. Territori e percorso | Regioni e Viaggio di un euro | 21 territori/scala coerente e aggiornamenti atomici; chiusura del waterfall e panieri ordinati |
| 7. Riferimenti e navigazione | Catalogo, Vocabolario, home/related links; decisione sull’accorpamento In un grafico | Registro unico, ancore, fonti, file e redirect dopo migrazione verificata |
| 8. Consegna | Build di deploy, suite e verifica finale, descrizione PR e pubblicazione secondo flusso del repository | Seguire `.claude/skills/preparing-a-merge/SKILL.md` prima di aprire/aggiornare/unire PR |

## Condizioni comuni per ogni pagina

- [ ] Per le pagine di dati, un’unica domanda h1 coerente con il registro di navigazione e con la traduzione EN. La home mantiene il titolo generale; Catalogo e Vocabolario sono pagine di riferimento, fuori da `NAV_LINKS`.
- [ ] Nelle pagine di dati, risposta iniziale con numero, unità e periodo derivata dal modello e già nell’HTML; nessun controllo obbligatorio prima del fatto. Il Vocabolario apre con una definizione e il Catalogo con la provenienza dei numeri.
- [ ] Domande e ordine corrispondenti alla scheda di handoff, salvo adattamento motivato dalle indicazioni più recenti del proprietario.
- [ ] Grafico, testo, tabella e CSV condividono gli stessi dati e la stessa selezione.
- [ ] Fonte ufficiale, nome originale, note di elaborazione e limiti di lettura raggiungibili; i limiti essenziali sono visibili senza aprire dettagli.
- [ ] Nessuna percentuale su base negativa/non confrontabile; `null` non diventa zero; anno e popolazione comuni quando si confronta.
- [ ] Primo schermo leggibile a 390px; nessuna pagina in scroll orizzontale, etichetta tagliata o cifra più grande del proprio ruolo.
- [ ] Verifica corrente: 390, 820, 1280 e 1440px, IT/EN, chiaro/scuro aperti e controllati visivamente sul build pubblicabile; `/analisi` solo IT. Questa matrice non amplia retroattivamente le prove storiche riportate sopra.
- [ ] Focus visibile, ordine logico, target 44px, label dei campi, interazioni da tastiera e messaggi accessibili.
- [ ] Caricamento lento, errore, vuoto, zero, `null`, testo lungo e riduzione del movimento trattati esplicitamente.
- [ ] Testi in `t`, traduzioni complete e link localizzati; nessun CSS colore scritto nel modulo del grafico.
- [ ] Lead/precarichi, asset di pubblicazione, cache version e documentazione aggiornati dove cambiano.

## Casi che devono restare coperti

| Area | Casi di prova significativi |
| --- | --- |
| Confronti | Tutto zero, segni misti, valori mancanti e grandi, riferimenti inclusi nel dominio; stesso dominio per tutte le righe; nomi lunghi senza ellissi |
| Crescita | Otto paesi iniziali dichiarati; espansione/chiusura di tutti i 27 con click e tastiera; tabella e CSV sempre completi; recupero del livello T1 2008 dai punti reali |
| Governi | 12 periodi in ordine cronologico; durata distinta dal periodo statistico; Meloni parziale; scala uguale per Italia/UE e fra righe; nessuna annualizzazione tacita |
| Lavoro | Ultimo trimestre comune, stessi 15–64 anni e base PC_POP; donne/uomini confrontati con il rispettivo dato UE; EMP + (ACT−EMP) + (100−ACT) coerente entro arrotondamento; flag di discontinuità |
| Riscossione | 13 gruppi/515 articoli riconciliati al Titolo I; segno `riscosso − definitivo`; IVA/IRPEF sotto, altre voci sopra; quote su definitivo distinte da scarti sull’iniziale |
| Redditi | Cinque fasce disgiunte; soppresso non zero; bounds con residuo assegnato una volta; P10/Q1/Q2/Q3/P90 coerenti; media solo con ammontari completi; classi aperte senza estremi inventati |
| Ricerca classe | Vuoto, input non valido, −2.000, −1.000, 0, 1.000, 20.000, 20.001, 29.000, 30.000, 35.000, 35.001, 100.000 e 1.000.000 euro; limiti inclusivi/esclusivi coerenti con la fonte |
| IRPEF | Rapporti di totali e quote con denominatori espliciti; riga TOTALE ufficiale; somma classi arrotondate non forzata; ricerca classe restituisce media/count, non imposta personale |
| Pensioni | Stesso 2024 per paesi; THS_PER convertito; beneficiari al 31 dicembre vs occupati medi; flags e non residenti; nessun benchmark UE con duplicati e nessun rapporto di finanziamento |
| Disuguaglianza | S80/S20 distinto da percentili; cinque quote su 100; medie dei quinti dichiarate stime nominali; indagine/reddito distinguibili; soglia povertà per composizione familiare corretta |
| Regioni | Tutti i 21 territori; selezione di ciascuno in IT/EN; aggiornamento di testo/barre/storia/tabella/CSV; scala componenti stabile; codice ignoto gestito; niente interpolazione di popolazione |
| Ricchezza | Mediana/media con definizioni e parità di valore; quote che sommano 100; soglie p20…p90 senza percentile interpolato; input 0, 178.262 e 800.000 euro |
| Viaggio | Continuità di ogni passaggio 100→45; componenti e residuo arrotondati dichiarati; stesso profilo/anno fra panieri; paniere ordinato; caso modellato distinto da busta paga |
| Riferimenti | 23 voci del vocabolario e ancore esistenti; fonte e pagina per ogni voce; catalogo con fonti/file corretti, non contatori usati come prova di qualità |

## Comandi e rilascio

Per ogni incremento applicare i controlli proporzionati; prima della consegna di codice: `npm run check`. Non dichiarare sufficiente `build:site`, che usa `--noCheck`.

Per pagine/grafici verificare il build di deploy: `npm run build`, poi avviare il server con `SITE_ROOT=dist` nel proprio shell. Eseguire la verifica visiva, di leggibilità e delle interazioni previste da `CLAUDE.md`, oltre ai casi della tabella. La prova con dati lenti non è sostituita dalle immagini della galleria.

Prima di aprire o aggiornare PR, eseguire localmente `npm run e2e` e seguire la skill `preparing-a-merge`. I minuti di Actions sono contati: nessun push a ogni modifica, nessuna suite e2e continua in CI. La e2e CI gira una volta su richiesta prima del merge delle modifiche a pagine, grafici o moduli condivisi, secondo le regole correnti del repository.

Nel PR riportare il problema e il comportamento finale, le pagine coinvolte, le fonti nuove, le riconciliazioni, gli eventuali limiti, i test e le immagini. Non presentare i mockup o il loro deploy privato come una distribuzione della produzione.
