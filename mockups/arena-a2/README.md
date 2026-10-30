# Mockup rivisti sui 29 commenti

> **Prototipo e archivio del 29 ottobre 2026.** Il riferimento progettuale accettato è il [developer handoff](../../docs/design/developer-handoff/README.md); la PR 70 ha già integrato le pagine descritte nel suo [stato di integrazione](../../docs/design/developer-handoff/stato.md). Numeri, conteggi, controlli e pubblicazione riportati qui riguardano il mockup. Non sono lo stato del deploy pubblico né nuove verifiche del sito corrente.
>
> `CONTRACT.md`, i `task.md`, i prompt, i vincitori e i giudizi sotto `arena/` e `review-arena/` conservano gli incarichi e le decisioni di allora. Non sono istruzioni operative per una nuova sessione. Le precedenti sintesi restano archiviate; non autorizzano a ripristinare domande superate o a eseguire nuovi tornei. I collegamenti a Sites indicano la galleria privata di riferimento e possono richiedere accesso.

[Galleria privata](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site) · [Riscontro punto per punto](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/commenti.html) · [Indice locale](site/index.html) · [Developer handoff](../../docs/design/developer-handoff/README.md) · [Handoff per telefono](https://come-siamo-messi-anteprime-mobile.savory-otter-9394.chatgpt.site/handoff.html)

Revisione del 29 ottobre 2026: tutti i 29 commenti del proprietario sono documentati in `comments-addressed.json` e nelle pagine IT/EN `commenti.html`. Il nuovo riferimento delle domande è `review-decisions.json`: i commenti autorizzano modifiche alla precedente sintesi editoriale, conservata in `synthesis.json`.

17 pagine di mockup, 62 passaggi, 40 HTML compresi indice e due pagine di revisione per lingua, 124 CSV dei grafici. Italiano/inglese e temi chiaro/scuro. Il sito di produzione e la copia principale in lavorazione non sono sostituiti da questi file.

## Decisioni Arena

Due tornei mirati, due concorrenti ciascuno, un turno con attacchi, revisioni e giudice indipendente. Tutti i 14 job hanno usato `gpt-6-luna` con ragionamento `low`; nessun job fallito. I consumi sono in `arena-summary.json`, non vengono convertiti in un costo monetario stimato.

- **Periodi dei governi:** vincitore a002, 83,5 contro 78,5. Schede cronologiche con periodo e durata, barre divergenti su scala comune, dati parziali dichiarati. Applicato a Crescita e Pressione fiscale; le tabelle originali restano nei dettagli. Nessuna annualizzazione o attribuzione causale.
- **Confronti:** vincitore a001, 89 contro 80. Famiglia con asse numerico visibile, righe compatte e valori separati. Quantità da zero, scostamenti con zero centrale, Italia/UE distinti anche dal testo. Per mediana/media uno schema esplicativo, senza distribuzioni inventate. Le storie conservano grafici a linee con tacche arrotondate.

`review-arena/` conserva compiti, rubriche, esecuzioni, attacchi, giudizi e vincitori; `arena/` conserva i tornei precedenti come cronologia. La revisione non attribuisce alle nuove Arena la selezione di tutte le domande: i tornei hanno scelto le due rappresentazioni condivise richieste.

## Dati e modifiche principali

- Interessi: 87,2 miliardi PA Eurostat registrati per competenza economica. Corretto il confronto Stato: 104,8 miliardi BDAP sono autorizzazioni definitive per interessi e oneri finanziari; i pagamenti in conto competenza della categoria sono 95,2 miliardi. I numeri non vengono sottratti come se fossero omogenei.
- Disuguaglianza: definizioni visibili di S80/S20, reddito equivalente e normalizzazione su 100 euro. Medie dei quinti stimate da media nazionale × quota di reddito × 5: arrotondamenti, periodo reddituale ed euro correnti dichiarati. Sono medie di gruppi, non reddito minimo/massimo né potere d’acquisto.
- Pensioni: confronto 2024 fra Italia, Francia, Germania e Spagna. Beneficiari registrati al 31 dicembre divisi per occupati medi annui di 15–64 anni, dopo conversione delle migliaia in persone. Italia 68,3, Francia 73,3, Germania 57,7 e Spagna 48,7 per 100 occupati. Età, tempi, beneficiari all’estero e contrassegni di fonte dichiarati. L’aggregato UE non è un riferimento: può duplicare beneficiari transfrontalieri. Non è un rapporto di finanziamento.
- Imprese: imposte su redditi/profitti delle società Eurostat D51B_C2, percentuale del PIL, 2024. Italia 2,7%, UE-27 3,1%. Non sono tutte le imposte a carico delle imprese né aliquote individuali.
- Bilancio: differenze fra pagato e previsione iniziale in entrambi i versi, distinte dal tetto definitivo. Per la riscossione, 13 tipologie tributarie aggregate da 515 articoli BDAP tornano esattamente allo snapshot: 651,98 miliardi previsti e 631,50 riscossi. IVA e IRPEF sotto previsione, altre voci sopra; non si inferisce evasione o causa dal solo divario.
- Redditi: cinque fasce disgiunte all’apertura; P10/P90, quartili e mediana rappresentati come limiti di classe. Medie per età calcolate solo con importi completi: 25–44 e 45–64 anni. Nessun valore inventato nelle celle soppresse o nelle classi aperte. Ricerca facoltativa della classe senza barre decorative.
- IRPEF: percorso dal rapporto nazionale fra imposta netta e reddito dichiarati alle fasce, alle quote e alla propria classe. Fasce statistiche distinte dagli scaglioni di legge. Imposta dichiarata distinta dagli incassi.
- Regioni: tutti i 21 territori, residuo spiegato prima del grafico, scala comune anche per il selettore; risposte, grafici, tabelle e CSV si aggiornano insieme.
- Ricchezza: linguaggio più semplice, schema di mediana/media e domanda diretta sul patrimonio del 10% più ricco.
- Viaggio di un euro: waterfall 100→76→69→53→45, con trattenute arrotondate e residuo coerente; profilo e paniere spiegati, panieri ordinati per beni ottenibili.
- In un grafico: proposta di accorpamento e ritiro della pagina autonoma resa esplicita; nessuna rimozione della produzione in questa revisione.

## Riproduzione e controlli

`python render_mockups.py` genera le pagine; `python build_comment_report.py` genera il riscontro ai commenti; `python validate_review.py` verifica sequenze, collegamenti, CSV e classi MEF. `review_charts.py` contiene i nuovi grafici, senza dipendenze. Non è un nuovo passo di build della produzione.

`content/` contiene testi, numeri e formule; `evidence/` conserva fonti ufficiali e calcoli, con dominio controllato nei download. Nuovi CSV e JSON sono inclusi nei download della galleria. I rapporti sono `verification.json`, `controls-verification.json` e `data-verification.json`; la pubblicazione è registrata in `publication.json`.

Verifica del rendering: 204 combinazioni (17 pagine × IT/EN × 390/820/1280 × chiaro/scuro), più controlli mirati dopo le ultime correzioni. Ispezionate le immagini delle pagine e dei grafici inferiori. Verificati 42 cambi di territorio, comprese larghezze delle barre sulla scala condivisa, 26 confini delle classi IRPEF e 46 ancore del vocabolario. Le 34 classi IRPEF e i totali fiscali sono ricalcolati dal CSV ufficiale.

Verifica del repository per questa revisione: `npm run check` superato, inclusi tutti i 486 test. Nessun push o esecuzione di GitHub Actions richiesto per questi mockup.
