# Contribuenti e IRPEF: confronto per fascia

## Modifica approvata

Implementato il mockup approvato dal proprietario dopo Arena quick con dieci concorrenti. La terza domanda di `/le-mie-tasse` confronta ora, per ciascuna fascia, la percentuale di tutti i contribuenti e la percentuale dell’IRPEF totale dichiarata. Le due barre partono dallo stesso zero; la scala comune contiene entrambe le serie (0–50% nello snapshot corrente). Totali ufficiali scritti sopra, dettaglio degli arrotondamenti nella sezione apribile. Il testo distingue l’imposta dichiarata dagli incassi.

Le percentuali conservano i denominatori ufficiali MEF. Non sono aliquote e non vengono rinormalizzate. Fonte e snapshot restano invariati: `irpef.json`, anno d’imposta 2024, dichiarazioni 2025, calcolo IRPEF per classi di reddito del MEF. L’anno delle dichiarazioni viene letto dallo snapshot. Nessun nuovo download o dominio.

## Codice e test

- Modello condiviso fra HTML statico e browser: `src/site/taxes-model.ts`.
- IT e EN aggiornati insieme; eliminati i testi dinamici non più usati, traduzioni mancanti `{}`.
- CSS circoscritto alle nuove classi `tax-share-*`, colori del sito e ruolo tipografico condiviso. Cache unica 303.
- Test del modello aggiornato per la nuova scala; restano le verifiche sui denominatori e sullo scarto MEF di 3.000 euro.
- TAS-30 verifica le cinque coppie, lo stesso zero e la stessa larghezza del tracciato, la proporzione delle dieci barre rispetto ai dati, e i dettagli. Sostituisce la verifica della cascata rimossa: non aggiunge un altro caricamento della pagina alla suite.
- Le vecchie asserzioni sui due totali disegnati e sugli offset sono state sostituite perché controllavano il disegno precedente. Rimane invariato il numero dei test.
- Revisione manuale del diff: nessuna modifica agli importi, alle classi MEF, ai dati mancanti o alle formule dei denominatori; nessun rilievo aperto su questa modifica.

## Verifiche locali

- `npm run check`: 568 test, 568 pass, 0 fail, 0 skipped, 0 todo.
- Build del deploy `npm run build` riuscita, servita da `dist` su porta 4173.
- TAS-30 mirato: 1/1 verde.
- Matrice visiva IT/EN × 390/820/1280/1440 × chiaro/scuro: 16 viste, nessun errore automatico. La scheda modificata è stata letta in tutte le 16 immagini, salvate in `verifica/irpef-pairs/cards/`.
- Avvisi di spazio: il controllo segnala alcuni intervalli fra righe e il testo con larghezza di lettura limitata. Nella scheda modificata le barre riempiono la colonna disponibile; non ci sono colonne vuote né etichette tagliate. La nota breve resta a larghezza di lettura limitata come nel resto del sito.
- Test del cittadino: domanda coerente con il menu, risposta numerica prima dei controlli, zero controlli e zero grafici nel primo schermo, zero overflow in IT e EN. L’apertura della pagina è invariata.
- CLS IT/EN a 390 telefono, 390 desktop, 1280 e rete lenta: 10/10 condizioni stampate come 0.000. Ripetizioni con ritardo dati 600 e 400 ms: altre 20/20 condizioni a 0.000.

Confronto con la produzione: 16/16 viste automatiche senza errori. La produzione contiene ancora il vecchio simulatore (3,6 schermate e 9 controlli nel primo schermo), mentre la PR ha quattro domande sui dati dichiarati (circa 7,6 schermate e nessun controllo nel primo schermo): la differenza di struttura precede questa modifica.

Suite browser completa eseguita: **1.388 casi, 1.386 pass, 2 fail**, 15m05s. I due fallimenti sono TAS-27 IT/EN: l’elenco atteso conservava il vecchio titolo. Aggiornato soltanto quel testo atteso e la corrispondente descrizione in `docs/comportamento-atteso.md`; le asserzioni sono rimaste identiche. Controlli successivi TAS-27 IT, TAS-27 EN e TAS-30: **3/3 pass**. La suite completa non è stata ripetuta dopo questa sola correzione del testo atteso. Questo rapporto riguarda la modifica IRPEF: non chiude i blocchi di merge già documentati per l’intera PR (CI e caso CLS di un’altra pagina).
