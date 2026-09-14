# AGENTS.md

Istruzioni per qualunque agente che lavora in questo repository (Claude, Codex, Gemini, altri). `CLAUDE.md` e `GEMINI.md` includono questo file: la filosofia sta qui, una volta sola. La mappa tecnica (comandi, pipeline, architettura) sta in `CLAUDE.md`.

## Filosofia: che cosa rende una pagina "nostra"

"Come siamo messi?" spiega i conti pubblici italiani a chi non è del mestiere, usando solo dati ufficiali. Ogni scelta di design, di testo e di codice discende da questi principi. Chi aggiunge o modifica una pagina li rilegge prima e li verifica dopo.

1. **Una domanda per pagina, la risposta per prima.** Il titolo è la domanda che una persona si farebbe ("Quanto costano le pensioni?"), la prima frase è la risposta con i numeri veri dello snapshot, scritta dal codice appena i dati arrivano. Mai aprire con un modulo, un menu a tendina o una promessa ("qui potrai esplorare…"). I controlli vengono dopo il fatto.
2. **Fonte e inferenza restano separate, sempre.** Ogni numero mostrato è tracciabile a una fonte ufficiale dichiarata (BDAP/MEF, ISTAT, Eurostat, Banca d'Italia, MEF Dipartimento delle Finanze, Conti Pubblici Territoriali della Presidenza del Consiglio). Ogni elaborazione del portale (quote, pro capite, rivalutazioni, stime, intervalli) è etichettata come tale nella pagina, non solo nel README. I nomi ufficiali (voci di bilancio, classi MEF, codici dataset) restano leggibili accanto a quelli riscritti per il lettore. Nessun nuovo dominio si scarica senza un controllo `OFFICIAL_HOST` nello script di sync.
3. **Mai dire più di quanto dicono i dati.** Intervalli, non interpolazioni; "previsioni definitive" e "spese autorizzate", non "ha speso"; nessuna percentuale su una base negativa o che cambia segno; "primo" vuol dire valore più alto, non migliore. Se un dato manca, si dice che manca: non è uno zero.
4. **Italiano semplice, per non addetti, senza voce da macchina.** Frasi corte, gergo spiegato tra parentesi la prima volta (media e mediana sempre glossate), numeri con unità e anno, contatori concordati ("1 pubblicazione", "2 pubblicazioni"). Niente trattini lunghi, niente enfasi da marketing, niente "scopri", "esplora l'incredibile". "Qui sopra" e "qui sotto" devono restare veri anche nella colonna singola del telefono.
5. **Mobile first e due temi, verificati con gli occhi.** Ogni pagina si disegna prima per 390 px e poi cresce a 820 e 1280. Niente scorrimento orizzontale, niente etichette tagliate, niente scatoline strette su desktop, tap target di almeno 44 px. Il sito ha due temi, chiaro e scuro: quello che si legge in uno deve leggersi anche nell'altro, e un colore scritto a mano in un modulo diventa sbagliato nel secondo tema senza che nessuno se ne accorga. Prima di dichiarare finito si apre la pagina nel browser a tutte e tre le larghezze e nei due temi: i test non vedono la resa grafica.
6. **Invitare a guardare nei dati, senza obbligare.** Ogni pagina offre un passo in più a chi lo vuole: il dettaglio di una voce, la tabella completa, la serie storica, il CSV o il JSON originale, la nota di metodo. Il primo schermo resta leggibile senza toccare nulla.
7. **Trovabilità che cresce con le pagine.** Le pagine vivono in un registro unico, `NAV_LINKS` in `src/site/app/nav.ts` (gruppo, etichetta, domanda, riga di presentazione). Da lì nascono il menu a gruppi dell'header, la griglia "Le altre domande" in home e i controlli dei test. La barra non si allunga: si aggiunge una voce a un gruppo, o un gruppo nuovo se serve.
8. **Bilingue con l'italiano come sorgente.** Ogni testo che il lettore legge è scritto una volta in italiano dentro `t`…`` e tradotto in `src/site/i18n/en.ts`; le pagine statiche hanno il clone sotto `public/en/`. Nomi e titoli ufficiali delle fonti restano in italiano anche in inglese: sono la fonte, non il nostro testo.
9. **Un solo passo di build, niente framework, niente magia.** HTML statico; il sito è TypeScript stretto in `src/site/` che `tsc` emette in `public/**/*.js` (`npm run build:site`, unico passo di build, output non committato); script e test sono TypeScript eseguiti da Node così com'è; Apache ECharts vendorizzato; snapshot JSON validati e scritti in modo atomico. Chi legge il codice deve poter seguire il flusso con un `grep`: export con nome (mai `export default`), niente `any` e niente `@ts-ignore`, nessuna asserzione di tipo tranne `as const` (i nodi del DOM si restringono con `instanceof` o `mustBe()`), niente `!` non-null, insiemi chiusi come unioni con `switch` esaustivo e `assertNever`, errori tipizzati, niente stato mutabile a livello di modulo (lo stato viaggia dentro `AppContext`, passato esplicitamente), identificatori in inglese. Ogni regola è un lint in `eslint.config.js`: una regola senza lint decade.
10. **Verifica prima di dichiarare fatto.** `npm run check` verde: esegue in ordine `build:site`, `typecheck` (`tsc -b --noEmit`), `lint`, `format:check`, `check:escapes` (nessun `any`, nessun `@ts-ignore`, nessun doppio cast) e `npm test`. È lo stesso comando che gira in CI a ogni push e a ogni pull request (`.github/workflows/check.yml`, Node 24), e serve perché `build:site` compila con `--noCheck`: senza `typecheck` un errore di tipo arriva in produzione con il log della build verde. Poi pagina aperta nel browser e `?v=` alzato dopo ogni modifica a `src/site/` o `styles.css`. Un test rosso o un passaggio saltato si riportano come tali.

## KISS nelle pillole

- Una domanda concreta, un concetto per passaggio e una prova visiva che risponde
  proprio a quella domanda. Titolo, grafico e conclusione devono usare la stessa
  misura: un rapporto fra fasce d’età non dice chi finanzierà le pensioni.
- Ogni controllo deve aiutare un confronto o rendere comprensibile un meccanismo.
  Non aggiungere opzioni, passaggi o animazioni solo per rendere tutto interattivo.
  Conservare solo quelli che hanno un’utilità didattica spiegabile in una frase.
- Il testo breve deve conservare il significato: che cosa misuriamo, che cosa
  cambia e perché conta. Eliminare ripetizioni e gergo prima delle informazioni
  necessarie per capire il grafico.
- Una simulazione deve dichiarare ipotesi ed effetti esclusi. Un’identità contabile
  non dimostra l’efficacia di una politica. I dati osservati, gli scenari ufficiali
  e gli esempi fittizi restano distinguibili nel punto in cui si usano.
- Per il codice, scegliere la soluzione più semplice che soddisfa il contratto
  esistente, senza nuovi componenti o astrazioni privi di una necessità concreta.

## Aggiungere una pagina: la lista

Una pagina nuova tocca questi punti, e i test (`npm test`) segnalano ogni dimenticanza. Attenzione a dove si scrive: sotto `public/` si modificano solo gli `.html`, i `.css` e i `data/*.json`. Tutti i `.js` (`public/app.js`, `public/app/*.js`, `public/i18n/en.js`, `public/<nome>.js`) sono output di `npm run build:site`, stanno in `.gitignore` e la build successiva li riscrive: il codice si scrive in `src/site/`.

1. `public/<nome>.html` e `public/en/<nome>.html`: stessi id, `lang`, canonical e `hreflang` incrociati; header `<header class="site-header" data-source="…">` con il menu statico completo (copia dei link di `NAV_LINKS`) e footer `<footer data-footer>` con i link statici; `?v=` uguale alle altre pagine.
2. Una voce in `NAV_LINKS` (`src/site/app/nav.ts`): gruppo, etichetta, domanda, riga di presentazione. Se serve una fonte nuova, una voce in `NAV_SOURCES` e il ramo nel footer.
3. Il codice della pagina: un modulo `src/site/<nome>.ts` (oppure `src/site/app/<nome>.ts` se la pagina vive dentro il flusso della home) e il punto in cui `src/site/app.ts` lo monta. Le pagine con un modulo proprio entrano da `src/site/app.ts` con un `await import("./<nome>.ts")` dentro un ramo che riconosce la pagina da un elemento o da un attributo (`#income-form` per `redditi.ts`, `[data-europe]` per `europe.ts`, e così per `regioni.ts` e `come-va.ts`): senza quel ramo la pagina si carica e non fa nulla. Nessun elenco di moduli da aggiornare altrove: `tsc` compila tutto `src/site/**/*.ts` e `scripts/site-modules.ts` lo rilegge da solo.
4. La copia statica della griglia "Le altre domande" in `public/index.html` e `public/en/index.html`.
5. `public/sitemap.xml` (IT ed EN) e `public/llms.txt`.
6. `site-assets.json` (in ordine alfabetico) e `.vercelignore`: la pagina, ogni `.js` emesso che carica, ogni `data/*.json` che legge. Senza queste righe la pagina risponde 404 in produzione; `test/site-assets.test.ts` le controlla sull'output emesso, quindi va eseguito dopo `npm run build:site`.
7. Testi in `t`…`` e traduzioni in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`); ogni modulo sotto `src/site/` entra da solo nell'estrattore (`scripts/site-modules.ts`), non c'è elenco da aggiornare.
8. Script di sync in TypeScript con controllo del dominio ufficiale e tipi dello snapshot in `src/site/types.ts`, snapshot in `public/data/`, test sullo snapshot; e le due righe in `package.json`, `sync:<nome>` e il suo aggancio alla catena di `sync`. Senza l'aggancio lo script esiste ma non lo esegue nessuno: succede oggi a `scripts/sync-territorial-accounts.ts` e `scripts/sync-state-spending-regions.ts`.
9. `README.md` (fonte, metodo, limiti) e `analyses.md`.
10. Verifica visiva a 390, 820 e 1280 px, in italiano e in inglese, nel tema chiaro e in quello scuro.

## Riferimenti esterni

- `docs/design-system-italia.md` — trascrizione delle regole del design system `.italia`
  (Designers Italia, fondamenti) con i token ufficiali e l'elenco dei punti in cui questo portale
  fa diversamente. Il portale non è un servizio pubblico e non è tenuto a quelle regole: il
  documento serve a citare la fonte, non a imporla.
