# Tipi stretti senza build: disegno

Data: 2026-09-07. Ramo: `claude/public-app-modularization-7cc444` (PR #8, impilata su #6).

## Che cosa si vuole

Il codice del sito e degli script deve passare un controllo di tipi stretto e un lint che
codifica le regole di casa, in un solo `npm run check` che CI e agenti eseguono:

- niente `any`: `unknown` e restringimento;
- insiemi chiusi come unioni di stringhe, dispatch con `switch` e `assertNever` nel `default`;
- oggetti, non dizionari sciolti: ogni dato strutturato ha un tipo; JSON, `fetch` e variabili
  d'ambiente si validano una volta al confine e dentro ci si fida dei tipi;
- niente `...rest` o "sacchetto di opzioni" senza tipo: le opzioni hanno un nome;
- moduli ES, export con nome, niente `default`, niente barrel, niente import circolari;
- niente stato mutabile a livello di modulo: la configurazione si passa esplicitamente;
- errori tipizzati: piccole sottoclassi di `Error`, mai `catch (e) {}`;
- `const` per default, `let` quando serve, `var` mai; funzioni pure dove si puo';
- ogni regola e' un lint: eslint (typescript-eslint strict + eslint-plugin-import) + prettier +
  `tsc --noEmit` + test.

## Decisioni

1. **JavaScript controllato da TypeScript, non file `.ts`.** AGENTS.md, regola 9: niente build.
   `tsc --noEmit` con `allowJs` + `checkJs` + `strict` controlla i `.js` cosi' come vengono
   serviti; i tipi stanno nei commenti JSDoc (`@param`, `@returns`, `@typedef`, `@type`) e le
   forme condivise in file `.d.ts` (`public/app/types.d.ts` per gli snapshot), che non vengono
   pubblicati (non stanno in `site-assets.json`). Le unioni chiuse sono `@typedef {"a"|"b"}`.
2. **Due progetti tsc.** `tsconfig.json` per il sito (`public/**/*.js`, lib DOM, moduli ES) e
   `tsconfig.node.json` per `server.mjs`, `scripts/`, `test/` (tipi Node). Entrambi `strict`,
   `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
   `noFallthroughCasesInSwitch`. `npm run check` li esegue tutti e due.
3. **`any` vietato anche in JSDoc.** `@typescript-eslint/no-explicit-any` non legge i commenti,
   quindi `scripts/check-no-any.mjs` rifiuta `{any}`, `{*}`, `{Object}` e `{Function}` nei JSDoc
   e ogni `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck` senza motivazione. `noImplicitAny` di tsc
   copre il resto.
4. **Il confine dei dati e' `fetchJson`.** Gli snapshot li producono e li validano i nostri
   script di sync (e i test ne controllano la forma), quindi in pagina non si rivalida tutto:
   `fetchJson(path, guard)` prende una funzione che controlla la forma di primo livello e
   restituisce il tipo dello snapshot; da li' in poi il codice si fida dei tipi. Niente Zod nel
   browser: il sito non ha dipendenze npm a runtime (solo ECharts vendorizzato).
5. **Errori tipizzati.** `public/app/errors.js`: `PortalError` base, `SnapshotError`
   (snapshot mancante o di forma inattesa), `MissingElementError` (nodo della pagina assente
   dove serve). Gli script Node hanno le loro (`SyncError`, `OfficialHostError`) accanto ai
   controlli `OFFICIAL_HOST` che gia' esistono.
6. **Stato condiviso: tipizzato, ancora a livello di modulo.** `state` in `public/app/state.js`
   ed `elements` in `public/app/dom.js` sono l'unico stato mutabile condiviso. Riceveranno
   un'interfaccia completa (`AppState`, `PageElements`) e ogni accesso sara' controllato, ma
   passarli esplicitamente a ogni funzione di render (centinaia di firme) e' un cambiamento di
   architettura con rischio di comportamento, non di tipi: resta fuori da questa PR ed e'
   dichiarato come tale, con un lint (`no-restricted-syntax`) che vieta *nuove* dichiarazioni
   `let`/oggetti mutabili a livello di modulo fuori da quei due file.
7. **Prettier prima, tipi dopo.** La riformattazione e' un commit a se' (`style: prettier`)
   cosi' il diff dei tipi si legge. `printWidth` 160: il codice usa righe lunghe e un limite
   stretto moltiplicherebbe le righe di ogni file. Virgolette doppie, punto e virgola, due spazi.
8. **Comportamento invariato.** Ogni commit deve superare gli stessi controlli del puro
   spostamento: 54 viste identiche (390/1280, IT/EN), 53 passi di interazione identici al ramo
   base, zero errori di console, `npm run check` verde.

## Ordine di lavoro

0. Infrastruttura (a mano): dipendenze di sviluppo pinnate (`typescript@5.9`, `eslint@9`,
   `typescript-eslint@8`, `eslint-plugin-import@2`, `prettier@3`, `globals`), `tsconfig*.json`,
   `eslint.config.js`, `.prettierrc`, `scripts/check-no-any.mjs`, `npm run check`, commit prettier.
1. Tipi condivisi (un agente): `public/app/types.d.ts` con la forma di ogni snapshot, dedotta
   dal JSON vero e dai validatori degli script di sync; `AppState`, `PageElements`, i tipi
   delle scene (`SceneView`, `PlaygroundController`).
2. Un agente per file, in parallelo: JSDoc completo, errori strict a zero, `const`/`let`,
   opzioni con nome, errori tipizzati, `switch` esaustivi. Solo tipi: nessun cambio di
   comportamento; se un tipo condiviso manca lo segnala invece di inventarlo localmente.
3. Verifica: `npm run check`; snapshot e interazioni contro il ramo base; revisione a campione
   del diff per `as`, `@ts-ignore`, `unknown` non ristretto e `any` mascherato.

## Fuori da questa PR

- Passaggio esplicito di `state`/`elements` (decisione 6).
- Conversione a file `.ts` con emissione (contraddirebbe la regola 9 finche' resta in vigore).
