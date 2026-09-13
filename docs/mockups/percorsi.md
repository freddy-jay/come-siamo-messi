# Anteprima dei due percorsi

Indirizzo nella preview Vercel: `/mockups/percorsi`.

Questa pagina pubblica il mockup italiano approvato per la revisione del design.
La home del sito resta quella esistente. L'anteprima è autonoma, ha `noindex,
nofollow` e non entra nella navigazione o nella sitemap delle pagine pubblicate.
La traduzione inglese e l'integrazione con l'app appartengono alla successiva
implementazione del prodotto.

## Cosa si può provare

- Home con la risposta per prima e due ingressi di pari rilievo.
- **Voglio capire:** tre passaggi sulla ricchezza, confronto tra gruppi di famiglie,
  esempio di patrimonio netto e confronto tra media e mediana.
- **Voglio vedere i dati:** indicatori, anno selezionabile, distribuzione, serie
  storica, tabella e CSV. L'anno scelto resta lo stesso passando alla pillola.
- Tema chiaro e scuro; layout per telefono, tablet e desktop.

## Dati e limiti

I 16 valori annuali dal 2010 al 2025 sono copiati da `public/data/wealth.json`,
snapshot acquisito l'11 agosto 2026. La fonte è Banca d'Italia, *Conti distributivi
sulla ricchezza delle famiglie italiane*, statistiche sperimentali. Sono valori
nominali del quarto trimestre di ogni anno. I link alla fonte e al file originale
sono nella pagina.

Il campione del mockup è congelato: gli aggiornamenti della pipeline non cambiano
questa anteprima. La quota del 40% centrale è calcolata per differenza, dichiarata
accanto al grafico. Gli importi della spiegazione sul mutuo sono inventati e
segnalati come esempio didattico. Il CSV esporta il campione dell'anteprima.

## File e verifica

- `public/mockups/percorsi.html`: struttura e testi statici.
- `public/mockup-percorsi.css`: stili isolati e font locali del sito.
- `src/site/mockup-percorsi.ts`: dati congelati, stato e interazioni; compilato in
  `public/mockup-percorsi.js` dal normale `build:site`.
- `site-assets.json` e `.vercelignore`: inclusione nella build Vercel.

Eseguire `npm run check` e `npm run build`. Aprire `/mockups/percorsi` con
`npm start` e controllare a 390, 820 e 1280 px in entrambi i temi: i due ingressi,
i tre passaggi, il cambio anno, i collegamenti tra percorsi e il CSV. I controlli
esistenti verificano anche gli asset della nuova pagina e la sua esclusione
dalla sitemap grazie a `noindex`.
