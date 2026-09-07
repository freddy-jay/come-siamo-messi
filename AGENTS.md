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
7. **Trovabilità che cresce con le pagine.** Le pagine vivono in un registro unico, `NAV_LINKS` in `public/app.js` (gruppo, etichetta, domanda, riga di presentazione). Da lì nascono il menu a gruppi dell'header, la griglia "Le altre domande" in home e i controlli dei test. La barra non si allunga: si aggiunge una voce a un gruppo, o un gruppo nuovo se serve.
8. **Bilingue con l'italiano come sorgente.** Ogni testo che il lettore legge è scritto una volta in italiano dentro `t`…`` e tradotto in `public/i18n/en.js`; le pagine statiche hanno il clone sotto `public/en/`. Nomi e titoli ufficiali delle fonti restano in italiano anche in inglese: sono la fonte, non il nostro testo.
9. **Niente build, niente framework, niente magia.** HTML statico, `app.js` in vanilla JavaScript, Apache ECharts vendorizzato, snapshot JSON validati e scritti in modo atomico. Chi legge il codice deve poter seguire il flusso con un `grep`.
10. **Verifica prima di dichiarare fatto.** `npm run check` verde, pagina aperta nel browser, `?v=` alzato dopo ogni modifica a `app.js` o `styles.css`. Un test rosso o un passaggio saltato si riportano come tali.

## Aggiungere una pagina: la lista

Una pagina nuova tocca questi punti, e i test (`npm test`) segnalano ogni dimenticanza.

1. `public/<nome>.html` e `public/en/<nome>.html`: stessi id, `lang`, canonical e `hreflang` incrociati; header `<header class="site-header" data-source="…">` con il menu statico completo (copia dei link di `NAV_LINKS`) e footer `<footer data-footer>` con i link statici; `?v=` uguale alle altre pagine.
2. Una voce in `NAV_LINKS` (`public/app.js`): gruppo, etichetta, domanda, riga di presentazione. Se serve una fonte nuova, una voce in `NAV_SOURCES` e il ramo nel footer.
3. La copia statica della griglia "Le altre domande" in `public/index.html` e `public/en/index.html`.
4. `public/sitemap.xml` (IT ed EN) e `public/llms.txt`.
5. `site-assets.json` e `.vercelignore`: pagina, script, snapshot. Senza questa riga la pagina risponde 404 in produzione.
6. Testi in `t`…`` e traduzioni in `public/i18n/en.js` (`node scripts/i18n-keys.mjs --missing`); se la pagina ha un modulo JS proprio, aggiungerlo all'elenco di `appKeys()` in `scripts/i18n-keys.mjs`.
7. Script di sync con controllo del dominio ufficiale, snapshot in `public/data/`, test sullo snapshot; `package.json` (`sync`, `sync:<nome>`, `check`).
8. `README.md` (fonte, metodo, limiti) e `analyses.md`.
9. Verifica visiva a 390, 820 e 1280 px, in italiano e in inglese.
