# Verifica del sistema di pillole

Verifica locale del 13 settembre 2026, nel worktree del branch
`codex/dual-path-mockup-preview`. La PR di riferimento è la 25.

## Copertura della specifica

- Home con un fatto dallo snapshot, due ingressi e tutti i temi di `NAV_LINKS`;
  il catalogo delle fonti ha un ingresso aggiuntivo.
- 13 pillole, 40 lezioni distinte. Ogni pillola contiene almeno un confronto
  modificabile, un indice libero e l'accesso immediato ai dati completi.
- Tutti i passi sono stati aperti dal browser, iniziando dall'ultimo per
  verificare l'assenza di blocchi. Ogni selettore disponibile è stato cambiato:
  risposta e confronto si aggiornano, senza overflow.
- Tutte le 13 viste dati sono state aperte dalle lezioni. Nessun avviso di
  errore nei caricamenti normali. I grafici usano SVG, non canvas.
- Home e prima lezione di ogni pillola osservate a 390, 820 e 1280 px,
  in italiano e inglese, nei temi chiaro e scuro. Nessuno scorrimento
  orizzontale rilevato; etichette, selettori e navigazione leggibili.
- Verifiche aggiuntive della vista dati su desktop e telefono: selezione anno
  dei conti, entrate/spese dell'esecuzione, misura del debito, scheda di
  finanziamento delle pensioni, anno delle regioni, voce del confronto europeo,
  governi di lavoro/crescita/pressione fiscale e filtri del catalogo.
- Moduli personali verificati con valori di esempio: reddito imponibile di
  40.000 euro aggiorna l'IRPEF a 10.400; reddito dichiarato di 30.000 euro e
  fascia 25–44 anni produce l'intervallo 76,7–87,8%, senza interpolare.
  Il selettore della ricchezza aggiorna la misura per famiglia.
- Link diretto alla terza lezione, cambio vista, indietro/avanti e cambio lingua
  conservano il passo. Il confronto resta in memoria durante la visita.
  Il link al JSON dello snapshot e il pannello fonti sono accessibili.
- `/#andamento` porta a `/conti?vista=dati#andamento`.
- Errore HTTP 503 simulato con un proxy locale separato: messaggio della
  pillola e della vista dati visibili, menu e tema utilizzabili. Rimossa la
  simulazione, la pillola si carica correttamente. Gli snapshot non sono stati
  modificati. I soli errori di console osservati sono quelli della simulazione.
- Cambio tema dopo il caricamento dei dati, dalla vista lezioni, seguito dal
  ritorno ai dati: i grafici europei conservano dimensioni corrette.

## Revisione dei contratti

I builder sono puri e leggono gli snapshot attraverso le guardie esistenti.
I test coprono il registro completo, null, segni, conversioni, riconciliazione
delle spese e classi MEF. Le note distinguono dati ufficiali, elaborazioni,
perimetri contabili e osservazioni provvisorie. Le barre degli intervalli
mostrano solo l'intervallo possibile; la scala è comune ai confronti.

L'integrazione conserva gli strumenti delle pagine precedenti, spostando i
conti dalla home a `/conti`. Gli output JavaScript del nuovo modulo sono
ignorati da Git e inclusi nel manifest di pubblicazione. Le traduzioni, i cloni
HTML, i metadati e la documentazione sono aggiornati.

## Ripetere i controlli

`npm run check` esegue build del sito, tipi, lint, formattazione, controllo
delle escape e test. `npm run build` verifica il pacchetto degli asset per
Vercel. La matrice visiva riguarda le pagine e non ogni combinazione di ogni
filtro disponibile. I confronti non sono salvati in modo permanente.

La disponibilità della preview remota va verificata sui check GitHub della
PR. La protezione di accesso Vercel rimane quella del progetto.

## Esito della pubblicazione

Il commit applicativo `76d2ea9` è stato pubblicato nella
[PR 25](https://github.com/freddy-jay/come-siamo-messi/pull/25).
`npm run check` passa con 180 test, senza skip; `npm run build` produce 114
asset. Entrambi i job GitHub e il deploy Vercel del commit sono riusciti.
L'accesso alla preview è stato provato: Vercel richiede il login del progetto,
quindi la verifica grafica descritta sopra riguarda il server locale.
