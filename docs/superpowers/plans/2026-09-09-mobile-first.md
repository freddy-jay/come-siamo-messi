# Piano: ridisegno mobile first (handoff UX del 9 settembre 2026)

Fonte: `UIUX feedback request.zip` → `design_handoff_mobile_first_redesign/` (Report UX completo,
Audit UX mobile, Mockup pagine, Guida alle immagini + `img/*.png`).
Branch: `claude/uiux-feedback-implementation-1ec3b3`. Un commit per fase, `npm run check` verde
e verifica visiva a 390/820/1280 px nei due temi prima di ogni push.

## Obiettivo

Far esplorare di più (aprire una voce, cambiare anno, visitare una seconda pagina) a chi arriva da
LinkedIn e Reddit, per il 70% da telefono. Diagnosi: il primo schermo non porta numeri, l'anno è un
`<select>` da tre tocchi, il dettaglio si apre lontano dalla riga toccata, dodici pagine stanno in un
hamburger solo.

## Decisioni prese con l'autore (9 settembre 2026)

1. **Tab di modo per grafico.** Ogni scheda ha la sua riga di tab di testo, nello stesso punto (sopra
   al grafico): un tocco cambia lettura. La tab `Euro di oggi` resta agganciata allo stato globale
   `AppState.valueMode`, così la scelta vale su tutte le pagine e non va rifatta scheda per scheda.
   Le tab sostituiscono `.value-switch`, `.unit-switch` e `.view-switch`.
2. **`Confronta due anni` solo da 992 px in su.** Sotto resta il trascinamento, che già funziona: la
   barra sopra al grafico sul telefono resta con i soli chip degli anni.
3. **Debito: una scheda `Com'è fatto` con tre tab** `Forma · Chi lo possiede · Durata` sopra una sola
   barra 100% con righe di legenda. Le tre schede separate di oggi spariscono dalla griglia.
4. **Commit e push a ogni fase**, sul branch, dopo `npm run check` verde.

## Vincoli del repo che il handoff non ripete

- Nessun esadecimale, nessun `rgba()`, nessun `white` fuori dai due blocchi colore di
  `public/styles.css` e da `src/site/theme.ts` (`test/theme.test.ts`).
- Ogni testo nuovo in `` t`…` `` più la voce inglese in `src/site/i18n/en.ts`
  (`node scripts/i18n-keys.ts --missing`); ogni modifica al markup statico va rispecchiata in
  `public/en/` (`test/i18n.test.ts`, `test/static-nav.test.ts`).
- Le misure delle cifre stanno in `:root` come `--type-answer` / `--type-figure`
  (`test/type-scale.test.ts`): nessun componente si scrive il suo `clamp()`.
- Identificatori in inglese, copia in italiano; niente stato mutabile a livello di modulo (lo stato
  viaggia in `AppContext`).
- `?v=` alzato in tutte le pagine IT ed EN dopo ogni modifica a `src/site/` o `styles.css`.
- Bersagli ≥ 44 px: il chip `Confronta due anni` del mockup è 36 px, lo portiamo a 44 px di altezza
  minima (deroga dichiarata rispetto al mockup, in linea con AGENTS.md).

## Fase 1 — Comandi condivisi (nessun cambio di contenuto)

File: `src/site/app/charts.ts`, `src/site/app/playground.ts`, `src/site/app/state.ts`,
`public/styles.css`, più i punti di innesto nelle pagine che oggi usano un `<select>` dell'anno.

- **Chip degli anni** (`mountYearScrubber`) al posto di ogni `<select>` dell'anno:
  `public/index.html#account-year`, `public/analisi.html#analysis-year`,
  `src/site/europe.ts` `data-control="year"`, i controlli anno di `playground.ts`.
  Riga di chip da 44 px, raggio 80 px, `‹` e `›` da 44 px ai lati, l'anno scelto pieno
  `--ink`/`--on-selected`. La riga si disegna **una volta sola** e poi cambia classe e
  `aria-pressed`: le schede si ridisegnano a ogni movimento del puntatore sul grafico
  (`updateAxisPointer` → `onSelectYear`) e riscrivere il markup ruberebbe il fuoco al chip appena
  premuto. L'anno scelto è sempre visibile: la riga scorre con `scrollIntoView({inline: "end"})`
  sul chip attivo, non basta `justify-content: flex-end`.
- **Tab di modo** (`mountModeTabs`): tab di testo 14px/700, l'attiva con
  `border-bottom: 2px solid var(--primary)`, sopra al grafico. Sostituisce `.value-switch`,
  `.unit-switch`, `.view-switch`. La tab `Euro di oggi`, dove c'è denaro, scrive
  `AppState.valueMode`.
- **Chip `Confronta due anni`** (≥ 992 px), `aria-pressed`, entra nella modalità confronto già
  esistente (`ctx.chartCompare`); il trascinamento resta su ogni larghezza.
- **Anno e valore selezionati scritti sopra la tela**, aggiornati con `textContent` (mai
  ridisegnando il nodo).
- **Altezze per larghezza**: 240 px sotto 576, 300 px fino a 991, 360 px sopra; eccezione le 21 barre
  di `/regioni`. ECharts legge l'altezza del contenitore all'init: al cambio di breakpoint serve
  `chart.resize()` (verificare cosa fa già `charts.ts` sul `resize`).
- **Stato nell'URL** con `history.replaceState`: `?anno=&modo=&voce=`, accanto ai parametri già usati
  (`detail`, `child`, `leaf`, `scene`, `analysis`).

## Fase 2 — Home e Le mie tasse

`public/index.html`, `src/site/app/home.ts`, `src/site/app/tax-receipt.ts`.

- Hero: via `#hero-intro` e `.home-mobile-explore`; al loro posto il carosello delle domande
  (card 326 px, `scroll-snap`, indicatori da `IntersectionObserver`, mini grafico ECharts 90 px).
  Da 992 px diventa una griglia a tre colonne.
- `.account-ledger` componente principale su ogni larghezza; le righe si aprono **in loco**
  (`aria-expanded`, `max-height` 200 ms, una sola aperta per volta) con sottovoci e sparkline;
  `#sankey-detail` non compare più sotto la lista sul telefono. Sankey dietro
  `Vedi come diagramma` sotto 992 px, a destra (.66) sopra.
- Bolle `.data-bubble` → barre divergenti `.driver-track`, prima riga selezionata.
- `.next-grid` con 11 card → sei righe da 52 px in tre gruppi + `Tutte le 11 domande`.
- `.account-source-note`: una frase visibile + `<details>` "Come leggere questi numeri".
- Le mie tasse: reddito precompilato con la classe mediana di `income.json`, scontrino visibile
  subito, blocco risposta sopra la lista, chevron su ogni riga, `€` e `%` alla stessa misura.

## Fase 3 — Navigazione

`src/site/app/nav.ts`, blocco `@media (max-width: 991px)` di `public/styles.css`, le 13 pagine IT e
le 13 EN, `test/static-nav.test.ts`.

- Pannello: ricerca in cima, tre gruppi come righe da 56 px con il conteggio, aperto solo il gruppo
  della pagina corrente, voci su una riga.
- Ricerca client-side da 2 caratteri, senza accenti né maiuscole, su titolo + domanda + hint +
  sinonimi dichiarati in `NAV_LINKS`; max 6 risultati.
- Barra in basso fissa sotto 992 px (64 px, quattro voci), `padding-bottom: 64px` sul body;
  nascosta quando la tastiera virtuale è aperta (`visualViewport`).
- `lavoro` passa nel gruppo `confronti` accanto a crescita e pressione-fiscale. Passo meccanico che
  tocca 26 file statici più le due griglie della home e il test: adatto a una passata `sed` con
  verifica, non a giudizio.

## Fase 4 — Schede pagina per pagina

Ordine del report: Pensioni, Debito, Ricchezza, Redditi, Regioni, Europa, come-va ×3,
Previsto e speso. Ogni pagina: blocco risposta sotto l'h1, chip anni condivisi, select con ≤ 5 voci
→ chip, legende come righe (pallino, nome, valore mono, quota), niente etichette dentro le fette
sotto 992 px, altezza grafico 300 px sotto 992 px.

## Fase 5 — Condivisione e misura

URL con lo stato ovunque, `Condividi` nel piede di ogni scheda (`navigator.share` con copia
dell'URL come ripiego), una OG image per pagina (script in `scripts/`), quattro eventi Vercel
Insights: `anno_cambiato`, `voce_aperta`, `seconda_pagina`, `reddito_inserito`.

## Aperto

- Intervallo dello sparkline nella riga del conto: proposta dal 2003 come il grafico storico, con la
  variazione scritta accanto.

## Stato al 10 settembre 2026

Le cinque fasi sono a terra sul branch `claude/uiux-feedback-implementation-1ec3b3`, un commit per
passo, `npm run check` verde a ogni push (172 test).

| Fase | Fatto |
| --- | --- |
| 1 · Comandi condivisi | Chip degli anni al posto di tutti e nove i `<select>` dell'anno (home, analisi, pensioni, debito, ricchezza, anomalie, classifica europea); `.mode-tabs` al posto di `.value-switch`, `.unit-switch` e `.view-switch`; chip `Confronta due anni` da 992px; anno e valore scritti sopra la tela; `--chart-height` 240/300/360. |
| 2 · Home e Le mie tasse | Carosello delle domande con grafico vero per scheda; righe del conto che si aprono in loco con sottovoci e sparkline; libro mastro principale a ogni larghezza, sankey a destra da 992px; bolle → barre divergenti; undici card → sei righe in tre gruppi; nota del conto in `<details>`; scontrino precompilato con la classe mediana, blocco risposta, chevron. |
| 3 · Navigazione | Gruppi chiusi con il conteggio, solo il corrente aperto; ricerca con sinonimi; barra fissa in basso; `/lavoro` fra i confronti. |
| 4 · Schede | Blocco risposta condiviso su pensioni, debito, ricchezza, redditi, regioni, previsto-e-speso; governi come chip; debito con tre tab su una barra sola; mazzo di ricchezza a due colonne con "Altre 3 domande"; redditi una fascia d'età alla volta sotto 768px; menu con ≤5 voci → chip. |
| 5 · Condivisione | `Condividi` nel piede di ogni scheda, `?anno=` scritto e ripreso dall'URL, quattro eventi Vercel. |

### Non fatto, con la ragione

- **Una OG image per pagina.** Il numero cambia a ogni `npm run sync` e una PNG statica diventerebbe
  falsa senza che nessuno se ne accorga. Ogni pagina ha già `og:title` e `og:description` propri.
- **`/regioni` desktop a due colonne.** Vuol dire riscrivere le tre scene di `regioni.ts`, che oggi si
  sostituiscono nello stesso palco. Le 21 barre restano l'eccezione dichiarata all'altezza dei grafici.
- **Etichette corte delle tab di modo** (`Miliardi · % del PIL · Euro di oggi`). Rinominarle
  desincronizzerebbe la prosa che le cita, e la regola di casa vuole il denominatore scritto sul
  pulsante (`In % delle spese finali`, non `%`).
