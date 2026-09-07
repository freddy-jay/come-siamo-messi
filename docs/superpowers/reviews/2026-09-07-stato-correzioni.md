# Stato delle correzioni della critica di design (2026-09-07)

Riferimenti: `docs/superpowers/reviews/2026-09-07-critica-design.md` (rapporto) e `.json` (470 rilievi confermati su 13 pagine e 52 grafici).
Branch: `claude/critica-design`, PR #6 impilata su `claude/menu-redditi-italia-regioni` (PR #5).

## Fatto

Tutte e tredici le pagine sono state riviste e unite nel branch. `npm run check` verde (126 test), `node scripts/i18n-keys.mjs --missing` stampa `{}`, versione degli asset alzata a `?v=133`.

**Componenti condivise** (i tredici problemi ricorrenti): micro-etichette sopra la soglia di contrasto AA; cursore degli anni con `aria-valuenow`, `aria-valuemin` e `aria-valuemax`; barre categoriali scegliibili da tastiera; fondo scala delle barre pari al totale; importi leggibili sotto i 520 px; comandi da 44 px; selettori a una colonna sul telefono; nomi dei governi in verticale nelle fasce strette; pastiglie di legenda che spengono invece di cancellare; linee di struttura continue; tabelle europee con intestazione agganciata.

**L'Italia e' azzurra nei confronti fra paesi**: `#0066cc`, il blu primario "Blu Italia" del design system della pubblica amministrazione, linea piu' spessa e sempre sopra le altre. I colori dei paesi vengono da una mappa unica in `public/europe-model.js`, quindi lo stesso paese ha lo stesso colore su ogni pagina. Il verde `#164f36` resta il colore del sito dove non ci sono altri paesi, e nessun numero prende il colore di una serie.

**Pagine corrette**: index, previsto e speso, le mie tasse, pensioni, debito pubblico, ricchezza, regioni, europa, lavoro, crescita, pressione fiscale, redditi, catalogo.

**Icona**: `public/favicon.png` rigenerata con gli angoli trasparenti (erano bianchi nella barra delle schede) e nuovo `public/apple-touch-icon.png` opaco per iOS.

**Home**: la scheda "Un dato, tanti anni" apre sulle spese finali invece che sul saldo netto.

**Una regressione nostra, chiusa**: il fondo scala portato al totale faceva finire l'importo sopra il nome della voce a 390 px, con risultati come ")0,0%" su "Banche italiane".

## Da fare

1. **Centralizzare i colori.** Oggi ci sono circa 350 valori scritti a mano fra `public/styles.css` e i moduli JS, con 85 tinte diverse nel solo CSS e due grigi quasi identici gia' in circolazione (`#cad3c9` e `#cbd4ca`). Proposta: il blocco `:root` di `styles.css` come sola fonte, un `public/theme.js` che lo legge una volta all'avvio con `getComputedStyle`, e un test che impedisce esadecimali sparsi nei moduli.
2. **Giudizio estetico sulla palette dei paesi.** Passa il validatore per il daltonismo ma non e' stata sottoposta a una critica di design. Vincolo emerso dalla ricerca: con sette linee contemporanee su fondo chiaro, su 4845 combinazioni provate ne passano solo due, entrambe cupe. Con tre paesi invece di cinque le combinazioni promosse diventano dieci e si possono usare tinte vive.
3. **Rilievi che restano nelle componenti condivise**, segnalati dagli agenti e non applicati per non cambiare cinque pagine insieme: `role="tab"` senza `role="tabpanel"` ne' frecce in `mountPlayground`; `aria-live` sull'intera scheda invece che sui soli numeri; raggio delle barre arrotondato anche sul lato zero in `mountCategoryBars`; zona di tocco alta 24 px dentro righe da 52 px; il rosso della selezione uguale al rosso che altrove significa valore negativo.
4. **Proposte di ridisegno**, da decidere e non applicate: mazzo di domande al posto dei due menu su europa, serie storiche per detentore sul debito, media mobile sugli inattivi, secondo pannello per la simulazione sulle case.
5. **Rilievi esclusi perche' richiedono dati nuovi**: nessuno degli agenti ne ha trovati di applicabili senza toccare gli snapshot.

## Come lavorare qui

- Conflitti attesi in coda a `public/styles.css` e `public/i18n/en.js`: si risolvono come unione dei due lati. `en.js` ha fine riga CRLF e vuole una virgola sola fra le due liste.
- Ogni testo nuovo o cambiato va in `` t`…` `` con la traduzione in `public/i18n/en.js`, e le chiavi orfane vanno rimosse o i test falliscono.
- `public/app.js` non e' piu' in lavorazione: una PR che lo divide in moduli puo' partire da qui.
