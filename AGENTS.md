# AGENTS.md

Istruzioni per qualunque agente che lavora in questo repository (Claude, Codex, Gemini, altri). `CLAUDE.md` e `GEMINI.md` includono questo file: la filosofia sta qui, una volta sola. La mappa tecnica (comandi, pipeline, architettura) sta in `CLAUDE.md`.

## Filosofia: che cosa rende una pagina "nostra"

"Come siamo messi?" spiega i conti pubblici italiani a chi non è del mestiere, usando solo dati ufficiali. Ogni scelta di design, di testo e di codice discende da questi principi. Chi aggiunge o modifica una pagina li rilegge prima e li verifica dopo.

1. **Una domanda per pagina, la risposta per prima.** Il titolo è la domanda che una persona si farebbe ("Quanto costano le pensioni?"), la prima frase è la risposta con i numeri veri dello snapshot, scritta dal codice appena i dati arrivano. Mai aprire con un modulo, un menu a tendina o una promessa ("qui potrai esplorare…"). I controlli vengono dopo il fatto.
2. **Fonte e inferenza restano separate, sempre.** Ogni numero mostrato è tracciabile a una fonte ufficiale dichiarata (BDAP/MEF, ISTAT, Eurostat, Banca d'Italia, MEF Dipartimento delle Finanze). Ogni elaborazione del portale (quote, pro capite, rivalutazioni, stime, intervalli) è etichettata come tale nella pagina, non solo nel README. I nomi ufficiali (voci di bilancio, classi MEF, codici dataset) restano leggibili accanto a quelli riscritti per il lettore. Nessun nuovo dominio si scarica senza un controllo `OFFICIAL_HOST` nello script di sync.
3. **Mai dire più di quanto dicono i dati.** Intervalli, non interpolazioni; "previsioni definitive" e "spese autorizzate", non "ha speso"; nessuna percentuale su una base negativa o che cambia segno; "primo" vuol dire valore più alto, non migliore. Se un dato manca, si dice che manca: non è uno zero.
4. **Italiano semplice, per non addetti, senza voce da macchina.** Frasi corte, gergo spiegato tra parentesi la prima volta (media e mediana sempre glossate), numeri con unità e anno, contatori concordati ("1 pubblicazione", "2 pubblicazioni"). Niente trattini lunghi, niente enfasi da marketing, niente "scopri", "esplora l'incredibile". "Qui sopra" e "qui sotto" devono restare veri anche nella colonna singola del telefono.
5. **Mobile first, verificato con gli occhi.** Ogni pagina si disegna prima per 390 px e poi cresce a 820 e 1280. Niente scorrimento orizzontale, niente etichette tagliate, niente scatoline strette su desktop, tap target di almeno 44 px. Prima di dichiarare finito si apre la pagina nel browser a tutte e tre le larghezze: i test non vedono la resa grafica.
6. **Invitare a guardare nei dati, senza obbligare.** Ogni pagina offre un passo in più a chi lo vuole: il dettaglio di una voce, la tabella completa, la serie storica, il CSV o il JSON originale, la nota di metodo. Il primo schermo resta leggibile senza toccare nulla.
7. **Trovabilità che cresce con le pagine.** Le pagine vivono in un registro unico, `NAV_LINKS` in `src/site/app/nav.ts` (gruppo, etichetta, domanda, riga di presentazione). Da lì nascono il menu a gruppi dell'header, la griglia "Le altre domande" in home e i controlli dei test. La barra non si allunga: si aggiunge una voce a un gruppo, o un gruppo nuovo se serve.
8. **Bilingue con l'italiano come sorgente.** Ogni testo che il lettore legge è scritto una volta in italiano dentro `t`…`` e tradotto in `src/site/i18n/en.ts`; le pagine statiche hanno il clone sotto `public/en/`. Nomi e titoli ufficiali delle fonti restano in italiano anche in inglese: sono la fonte, non il nostro testo.
9. **Un solo passo di build, niente framework, niente magia.** HTML statico; il sito è TypeScript stretto in `src/site/` che `tsc` emette in `public/**/*.js` (`npm run build:site`, unico passo di build, output non committato); script e test sono TypeScript eseguiti da Node così com'è; Apache ECharts vendorizzato; snapshot JSON validati e scritti in modo atomico. Chi legge il codice deve poter seguire il flusso con un `grep`: export con nome, niente `any`, niente asserzioni di tipo, insiemi chiusi come unioni con `switch` esaustivo, errori tipizzati, niente stato mutabile a livello di modulo (lo stato viaggia dentro `AppContext`, passato esplicitamente). Ogni regola è un lint in `eslint.config.js`: una regola senza lint decade.
10. **Verifica prima di dichiarare fatto.** `npm run check` verde (build, tipi, lint, formato, test), pagina aperta nel browser, `?v=` alzato dopo ogni modifica a `src/site/` o `styles.css`. Un test rosso o un passaggio saltato si riportano come tali.

## Aggiungere una pagina: la lista

Una pagina nuova tocca questi punti, e i test (`npm test`) segnalano ogni dimenticanza.

1. `public/<nome>.html` e `public/en/<nome>.html`: stessi id, `lang`, canonical e `hreflang` incrociati; header `<header class="site-header" data-source="…">` con il menu statico completo (copia dei link di `NAV_LINKS`) e footer `<footer data-footer>` con i link statici; `?v=` uguale alle altre pagine.
2. Una voce in `NAV_LINKS` (`src/site/app/nav.ts`): gruppo, etichetta, domanda, riga di presentazione. Se serve una fonte nuova, una voce in `NAV_SOURCES` e il ramo nel footer.
3. La copia statica della griglia "Le altre domande" in `public/index.html` e `public/en/index.html`.
4. `public/sitemap.xml` (IT ed EN) e `public/llms.txt`.
5. `site-assets.json` e `.vercelignore`: pagina, script, snapshot. Senza questa riga la pagina risponde 404 in produzione.
6. Testi in `t`…`` e traduzioni in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`); ogni modulo sotto `src/site/` entra da solo nell'estrattore (`scripts/site-modules.ts`), non c'è elenco da aggiornare.
7. Script di sync in TypeScript con controllo del dominio ufficiale e tipi dello snapshot in `src/site/types.ts`, snapshot in `public/data/`, test sullo snapshot; `package.json` (`sync`, `sync:<nome>`).
8. `README.md` (fonte, metodo, limiti) e `analyses.md`.
9. Verifica visiva a 390, 820 e 1280 px, in italiano e in inglese.
