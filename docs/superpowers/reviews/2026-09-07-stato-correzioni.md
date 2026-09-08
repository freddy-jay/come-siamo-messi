# Stato delle correzioni della critica di design

Riferimenti: `docs/superpowers/reviews/2026-09-07-critica-design.md` (rapporto) e `.json` (470 rilievi confermati su 13 pagine e 52 grafici), del 2026-09-07.
Aggiornato il 2026-09-08, dopo la conversione a TypeScript (PR #8).

> **I numeri di riga del rapporto non valgono più.** Le citazioni tipo `app.js:1710` puntano al `public/app.js` di prima della PR #8, che non esiste più: il codice del sito vive in `src/site/**/*.ts` e i `.js` sotto `public/` sono output di `npm run build:site`. Per ritrovare un rilievo si cerca il nome della funzione (`mountCategoryBars`, `mountPlayground`, `renderSankey`) dentro `src/site/`, non la riga.

## Fatto

Tutte e tredici le pagine sono state riviste e unite in PR #6 (`fix(design): correzioni della critica di design, Italia azzurra nei confronti`).

**Componenti condivise** (i tredici problemi ricorrenti): micro-etichette sopra la soglia di contrasto AA; cursore degli anni con `aria-valuenow`, `aria-valuemin` e `aria-valuemax`; barre categoriali scegliibili da tastiera; fondo scala delle barre pari al totale; importi leggibili sotto i 520 px; comandi da 44 px; selettori a una colonna sul telefono; nomi dei governi in verticale nelle fasce strette; pastiglie di legenda che spengono invece di cancellare; linee di struttura continue; tabelle europee con intestazione agganciata.

**L'Italia è azzurra nei confronti fra paesi**: `#0066cc`, il blu primario "Blu Italia" del design system della pubblica amministrazione, linea più spessa e sempre sopra le altre. I colori dei paesi vengono da una mappa unica in `src/site/europe-model.ts`, quindi lo stesso paese ha lo stesso colore su ogni pagina. Il verde `#164f36` resta il colore del sito dove non ci sono altri paesi, e nessun numero prende il colore di una serie.

**Pagine corrette**: index, previsto e speso, le mie tasse, pensioni, debito pubblico, ricchezza, regioni, europa, lavoro, crescita, pressione fiscale, redditi, catalogo.

**Icona**: `public/favicon.png` rigenerata con gli angoli trasparenti (erano bianchi nella barra delle schede) e nuovo `public/apple-touch-icon.png` opaco per iOS.

**Home**: la scheda "Un dato, tanti anni" apre sulle spese finali invece che sul saldo netto.

**Colori centralizzati** (era il punto 1 della lista "Da fare", chiuso nella PR #8). Il blocco `:root` di `public/styles.css` è l'unica fonte; `src/site/theme.ts` lo legge una volta con `getComputedStyle` ed esporta l'oggetto congelato `THEME`, che i moduli importano staticamente. `test/theme.test.ts` impedisce esadecimali e `rgba()` fuori da `:root` e da `theme.ts`, controlla che ogni variabile letta da `theme.ts` esista in `:root` e che nessuna tinta si ripeta in `styles.css` fuori da `:root`.

## Da fare

1. **Giudizio estetico sulla palette dei paesi.** Passa il validatore per il daltonismo ma non è stata sottoposta a una critica di design. Vincolo emerso dalla ricerca: con sette linee contemporanee su fondo chiaro, su 4845 combinazioni provate ne passano solo due, entrambe cupe. Con tre paesi invece di cinque le combinazioni promosse diventano dieci e si possono usare tinte vive.
2. **Rilievi che restano nelle componenti condivise**, segnalati dagli agenti e non applicati per non cambiare cinque pagine insieme: `role="tab"` senza `role="tabpanel"` né frecce in `mountPlayground` (`src/site/app/playground.ts`); `aria-live` sull'intera scheda invece che sui soli numeri; raggio delle barre arrotondato anche sul lato zero in `mountCategoryBars` (`src/site/app/charts.ts`); zona di tocco alta 24 px dentro righe da 52 px; il rosso della selezione uguale al rosso che altrove significa valore negativo.
3. **Proposte di ridisegno**, da decidere e non applicate: mazzo di domande al posto dei due menu su europa, serie storiche per detentore sul debito, media mobile sugli inattivi, secondo pannello per la simulazione sulle case.
4. **Rilievi esclusi perché richiedono dati nuovi**: nessuno degli agenti ne ha trovati di applicabili senza toccare gli snapshot.

## Come lavorare qui

- Il codice del sito si scrive in `src/site/`; sotto `public/` si toccano solo `.html`, `.css` e `data/*.json`. I `.js` in `public/` sono generati e in `.gitignore`.
- Ogni testo nuovo o cambiato va in `` t`…` `` con la traduzione in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`), e le chiavi orfane vanno rimosse o i test falliscono.
- `npm run check` deve restare verde, e dopo ogni modifica a `src/site/` o a `public/styles.css` va alzato il `?v=` di tutte le pagine, italiane e inglesi.
