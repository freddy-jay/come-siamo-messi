# design-sync — note per la prossima sincronizzazione

## Che cosa è questo repository, per il convertitore

- **Non è un design system React.** Il sito è HTML statico più `public/styles.css` scritto a mano.
  Il convertitore lo tratta come "tokens-only DS": `[ZERO_MATCH] no component exports — treating
  as tokens-only DS` è la riga attesa, non un errore. Zero componenti, zero schede di anteprima,
  `_ds_bundle.js` vuoto per costruzione.
- `cfg.entry` punta a `.design-sync/ds-entry.mjs`, un file che contiene solo `export {};`. Serve
  a due cose: dare a esbuild qualcosa da impacchettare (un IIFE vuoto) e far sì che
  `package-build.mjs` risalga fino al `package.json` della radice, così `PKG_DIR` è la radice del
  repository e `cssEntry`/`tokensGlob` si risolvono da lì.
- **`react` e `react-dom` devono esistere sotto `--node-modules`** anche senza componenti:
  `vendorReact` in `lib/emit.mjs` gira comunque e altrimenti il build muore con
  `react not found under --node-modules`. Non sono dipendenze del sito: installarle con
  `npm i --no-save react react-dom`, che non tocca `package.json` né `package-lock.json`.
- `[DTS_REACT] @types/react not found` è innocuo qui: nessun componente, nessun `.d.ts` da
  estrarre. `@types/react` sta comunque in `.ds-sync/node_modules`.

## Il fork di `lib/css.mjs`

`.design-sync/overrides/css.mjs` è dichiarato in `cfg.libOverrides`. Due modifiche, entrambe
marcate con un commento `FORK:` nel file:

1. **`copyTokens` accetta un percorso del repository.** I token ufficiali `.italia` qui sono un
   file vendorizzato (`public/vendor/tokens-italia.css`), non un pacchetto npm, e la versione
   originale esce subito se `cfg.tokensPkg` non è impostato. Nel fork, se `tokensPkg` manca ma
   `tokensGlob` c'è, `tokensGlob` è un percorso relativo alla radice del workspace.
2. **`extractFonts` scarta le regole `@font-face` che non si risolvono.** Le regole del sito usano
   indirizzi assoluti del server (`url(/fonts/titillium-web-latin-400.woff2)`) che su disco non
   esistono. Senza la modifica finivano in `fonts/fonts.css` come dodici facce morte dentro la
   chiusura di `styles.css`. Ora `fonts/fonts.css` non viene proprio scritto: i caratteri veri
   arrivano dal `_ds_bundle.css`, dove `rewriteBundleFontFaces` riscrive gli indirizzi su
   `./fonts/`, e i dodici `.woff2` ci arrivano tramite `cfg.extraFonts`.

Al prossimo sync: confrontare il fork con `lib/css.mjs` aggiornato e riportare le due modifiche se
il file originale è cambiato.

## Avvisi noti (Known render warns)

- `[FONT_MISSING] "Cascadia Mono", "Lora" (--it-font-serif)` — **triage: legittimo, non agire.**
  `Lora` è definito in `tokens-italia.css` come `--it-font-serif` e il sito non lo usa mai (zero
  ricorrenze in `public/styles.css`). `"Cascadia Mono"` compare solo dentro pile di ripiego di
  sistema (`ui-monospace, "Cascadia Mono", Consolas, monospace`). I caratteri di marca del
  portale sono Titillium Web e Roboto Mono, e sono entrambi caricati.
- `tokens: 3 missing, below threshold` — sotto la soglia del validatore, non bloccante.

## Rischi per la prossima sincronizzazione

- **`conventions.md` è il prodotto, qui.** Senza componenti, l'unica cosa che insegna all'agente
  di Claude Design a disegnare come il sito è quel file. Elenca nomi di classi e di token veri: se
  `public/styles.css` viene rifattorizzato (classi rinominate, token rimossi), il file mente
  finché qualcuno non lo aggiorna. La verifica è meccanica: ogni nome fra apici inversi deve
  esistere in `ds-bundle/_ds_bundle.css` o in `ds-bundle/tokens/tokens-italia.css`.
- **`public/styles.css` cresce.** Oggi 204 KB e sale a ogni pagina nuova. Se un giorno supera i
  limiti di caricamento, la strada è restringere ciò che si sincronizza, non spezzare il file del
  sito.
- **Il worktree.** Questa sincronizzazione è stata fatta da
  `.claude/worktrees/design-sync` sul ramo `worktree-design-sync`, partendo da `origin/main`
  (commit `dd190b5`, il tema scuro). Le modifiche non committate presenti nella copia principale
  non ci sono dentro.
- Nessuna anteprima è stata verificata visivamente perché non ce n'è nessuna: il controllo di
  rendering è `0/0`. Il vero collaudo è aprire il progetto su claude.ai/design e chiedere una
  pagina di prova.
