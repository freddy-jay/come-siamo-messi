# Pillole con scelte visibili e grafici reattivi

**Obiettivo:** ridurre il testo iniziale e mostrare subito l'effetto della
selezione. Il lettore comune mostra una domanda per volta, accessibile in
qualsiasi ordine. Pensioni riceve un confronto temporale e un esperimento
numerico completo; nessun blocco o punteggio.

**Architettura:** conservare il DOM delle sezioni e le scelte durante la visita,
mostrando solo la sezione selezionata da `passo`. `LessonFrame` rimane l'unità
di confronto: scelta, risultato, grafico, periodo e ipotesi cambiano insieme.
I dati restano raggiungibili con `vista=dati`. Nessuna nuova dipendenza.

**Scelte di contenuto (Astra):**

- Domanda, risposta breve e grafico sono visibili; spiegazioni, metodo e casi
  sono apribili. Il menu e precedente/successiva non dipendono da risposte.
- Fino a sei confronti: opzioni visibili. Oltre sei: selettore compatto.
  Diagrammi di meccanismo: selezione di una fase, dettaglio contestuale.
- Pensioni, futuro: scegliere un anno evidenzia il punto ufficiale e aggiorna
  il confronto con il primo anno, in punti percentuali. Non cambiano le ipotesi RGS.
- Pensioni, demografia: scegliere l'anno cambia il numero di persone di 65+
  rispetto a 100 persone di 15–64 anni. Non sono pensionati e lavoratori.
- Pensioni, scelte: esempio fittizio, 8 contribuenti versano 10 ciascuno;
  5 pensionati ricevono 20 ciascuno. Mancano 20 unità.
  Dieci contribuenti chiudono il divario; 12,5 per contribuente lo chiudono;
  16 per pensionato lo chiudono; 20 di altre entrate lo chiudono.
  Una persona che passa da pensionata a contribuente porta a 9 contribuenti
  e 4 pensionati: 90 entrate, 80 uscite. La semplificazione e il costo
  distributivo di ogni opzione restano visibili. Non è una previsione italiana.
- RGS 2025, esclusione della legge di bilancio 2026, carriere teoriche e
  denominatori restano visibili in forma breve, con il metodo completo apribile.

## Lavoro e verifica

- [x] Test su builder pubblico: differenza di finanziamento e sei opzioni;
  nessuna modifica dei punti RGS; osservazioni demografiche dal dataset.
- [x] `pension-experiment.ts`: calcoli e contenuto del modello didattico.
  `research-courses.ts`: confronto temporale e collegamento al modello.
- [x] `types.ts` / `reader.ts`: evidenza del punto selezionato, didascalie,
  nota breve, opzioni, dettaglio e navigazione senza cancellare stato.
- [x] `public/learning.css`: impaginazione compatta e stati selezionati,
  focus visibile, movimento ridotto e temi. Worker leggero solo su CSS.
- [x] Traduzioni EN, manifest e cache version aggiornata; documentazione.
- [x] Test mirati, `npm run check`, `npm run build`; browser IT/EN,
  chiaro/scuro, 390/820/1280. Opzioni cambiano grafico e risposta, stato
  conservato fra sezioni/dati, Back e tastiera.

Verifica: 210 test superati, build di 134 asset. Copertura e limiti della
verifica visiva in `docs/verification-2026-09-14-research-curriculum.md`, v209.
Pubblicazione autorizzata nello stesso branch della PR 25, senza merge.
