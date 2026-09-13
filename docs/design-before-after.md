# Riordino del design: consegna PR #24

Implementazione e documento verificati il 13 settembre 2026. Commit e push
autorizzati sul branch `claude/anatomia-condivisa-redesign-03a922`.
Il merge della [PR #24](https://github.com/freddy-jay/come-siamo-messi/pull/24)
resta all'utente; il goal non è concluso finché manca la verifica del merge.

## Versioni e copertura

- Prima: `5341dd758a156c870005c0d1366e86b3c03fcf5c`.
- Dopo, codice applicativo: `9ee184ee83a355aa90fbac2f2067882453656a31`.
- Chromium 153.0.8010.12, scala dispositivo 1; gli stessi 15 snapshot JSON.
- 390 × 844, 820 × 1180 e 1280 × 900 px; temi chiaro e scuro.
- 13 pagine IT/EN: Home, Pensioni, Debito pubblico, Ricchezza, Le mie tasse,
  Redditi, Regioni, Europa, Lavoro, Crescita, Pressione fiscale, Previsto e speso,
  Catalogo. Analisi legacy è verificata solo in italiano.
- 162 coppie dello stato iniziale, con primo schermo e pagina completa.
- 27 coppie aggiuntive di anno storico, rivalutazione e link condiviso,
  in italiano e tema chiaro.
- 48 prove solo dopo: pannello anni, confronto, NIC mancante e distribuzione
  incompleta. Sono esplicitamente distinte dalle coppie prima/dopo.

## Risultato

La risposta precede i controlli; dettagli, fonti e metodo restano raggiungibili.
Card e grafici si adattano al contenuto e alla larghezza. Gli anni recenti offrono
un accesso rapido; lo storico completo e il confronto sono disponibili su richiesta.
Link, anno, misura e stato monetario sopravvivono al cambio lingua.
Il sito conserva carosello e interazioni semplici per favorire la curiosità.

## Documenti consegnati

Gli artefatti sono in `output/design-before-after/` nel checkout principale
del repository, non nella directory del worktree:

- `report.html`: filtri per pagina, lingua, tema e risoluzione, originali collegati.
- `report.pdf`: 1.112 pagine, circa 150 MiB; pannelli consecutivi alla stessa scala.
- `manifest.json`: versioni, input, copertura, hash e limiti.
- `before/` e `after/`: immagini e metadati originali, 876 PNG verificati.
- `report-qa/final-verification.json`: hash finali e controlli del documento.

L'HTML è il percorso consigliato per consultare i confronti. PDF e screenshot
restano artefatti locali e non entrano nella distribuzione del sito.
Il commit di consegna modifica soltanto documentazione: le catture restano
riferite al commit applicativo sopra indicato.

## Verifiche e limiti

`npm run check` superato, inclusi 180 test; `npm run build` superato,
108 asset; `node scripts/i18n-keys.ts --missing` restituisce `{}`.
La matrice browser finale copre 162 combinazioni: nessun errore JavaScript,
overflow di pagina, controllo sotto 44 px o testo SVG fuori dai bordi rilevato.
I driver nel repository verificano stato condiviso, inflazione, confronto,
anni, navigazione e comportamenti delle pagine.

La revisione visiva copre i layout delle pagine e le correzioni; gli stati espansi
e i pannelli del PDF sono campionati. Non equivale a test di usabilità con visitatori
né a una prova di ogni combinazione possibile. Il documento HTML supera 162
selezioni dei filtri; il PDF ha copertura strutturale completa e segnalibri verificati.

Caricamento JS locale ridotto fra `1ff37b7` e cache 216: tasse −72,0%,
Redditi −74,2%, Catalogo −74,8%, Europa −21,8% di byte decodificati.
Sono misure senza cache né throttling, non Core Web Vitals.
La misura Vercel è stata scartata perché il deployment protetto rimandava al login:
la lentezza segnalata resta da verificare con accesso autenticato.

CI pull request, CI push e Vercel risultano verdi sul commit applicativo.
Dopo il push della documentazione verificare anche il nuovo commit.
Dopo il merge dell'utente verificare commit integrato e controlli remoti;
eventuale lavoro residuo prosegue sullo stesso branch, incorporando il primario
aggiornato senza riscrivere la storia o ripubblicare modifiche già integrate.
