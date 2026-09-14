# Verifica del curriculum basato sulla ricerca

Data: 14 settembre 2026. Branch: `codex/dual-path-mockup-preview`.
Versione degli asset: `v206`.

## Copertura

Le 14 pillole predefinite seguono domande e obiettivi in
`src/site/learning/curriculum.ts`. Ogni percorso ha due casi facoltativi,
feedback specifici, un criterio da riusare e una domanda di richiamo.
Pensioni, potere d’acquisto, debito, Europa e sanità includono nuove prove
ufficiali; le altre pillole spiegano responsabilità, definizioni e verifica
delle affermazioni. I builder precedenti forniscono ancora confronti utili.

La home presenta cinque fatti con grafici e collegamenti sia alla spiegazione
sia ai dati. Il catalogo didattico segue tre bisogni del lettore. Il percorso
dati conserva i gruppi del registro di navigazione, con 13 pagine tematiche e
il catalogo delle fonti. Sanità è accessibile in entrambi i percorsi.

## Dati e controlli

- `npm run sync:civic-evidence`: eseguito il 14 settembre, sette serie
  Eurostat scaricate e validate, con filtri, unità, aggiornamento e note di qualità.
- `npm run sync:published-evidence`: eseguito il 14 settembre; entrambi i
  PDF ufficiali corrispondono agli SHA-256 delle trascrizioni revisionate.
- RGS: controllate anche visivamente le pagine PDF 10, 24 e 40, corrispondenti
  alle pagine stampate 4, 18 e 34. ISTAT: pagina PDF 8, stampata 6.
- `npm run check`: compilazione, tipi, lint, formato, controllo delle
  eccezioni e 207 test superati.
- `npm run build`: pacchetto statico destinato a Vercel, inclusi nuovi moduli,
  CSS, snapshot e pagine Sanità IT/EN.

Le verifiche numeriche coprono anni comuni, dati mancanti, propagazione dei
nuovi valori nelle risposte della home, rapporti pensionistici lordi e netti,
conversione milioni/miliardi, B9 + interessi e note di qualità. I test di sync
rifiutano unità o filtri diversi, duplicati, domini non ufficiali e PDF cambiati.
I controlli di navigazione, traduzione e manifest includono Sanità.

## Browser

Server locale del worktree, Node 24.18, browser integrato Codex.
Larghezze 390, 820 e 1280 px, altezza 844 px.

- 168 combinazioni per le pillole: 14 percorsi × 2 lingue × 2 temi × 3 larghezze.
- 168 combinazioni per le viste dati, con la stessa matrice.
- 12 combinazioni della home; inoltre passaggio fra home didattica e
  catalogo dati in IT/EN alle tre larghezze.

In ciascuna combinazione sono stati verificati nel DOM il titolo principale
visibile, l’assenza di scorrimento orizzontale, gli avvisi di errore e le
dimensioni dei nuovi controlli. Nessuna anomalia rimane nella matrice finale.
Nessun errore console rilevato durante il controllo.

La verifica visiva tramite screenshot ha coperto il primo schermo di tutte le
pillole in entrambe le lingue e nei due temi, distribuendo le larghezze fra le
pagine; home e nuova pagina dati Sanità sono state viste a tutte e tre le
larghezze nelle quattro combinazioni di lingua e tema. Sono stati controllati
anche grafici dei cinque capitoli della home, diagramma contributivo, casi con
feedback, confronto pensionistico, tabelle e note di metodo.
La matrice DOM completa non equivale a una revisione visiva di ogni punto di
ogni pagina a ciascuna dimensione.

Interazioni verificate:

1. Il 10% più ricco selezionato illumina il 60,4% dei 100 cubetti; il valore e
   la descrizione accessibile cambiano insieme.
2. Un’alternativa errata nel caso pensionistico riceve una spiegazione
   specifica, senza bloccare la lettura.
3. Il confronto pensionistico 2040 netto mostra 67,5% e 73,4%. Scelta e
   feedback restano presenti passando ai dati e tornando alla pillola.
4. La tabella pensionistica permette di passare a 2070 netto: 64,3% e 73,2%,
   con età, durata contributiva e versione del modello dichiarate.
5. Cambiare da bisogni di cure non soddisfatti a mortalità trattabile cambia
   anche anno, unità, definizione e fonte: Italia 61,9 per 100.000, 2023.
6. Il collegamento sul potere d’acquisto apre la tabella 100 / 91,4 in inglese;
   quello sul debito porta agli interessi delle intere amministrazioni pubbliche.
7. La home dati nasconde i capitoli e apre i collegamenti con `?vista=dati`;
   tornando a Voglio capire ricompare il curriculum.

Correzioni emerse dalla verifica: titolo della ricchezza eliminato dal render,
collegamenti lingua Sanità, nota/fonte non montate nelle nuove tabelle,
dimensioni di alcuni controlli, intestazione della tabella delle carriere,
titoli principali mancanti in tre viste dati e collegamento ai nuovi saldi del
debito. Tutte ricontrollate dopo la correzione.

## Limiti dichiarati

La ricerca orienta le domande; non misura la frequenza di ogni paura e non
dimostra l’efficacia didattica del sito. Non sono stati condotti test di
apprendimento con lettori.

Lo scenario pensionistico è quello RGS 2025: include la legge di bilancio 2025,
esclude quella del 2026. Non è una previsione personale aggiornata al 2026.
I punti pubblicati non sono interpolati. Il sync dei PDF verifica documenti
revisionati, ma non cerca nuove edizioni e non estrae automaticamente le tabelle.
Le retribuzioni contrattuali reali non equivalgono al netto di ogni lavoratore.
Questi limiti sono visibili anche nelle pagine, accanto ai dati.

## Aggiornamento del grafico pensioni, v207

La prima sezione, “Che cosa succede se continuiamo su questa strada?”, mostra
ora dieci colonne verticali per i punti quinquennali RGS 2025–2070. Asse da zero
a 20% del PIL, massimo pubblicato del 2040 in evidenza, nessuna interpolazione.
La tabella facoltativa conserva tutti i valori esatti e la nota sullo scenario
resta accanto al grafico.

Verifica visiva del grafico in tutte le 12 combinazioni: IT/EN, chiaro/scuro,
390/820/1280 px. Anni e valori principali leggibili, nessuna etichetta
sovrapposta o scorrimento orizzontale osservato. Apertura della tabella con
Invio verificata in entrambe le lingue; dieci righe con valori corrispondenti
allo snapshot. La tabella aperta rimane tale passando ai dati e tornando alla
pillola. Collegamenti lingua verificati. Nessun errore o avviso console.

`npm run check`: tutti i passaggi verdi, 207 test superati.
`npm run build`: 133 asset pubblicati nella directory di build.
