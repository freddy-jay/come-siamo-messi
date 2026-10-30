# Grafici: composizioni, assi e linguaggio

Seguito della PR 70, 30 ottobre 2026. Il proprietario ha scelto il totale in cima e le sue parti su righe separate, ha chiesto una revisione di tutti i grafici e ha vietato codici tecnici e «n.d.» nei grafici principali. La matrice iniziale e le decisioni per ogni famiglia sono in `2026-10-30-chart-inventory.md`.

## Risultato e dati

- Composizioni reali: totale prima delle parti su una scala comune. Confronti fra paesi, medie/mediane, soglie patrimoniali, panieri e serie nel tempo restano confronti. Gli scarti dei titoli delle entrate hanno un totale e contributi con segno; la scala comprende tutti i passaggi.
- Pensioni 2024: 246.052 + 51.839 + 37.027 + 13.503 + 1.504 + 442 = 350.367 milioni di euro, da Eurostat `spr_exp_pens`. Le pensioni parziali non sono pubblicate: riga omessa dal grafico, mancanza spiegata nei dettagli, valore null nello snapshot. I sei valori pubblicati sono provvisori; i flag restano conservati. La riconciliazione vale per tutti gli anni importati.
- Composizioni del debito dalla stessa pubblicazione, senza mescolarle con la serie storica aggiornata separatamente. Redditi: 957 dichiaranti non allocati preservati come differenza, senza stimare una fascia. IRPEF: conteggi e imposta in due composizioni distinte; scarto di 3.000 euro dichiarato. Disuguaglianza: arrotondamenti 99,9/100,1% non normalizzati. Quote patrimoniali del 40% centrale esplicitamente calcolate.
- Assi con quantità, unità, linea e tacche; anno/trimestre dichiarati. Barre piccole e nulle conservano le dimensioni reali. I percentili dei confronti territoriali raggiungono davvero 0 e 100.
- Nei grafici principali nomi comprensibili e valori pubblicati. Codici e note originali nei dettagli. Le informazioni provvisorie sono spiegate per esteso. Nessun dato mancante viene trasformato in zero.
- Su desktop risposta e spiegazione condividono una riga sopra il grafico a tutta larghezza. La scheda delle soglie patrimoniali affianca modulo e soglie; su telefono conserva l’ordine di lettura.

## Verifica visiva

Tutte le schermate sono state lette per intero, non solo misurate. Build del deploy, tema chiaro/scuro, IT 390/820/1280/1440 ed EN 390/820/1280. Le pagine solo cache, Catalogo e 404, mantengono il controllo del precedente rapporto della PR.

| Gruppo | Pagine | Viste iniziali |
|---|---|---:|
| A | Pensioni, Debito, Ricchezza; Analisi solo IT |50|
| B | Home, Lavoro, Crescita, Pressione fiscale, Europa |70|
| C | Le mie tasse, Redditi, Disuguaglianza |42|
| D | Previsto e speso, Regioni, Viaggio di un euro, Vocabolario |56|

Controlli successivi: 24 viste mirate del gruppo A, 24 stati legacy e 4 viste finali legacy ; 6 viste B con dettagli chiusi; 20 viste C dopo le correzioni; 32 esempi interattivi del Vocabolario; 8 viste finali della Pressione fiscale; 8 viste finali delle soglie patrimoniali. I controlli successivi riguardano i pannelli modificati, non una nuova cattura integrale di tutta la matrice.

Corretti etichetta fiscale non tradotta in inglese, frase duplicata dei dettagli regionali, titolo dell’asse troppo stretto sul telefono, codice fiscale tecnico nel richiamo principale, vecchia descrizione della barra sanitaria e specificità CSS delle colonne patrimoniali. Nessun difetto bloccante aperto nelle viste finali. Gli spazi fra righe di soglie sono stati letti e distinguibili dalle colonne vuote corrette. Le colonne dei vecchi hero esterni restano un’osservazione editoriale separata: non nascondono contenuti.

La baseline di produzione e il confronto di leggibilità sono quelli documentati nella precedente verifica della PR; non sono stati presentati come una nuova misura in questo seguito.

## Test e pertinenza

I controlli delle composizioni ricostruiscono totali e parti dagli snapshot e misurano larghezze/posizioni, senza usare il modello per il risultato atteso. I test delle percentuali negative e delle celle soppresse restano attivi. Le visite già esistenti verificano ora anche nomi leggibili, assi e geometria: nessuna nuova matrice duplicata.

Due nuovi casi browser: interazione nativa con le composizioni legacy tramite clic/Invio/Spazio e regressione del contatore delle cifre ripetute. Quest’ultimo distingue i limiti delle categorie dai valori misurati: quattro etichette 100.000 euro non sono quattro risposte, ma tre vere cifre identiche continuano a fallire. Nessuna tolleranza è stata allargata.

Le aspettative di PES-21, HOME-51, PRF-16, RIC-10/27 e VIA-26 seguono la nuova rappresentazione: numeri, fonte, flag nei dettagli e intervalli restano verificati. Il controllo del linguaggio causale esclude soltanto il nome ufficiale della categoria Eurostat che contiene “due to”. Il vecchio selettore di legenda rimosso è sostituito dai controlli della selezione sulle barre native, incluso un segnale oltre al colore.

SITO-03 aveva un dato sintetico incoerente: le missioni superavano il totale. La nuova perturbazione moltiplica tutte le misure del bilancio per lo stesso fattore, preservando identità e metadata. Il test verifica anche le tre cifre esatte della risposta aggiornata. Nessun controllo del prodotto è stato disattivato.

Prima corsa completa: 1.387 casi, 1.372 pass, 11 fail, 4 interrotti; 38 minuti inclusi lunghi arresti del browser. Corrette le aspettative obsolete e i problemi reali; tutti i casi falliti/interrotti sono stati riprovati. Il tempo include le pause e non misura il costo ordinario della suite. Corsa completa finale: **1.387 test, 1.387 pass, 0 fail, 0 interrotti, 0 skip, 0 TODO**, in **15 minuti e 12 secondi**, due worker. Ulteriori **30/30 controlli browser mirati** sul testo finale e **40/40 unitari mirati** sui casi limite. `npm run check` finale: **567 test, 567 pass, 0 fail, 0 interrotti, 0 skip, 0 TODO**; build del deploy riuscita, traduzioni mancanti `{}`, cache unica 301 e diff senza errori di whitespace. Dopo l’ultima revisione dei casi limite, le risposte per rapporti non calcolabili e gli esempi senza dati usano parole complete; i valori validi non cambiano. Le asserzioni del Viaggio verificano che il grafico contenga solo panieri disponibili, senza tollerare segnaposto.

## Controlli esterni

Nessun nuovo commit di main da integrare, nessun conflitto. Pubblicazione in un solo batch. Nessun merge o avvio e2e CI autorizzato. Il precedente check GitHub non partiva per pagamenti/limite di spesa; l’anteprima Vercel richiede login. Questi limiti restano dichiarati fino a una verifica del nuovo commit.
