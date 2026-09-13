# Avanzamento del goal design

Il goal completo resta il piano `2026-09-13-riordino-design-pr24.md`.
Questo registro distingue implementazione verificata e lavoro residuo; non è il report finale.

## Stato e ripresa

- Branch unico: `claude/anatomia-condivisa-redesign-03a922`; PR #24 ancora aperta.
- Worktree esistente: `.claude/worktrees/grafici-base-100-governo-85f4e4`.
- Prima congelato a `5341dd758a156c870005c0d1366e86b3c03fcf5c`, Chromium 153.0.8010.12.
- Evidenze nel checkout principale: `output/design-before-after/`, fuori dalla distribuzione.
  `before/version.json` registra gli hash SHA-256 di tutti i 15 snapshot, browser e origine.
  Non sovrascrivere `before/` con la versione corrente.
- 162 combinazioni base: 13 pagine IT/EN, due temi, 390×844/820×1180/1280×900;
  /analisi solo IT. Ogni combinazione ha JSON, primo schermo e pagina completa.
- 18 stati aggiuntivi: le tre pagine PR, anno 2020, nominale/reale, tre larghezze, IT chiaro.
  Totale 360 PNG. Nessun errore JavaScript rilevato nelle 162 catture base.
  Cattura automatica non equivale a revisione visiva completa.
- Il sorgente iniziale estratto resta in `output/pr24-design-review/source/` per altri
  stati iniziali da riprodurre. Confronto, pannelli anni e dati mancanti richiedono ulteriori evidenze.

## Blocco URL

Implementati: contratto esplicito per scena in `chart-state.ts`, anno/misura/voce e filtri
specifici di Pensioni/Debito/Ricchezza; nessun valore null serializzato; pulizia dei parametri
appartenenti alla scena precedente. Il cambio misura conserva l'anno disponibile.

Il cambio lingua conserva query e anchor e chiede al controller di catturare lo stato attuale,
anche quando l'ultimo anno è stato scelto da tastiera/puntatore senza premere Condividi.
I parametri invalidi anno/misura del debito ricadono sull'ultimo anno e sulla quota PIL.
Inflazione conserva il contratto già presente `euro=oggi`.

Regressioni riprodotte prima delle correzioni: anno assente dal link; cambio misura che torna
al 2025; cambio lingua che perde l'ultima scelta non ancora condivisa.

Verifiche: `npm run check` verde, 175 test; build completa e traduzioni senza chiavi mancanti.
`node scripts/check-design-browser.ts` verifica le tre pagine con input reali, round trip URL,
risposta, cambio misura/lingua e fallback invalidi. Parametri: `DESIGN_ORIGIN` (default porta 4184),
`DESIGN_WIDTH` (390/820/1280), `DESIGN_THEME` (light/dark).
Lo script sostituisce solo il trasporto OS di condivisione, non stato, dati o rendering.

## Lavoro residuo, nell'ordine del piano

1. Completare gli stati iniziali aggiuntivi quando si affrontano i relativi controlli.
2. Applicare l'estensione della spec del 13 settembre (già documentata).
3. Serializzare/ripristinare confronto e destinazioni delle sezioni dopo il riordino;
   ampliare fallback e verifica sui filtri delle altre scene.
4. Inflazione completa: ogni card euro, nominale accanto al reale, NIC/anno base, pre-2003.
5. Tab Misura, recenti/Tutti gli anni, Confronta Da/A, accessibilità/focus.
6. Geometria adattiva, tipografia, cifre/unità, legende e resize.
7. Riordino Pensioni.
8. Riordino Debito.
9. Riordino Ricchezza.
10. Regioni, Europa, Lavoro, Crescita, Pressione fiscale, Previsto e speso.
11. Home, Le mie tasse, Redditi, Catalogo.
12. Navigazione/anchor/fonti e verifica /analisi.
13. QA completo IT/EN, temi, tre viewport, aggiornamento documenti e cache-buster.
14. Produzione e verifica finale di report.html, report.pdf, manifest.json, immagini after.

Commit/push autorizzati per blocchi verificati; merge riservato all'utente. Continuare sullo
stesso branch anche dopo il merge, incorporando main aggiornato senza perdere lavoro.
