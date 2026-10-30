# Arena: catalogo

Modello: `gpt-6-luna`, ragionamento `low`. 2 concorrenti, 1 turno, 7 chiamate.

Raccomandazione prodotta da un confronto indipendente di proposte. Le affermazioni e i dati indicati come non verificati richiedono controllo prima della pubblicazione. Non conferma una modifica del sito né un test visivo.

# /catalogo: proposta editoriale

**Domanda della pagina:** «Da dove vengono i numeri di questo sito?»
**Risposta d’apertura:** «Il sito dichiara sette fonti pubbliche. Qui trovi le fonti associate alle pagine e, quando lo snapshot le registra, i dataset ufficiali consultati.» Il numero sette è riportato nei materiali come conteggio del registro in `AGENTS.md`, ma il registro non è incluso: conteggio, nomi e collegamenti restano da verificare. Non promettere che ogni numero abbia un link diretto al file.

## Filo delle domande

1. **Da quale fonte viene ciascuna pagina?** Risposta: tabella fonte, pagine che la usano e link al sito ufficiale; nei dettagli, dataset effettivamente elencati da `source.datasets` negli snapshot disponibili. Fonte e periodo: registro delle fonti e metadati degli snapshot, entrambi da verificare prima della pubblicazione; non attribuire un periodo complessivo alla tabella. Transizione: «Che cosa si può sapere con questi dati?»

2. **A quali domande rispondono i dati, e a quali no?** Risposta: tabella dei limiti con cinque casi e stati in parole (sì, in parte, no), spiegando fonti e definizioni: redditi dichiarati non equivalgono a stipendi individuali; dati su gruppi di famiglie non descrivono il patrimonio di una singola famiglia. Fonte/periodo: pagine e snapshot delle serie citate; per ciascuna riga mostrare il periodo dichiarato dalla relativa pagina o fonte. I materiali forniti non documentano tutti i periodi e le basi delle righe: verificarli; se mancanti, indicare «periodo non verificato» o omettere la copertura. Transizione: «E che cosa si trova nel catalogo del MEF?»

3. **Che cosa offre il catalogo MEF?** Risposta: ricerca delle famiglie usate dal sito, loro collegamento alle pagine e link alla ricerca BDAP. La diagnosi riporta per `catalog.json` letto il 3 ottobre 2026: 3.660 pubblicazioni e 10 temi. Esporre quei conteggi solo come fotografia di quello snapshot, con data visibile e dopo controllo del file attuale; non chiamarli attuali senza verifica. Specificare che il conteggio dei file dipende da come sono suddivisi e non misura la quantità d’informazione. Fonte/periodo: catalogo BDAP, snapshot del 3 ottobre 2026 secondo la diagnosi; aggiornamento e disponibilità attuali da verificare. Transizione: «Come controllo una voce?» verso i metadati e le risorse ufficiali della famiglia.

La pagina è un indice di fonti, limiti e strumenti, non una serie statistica: non forzare grafici. Nessuna evoluzione storica è documentata per il catalogo; i conteggi dello snapshot sono una fotografia, non una storia. Negli elenchi dei dataset distinguere l’intervallo dichiarato nei metadati da una serie storica ricostruita: prima di presentare confronti nel tempo, verificare definizioni, unità e continuità. Un intervallo di anni da solo non prova confrontabilità. Tabelle e filtri sono più adatti a fonti e famiglie; nessuna distribuzione o barra solo per varietà.

## Modifiche testuali puntuali

- Sostituire «Quali dati pubblica il MEF?» con «Da dove vengono i numeri di questo sito?»; rimuovere la frase sul 59%, che usa la quota di pubblicazioni per descrivere un peso informativo non dimostrato.
- Sostituire «Una fonte primaria. Ogni eccezione dichiarata.» e il testo relativo con una spiegazione delle fonti dichiarate e del modo in cui sono associate alle pagine, dopo verifica del registro.
- Correggere «Quali domande reggono i dati?»: il testo attuale contraddice `/ricchezza` e `/redditi`, cita solo ISTAT ed Eurostat e rimanda ad `/analisi`, non pubblicata. Riscrivere ogni riga con fonte, definizione e periodo verificati; non presentare come certo ciò che manca.
- Togliere «Incroci possibili», che è una roadmap di lavoro. Rendere l’atlante comprensibile senza perdere grana, copertura, misure, limiti e pubblicazioni lette. Specificare quando un’etichetta è inferita dal portale.
- Cambiare il testo del piè di pagina da «Catalogo dei dati» a «Da dove vengono i numeri» solo se il registro conferma davvero la promessa della pagina; mantenere `/catalogo`, senza redirect.

## Riutilizzo, conflitti e limiti

Il template A2 approvato assegna a `/catalogo` solo titoli a domanda: niente apertura numerica disegnata, barre, scheda scura o filo numerato. Riutilizzare ricerca, famiglie, atlante, dettagli e link BDAP esistenti dove risultano corretti. La diagnosi riferisce che le pagine citano già i propri file e che non ci sono link interni al catalogo: la tabella delle fonti deve quindi offrire un accesso verificabile, non duplicare l’elenco senza utilità.

Il piano B propone un nuovo registro condiviso delle fonti e conteggi generati; sono proposte, non lavoro costruito o approvato. Anche il cambio dei testi di piè di pagina in tutte le pagine dipende da quel registro e dalla verifica delle associazioni. La diagnosi segnala descrizioni di famiglia riferite a una sola pubblicazione e due etichette «Debito» inferite male: controllarle nello snapshot prima di correggerle. Non assumere correnti i conteggi del 3 ottobre 2026 né i risultati del controllo visuale a 375 px.

## Ordine e validazione

1. Verificare registro, link ufficiali, `source.datasets`, periodi e contenuti delle righe sui limiti; segnare come non verificati i dati mancanti.
2. Approvare domanda, risposta e filo; poi intervenire in worktree isolato, dipendendo dalle parti condivise A2 solo se disponibili. Non modificare prodotto in questa revisione.
3. Controllare testi, accessibilità dei nomi ufficiali, distinzione tra fonte e inferenza, funzionamento di tabella/ricerca/dettagli e coerenza IT/EN. Prima di considerare conclusa qualsiasi modifica UI: verifica a 390/820/1280, chiaro e scuro, italiano e inglese, oltre ai controlli pertinenti del repository. Esiti di test e controlli non risultano nei materiali e non vanno dichiarati eseguiti.
