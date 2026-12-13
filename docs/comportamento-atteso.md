# Comportamento atteso del sito

Questo documento dice che cosa vede e che cosa succede a chi legge «Come siamo messi?» dopo l'unione delle dieci pull request aperte il 30 settembre 2026: #31, #35, #36, #39, #40, #38, #37, #30, #33, #34. È l'oracolo della suite Playwright che attraversa il sito a clic: ogni controllo ha un codice (per esempio `PEN-07`) che un test può citare.

Descrive il comportamento, non il codice. Le attese vengono dalle intenzioni scritte, in quest'ordine: le descrizioni delle dieci PR, il brief dei costruttori con il test del cittadino, la revisione della PR #24, `AGENTS.md` e `CLAUDE.md`, il README del design system. Il codice è stato letto solo per dare ai test un appiglio (i selettori).

## Come si legge

- **Codici.** `SITO` vale per ogni pagina. Poi uno per pagina: `HOME` (`/`), `PES` (`/previsto-e-speso`), `DEB` (`/debito-pubblico`), `PEN` (`/pensioni`), `LAV` (`/lavoro`), `REG` (`/regioni`), `EUR` (`/europa`), `CRE` (`/crescita`), `PRF` (`/pressione-fiscale`), `TAS` (`/le-mie-tasse`), `RED` (`/redditi`), `RIC` (`/ricchezza`), `CAT` (`/catalogo`), `VOC` (`/vocabolario`), `VIA` (`/viaggio-di-un-euro`).
- **Forma.** `azione → risultato atteso`, poi la fonte fra parentesi quadre:
  - `[#39]`: la descrizione della PR; `[#35 c.8]`: l'ottavo commit elencato nella descrizione della PR;
  - `[brief]`: il brief dei costruttori (il test del cittadino è `[brief 1]`…`[brief 5]`);
  - `[rev. #24]`: la revisione della PR #24;
  - `[AGENTS.md p.3]`: il principio 3 di `AGENTS.md`; `[CLAUDE.md]`; `[README DS]`: il README del design system;
  - `[main #23]`: comportamento già in `main`, arrivato con quella PR;
  - `[integrazione 0faf054]`: correzione fatta sul ramo d'integrazione `claude/integrazione-2026-09-30` mentre le PR vi entravano;
  - `[richiesta]`: chiesto esplicitamente per questa suite;
  - `[pagina]`: la pagina stessa lo promette al lettore nel suo testo statico (per esempio «Scegli spesa o entrate, l'anno e la voce»); vale per che cosa fa un comando, non per i dettagli di come lo fa.
- **`(selettore: …)`.** Un appiglio letto nel codice del ramo d'integrazione (per #30 e #33 nel ramo della PR). Serve al test per trovare l'elemento; non è un requisito.
- **(da confermare).** Le fonti scritte non lo stabiliscono: l'ho visto solo nel codice, oppure non l'ho visto affatto. Il rapporto conserva le osservazioni per il proprietario; le asserzioni sul comportamento eseguito bloccano comunque in caso di errore, senza TODO di node:test. L'elenco completo è in fondo.
- **(da confermare all'unione).** Due PR toccano la stessa cosa e dicono «chi entra per secondo risolve». Il controllo dice lo stato finale voluto.
- **DIFETTO NOTO.** Un difetto dichiarato nel «Resta aperto» di una PR e non corretto. Il test va scritto come fallimento atteso (`test.fail`) finché qualcuno non lo corregge.
- **ECCEZIONE DICHIARATA.** Una deroga consapevole a un controllo di `SITO`.

## Come si esegue

- **Durante lo sviluppo.** `npm run e2e:smoke` verifica rapidamente apertura, console e navigazione fra italiano e inglese. Non sostituisce la suite intera. I controlli mirati si possono scegliere con `--test-name-pattern`.
- **Sul proprio computer, sempre.** `npm run e2e` esegue la suite intera con al massimo due file in parallelo e contesti isolati (la prima volta serve `npx playwright install chromium`). Va eseguita prima di aprire o aggiornare una pull request che tocca pagine, grafici o moduli condivisi. Un file solo: `npm run build:site`, poi `node --test --test-concurrency=1 --test-global-setup=test/e2e/global-setup.ts test/e2e/<file>.e2e.ts`.
- **In CI, una volta e su richiesta.** `.github/workflows/e2e.yml` non parte a ogni push. Gira subito prima del merge, a lavoro finito, in uno di due modi: con l'etichetta `e2e` sulla pull request (`gh pr edit <n> --add-label e2e`), oppure a mano da «Run workflow» (`gh workflow run e2e --ref <ramo> -f gruppo=<gruppo>`), dove si può scegliere la suite intera o un gruppo solo di file. Finché l'etichetta resta, ogni push riavvia la suite: si toglie prima di spingere altri commit.
- **Che cosa non la avvia.** Una pull request che cambia solo documenti o snapshot (`public/data/`) non avvia la suite nemmeno con l'etichetta: per quei casi resta «Run workflow».
- **Perché.** Il repository è privato e i minuti di GitHub Actions sono contati: la baseline precedente alla revisione del 29 ottobre era circa 47 minuti fatturati per una suite intera. Va rimisurata dopo la revisione: non è una previsione attuale. Non si rilancia un'esecuzione fallita per vedere se passa: il fallimento si riproduce sul proprio computer, con le schermate di `verifica/e2e/`. I numeri stanno in `CLAUDE.md`, «Minuti di GitHub Actions».

## Misure comuni

- **Larghezze.** 390×844 (telefono), 820×1180 e 1280×800. L'altezza conta solo per la prima schermata, sempre a 390×844.
- **Temi.** `localStorage["come-siamo-messi:tema"]` vale `"light"` o `"dark"`, scritto con `page.addInitScript` prima del caricamento [brief].
- **Lingue.** Ogni controllo vale per la pagina italiana e per la gemella inglese sotto `/en/` (la home inglese è `/en`, senza barra finale [CLAUDE.md]), salvo dove è scritto altrimenti.
- **Dati caricati.** La frase-risposta della pagina è stata scritta (non è vuota, non contiene `.value-skeleton`) e i contenitori principali non hanno più `aria-busy="true"`. Fa eccezione quello che sta in un `details` chiuso, i cui dati possono arrivare solo all'apertura (su /pensioni `state-account.json` si scarica aprendo «Altre domande»): chi apre i dettagli aspetta anche quei dati.
- **Prima schermata.** Finestra 390×844 con `scrollY` 0, a dati caricati. Un elemento ci sta se il suo bordo inferiore è entro 844 px.
- **Comando.** `button`, `select`, `input`, `summary` e grafico focalizzabile (`[role=slider]`) dentro `<main>`. I link non sono comandi (la #39 li conta così). «Prima di qualunque comando» vuol dire che il bordo inferiore della frase sta sopra il bordo superiore del primo comando visibile.
- **Domanda del menu.** Il testo di `#primary-nav a[aria-current="page"] span` nell'intestazione disegnata: funziona anche in inglese. Si confronta con l'`innerText` dell'`h1`, con spazi e a capo ridotti a uno spazio: su /crescita, /regioni ed /europa l'`h1` contiene un `<br>`, e `textContent` darebbe «quantogli».
- **Cifre.** Dove la cifra dipende dallo snapshot si descrive la forma («l'importo in mld € e la quota sul PIL dell'ultimo anno»), non il valore: la #34 e ogni sincronizzazione futura li cambiano. I valori scritti per esteso sono esempi fissi (30.000 €, 100 €, 1.000 € del 2002) oppure il valore misurato nella PR, citato come tale.
- **Bersaglio da 44×44 px.** Si misura sull'elemento che riceve il tocco: per un menu dentro `.field-box` la scatola intera; per il link IT/EN il riquadro di 44×44 px centrato sul link, in cui ogni punto deve colpire il link [#31]. I link dentro una frase sono esclusi.
- **Scorrimento orizzontale.** `document.documentElement.scrollWidth > document.documentElement.clientWidth` è un errore. Si misura al caricamento e di nuovo con tutti i `details` della pagina aperti [#30].
- **Errore in console.** Ogni `console.error` e ogni `pageerror`, tranne il 404 di `/_vercel/insights/script.js`, che il server locale non serve [#31; #38; #37].
- **Metodo suggerito per «scritta dal codice».** Intercettare lo snapshot (`page.route("**/data/<nome>.json")`), cambiare il valore che la frase cita e verificare che la frase lo segua.
- **Schede.** Le schede dei dati: `main :is(.analysis-playground, .analysis-card, .execution-card, .europe-panel)`. Restano fuori le schede-vetrina in griglia (carosello della home, catalogo, «Lo sapevi?» di /le-mie-tasse, voci del vocabolario), che la griglia allunga all'altezza della vicina.
- **Fascia vuota (SITO-73).** Prima si aprono tutti i `details` della pagina. In ogni scheda le colonne sono i figli diretti raggruppati per bordo sinistro (scendendo nei contenitori con un figlio solo). Contenuto è ciò che si vede: i pezzi di testo, le immagini, gli SVG e i canvas dei grafici, i comandi e gli elementi senza figli che dipingono uno sfondo o un bordo; un contenitore vuoto non è contenuto. Per ogni colonna si proietta in verticale il contenuto che le sta sopra e si misura il tratto più alto senza nulla, dentro il bordo interno della scheda. È un errore se supera il 20% dell'altezza della scheda oppure 200 px. Il prototipo del 1° ottobre 2026 sommava i vuoti di ogni colonna; la suite misura il tratto continuo più alto, che sulle schede rotte dà gli stessi ordini di grandezza (`deadSpace()` in `test/e2e/harness.ts`).
- **Cifre ripetute (SITO-74).** Prima si aprono tutti i `details`. In ogni scheda si legge il testo visibile, compresi i `<text>` degli SVG dei grafici, per blocchi (così «<b>319,3</b> mld €» resta una cifra sola); il testo nascosto (anche `.visually-hidden`) e le celle delle tabelle e i limiti che nominano le categorie (`data-category-label`) non contano. Conta una cifra scritta come dato: con l'unità (€, %, punti, mld, mln, mila, milioni, miliardi; in inglese bn, m, k, million, billion, thousand) e con la virgola decimale, il separatore delle migliaia o una scala. Anni, numeri nudi e percentuali intere che nominano un gruppo («il 10% più ricco», «oltre il 40% del reddito») non contano. La stessa cifra, spazi e segno del meno uniformati, può comparire al massimo due volte (`repeatedFigures()`).
- **Condividi nei test.** Sul computer `navigator.share` può esistere: per provare la copia negli appunti va tolto o sostituito con uno stub, e il contesto deve avere il permesso `clipboard-read`.

## Tutto il sito

### Apertura

- **SITO-01.** Aprire ogni pagina del menu a 390×844 → nella prima schermata l'`h1` visibile è la domanda del menu, parola per parola, e sotto c'è la frase-risposta con almeno una cifra vera dello snapshot; tutte e due prima di qualunque comando [brief 1; AGENTS.md p.1; #35; #39; #40; #38; #37; richiesta]. ECCEZIONI DICHIARATE: /catalogo e /vocabolario (non sono nel menu: CAT-01, VOC-01).
- **SITO-02.** Stessa apertura su `/en/<pagina>` → l'`h1` è la traduzione inglese della domanda del menu, con lo stesso confronto [#35; #39; #40; #38; #37].
- **SITO-03.** Cambiare nello snapshot il valore che la frase-risposta cita (vedi «Metodo suggerito») → la frase mostra il valore nuovo: la scrive il codice, non l'HTML [brief 1; AGENTS.md p.1].
- **SITO-04.** Leggere la frase-risposta di ogni pagina → dice un fatto con la cifra, non promette: mai «Qui puoi vedere», «qui potrai esplorare», «Qui vedi come», «scopri», «esplora» [AGENTS.md p.1 e p.4; #38; #39]. Il divieto riguarda le promesse: una frase che dà i conteggi, come quella di /vocabolario («Qui trovi le 23 parole…», VOC-02), passa [#33].
- **SITO-05.** Aprire ogni pagina a 390, 820 e 1280 px, tema chiaro e scuro, italiano e inglese → nessuno scorrimento orizzontale, al caricamento e con tutti i `details` aperti [AGENTS.md p.5; #31; #30].
- **SITO-06.** Stesse viste → nessun errore in console [#31; #38; #37].
- **SITO-07.** Stesse viste → nessun grafico vuoto: ogni grafico visibile ha segni disegnati (linee, barre, tasselli); un grafico dentro un `details` chiuso si disegna quando il `details` si apre, alla larghezza giusta e non a larghezza zero [#31; #35; #39; #40].
- **SITO-08.** Stesse viste → nessuna etichetta tagliata nei grafici (nomi, tacche, valori) e nessun testo tagliato nelle scatole [CLAUDE.md; AGENTS.md p.5].

### Tema

- **SITO-09.** Premere l'interruttore del tema → `html[data-theme]` passa da `light` a `dark` o viceversa; l'etichetta accessibile cambia («Passa alla pagina scura» ↔ «Passa alla pagina chiara»); `localStorage["come-siamo-messi:tema"]` vale il tema nuovo; ricaricando, la pagina riparte nel tema scelto [CLAUDE.md; README DS; richiesta]. (selettore: `button[data-theme-toggle]`)
- **SITO-10.** Stesso gesto su una pagina con grafici → i grafici si ridisegnano nei colori del tema nuovo: il colore della serie principale nell'SVG cambia [CLAUDE.md; README DS; #31; richiesta].
- **SITO-11.** A ogni larghezza → è visibile un solo interruttore del tema. Da 992 px sta nella barra accanto a IT/EN [CLAUDE.md]; sotto i 992 px sta dentro il pannello del menu, con l'etichetta scritta («Pagina scura» o «Pagina chiara») (da confermare). (selettore: `.theme-switch-header`, `.theme-switch-panel`)
- **SITO-12.** Primo caricamento senza scelta salvata, con il dispositivo in tema scuro (`emulateMedia({ colorScheme: "dark" })`) → la pagina è scura già al primo disegno, senza lampo bianco. Dopo il primo tocco sull'interruttore la scelta salvata vince sul dispositivo [CLAUDE.md; README DS].
- **SITO-13.** Fare una scelta in una pagina, poi cambiare tema → la pagina si ridisegna e tiene le scelte del lettore [CLAUDE.md]: anche /regioni, che si rimonta ma rilegge la scelta dall'indirizzo [D30; #40], e /crescita, /lavoro, /pressione-fiscale ed /europa, dove l'elenco dei 27 paesi o la tabella dei valori aperti restano aperti. Il riquadro europeo di /debito-pubblico, che non scrive l'indirizzo, torna alle scelte iniziali: comportamento dichiarato [#40].
- **SITO-14.** Cambiare tema, poi ridimensionare 1280 → 390 → 1280 px su /regioni, /europa e /lavoro → nessun errore in console, in particolare nessun «Cannot read properties of null (reading 'getWidth')» [#31].

### Lingua

- **SITO-15.** A ogni larghezza → il selettore IT/EN è visibile nella barra, mai dentro il pannello del menu [CLAUDE.md; brief 3]. (selettore: `.lang-toggle`; la lingua corrente è `[aria-current="true"]`, l'altra è `a[hreflang]`)
- **SITO-16.** Su una pagina appena aperta, senza toccare nulla, premere EN → si apre `/en/<pagina>` (dalla home: `/en`) senza parametri `?`, in cima (`scrollY` 0), con l'`h1` inglese. Da una pagina inglese, IT riporta alla gemella italiana allo stesso modo [#35 c.8; integrazione 0faf054; richiesta].
- **SITO-17.** Scegliere un anno sulla linea della seconda domanda di /ricchezza (prima del modello A2 la prima scheda di /ricchezza, fino al 29 ottobre 2026 /pensioni), poi premere EN → la pagina inglese si apre con lo stesso anno (`?anno=`) e resta sul titolo [#35 c.8].
- **SITO-18.** Ritirato con il modello A2 di /ricchezza (29 ottobre 2026): nessuna pagina pubblicata ha più schede con `?scene=`. Era: scegliere un anno nella scheda della distribuzione di /ricchezza, poi premere EN → l'indirizzo porta `?scene=distribuzione&anno=<anno>` e la pagina scorre fino a quella scheda.
- **SITO-19.** Su ogni pagina → il link dell'altra lingua porta solo le scelte fatte dal lettore (e l'eventuale `#ancora`); i valori di partenza di una scheda non finiscono mai nell'indirizzo [#35 c.8; integrazione 0faf054; richiesta].

### Menu e intestazione

- **SITO-20.** Sotto i 992 px premere l'hamburger → si apre il pannello; il pulsante dice «Chiudi il menu» (`aria-expanded="true"`); è aperto solo il gruppo della pagina corrente, gli altri sono righe chiuse che si aprono con un tocco [main #23; richiesta]. Ogni riga chiusa dice quante pagine contiene (da confermare). (selettore: `.nav-toggle`, `#primary-nav.open`, `.nav-group-toggle`)
- **SITO-21.** Con il pannello aperto: toccare un gruppo → si apre o si chiude solo quello; toccare un link → si va alla pagina; premere Esc → il pannello si chiude e il fuoco torna sull'hamburger; toccare fuori dal pannello → si chiude [main #23; richiesta]. Mentre è aperto, la pagina sotto non scorre e non prende il fuoco (da confermare).
- **SITO-22.** Allargare la finestra a 992 px o più con il pannello aperto → il pannello si chiude e la pagina torna a scorrere (da confermare).
- **SITO-23.** Da 992 px premere un gruppo del menu («Lo Stato», «Dove ti collochi?», «E rispetto agli altri?») → si apre la sua tendina con etichetta e domanda di ogni pagina, una tendina alla volta; Esc la chiude e rimette il fuoco sul pulsante del gruppo; un clic fuori la chiude [CLAUDE.md; richiesta]. (selettore: `.nav-group-toggle[aria-expanded]`, `#nav-group-stato`, `#nav-group-tu`, `#nav-group-confronti`)
- **SITO-24.** Sotto i 992 px scorrere verso il basso → l'intestazione si ritira; scorrere verso l'alto → riappare [README DS].
- **SITO-25.** Premere «Fonte: …» nell'intestazione → si apre in una scheda nuova la fonte dichiarata dalla pagina (MEF, Eurostat, Banca d'Italia, MEF · Finanze o CPT) [CLAUDE.md]. (selettore: `.source-link`)

### Piè di pagina e navigazione

- **SITO-26.** In fondo a ogni pagina → il piè di pagina elenca tutte le pagine del menu per gruppo, con la loro domanda, e i link «Vocabolario», «Fonti dei dati», «Atlante dei sistemi» (`/catalogo#atlante`), «Che cosa misurano i dati» (`/catalogo#copertura`) e la fonte della pagina ↗ [CLAUDE.md; #33; richiesta]. (selettore: `footer[data-footer]`, `.footer-pages`) Sul telefono l'elenco delle pagine sta piegato sotto «Tutte le pagine» (aperto da 768 px): le pagine restano nel documento.
- **SITO-27.** Seguire ogni link interno di intestazione e piè di pagina, in italiano e in inglese → nessun 404; i link delle pagine inglesi restano sotto `/en/` [CLAUDE.md; richiesta]. Lo stesso giro va fatto anche sulla cartella `dist/`, quella che Vercel serve: una pagina o un file che manca da `site-assets.json` lì risponde 404 [CLAUDE.md].
- **SITO-28.** Aprire una pagina con JavaScript spento → intestazione e piè di pagina hanno le copie statiche dei link; si leggono l'`h1` e, dove c'è, la frase di riserva [CLAUDE.md; #40].
- **SITO-29.** Arrivare in fondo a ogni pagina del menu, tranne la home → un blocco solo, «Dove andare adesso»: prima la prossima tappa (la striscia «Il bilancio in 4 domande» e il link al capitolo dopo, se la pagina li ha), poi «Altre domande · <gruppo>» con al più tre altre pagine dello stesso gruppo, nell'ordine del menu, senza quelle che la tappa nomina già [WWDC17 «Essential Design Principles»: una sola risposta a «where can I go?»; docs/storia-e-focus.md; sostituisce l'elenco completo, 28 ottobre 2026]. Catalogo e Vocabolario offrono anch’essi un solo blocco di domande utili, con collegamenti interni. (selettore: `.related-questions`)
- **SITO-30.** Seguire un collegamento al vocabolario da qualunque pagina (`/vocabolario#<parola>`, in inglese `/en/vocabolario#<parola>`) → si arriva a una parola che esiste, nella lingua della pagina; nel testo di partenza la glossa fra parentesi resta [#33].

### Comandi, tastiera, bersagli

- **SITO-31.** Misurare ogni comando visibile (pulsanti, pillole, cerchi ×, frecce e punti del carosello, anni, menu nella loro scatola, interruttori, IT/EN, hamburger) → almeno 44×44 px, alle tre larghezze [AGENTS.md p.5; README DS; brief; richiesta]. Per le caselle di spunta si misura l’etichetta che le contiene.
- **SITO-32.** Partire dall'inizio della pagina e premere Tab fino in fondo → si raggiunge ogni comando, nell'ordine in cui si vede; ogni comando col fuoco mostra lo stesso anello: contorno pieno di 2 px nel colore `--focus`, a 2 px di distanza (sulle celle dense della tabella di `/redditi` l'anello sta dentro il comando, `focus-offset-inset` del design system, a -2 px); sui pannelli scuri `--focus-inverse`; nei campi l'anello sta sulla scatola `.field-box`, non sul menu o sul campo che contiene [README DS; #31; richiesta]. Eccezione: sotto i 992 px l'hamburger prende il fuoco prima di IT/EN, che sulla barra gli sta a sinistra, perché a pannello aperto il fuoco passa dal pulsante ai gruppi.
- **SITO-33.** Con una finestra, una tendina o un pannello aperto → Esc lo chiude e il fuoco torna sul comando che l'ha aperto [richiesta]. Vale per il menu (SITO-21, SITO-23); per la finestra del catalogo (CAT-11); per l’elenco degli anni resta da confermare.

### Numeri e parole

- **SITO-34.** Leggere ogni cifra scritta dal portale in italiano → formato italiano: separatore delle migliaia sempre, da 1.000 in su («3.095,9 mld €», «7.100 €», «1.962 €»); virgola decimale; spazio indivisibile fra cifra e unità, quindi nessun a capo fra «324» e «mila»; meno vero U+2212 sui negativi («−3,6%»); «+» sulle variazioni. Gli anni restano senza separatore [#35 c.1; #31; #30; README DS; richiesta].
- **SITO-35.** Stesse cifre in inglese → meno vero U+2212 [#31]; virgola delle migliaia e punto decimale. I nomi ufficiali delle classi MEF restano come nella fonte, anche in inglese.
- **SITO-36.** Dove un dato manca → «n.d.» con il motivo, mai «0», «0 €» o una casella vuota [brief 4; AGENTS.md p.3; richiesta].
- **SITO-37.** Dove una quota o una variazione ha una base negativa o che cambia segno → nessuna percentuale, oppure una frase che spiega perché manca [brief 4; AGENTS.md p.3; CLAUDE.md]. Dal 28 ottobre 2026 senza controllo automatico: la serie che lo esercitava, «Un dato, tanti anni» della home, è uscita con la home A2; va riportato su una pagina con una serie in euro che cambia segno.
- **SITO-38.** Accanto a ogni numero elaborato dal portale (quote, pro capite, rapporti, stime, rivalutazioni, intervalli) → l'etichetta sul posto: «calcolo del portale», «stima del portale» o una frase equivalente [brief 4; AGENTS.md p.2; README DS].
- **SITO-39.** Dove le cifre sono previsioni definitive → «spese autorizzate», «entrate previste», «previsione definitiva»; per l'esecuzione «pagato», «riscosso», «accertato», «versato» [CLAUDE.md; README DS; brief 4].
- **SITO-40.** Leggere i contatori → concordano nel numero: «1 pubblicazione», «2 pubblicazioni» [AGENTS.md p.4; README DS].
- **SITO-41.** Leggere «qui sopra» e «qui sotto» nella colonna singola del telefono → la cosa indicata sta davvero sopra o sotto [AGENTS.md p.4].

### Grafici nel tempo

Valgono per le serie storiche con la scelta dell'anno: oggi la linea della seconda domanda di /ricchezza (la mediana dal 2010, «Tutti gli anni» e il confronto nei dettagli del grafico) e, per la rivalutazione, la scheda scura della home; /pensioni, /debito-pubblico e /ricchezza sono passate al modello A2. Non valgono per /europa, /lavoro, /crescita e /pressione-fiscale, i cui grafici sono scritti a mano e non hanno trascinamento né fila degli anni, né per /viaggio-di-un-euro, che non ha linee [#40; #30]: i loro gesti sono nelle loro sezioni. /regioni ha la fila degli anni (gli ultimi tre e «Tutti gli anni ▾»), senza «Confronta due anni» né trascinamento [#40; D26].

- **SITO-42.** Toccare o cliccare un anno sul grafico → la cifra grande e le cifre sotto il grafico passano a quell'anno, e il punto scelto è segnato [CLAUDE.md; README DS; richiesta].
- **SITO-43.** Trascinare da un anno a un altro → la fascia fra i due anni si evidenzia e sotto il grafico compare il pannello del confronto: «<anno> → <anno>», la differenza e, quando ha senso, la variazione percentuale [CLAUDE.md; README DS; richiesta]. (selettore: `.timeline-compare`)
- **SITO-44.** Col fuoco sul grafico premere ← o → → l'anno scelto si sposta di uno; Maiusc+← o Maiusc+→ → si apre o si allarga il confronto a partire dall'anno scelto; Esc → il confronto sparisce [CLAUDE.md; richiesta]. Home e Fine portano al primo e all'ultimo anno (da confermare). (selettore: il grafico è `[role=slider]`, con `aria-valuetext="<anno>: <valore>"`)
- **SITO-45.** Col confronto aperto, un tocco senza trascinare → il confronto sparisce e l'anno toccato diventa quello scelto (da confermare). Premere la × del pannello → il confronto sparisce (da confermare dove torna il fuoco). (selettore: `[data-compare-clear]`, nome accessibile «Azzera il confronto»)
- **SITO-46.** Confrontare due anni su una serie in euro con «Come pubblicato» scelto → il pannello aggiunge la differenza al netto dell'inflazione («Rivalutato a oggi, il <anno> vale …»), oppure dice che l'indice ISTAT non copre uno dei due anni. Con «Rivalutato a oggi» scelto → dice che i valori sono già rivalutati [CLAUDE.md].
- **SITO-47.** Confrontare due valori di segno opposto → nessuna percentuale, e una riga dice perché. Due valori negativi → la percentuale misura la grandezza, e il pannello lo dice [CLAUDE.md]. Dal 28 ottobre 2026 senza controllo automatico: la serie che lo esercitava, «Un dato, tanti anni» della home, è uscita con la home A2; va riportato su una pagina con una serie in euro che cambia segno.
- **SITO-48.** Con «Rivalutato a oggi» scelto, confrontare un anno coperto dall'indice ISTAT con uno scoperto → il pannello non calcola la differenza fra due basi diverse e dice come fare: scegliere due anni coperti oppure tornare a «Come pubblicato» [#35; #39]. Senza controllo automatico dal modello A2 di /ricchezza (29 ottobre 2026): nessuna pagina pubblicata ha più una serie in euro con anni fuori dall'indice ISTAT accanto al commutatore.
- **SITO-49.** Confrontare due anni su una serie in quota → la differenza è in punti, non in percentuale (da confermare).
- **SITO-50.** Scegliere un intervallo che contiene anni di previsione → il pannello dice che non sono solo dati osservati [CLAUDE.md, fascia «Previsione»] (da confermare la frase). Oggi nessuna pagina ha una serie con anni di previsione da confrontare: le previsioni di popolazione di /pensioni sono uscite con il modello A2.

### Scheda condivisa (fino al modello A2 /ricchezza, /pensioni e /debito-pubblico; oggi la seconda domanda di /ricchezza e la scheda scura della home)

- **SITO-51.** Sopra ogni serie storica delle schede (dalla #45 la fila sta fra la risposta e il grafico) → dentro «Dettagli, metodo e fonte»: «Tutti gli anni ▾» (nome accessibile «Tutti gli anni, scelto il <anno>»; l'anno scelto è premuto nell'elenco) e, da 768 px, «Confronta due anni»; sotto i 768 px «Confronta due anni» sta dentro l'elenco di «Tutti gli anni». Nessuna fila di anni recenti: l'anno si sceglie sul grafico [#35 c.3; #45; D38]. (selettore: `details.card-details .timeline-controls`, `.year-picker .year-chip[data-year]`, `[data-all-years]`, `[data-compare-start].compare-inline`, `.year-picker-compare`)
- **SITO-52.** Premere «Tutti gli anni» (dentro «Dettagli, metodo e fonte») → sul telefono si apre una finestra dal basso, sul computer un riquadro sotto il pulsante, con tutti gli anni (la soglia fra i due, 768 px: da confermare); scegliere un anno → il riquadro si chiude e l'anno diventa quello scelto; la × o Esc → si chiude senza cambiare [#35]. All'apertura il fuoco va sull'anno scelto, alla chiusura torna su «Tutti gli anni» (da confermare). (selettore: `dialog.year-picker`, `[popover].year-picker`, `[data-years-close]`)
- **SITO-53.** Scegliere un anno → il nome accessibile di «Tutti gli anni» lo dice: «Tutti gli anni, scelto il <anno>» (da confermare).
- **SITO-54.** Premere «Confronta due anni» (dentro «Dettagli, metodo e fonte») → compaiono i menu «Da» e «A» e il confronto parte; cambiare «Da» o «A» → il pannello del confronto si aggiorna; «Esci dal confronto» → il confronto sparisce [#35 c.3]. Il confronto parte dall'anno prima di quello scelto, e in «A» gli anni fino a «Da» sono disattivati (da confermare). (selettore: `[data-compare-from]`, `[data-compare-to]`, `[data-compare-exit]`)
- **SITO-55.** Nell'apertura della pagina premere «Rivalutato a oggi» (il commutatore è uno per pagina, SITO-79) → la voce è scelta (`aria-pressed="true"`); tutte le schede in euro della pagina passano agli euro di oggi; la cifra grande dice «rivalutati a oggi» e la cifra come pubblicata sta nei dettagli («Come pubblicato: …»); gli anni che l'indice ISTAT non copre restano disegnati, tratteggiati, con una riga che lo dice; l'indirizzo prende `?euro=oggi`. Spegnerlo → tutto torna come pubblicato ed `euro` esce dall'indirizzo [#35 c.3; #39; D38]. (selettore: `#value-mode-switch`, `[data-value-mode]`) Dal modello A2 di /ricchezza (29 ottobre 2026) l'unica pagina con il commutatore è la home, che lo tiene nei dettagli della scheda scura «È sempre stato così?»: il controllo gira lì, sulla serie del grafico.
- **SITO-56.** Ritirato con il modello A2 di /debito-pubblico (29 ottobre 2026): la scheda in quota con il commutatore era quella del debito, che ora è tutta come pubblicata. Era: con «Rivalutato a oggi» guardare una scheda in quota → la quota non cambia; nei dettagli la cifra in euro resta «come pubblicati dalla fonte» e il pannello del confronto dice che un rapporto non cambia con l'inflazione [#39; D38]. Ritirato con D38: la riga per scheda al posto dell'interruttore e quella delle schede che contano persone (tolti l'interruttore per scheda e «Quanti beneficiari»).
- **SITO-57.** La home, unica pagina A2 che rivaluta importi, con `?euro=oggi` si apre già in euro di oggi. La navigazione verso Pensioni e il ritorno alla home non trasportano questa scelta: la home riparte come pubblicata.
- **SITO-58.** Ritirato con il modello A2 di /ricchezza (29 ottobre 2026): nessuna pagina pubblicata ha più «Condividi»; il confronto sta comunque nell'indirizzo che il grafico scrive (SITO-75). Era: Premere «Condividi» (dentro «Dettagli, metodo e fonte») di una scheda → sul computer l'indirizzo va negli appunti e il pulsante dice «Link copiato» per circa due secondi; sul telefono si apre la condivisione del sistema. In tutti e due i casi l'indirizzo porta la scheda e le scelte: `?scene=<scheda>`, anno, voce, misura, `euro=oggi` se acceso, confronto `da.<pagina>.<scheda>` e `a.<pagina>.<scheda>` [#35 c.3; #36; #39; richiesta]. (selettore: `.playground-share`)
- **SITO-59.** Ritirato con SITO-58 (29 ottobre 2026). Era: Aprire in una pagina nuova l'indirizzo copiato → stessa scheda, stesso anno, stessa voce, stessa misura, stesso confronto evidenziato col suo pannello (il pannello sta nei dettagli, che l'indirizzo apre: SITO-75), stesso stato di «Rivalutato a oggi» [#35; #36; #39; richiesta; D38].
- **SITO-60.** Aprire un indirizzo con `?scene=<scheda>` che non è la prima → la pagina scorre fino alla scheda (bordo superiore a circa 96 px dal bordo della finestra), apre il `details` chiuso che la contiene e scorre solo dopo che le schede sopra hanno preso la loro altezza. Con la prima scheda, o senza `?scene=`, la pagina resta in cima [#35 c.8; #39 c.3]. Ritirato con D38: `?scene=pensioners` su /pensioni (la scheda «Quanti beneficiari» è stata tolta); restano `funding` e `workers`. Le istanze con `?scene=` sono ritirate con il modello A2 di /ricchezza (29 ottobre 2026): nessuna pagina pubblicata ha più schede con `?scene=`; resta la seconda metà, senza `?scene=` la pagina resta in cima. I link vecchi di /ricchezza sono RIC-29.
- **SITO-61.** In ogni scheda → «Dettagli, metodo e fonte» chiuso, che si apre al tocco e mostra il metodo e la fonte con il suo collegamento [#35 c.3; D38]. (selettore: `details.card-details`, `.card-method-text`, `.playground-foot a[href^="http"]`)
- **SITO-62.** Guardare le schede → nessuna ha l'occhiello «Analisi interattiva»; sotto la prima scheda non c'è una fila di ancore; nessun mazzo di schede da scegliere [#35; #39; rev. #24].

### Impaginazione delle schede

- **SITO-73.** In ogni scheda, a 390, 820, 1280 e 1440 px, con i `details` aperti → nessuna fascia vuota supera il 20% dell'altezza della scheda né 200 px: sul computer nessuna colonna resta vuota sotto il grafico o sotto il testo [richiesta; anteprima del 1° ottobre 2026: su /pensioni, /debito-pubblico, /ricchezza e /regioni la colonna del grafico era vuota per il 30–69%]. (misura: «Fascia vuota» nelle Misure comuni)
- **SITO-74.** In ogni scheda contare le cifre con la loro unità, anche quelle scritte nel grafico → la stessa cifra compare al massimo due volte: nella risposta e nel grafico [richiesta; anteprima del 1° ottobre 2026: una scheda a barre di /pensioni diceva «319,3 mld €» quattro volte]. (misura: «Cifre ripetute» nelle Misure comuni)
- **SITO-75.** Aprire un indirizzo con `?scene=<scheda>&voce=<voce>&anno=<anno>` (per esempio `/ricchezza?scene=distribuzione&voce=d10`) → si apre la scheda nominata, con la voce e l'anno scelti già applicati (la voce ha `aria-pressed="true"`), e senza difetti di impaginazione: nessuno scorrimento orizzontale (SITO-05), nessuna fascia vuota (SITO-73), nessuna cifra ripetuta (SITO-74) [richiesta; #35 c.8]. Lo scorrimento fino alla scheda è SITO-60. Con D38 vale anche per le schede spostate dietro «Altre domande su …» (`?scene=retirement` su /pensioni; `instruments`, `maturity` su /debito-pubblico; `composizione`, `distanza`, `scenario`, `gradino`, `conti` su /ricchezza): il dettaglio si apre e, a 390 px, la scheda nominata arriva nella metà alta della finestra [D38]. Un indirizzo con un confronto (`?da.<chiave>=…&a.<chiave>=…`, come lo dà «Condividi») apre i «Dettagli, metodo e fonte» di quella scheda, con il pannello del confronto in vista e i due anni scritti [D38; #47]. Dal modello A2 di /ricchezza (29 ottobre 2026) nessuna pagina pubblicata ha più schede con `?scene=` e voci: l'indirizzo profondo si prova con `/ricchezza?anno=2015#storia` (la domanda in vista, il 2015 scelto, nessuno scorrimento di lato, nessuna fascia vuota, nessuna cifra ripetuta) e con un confronto nell'indirizzo, che apre i dettagli del grafico col pannello in vista.

### Schede leggere (D38 «Un grafico, un messaggio»)

Dal 2 ottobre 2026 (decisione D38 del design system, PR #47–#50) ogni scheda di dati è leggera (`article.playground-light`): la domanda, una cifra di risposta prima di ogni comando, un grafico che disegna solo quello che risponde, una riga di didascalia, e tutto il resto dentro un solo «Dettagli, metodo e fonte». Le domande in più stanno dietro «Altre domande su …» (`details.page-detail`, chiuso), e restano schede: i controlli qui sotto le aprono prima di misurare.

- **SITO-76.** In ogni scheda leggera, in italiano e in inglese → un solo dettaglio `details.card-details`, «Dettagli, metodo e fonte» («Details, method and source»), e nessun altro dettaglio nella scheda [D38; #47; #48; #49; #50].
- **SITO-77.** A 390 px, con i «Dettagli» chiusi → ogni scheda leggera è alta al massimo 675 px (0,8 della prima schermata); su /regioni, dove il lettore cerca la sua riga in una classifica, al massimo 844 px [D38].
- **SITO-78.** Guardare i grafici delle schede leggere → nessuna legenda, né HTML né del grafico: le etichette stanno sul grafico, e se una chiave serve sta in parole colorate nella didascalia [D38].
- **SITO-79.** Cercare «Come pubblicato / Rivalutato a oggi» → al massimo una volta per pagina, nell'apertura sotto la frase (sulla home nella sezione del conto), mai dentro una scheda; /pensioni, /debito-pubblico e /ricchezza sul modello A2 no, perché non rivalutano euro; la home lo tiene nei dettagli della scheda scura [D38]. (selettore: `main .section-heading #value-mode-switch`, `[data-value-mode]`)
- **SITO-80.** Sulle schede con la serie nel tempo, scegliere un anno sul grafico (freccia ← col fuoco sul grafico) → l'anno scelto cambia e la cifra della risposta passa a quell'anno: la risposta dice l'anno scelto [D38; D31]. Nel Debito A2 cambia il valore selezionato sui grafici, mentre la frase della scheda continua a descrivere tutta la serie.
- **SITO-81.** Negli elenchi A2 toccare una riga apre la sua spiegazione; toccarla di nuovo la chiude. Sul Debito i sei gruppi di detentori usano `details.bar-row-more`, verificati da DEB-12. Il vecchio selettore `button[data-stage-key="slice"]` è ritirato.

### Il bilancio in 4 domande

Dal 2 ottobre 2026 (PR #51) le pagine delle entrate, delle spese, di «Da finanziare» e del debito sono un percorso guidato (dal modello A2 le entrate e «Da finanziare» sono due domande della home, che non porta la striscia): una striscia in fondo a ogni tappa (`nav.budget-path`, scritta nell'HTML da `scripts/build-budget-path.ts`) dice a che punto si è e porta alla tappa dopo. Nessuna pagina nuova e nessuna cifra nuova.

- **SITO-82.** Aprire `/previsto-e-speso` e `/debito-pubblico`, in italiano e in inglese → c'è la striscia «Il bilancio in 4 domande» («The budget in 4 questions»), con «Capitolo <n> di 4 · <domanda>», le quattro tappe nell'ordine (1 Entrate → `/#da-dove-arrivano`, 2 Spese, 3 Da finanziare → `/#da-finanziare`, 4 Debito) e la tappa della pagina con `aria-current=step`. Dal modello A2 (28 ottobre 2026) la home non porta la striscia: le tappe 1 e 3 puntano alle sue domande [#51; A2].
- **SITO-83.** Toccare «Continua: <domanda della tappa dopo> →» o un'altra tappa → si arriva sulla tappa: sulle due pagine con la striscia, la striscia è su quella tappa; sulla home, la risposta della tappa (`#da-dove-arrivano`, `#da-finanziare`) è in vista sotto la testata fissa. Da `/previsto-e-speso` «Continua» porta a `/#da-finanziare`; i link «Percorso sul bilancio. Continua» sulla home portano dalle entrate a `/previsto-e-speso` e da «Da finanziare» a `/debito-pubblico`, senza sostituire la sequenza delle quattro domande della home [#51; A2].
- **SITO-84.** Aprire la home → niente striscia e niente rimando «Il bilancio in 4 domande →»: la home è lei stessa il racconto in quattro domande; `#conti`, `#da-dove-arrivano` e `#da-finanziare` ci sono; due link compatti e dichiarati come percorso sul bilancio danno la prosecuzione dalle entrate e dal fabbisogno, senza aggiungere la striscia [A2; revisione Arena]. (selettore: `.budget-path`, `.budget-path-entry`)
- **SITO-85.** Su `/previsto-e-speso` e `/debito-pubblico`, a 390, 820 e 1280 px → le quattro tappe e il «Continua» sono bersagli alti almeno 44 px; a 1280 px, dove la domanda sta su una riga, il «Continua» è alto circa 45 px (fra 44 e 50). A 390 px una domanda lunga va a capo e il link cresce, mai sotto 44 px [#51; AGENTS.md p.5].
- **SITO-86.** Ritirato con la home A2: la home non porta più la striscia (SITO-84).
- **SITO-87.** Con JavaScript spento → `/previsto-e-speso` e `/debito-pubblico` hanno già la striscia nell'HTML, con le quattro tappe, la tappa giusta e il «Continua» giusto; anche i due link del percorso sulla home sono già nell’HTML, così non si sposta niente quando il codice parte [#51; A2].

### Assi dei grafici (D39 «Grafici più puliti»)

Dal 3 ottobre 2026 (decisione D39, PR #56) l'asse dei valori di ogni grafico porta l'unità una volta sola, sopra la tacca più alta, e numeri nudi sulle altre tacche; le tacche sono in Titillium, 3 o 4 righe, senza linea d'asse. I controlli leggono le tacche dal grafico stesso: la scala calcolata da ECharts passata al formatter che la pagina gli ha dato.

- **SITO-88.** A 390 e 1280 px gli assi numerici mostrano l’unità una sola volta, nel nome dell’asse o sulla tacca più alta; le altre tacche sono numeri nudi. Le scale HTML hanno nome della misura, linea e tacche. Gli assi del tempo distinguono anno, trimestre e anno d’indagine o del reddito.
- **SITO-89.** In italiano e in inglese, guardare le tacche negative degli assi dei valori → il meno è quello vero (U+2212), mai il trattino [AGENTS.md p.4; D39; #56].
- **SITO-90.** A 390 px, con i dati della pagina che non arrivano (richiesta fallita) → compare il riquadro d'errore e il menu si apre lo stesso, così il lettore può lasciare la pagina [cacciatore di difetti, 22 ottobre 2026].
- **SITO-91.** Aprire la home o il catalogo con un'ancora che non è un id valido come selettore (`/#2024`, `/catalogo#2024`) → la pagina si disegna come senza ancora: nessun riquadro d'errore, il catalogo non dice «non disponibile» [cacciatore di difetti, 22 ottobre 2026].
- **SITO-92.** Con la memoria del browser bloccata (navigazione privata) premere tre volte il bottone del tema → la pagina passa a scuro, chiaro, scuro: il bottone non si blocca su un tema [cacciatore di difetti, 22 ottobre 2026].

### Da non vedere mai

- **SITO-63.** «NaN», «undefined», «null», «Infinity» o «[object Object]», come parole intere, in un testo visibile o in un suggerimento dei grafici [AGENTS.md p.3].
- **SITO-64.** Un importo da 1.000 in su senza separatore («3095,9 mld €», «8859 €») o il trattino al posto del meno («-8,2») [#35 c.1; rev. #24; #31].
- **SITO-65.** Una cifra separata dalla sua unità su due righe («324 / mila», «3.095,9 / mld €») [#35 c.1; #31].
- **SITO-66.** Il trattino lungo (U+2014) nel testo scritto dal portale; le formule da pubblicità come «scopri …» o «esplora l'incredibile» [AGENTS.md p.4; README DS]. Non è una formula da pubblicità l'invito a un comando sopra il riquadro europeo di /debito-pubblico («… poi esplora la classifica completa»), lasciato com'era dalla #40 [#40].
- **SITO-67.** Nel menu pastiglie, strisce di schede o un campo di ricerca; il selettore della lingua dentro il pannello dell'hamburger [brief 3; CLAUDE.md].
- **SITO-68.** L'indicazione «↔ … trascina da un anno all'altro …» accanto a un grafico dove il trascinamento non c'è [README DS: ↔ vuol dire trascinare; #40; #30].
- **SITO-69.** Barre o linee che si animano quando cambiano anno, misura o voce [README DS; #31].
- **SITO-70.** «ha speso» o «ha incassato» detti di previsioni definitive [CLAUDE.md; brief 4].
- **SITO-71.** Un comando fra l'`h1` e la frase-risposta, fuori dalle eccezioni dichiarate di SITO-01 [brief 1; AGENTS.md p.1].

### Difetti noti

- **SITO-72.** Sulle serie con molti anni (31 del debito, 34 delle pensioni), a 390 px scegliere un anno qualunque → il punto dell'anno scelto è disegnato: è un segno a sé, non un simbolo che ECharts dirada sui grafici stretti [D31; #35; #39]. Era un DIFETTO NOTO, corretto nell'integrazione del 1° ottobre 2026.

## Home (`/`)

La home sul modello A2 (28 ottobre 2026, approvata dal proprietario): la domanda del sito, la risposta in una frase, poi quattro domande che si seguono («Domanda n di 4»), ognuna con la cifra della risposta prima. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/home-model.ts`. Il carosello, il diagramma di flusso, l'elenco del conto, il menu «Anno» e «Un dato, tanti anni» sono usciti con questa versione: i loro controlli (HOME-02…04, 06…31, 33…38, 40…42, 44) sono ritirati.

### All'apertura

- **HOME-01.** Aprire `/` → l'`h1` «Come siamo messi?» si vede; sotto, in grassetto, la frase «Nel <anno> lo Stato ha autorizzato <X> mld € di spese e prevede <Y> mld € di entrate: <Z> mld € restano da finanziare.», con le cifre dello snapshot; sotto ancora la riga della fonte («Ragioneria generale dello Stato (MEF), rendiconto <anno>. Sono previsioni definitive: …») [A2]. (selettore: `main h1`, `.home-lead`, `.home-source`)
- **HOME-05.** All'apertura la home chiede solo `state-account.json` e `inflation.json`, più la libreria dei grafici per la scheda scura [A2]. (rete: `/data/*`)
- **HOME-46.** Prima schermata a 390×844 → h1, frase, «Domanda 1 di 4» e la cifra da finanziare; le due barre «Spese autorizzate» e «Entrate previste» stanno sulla stessa scala (le spese a tutta larghezza, le entrate in proporzione, ±1,5 px) e il pezzo che le entrate non coprono è contornato, con la sua cifra sotto [A2]. (selettore: `#da-finanziare`)
- **HOME-47.** Le domande si leggono nell'ordine «Domanda 1 di 4» … «Domanda 4 di 4»: «Le entrate bastano per le spese?», «E dove vanno i <X> miliardi?», «E da dove arrivano i <Y>?», «È sempre stato così?»; la 2 e la 3 riprendono la cifra della risposta prima [A2].
- **HOME-48.** «E dove vanno»: le otto missioni più grandi, dalla più grande, con il nome riscritto; la prima sola in primario, le altre in grigio. Toccare una riga la apre con «Nel rendiconto: «<nome ufficiale>».» e l'esempio; toccarla di nuovo, o Invio, la chiude [A2]. (selettore: `#dove-vanno .bar-row-more`)
- **HOME-49.** «E da dove arrivano»: cinque imposte, l'IRPEF per prima, dalla più grande; sotto, «Le altre imposte insieme: …. Le altre entrate (multe, dividendi, rimborsi): ….» [A2]. (selettore: `#da-dove-arrivano`)
- **HOME-50.** «È sempre stato così?» è la sola scheda scura della pagina: la frase dice il campo degli anni prima del passo più grande, il passo e il minimo dopo, calcolati dallo snapshot, senza cause («covid», «crisi», «perché» non ci sono). «Rivalutato a oggi» nei suoi dettagli ridisegna il grafico e lascia la frase come pubblicata [A2]. (selettore: `#sempre-cosi .analysis-card-dark`)
- **HOME-32.** Sul grafico della scheda scura → trascinare da un anno a un altro apre il confronto «<anno> → <anno>», Esc lo chiude (SITO-42…50) [A2].
- **HOME-51.** Con JavaScript spento → frase, cifre e larghezze delle barre sono già nell'HTML (16 barre: spese, entrate, il pezzo che manca, otto missioni, cinque imposte) [A2].
- **HOME-52.** Con «riduci movimento» → le barre compaiono ferme, senza crescere [A2].
- **HOME-43.** Nei dettagli della domanda 1 → una riga «circa <n> € di spese autorizzate per abitante · calcolo del portale» («about €<n> of authorised spending per resident · a portal calculation»), con la cifra dello snapshot, e il metodo che dà residenti, anno e fonte (Eurostat, demo_pjan); senza JavaScript la riga è già nell'HTML [#53; A2].
- **HOME-45.** «Rivalutato a oggi» nella scheda scura → la riga per abitante resta quella: è come pubblicata [A2].
- **HOME-39.** In fondo «Altre domande che puoi fare» («More questions you can ask»): le domande del menu tranne «I conti», che è la home stessa, «Previsto e speso» per prima; in inglese tutti i link restano sotto `/en/` [A2, decisione del proprietario del 28 ottobre 2026].

### Da non vedere

- **HOME-53.** Il carosello delle domande, il diagramma di flusso, la striscia «Il bilancio in 4 domande» e il suo rimando in testa, il menu «Anno» [A2].

## Previsto e speso (`/previsto-e-speso`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Previsto e speso»): l'apertura con la risposta, poi cinque domande che si seguono e la striscia «Il bilancio in 4 domande». Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/execution-model.ts`; il grafico della seconda domanda e le quattro tabelle dei dettagli li disegna `src/site/execution-page.ts`. Una fonte sola, `execution.json` (BDAP, rendiconto delle spese per capitolo e delle entrate per articolo, con le tipologie di imposta del Titolo I); spese finali senza il rimborso dei prestiti (categoria 61), entrate finali senza l'accensione di prestiti (Titolo IV); somme, quote e differenze sono calcoli del portale. Ritirati con il modello A2 le due schede leggere con il percorso di due tappe e «Voce per voce» con i suoi tre menu: PES-02, PES-05, PES-06, PES-07, PES-08, PES-09, PES-10 e PES-15.

### All'apertura

- **PES-01.** Aprire la pagina → l'`h1` è «Quanto è stato pagato dell’autorizzato?», la domanda del menu (in inglese «How much of the authorised amount was paid?») [consegna, Previsto e speso; NAV_LINKS].
- **PES-16.** Leggere la prima frase, in grassetto → autorizzazioni definitive e pagamenti in conto competenza delle spese finali dell’ultimo anno, con il perimetro spiegato e i pagamenti per impegni precedenti esclusi dal confronto dichiarati a vista (snapshot 2025: 941,6 miliardi autorizzati, 843,9 pagati in conto competenza, altri 40,3 in conto residui). Le cifre sono già nell’HTML e riscritte dallo snapshot (SITO-03); la quota usa soltanto il pagato in conto competenza [consegna; revisione Arena]. (selettore: `#execution-answer`)
- **PES-03.** Subito dopo la frase → «autorizzato» spiegato come previsione definitiva, con il collegamento al vocabolario [#38 c.1; consegna]. (selettore: `#previsto .home-source`)
- **PES-04.** Prima schermata a 390×844, italiano e inglese → titolo, frase e la cifra della prima domanda; nessun comando prima della frase [#38; modello A2].
- **PES-17.** Scorrere la pagina → «Domanda 1 di 5» … «Domanda 5 di 5»: la prima risponde all'`h1` accanto alla frase, poi «E negli altri anni?», «Dove i pagamenti superano o restano sotto il bilancio iniziale?», «E delle entrate previste, quanto è stato riscosso?» e «Da quali imposte viene lo scarto rispetto alle previsioni?»; poi la striscia «Il bilancio in 4 domande» (SITO-82…87). Nessuna scheda scura, nessun «Come pubblicato / Rivalutato a oggi» [modello A2].

### Le cinque domande

- **PES-18.** Domanda 1 → la cifra è il pagato in conto competenza delle spese finali dell'ultimo anno; sotto, bilancio iniziale, autorizzazione definitiva e pagato sulla stessa scala da zero (con lo snapshot di oggi 915,8, 941,6 e 843,9 miliardi), il pagato in primario; la nota dice il non pagato, fatto sulle cifre stampate (941,6 − 843,9 = 97,7), e il riquadro accanto dice che lo scarto non è automaticamente un risparmio [consegna; data-plan, «Esecuzione e riscossione»]. (selettore: `#pagato`)
- **PES-19.** Domanda 2 → la cifra è il pagato in % dell'autorizzazione definitiva dell'ultimo anno (calcolo del portale, sui valori pieni), la nota dice l'anno con la quota più bassa e quello con la più alta; il grafico ha due linee, pagato e autorizzato, in euro come pubblicati; «I valori, anno per anno» ha tutti gli anni dello snapshot, e valgono SITO-42…SITO-54 per anno scelto e confronto fra due anni [consegna]. (selettore: `#storia`)
- **PES-20.** Domanda 3 → pagato in conto competenza meno bilancio iniziale per categoria economica (tutte tranne la 61): nel grafico le otto differenze più grandi in valore assoluto, dalla più alta alla più bassa, nei due versi su una scala simmetrica attorno allo zero, con il segno scritto; la cifra è la differenza positiva più grande; il riquadro dice che il confronto è con il bilancio iniziale, che superarlo non è superare il tetto finale e quante categorie hanno pagato più della loro autorizzazione definitiva (nel 2025 nessuna); la tabella dei dettagli ha tutte le categorie con iniziale, definitivo, pagato e il nome ufficiale [consegna; data-plan]. (selettore: `#categorie`)
- **PES-21.** Domanda 4 → due barre da zero confrontano previsto definitivo e riscosso, sulla stessa scala. Seguono tre scarti per categoria, da uno zero centrale comune: meno a sinistra, più a destra. La nota dà quota riscossa e differenza complessiva, calcolate sui valori pieni. Prestiti esclusi; importi, quote per categoria e accertato nei dettagli.
- **PES-22.** Domanda 5 → riscosso meno previsione definitiva per tipologia di imposta del Titolo I (aggregata su «Codice Tipologia» e «Tipologia»): nel grafico le otto differenze più grandi in valore assoluto, dal minor riscosso più grande; IVA e IRPEF sotto la previsione, altre voci sopra; la tabella ha tutte le tipologie (13 nel 2025) e la frase dei dettagli dice che sommano gli articoli del Titolo I (515) e tornano ai suoi totali, 651.975.240.057 euro previsti e 631.498.831.309,37 riscossi [consegna; acceptance, «Riscossione»]. (selettore: `#imposte`)
- **PES-11.** In ogni domanda, nei dettagli, il CSV originale → si apre in una scheda nuova sulla pubblicazione BDAP dell'anno letto: il rendiconto delle spese per le domande 1–3, quello delle entrate per le domande 4 e 5 [CLAUDE.md].
- **PES-12.** Le parole «previsione definitiva», «impegno», «pagato», «accertato», «riscosso» e «versato» → portano al vocabolario (SITO-30) [#33; modello A2].
- **PES-23.** Aprire un link della pagina di prima → `#spese-finali` e `#tre-numeri` portano alla domanda 1 (`#pagato`), `#entrate-finali` e `?ambito=entrate` alla domanda 4 (`#entrate`), `#voce-per-voce` e `?voce=`, `?anno=` alla domanda 3 (`#categorie`); l'indirizzo si riscrive con l'ancora nuova, senza i parametri di prima [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **PES-13.** «ha speso» o «ha incassato» detti dell'autorizzato o del previsto [CLAUDE.md; brief 4].
- **PES-14.** Il non pagato della domanda 1 scritto più di una volta nella sua scheda: sta nella nota della risposta e non si ripete nei dettagli [#38 c.1; D27].
- **PES-24.** Uno scarto chiamato risparmio, spreco o evasione: le parole compaiono solo per dire che lo scarto non lo è [consegna; data-plan].

## Debito pubblico (`/debito-pubblico`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`): l'apertura con la risposta, poi quattro domande che si seguono, forma e durata dentro «Altre domande sul debito», il confronto europeo. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/debt-model.ts`; i quattro grafici a linee li disegna `src/site/debt-page.ts`. Tutte le cifre sono come pubblicate: la pagina non ha «Rivalutato a oggi». Ritirati con il modello A2 i controlli delle cinque schede di prima: DEB-08, DEB-09, DEB-11, DEB-16, DEB-18, DEB-22, DEB-24, DEB-25, DEB-27.

### All'apertura

- **DEB-01.** Aprire la pagina → l'`h1` è «Quanto debito abbiamo e chi lo possiede?» [#39].
- **DEB-02.** Leggere la prima frase → «A fine <anno> il debito pubblico italiano vale <X> mld €, il <p>% del PIL.»: prima l'importo in euro, poi la quota sul PIL, dell'ultimo anno, come pubblicati [#39; rev. #24]. (selettore: `#debito-intro-answer`)
- **DEB-03.** Subito dopo la frase → il PIL spiegato fra parentesi («prodotto interno lordo») [#39]. (selettore: `#debito .home-source`)
- **DEB-04.** Prima schermata a 390×844 → `h1` e frase; prima della frase nessun comando [#39; design system, 03-page-anatomy «The first screen»].
- **DEB-05.** Scorrere la pagina → «Domanda 1 di 4» … «Domanda 4 di 4»: «Quanto debito abbiamo?», «È sempre stato così?», «Chi detiene il debito?», «Quanto costano gli interessi?»; poi un dettaglio chiuso «Altre domande sul debito», il confronto europeo, in fondo «Continua» e le altre domande del gruppo. Una sola scheda scura, la seconda domanda [modello A2].

### Le quattro domande

- **DEB-06.** Domanda 1 → la cifra è il debito di fine anno in euro; sotto, Italia e UE-27 in percentuale del PIL sulla stessa scala, dello stesso anno dello stock (la barra più lunga riempie la riga) [consegna, Debito]. (selettore: `#quanto-debito`)
- **DEB-07.** Domanda 2, la scheda scura → la frase dice il debito del primo e dell'ultimo anno in euro e in % del PIL e il salto più grande della quota fra due anni consecutivi, senza cause; due grafici, euro e % del PIL, ognuno con la sua scala [consegna; modello A2, tre regole della scheda scura]. (selettore: `#sempre-cosi`)
- **DEB-10.** Aprire «I valori, anno per anno» sotto un grafico → la tabella ha tutti gli anni dello snapshot con gli stessi valori del grafico; valgono SITO-42…SITO-54 per anno scelto e confronto fra due anni [consegna, condizioni comuni].
- **DEB-12.** Domanda 3 → sei gruppi di detentori dal più grande, ognuno con «<p>% · <X> mld €»; la cifra è l'importo del più grande; toccare una riga la apre e dice chi ci sta dentro; la didascalia dice che le quote sono un calcolo del portale e se i dati dell'anno sono provvisori [#39; consegna]. (selettore: `#chi-lo-detiene`)
- **DEB-13.** Domanda 4 → la cifra sono gli interessi passivi di tutta la PA (Eurostat, D41PAY, S.13 consolidato); accanto, separata e visibile senza aprire nulla, la spesa per interessi che il bilancio dello Stato autorizza (BDAP), detta previsione definitiva e non pagamento; le due cifre non si sottraggono e la loro differenza non compare; due grafici, uno per serie [consegna, «Stato, PA e interessi»]. (selettore: `#interessi`)
- **DEB-14.** Aprire «Altre domande sul debito» → «In che forma è il debito?» (tre righe, dalla più grande) e «Con quale durata è emesso il debito?» (cinque classi in ordine di durata), con quota e importo per riga [#39].
- **DEB-15.** Nessun «Come pubblicato / Rivalutato a oggi» sulla pagina: tutte le cifre sono come pubblicate dalla fonte [modello A2].
- **DEB-17.** Aprire un link della pagina di prima, `?scene=holders&anno=2021&voce=householdsOther` → la pagina porta alla domanda dei detentori e l'indirizzo diventa `#chi-lo-detiene`; `?scene=maturity` apre «Altre domande sul debito» e porta alla durata [consegna: le ancore pubbliche si migrano in modo esplicito].
- **DEB-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo e la pagina inglese resta in cima [integrazione 0faf054].
- **DEB-20.** Nel riquadro europeo → una scheda leggera di classifica, senza il menu «Che cosa confrontiamo» e senza riquadro della risposta: anno e misura (quota sul PIL, euro per abitante) stanno in «Dettagli, metodo e fonte», dove la tabella è la classifica completa dei 27 Stati e la fonte è solo Eurostat; la didascalia segue anno e misura e dice «dal valore più alto al più basso, non dal migliore al peggiore»; la classifica breve tiene Italia, Francia e Germania con la riga di buco «… altri N paesi …»; la serie storica, chiusa dietro «Com'è cambiato dal <primo anno>?», ha i suoi paesi e «Aggiungi paesi» fino a quattro oltre all'Italia. Erano EUR-06…EUR-14, ritirati da /europa con il modello A2 e rimasti qui, dove il riquadro vive ancora (`src/site/europe.ts`) [#40; D38; integrazione aaf06e26]. (selettore: `[data-europe="debt"]`)
- **DEB-21.** Nel riquadro europeo guardare le pillole della misura → la pillola della quota sulla spesa non c'è, perché al debito non si applica [#40; D38].
- **DEB-26.** Grafico della quota sul PIL → una sola nota sul salto più ampio fra due anni consecutivi: «<anno>: <+n,n> punti in un anno», la differenza delle due quote pubblicate in `debt.json` arrotondata a un decimale, la stessa che dice la frase della domanda 2; nessun'altra nota nella pagina; la didascalia dice «Nota sul grafico: calcolo del portale.»; la nota non dice una causa [#53; AGENTS.md p.3].

### Da non vedere mai

- **DEB-23.** Una prima frase che apre con un rapporto o una differenza da rileggere («17,3 punti sotto il 2020 … +517,7 mld €») invece che con l'importo e la quota sul PIL [rev. #24].
- Gli interessi della PA e quelli autorizzati dallo Stato sottratti l'uno dall'altro, o l'autorizzazione dello Stato chiamata spesa pagata [consegna].

## Pensioni (`/pensioni`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Pensioni»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre, larghezze e classi delle barre le scrive `scripts/build-leads.ts` da `src/site/pensions-model.ts`; il grafico della quota sul PIL e le quattro tabelle dei dettagli li disegna `src/site/pensions-page.ts`. Una fonte sola, `pensions.json`: Eurostat, ESSPROS (spesa per pensioni in euro e in % del PIL, `spr_exp_pens`; beneficiari, `spr_pns_ben`; entrate della protezione sociale, `spr_rec_sumt`) e indagine sulle forze di lavoro (occupati da 15 a 64 anni, `lfsi_emp_a`), per l'Italia e, per il confronto della domanda 4, Francia, Germania e Spagna; somme, resti, quote e beneficiari per 100 occupati sono calcoli del portale. La pagina non rivaluta euro: niente «Come pubblicato / Rivalutato a oggi». Ritirati con il modello A2 le schede con la scelta dell'anno (spesa in euro, occupati per pensionato, finanziamento), la missione del bilancio dello Stato, le previsioni di popolazione, la nota sul salto, il pulsante «Condividi» e i link `?scene=`/`?anno=`/`?voce=`/`?eta=`: PEN-02, PEN-03, PEN-04, PEN-05, PEN-06, PEN-07, PEN-08, PEN-09, PEN-10, PEN-11, PEN-12, PEN-13, PEN-14, PEN-15, PEN-16, PEN-17, PEN-18, PEN-19, PEN-20, PEN-21, PEN-22, PEN-23, PEN-24, PEN-25, PEN-27, PEN-28, PEN-29, PEN-30, PEN-31, PEN-32 e PEN-33.

### All'apertura

- **PEN-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Quanto pesano le pensioni?» («How much do pensions weigh?»), uguale alla domanda del menu, e sta già nell'HTML servito, prima di qualunque script [#35; NAV_LINKS; consegna, Pensioni].
- **PEN-34.** Leggere la prima frase → in grassetto: «Nel <anno> in Italia si spendono in pensioni <z> miliardi di euro: <x> euro ogni 100 euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) <y> euro, dato che può ancora cambiare.»: la spesa in euro per prima, perché nessuno la legga come il PIL, poi la quota del PIL che Eurostat pubblica in percentuale detta in euro ogni 100 euro prodotti, sull'ultimo anno che hanno l'Italia e l'UE-27 (con lo snapshot di oggi il 2024: 350,4 miliardi di euro, 15,85 e 12,57 euro), due decimali come li pubblica Eurostat; «, dato che può ancora cambiare» solo se l'UE-27 porta la nota «p» (provvisorio), «, una stima» se porta la «e», niente se non ha note; già nell'HTML (`npm run build:leads`) e riscritta dallo snapshot (SITO-03), in italiano e in inglese [consegna, Pensioni; letture alla cieca del 13 dicembre 2026]. (selettore: `#pensioni-intro-answer`)
- **PEN-35.** Scorrere la pagina → «Domanda 1 di 4» … «Domanda 4 di 4»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «Come è cambiato questo peso?», «Quali pensioni formano il totale?» e «Quanti pensionati e quante persone che lavorano?»; poi «Altre domande sulle pensioni», chiuso; nessuna scheda scura, nessun commutatore «Come pubblicato / Rivalutato a oggi»; in fondo «Continua» verso `/debito-pubblico` e le altre domande del gruppo [modello A2].

### Le quattro domande

- **PEN-36.** Domanda 1 → la cifra sono gli euro spesi in pensioni in Italia ogni 100 euro prodotti nell'anno della frase («15,85 €»: la quota del PIL pubblicata, detta in euro); sotto, una riga sola: «Tutte le pensioni, non solo quelle pagate dallo Stato.»; il disegno sono due punti sulla stessa scala da zero (0, metà, limite, con «€» sul limite e il titolo dell'asse «Euro in pensioni ogni 100 euro prodotti dal paese»), l'Italia piena in primario e l'UE con il cerchio vuoto, ognuno con nome e cifra, e fra i due il tratto in primario che è la distanza, con la sua cifra scritta sotto, segno e unità («+3,28 €» con lo snapshot di oggi); nessuna barra e nessuna avvertenza sotto il disegno; nei dettagli: ESSPROS spiegato, «UE» è l'UE-27 pubblicata da Eurostat, la cifra in euro è la quota del PIL in percentuale (PC_GDP), la distanza è un calcolo del portale [consegna, Pensioni; prototipo «Il dato parla da sé»; letture alla cieca del 13 dicembre 2026]. (selettore: `#peso`)
- **PEN-37.** Domanda 2 → la cifra va dal primo anno pubblicato all'ultimo («13,37 → 15,85 €», 1995 e 2024); la nota dice l'anno del massimo con il suo valore e se l'Italia è sempre stata sopra l'UE da quando l'UE ha dati («Massimo nel 2020: 17,57 €. Sempre sopra l’UE, che ha dati dal 2008.»); il grafico parte da zero, l'Italia piena e l'UE tratteggiata da quando c'è, e il massimo della frase è segnato sulla linea con anno e valore («2020 · 17,57 €»); nessuna didascalia e nessuna avvertenza sotto il grafico: che è una quota del PIL, e cambia anche quando cambia il PIL, lo dicono i dettagli; «I valori, anno per anno» ha una riga per anno e scrive «n.d.» dove manca il dato [consegna, Pensioni; prototipo «Il dato parla da sé»]. (selettore: `#storia`)
- **PEN-38.** Domanda 3 → la cifra è la parte del totale della categoria più grande (70,2% con lo snapshot di oggi), con i due importi, in miliardi di euro scritti per esteso, e «Percentuale calcolata da questo sito»; se Eurostat segna gli importi come provvisori la nota finisce con «Dati che possono ancora cambiare.». Sopra il disegno: «Il riquadro intero è il totale: <totale> miliardi di euro (mld €)», che dice che cosa è il riquadro e scioglie la sigla dei tasselli piccoli. Il riquadro è fatto di tasselli in proporzione: il più grande a sinistra in primario, con l'importo per esteso, gli altri in colonna in grigio con «mld €», e l'area di ognuno è la sua parte del totale. I tasselli portano il nome di chi riceve la pensione, non la parola della fonte: «A chi ha raggiunto l’età della pensione» (vecchiaia), «Ai familiari di chi è morto» (superstiti), «A chi va in pensione prima dell’età» (pensioni anticipate), «Invalidità»; i nomi ufficiali e i codici di Eurostat restano nella tabella dei dettagli. Fino a cinque categorie hanno ciascuna il suo tassello; quando sono di più, le più piccole sono sommate in «Altre pensioni». Un tassello troppo basso per il suo nome lo porta scritto sotto, nella sua colonna, con l'importo, come un tassello (se è l'ultimo e sotto non resta spazio vuoto; altrimenti una frase sotto il disegno). Nessuna avvertenza sotto il disegno. Il riquadro è largo quanto la scheda a ogni larghezza, senza un vuoto alla sua destra. Una categoria senza importo non ha tassello e viene dichiarata nei dettagli, senza convertirla in zero; nei dettagli la tabella con tutte e sette le categorie, la somma e la differenza. Se la somma pubblicata non arriva al totale, la differenza resta vuota in fondo alla colonna. Lo snapshot conserva categorie, codici e flag ufficiali [consegna, Pensioni; prototipo «Il dato parla da sé»; letture alla cieca del 13 dicembre 2026]. (selettore: `#composizione`)
- **PEN-39.** Domanda 4 → la cifra è il numero di pensionati (beneficiari di almeno una pensione) in Italia ogni 100 persone che lavorano (occupati da 15 a 64 anni; 68,3 con lo snapshot di oggi), sull'ultimo anno che hanno tutti e quattro i paesi (2024); la nota: «Numero calcolato da questo sito. Non dice chi paga le pensioni.»; il disegno sono quadrati che si contano, un blocco per Francia, Italia, Germania e Spagna, dal rapporto più alto: sopra i blocchi una riga dice «100 quadratini: 100 persone che lavorano. Quelli pieni: i pensionati.»; ogni paese ha nome, numero e parola («68,3 pensionati») sopra un solo riquadro di 100 quadrati vuoti, e sugli stessi quadrati se ne riempiono da sinistra tanti quanti i beneficiari arrotondati all'unità; l'Italia in primario, nessun blocco UE; beneficiari / (occupati in migliaia × 1.000) × 100, calcolo del portale; nessuna avvertenza sotto il disegno: le note di Eurostat dell'anno (occupati di Francia e Spagna con definizione diversa, beneficiari tedeschi stimati) aprono i dettagli, per esteso, seguite da che cosa sono «pensionati» e «persone che lavorano», dai beneficiari al 31 dicembre anche residenti all'estero, dagli occupati come media dei quattro trimestri, dal totale UE escluso per i doppi conteggi, dall'arrotondamento del disegno e dalla tabella con i due conteggi in milioni, le note e il rapporto. Un solo blocco di 100 quadrati vuoti in cima, staccato dai paesi, sembrava un segnaposto non caricato (proprietario, 13 dicembre 2026); tolto del tutto, sei lettori su sette non capivano il disegno; due strisce per paese, una vuota e una piena, erano troppo complicate: i pensionati si disegnano sugli stessi 100 quadrati (proprietario, 13 dicembre 2026) [consegna, Pensioni: «Stesso 2024 per paesi; THS_PER convertito …»; letture alla cieca del 13 dicembre 2026]. (selettore: `#persone`)
- **PEN-40.** Aprire «Altre domande sulle pensioni» → totale delle entrate della protezione sociale, poi contributi sociali, tasse di tutti e altre entrate, con «quota · euro», sfalsati su una scala da 0 a 100. Il riquadro dice che riguarda tutta la protezione sociale, non solo le pensioni.
- **PEN-41.** Aprire un link della pagina di prima (`?scene=spend`, `?scene=workers&anno=2015`, `#pensions-workers`, `?scene=funding&anno=2015&voce=generalGovernment`, `?euro=oggi&scene=spend&…&da.pensioni.spend=…`) → la pagina porta alla domanda nuova (`#peso`, `#persone`, `#finanziamento` con «Altre domande» aperto) e l'indirizzo perde i parametri di prima; `?scene=retirement&eta=65&anno=2030` resta in cima, senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].
- **PEN-43.** Aprire la pagina su un telefono e scorrere → i disegni sotto il primo schermo (la linea, i tasselli, i quadrati) aspettano ritagliati, senza cambiare l'altezza della scheda, ed entrano da sinistra la prima volta che arrivano in vista, una volta sola; il disegno della prima domanda, già in vista, non aspetta; con «riduci movimento» nessun disegno aspetta e nessuno si muove: il grafico finito è quello scritto nell'HTML [prototipo «Il dato parla da sé»].

### Da non vedere mai

- **PEN-26.** Il mazzo di schede, la fila di ancore sotto la prima scheda, l'occhiello «Analisi interattiva» [#35; rev. #24].
- **PEN-42.** Una causa del peso o dei suoi salti; il rapporto fra beneficiari e occupati detto come un rapporto di finanziamento («occupati per pensionato», «pagano le pensioni»); il totale UE dei beneficiari usato come riferimento; un nome dato al resto della spesa [consegna, Pensioni; AGENTS.md p.3].

## Lavoro (`/lavoro`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Lavoro»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/labour-model.ts`; i quattro grafici a linee e le tabelle dei dettagli li disegna `src/site/labour-page.ts`. Una fonte sola, i tassi Eurostat `lfsi_emp_q` di `come-va.json` (destagionalizzati, 15-64 anni, in % della popolazione della stessa età: occupazione `EMP_LFS` e attività `ACT`, Italia e UE-27, totale, donne e uomini); differenze in punti, distanza e composizione su 100 persone sono calcoli del portale. Ritirati con il modello A2 i controlli della scheda per governo e dei conteggi in migliaia: LAV-02, LAV-03, LAV-04, LAV-05, LAV-06, LAV-07, LAV-08, LAV-09, LAV-10, LAV-11, LAV-12, LAV-13 e LAV-14.

### All'apertura

- **LAV-01.** Aprire la pagina → l'`h1` è «Quante persone lavorano in Italia?» [#37; consegna, Lavoro].
- **LAV-15.** Leggere la prima frase → «Nel <n-esimo> trimestre <anno> in Italia lavorava il <p>% delle persone fra 15 e 64 anni; nell’UE-27 il <q>%.», con l'articolo che segue la pronuncia (il, l’, lo), sull'ultimo trimestre in cui ci sono tutte le serie della pagina (con lo snapshot di oggi il secondo trimestre 2026: 63,2% e 71,2%) [consegna, Lavoro]. (selettore: `#lavoro-intro-answer`)
- **LAV-16.** Prima schermata a 390×844 → `h1` e frase; prima della frase nessun comando [consegna, condizioni comuni].
- **LAV-17.** Scorrere la pagina → «Domanda 1 di 4» … «Domanda 4 di 4»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «È sempre stato così?», «Dove si concentra la distanza?», «E chi non lavora?»; nessuna scheda scura; in fondo «Continua» e le altre domande del gruppo [modello A2].

### Le quattro domande

- **LAV-18.** Domanda 1 → la cifra è il tasso di occupazione italiano; la nota dà l'UE-27 e la distanza in «punti percentuali»; sotto, Italia e UE-27 su una riga che va da 0 a 100 persone su 100, la stessa scala per tutte e due [consegna, Lavoro]. (selettore: `#tasso-occupazione`)
- **LAV-19.** Domanda 2 → la cifra è la variazione del tasso italiano dal primo trimestre comune all'ultimo, in punti («+5,8 punti»), mai in percentuale; il grafico disegna Italia e UE-27, il secondo la distanza UE-27 meno Italia trimestre per trimestre; dove Eurostat segnala una rottura di serie (oggi il T1 2018 italiano, flag «b») la linea si interrompe prima di quel trimestre e il punto resta, vuoto, e la didascalia lo dice; «I valori, trimestre per trimestre» ha tutti i trimestri, con «(b)» accanto al valore segnalato [consegna, Lavoro; data-plan]. (selettore: `#storia`)
- **LAV-20.** Domanda 3 → donne e uomini, ognuno confrontato con il dato UE-27 dello stesso sesso nello stesso trimestre: la cifra è la distanza fra le donne («Italia sotto l’UE-27 di … punti»), la nota quella fra gli uomini; quattro barre su 0-100; i due grafici (donne, uomini) hanno la stessa scala [consegna, Lavoro]. (selettore: `#donne-uomini`)
- **LAV-21.** Domanda 4 → su 100 persone fra 15 e 64 anni in Italia: occupate (il tasso di occupazione), in cerca di lavoro (attività meno occupazione) e inattive (100 meno attività), che sommano a 100 entro l'arrotondamento; la cifra è quante non lavorano; il riquadro che dice che la quota in cerca di lavoro non è il tasso di disoccupazione si legge senza aprire nulla; nei dettagli la tabella mette accanto l'UE-27; a 390 px nessuno scorrimento di lato [consegna, Lavoro; data-plan]. (selettore: `#chi-non-lavora`)
- **LAV-22.** Aprire un link della pagina di prima (`?governo=renzi`, `?serie=inattivi`, `#come-va-card`) → la pagina porta alla domanda nuova (`#tasso-occupazione`, o `#chi-non-lavora` per disoccupati e inattivi) e l'indirizzo resta senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **LAV-23.** Una causa («perché», «per colpa», «grazie a», «crisi», «covid»), un conteggio di persone in migliaia o milioni, un governo, o il tasso di disoccupazione sommato alle quote su 100 persone [AGENTS.md p.3; consegna, Lavoro].

## Regioni (`/regioni`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Regioni»): l'apertura con la risposta, poi tre domande che si seguono. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/regioni-model.ts` per il territorio di partenza (il Piemonte); `src/site/regioni-page.ts` le riscrive a ogni scelta del territorio, disegna la storia e scrive tabelle e file CSV dei dettagli. Una fonte sola, `territorial-accounts.json`: entrate, spese e interessi del settore PA consolidato dai Conti Pubblici Territoriali e gli abitanti al 1° gennaio da Eurostat (`demo_r_d2jan`, NUTS 2, Trento e Bolzano separati). Il residuo per abitante, [entrate − (spese − interessi)] × 1.000.000 ÷ abitanti dello stesso anno, arrotondato all'euro dopo la divisione, è un calcolo del portale; gli euro sono correnti. La spesa dello Stato per regione (BDAP) esce dalla pagina: perimetro diverso, e la scheda stessa diceva di non confrontarla; lo snapshot resta sincronizzato. Ritirati con il modello A2 la frase in miliardi con le due estremità, l'apertura in una colonna, la fila degli anni della classifica, il tocco su una riga che apriva la storia, «Di più», la scheda della spesa dello Stato con le sue misure e il suo asse, la sua avvertenza, il rimontaggio al cambio di tema e i parametri `?anno`, `?misura`, `?anno-stato`: REG-02, REG-05, REG-06, REG-08, REG-10, REG-11, REG-12, REG-13, REG-16 e REG-17.

### All'apertura

- **REG-01.** Aprire la pagina → l'`h1` è «Quali territori versano più di quanto ricevono?», la domanda del menu (in inglese «Which territories contribute more than they receive?»), con sopra l'occhiello «Conti Pubblici Territoriali · Presidenza del Consiglio, con Eurostat» [consegna, Regioni; NAV_LINKS; D9].
- **REG-23.** Leggere la prima frase, in grassetto → «Nel <anno>, in <n> territori su 21 le entrate pubbliche attribuite superano le spese senza interessi. Il residuo per abitante, calcolo del portale, va da <x> euro (<territorio>) a <y> euro (<territorio>).», per l'ultimo anno con gli abitanti di tutti i territori (con lo snapshot di oggi il 2023: 12 su 21, da 6.966 euro in Lombardia a −4.213 in Sardegna), già nell'HTML e riscritta dallo snapshot (SITO-03) [consegna]. (selettore: `#regions-answer`)
- **REG-03.** Subito dopo la frase → il residuo spiegato come differenza fra entrate e spese attribuite, senza interessi, divisa per gli abitanti Eurostat: un calcolo del portale; si legge anche con JavaScript spento; «residuo fiscale» porta al vocabolario, in italiano e in inglese [#40; #33]. (selettore: `#regioni .home-source`)
- **REG-04.** Prima schermata a 390×844, italiano e inglese → titolo e frase; nessun comando prima della frase [#40; modello A2].
- **REG-24.** Scorrere la pagina → «Domanda 1 di 3» … «Domanda 3 di 3»: la classifica accanto alla frase (`#residuo`), poi «E nel territorio scelto?» (`#componenti`) e «È sempre stato così?» (`#storia`). Nessuna scheda scura, nessun «Come pubblicato / Rivalutato a oggi» [modello A2].

### Le tre domande

- **REG-25.** Domanda 1 → tutti i 21 territori, dal residuo per abitante più alto al più basso, con il segno scritto e il meno vero, su una scala simmetrica attorno allo zero uguale per tutte le righe; la cifra è il residuo più alto; il riquadro fuori dai dettagli dice che il residuo non misura quanto pagano e ricevono i residenti, né i trasferimenti fra regioni, né la qualità dei servizi; la tabella dei dettagli ha i 21 territori con abitanti, entrate e spese senza interessi per abitante, e il file CSV gli stessi valori [consegna; data-plan, «Regioni e ricchezza»].
- **REG-07.** Guardare la classifica a 390 px → tutti i 21 nomi e tutti i 21 valori sono scritti, col segno e il meno vero; ogni barra è lunga quanto il suo valore sulla stessa scala; nessuno scorrimento di lato [D38; #40].
- **REG-26.** Domanda 2 → il menu «Territorio» (un campo con l'etichetta dentro, acceso quando arrivano i dati) ha i 21 territori dei CPT, Trento e Bolzano separati, e parte dal Piemonte. Scegliere ognuno, in italiano e in inglese, cambia insieme risposta, le due barre (entrate e spese senza interessi per abitante), titoli, storia, tabelle e file CSV dei dettagli; la scala delle due barre resta la stessa per tutti i territori; la nota avverte quando il residuo arrotondato si scosta di 1 euro dalla differenza delle due cifre arrotondate. La scelta va nell'indirizzo (`?regione=<codice CPT>`), tranne il Piemonte di partenza [consegna; D30]. (selettore: `#regions-territory`)
- **REG-27.** Aprire un link con `?regione=<codice>` → la pagina parte da quel territorio; un codice che lo snapshot non ha (`04`, il Trentino-Alto Adige che i CPT dividono in due, o uno scritto a mano) torna al Piemonte e sparisce dall'indirizzo, senza errori [consegna: «codice ignoto gestito»].
- **REG-28.** Domanda 3 → la linea del residuo per abitante del territorio scelto, in euro correnti, dallo stesso primo anno per tutti i territori (con lo snapshot di oggi il 2001: per il 2000 Eurostat non pubblica Emilia-Romagna e Marche con i confini di oggi); grafico, «I valori, anno per anno» e la tabella dei dettagli dicono le stesse cifre; nessun anno stimato o interpolato; valgono SITO-42…SITO-54 per anno scelto e confronto fra due anni [consegna; data-plan]. (selettore: `#storia`)
- **REG-29.** Aprire un link della pagina di prima → `#regions-residual` porta alla domanda 1 (`#residuo`), `#regions-history` e `#regions-more` alla domanda 3 (`#storia`), `#regions-state` in cima; l'indirizzo si riscrive con l'ancora nuova e senza `?anno`, `?misura`, `?anno-stato` [consegna: le ancore pubbliche si migrano in modo esplicito].
- **REG-09.** Sotto la classifica la didascalia chiude con «Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli.»; nei dettagli la nota sul Lazio (i CPT assegnano la spesa per personale, acquisti e investimenti alla regione dove stanno uffici e opere, quindi le sedi centrali dei ministeri a Roma contano come spesa del Lazio), col collegamento alla Guida ai Conti Pubblici Territoriali, paragrafo 5.1, che si apre in una scheda nuova. La riga dice la regola, non quanto pesa [#40].
- **REG-14.** Aprire «Dettagli, metodo e fonte» → le tabelle scorrono dentro il loro riquadro e la pagina non si allarga [#40 c.6].
- **REG-15.** Aprire «Dettagli, metodo e fonte» della classifica → la formula del residuo per abitante e la frase sul paragrafo 5.3 della guida CPT: senza togliere gli interessi la differenza fra entrate e spese non è un residuo fiscale in senso stretto [#40].

### Da non vedere mai

- **REG-18.** Il pulsante «← Tutte le regioni» o un mazzo di schede [#40].
- **REG-19.** Il menu del territorio prima della classifica [rev. #24].
- **REG-20.** Una percentuale del residuo fiscale (una grandezza che cambia segno) [brief 4].
- **REG-21.** Un nome o un valore mancante nella classifica a 390 px [#40].
- **REG-22.** Una frase che dice quanto pesa l'effetto delle sedi centrali sul residuo del Lazio [#40].

## Europa (`/europa`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Europa»): l'apertura con la risposta, poi tre domande che si seguono. Frasi, cifre, larghezze e classi delle barre le scrive `scripts/build-leads.ts` da `src/site/europe-page-model.ts`; il grafico della storia e le tre tabelle dei dettagli li disegna `src/site/europe-page.ts`. Una fonte sola, `europe.json`: Eurostat `gov_10a_exp`, spesa delle amministrazioni pubbliche (settore S13) in % del PIL, totale (`TE`) e per funzione COFOG (`GF01`…`GF10`); differenze in punti, conteggi degli anni e la scelta dei paesi del grafico sono calcoli del portale. Il confronto europeo dentro /debito-pubblico resta di `src/site/europe.ts` (DEB-20, DEB-21). Ritirati con il modello A2 la frase sulla spesa per funzione, la classifica a tredici voci con i suoi comandi, la serie storica con i paesi aggiunti, la scheda a punti e il valore UE-27 contato sulla pagina: EUR-02, EUR-05, EUR-06, EUR-07, EUR-08, EUR-09, EUR-10, EUR-11, EUR-12, EUR-13, EUR-14, EUR-15, EUR-19, EUR-20, EUR-22, EUR-23, EUR-24 ed EUR-25.

### All'apertura

- **EUR-01.** Aprire la pagina → l'`h1` è «La spesa pubblica italiana è più alta che negli altri paesi UE?», la domanda di `NAV_LINKS` (in inglese la sua traduzione), con sopra l'occhiello «Eurostat · …» [#40; D9; consegna, Europa].
- **EUR-26.** Leggere la prima frase → «Nel <anno> la spesa delle amministrazioni pubbliche era il <p>% del prodotto interno lordo (PIL) in Italia e il <q>% nell’UE-27. Stesso anno e stessa definizione per tutti i paesi.», sull'ultimo anno che hanno tutti i 27 paesi e l'UE-27 (con lo snapshot di oggi il 2024: 50,4% e 48,8%), con l'articolo che segue la pronuncia; già nell'HTML (`npm run build:leads`) e riscritta dallo snapshot (SITO-03) [consegna, Europa]. (selettore: `#europa-intro-answer`)
- **EUR-03.** Prima schermata a 390×844 → `h1` e frase; prima della frase nessun comando [#40; consegna, condizioni comuni].
- **EUR-04.** In inglese a 390 px → la risposta sta nella prima schermata [#40].
- **EUR-27.** Scorrere la pagina → «Domanda 1 di 3» … «Domanda 3 di 3»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «È sempre stato così?» e «In quali voci si concentra la differenza?»; nessuna scheda scura; in fondo «Continua» e le altre domande del gruppo [modello A2].

### Le tre domande

- **EUR-28.** Domanda 1 → la cifra è la quota italiana; la nota dà l'UE-27, la distanza in «punti percentuali» e quanti degli altri 26 paesi hanno una quota più alta; otto righe su una scala che parte da zero (il limite arrotondato, oggi 60% del PIL, scritto sotto le barre, contiene tutti i 27 paesi e l'UE-27): il paese più alto e il più basso, Francia, Germania e Spagna, l'Italia e i paesi più vicini all'Italia in classifica fino a sette, con l'UE-27 al suo posto; la selezione è detta nel titolo e nella frase sopra le barre; l'Italia è la sola barra in primario, l'UE-27 è a righe; un dato provvisorio porta «(p)» e la didascalia lo nomina; il riquadro che dice che non è la spesa del bilancio dello Stato e che una quota più alta non misura la qualità dei servizi si legge senza aprire nulla; nei dettagli la tabella ha i 27 paesi e, in fondo, l'UE-27 [consegna, Europa; «Regole dei grafici di confronto»]. (selettore: `#spesa-ue`)
- **EUR-30.** Domanda 2 → la cifra è quanti anni, fra quelli con il dato di tutti e due, l'Italia era sopra l'UE-27 (alla pari non conta come sopra; oggi «13 su 15»); la nota dice da quando l'UE-27 ha il dato (2010) e il valore italiano più alto della serie, senza cause; il grafico disegna l'Italia dal 2000 e l'UE-27 da quando c'è, i buchi restano buchi (mai zeri) e dove Eurostat segna una discontinuità («b») la linea si spezza; «I valori, anno per anno» ha tutti gli anni, con «n.d.» dove manca il dato [consegna, Europa]. (selettore: `#storia`)
- **EUR-29.** Domanda 3 → la cifra è la voce COFOG con la differenza più grande fra la quota italiana e quella dell'UE-27, in punti di PIL, sull'ultimo anno in cui l'Italia e l'UE-27 hanno tutte e dieci le voci; otto righe (le differenze più grandi in valore assoluto, a parità nell'ordine dei codici), dalla più alta, con il nome intero sopra la barra, la barra dallo zero al centro (a sinistra le voci sotto l'UE-27, a destra quelle sopra) sulla stessa scala simmetrica per tutte le righe e la cifra a parte con il segno; nessun colore per il verso; una frase sopra le barre dice che cosa vuol dire sinistra e destra; nei dettagli la tabella ha tutte e dieci le voci con Italia, UE-27 e differenza [consegna, Europa]. (selettore: `#funzioni`)
- **EUR-16.** Leggere le cifre → formato del sito, col meno vero [#40; rev. #24].
- **EUR-31.** Aprire un link della pagina di prima (`#europa-spesa`, `?voce=GF07&misura=perCapita`, `?voce=debt&anno=2020`, `#europe-comparison`) → la pagina porta alla domanda nuova (`#funzioni` per la spesa per funzione, `#spesa-ue` per il resto) e l'indirizzo resta senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **EUR-17.** Schede di argomento o comandi fra l'`h1` e la risposta [rev. #24; #40].
- **EUR-18.** Il nome dell'Italia con un peso diverso dagli altri paesi [#40; rev. #24].
- **EUR-21.** «primo» usato per dire «migliore», una causa («perché», «per colpa», «grazie a», «crisi», «covid») o, a 390 px, uno scorrimento di lato: la tabella dei paesi dice «la prima è la più alta, non la migliore» [AGENTS.md p.3; README DS].

## Crescita (`/crescita`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Crescita»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre, larghezze e classi delle barre le scrive `scripts/build-leads.ts` da `src/site/growth-model.ts`; il grafico del ritorno al 2008 e le tabelle dei dettagli li disegna `src/site/growth-page.ts`. Una fonte sola, `come-va.json` (Eurostat `namq_10_gdp` e la cronologia dei governi); ogni variazione, l'indice riportato al T1 2008 e i periodi dei governi sono calcoli del portale. Ritirati con il modello A2 i controlli della scheda per governo di prima: CRE-02, CRE-03, CRE-04, CRE-06, CRE-08, CRE-09, CRE-10, CRE-11, CRE-12, CRE-13, CRE-14 e CRE-15 (CRE-05 e CRE-07 lo erano già con D38).

### All'apertura

- **CRE-01.** Aprire la pagina → l'`h1` è «Cresciamo quanto gli altri?» [#37].
- **CRE-16.** Leggere la prima frase → «Tra il <n-esimo> trimestre <anno> e il <n-esimo> trimestre <anno> il prodotto interno lordo (PIL) reale italiano è cresciuto del <p>%; nell’UE-27 del <q>%.»: i trimestri sono il primo e l'ultimo che l'Italia e l'UE-27 hanno tutti e due, scritti per esteso; la sigla PIL è sciolta alla prima volta [consegna, Crescita; AGENTS.md p.4]. (selettore: `#crescita-intro-answer`)
- **CRE-17.** Prima schermata a 390×844 → `h1` e frase; prima della frase nessun comando [consegna, condizioni comuni].
- **CRE-18.** Scorrere la pagina → «Domanda 1 di 4» … «Domanda 4 di 4»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «Quando siamo tornati al livello del 2008?», «E gli altri paesi?», «Il divario cambia nei periodi dei governi?»; nessuna scheda scura; in fondo «Continua» e le altre domande del gruppo [modello A2].

### Le quattro domande

- **CRE-19.** Domanda 1 → la cifra è la crescita del PIL reale italiano fra il primo e l'ultimo trimestre comune, detta calcolo del portale; sotto, Italia e UE-27 sulla stessa scala, con la barra più lunga a tutta riga [consegna, Crescita]. (selettore: `#italia-ue`)
- **CRE-20.** Domanda 2 → la cifra è il primo trimestre dopo il T1 2008 in cui il PIL reale italiano torna sopra quel livello dopo esserci sceso sotto, letto sui trimestri pubblicati e non interpolato; il grafico disegna Italia e UE-27 riportate a 100 nel T1 2008, il trimestre del ritorno segnato sulla linea dell'Italia; «I valori, trimestre per trimestre» ha tutti i trimestri dello snapshot con gli stessi valori [consegna, Crescita]. (selettore: `#recupero-2008`)
- **CRE-21.** Domanda 3 → la cifra è la posizione dell'Italia fra i 27 paesi UE, dalla crescita più alta («primo» vuol dire valore più alto, non migliore), con il primo paese e la sua crescita; la prima vista dichiara «La parte bassa della classifica: 8 paesi su 27» e mostra gli otto più bassi dal più basso, l'Italia compresa e la sola barra in primario; l'UE-27 non è in classifica [consegna, Crescita; AGENTS.md p.3]. (selettore: `#paesi`)
- **CRE-22.** Premere «Mostra tutti i 27 paesi» con il clic, con Invio o con Spazio → l'elenco completo dei 27 sostituisce la prima vista, sulla sua scala, e il pulsante diventa «Mostra solo 8 paesi»; premerlo di nuovo torna alla prima vista; il fuoco resta sul pulsante; a 390 px nessuno scorrimento di lato [consegna, «Stati e interazioni»]. (selettore: `#paesi-tutti`)
- **CRE-23.** Aprire «Dettagli, metodo e fonte» della domanda 3 → la tabella ha sempre tutti i 27 paesi, dal più alto, anche con l'elenco chiuso [consegna, Crescita].
- **CRE-24.** Domanda 4 → una scheda per governo della cronologia, in ordine di tempo; ognuna dice le date di inizio e fine con la durata in mesi e, a parte, i trimestri confrontati (l'ultimo concluso prima di ciascuna data); il governo in carica dice «in carica» e «periodo parziale» e arriva all'ultimo trimestre comune; Italia e UE-27 hanno barre che partono dallo zero al centro sulla stessa scala in tutte le schede (le tacche uguali), con la cifra a parte; nessuna variazione è annualizzata; il limite di lettura («non l’effetto di un governo») si vede senza aprire nulla [consegna, «Governi»]. (selettore: `#governi`)
- **CRE-25.** Aprire un link della pagina di prima (`?governo=renzi`, `?paesi=…`, `#come-va-card`) → la pagina porta alla domanda nuova (i periodi dei governi o i paesi) e l'indirizzo diventa `#governi` o `#paesi`, senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **CRE-26.** Una causa («perché», «per colpa», «grazie a», «crisi», «covid») o una classifica dei governi: la pagina descrive variazioni osservate [AGENTS.md p.3; consegna, «Governi»].

## Pressione fiscale (`/pressione-fiscale`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Pressione fiscale»): l'apertura con la risposta, poi cinque domande che si seguono. Frasi, cifre, larghezze e classi delle barre le scrive `scripts/build-leads.ts` da `src/site/tax-burden-model.ts`; il grafico della storia e le quattro tabelle dei dettagli li disegna `src/site/tax-burden-page.ts`. Una fonte sola, `come-va.json`: Eurostat `gov_10a_taxag`, settore S13, in % del PIL, la pressione fiscale (`D2_D5_D91_D61_M_D995`, 27 paesi e UE-27) e le imposte sui redditi delle società (`D51B_C2`, Italia, Germania, Francia, Spagna e UE-27), più la cronologia dei governi; differenze in punti, conteggi degli anni e periodi dei governi sono calcoli del portale. Ritirati con il modello A2 i controlli della scheda per governo di prima: PRF-02, PRF-03, PRF-04 e PRF-05.

### All'apertura

- **PRF-01.** Aprire la pagina → l'`h1` è «Quanto pesano tasse e contributi sul PIL?» [#37].
- **PRF-09.** Leggere la prima frase → «Nel <anno> imposte e contributi sociali erano il <p>% del prodotto interno lordo (PIL) in Italia e il <q>% nell’UE-27. È un rapporto aggregato, non l’aliquota pagata da una singola persona.», sull'ultimo anno che l'Italia e l'UE-27 hanno tutte e due (con lo snapshot di oggi il 2024: 42,2% e 40,0%), con l'articolo che segue la pronuncia [consegna, Pressione fiscale]. (selettore: `#pressione-fiscale-intro-answer`)
- **PRF-10.** Prima schermata a 390×844 → `h1` e frase; prima della frase nessun comando [consegna, condizioni comuni].
- **PRF-11.** Scorrere la pagina → «Domanda 1 di 5» … «Domanda 5 di 5»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «È sempre stata sopra l’UE-27?», «E negli altri paesi?», «Come cambia nei periodi dei governi?», «Quanto pesano le imposte sui redditi delle società?»; nessuna scheda scura; in fondo «Continua» e le altre domande del gruppo [modello A2].
- **PRF-08.** La glossa della pressione fiscale (con il PIL sciolto fra parentesi) sta nell'apertura, sopra il grafico, a tutte le larghezze [rev. #24].

### Le cinque domande

- **PRF-12.** Domanda 1 → la cifra è la pressione fiscale italiana nell'ultimo anno comune; la nota dà l'UE-27 e la distanza in «punti percentuali»; sotto, Italia e UE-27 su una scala che parte da zero (il limite arrotondato, oggi 50% del PIL, scritto sotto le barre), la stessa della domanda 3 [consegna, «Regole dei grafici di confronto»]. (selettore: `#livello`)
- **PRF-13.** Domanda 2 → la cifra è quanti anni, fra quelli con il dato di tutti e due, l'Italia era sotto l'UE-27 («9 su 30»: alla pari non conta come sotto); il grafico disegna le due serie anno per anno dal 1995 e la linea dell'UE-27 si ferma dove manca il dato (oggi il 2025), che la nota nomina e la tabella scrive «n.d.», mai zero; «I valori, anno per anno» ha tutti gli anni [consegna, Pressione fiscale]. (selettore: `#storia`)
- **PRF-14.** Domanda 3 → la cifra è quanti degli altri 26 paesi hanno un rapporto più alto di quello italiano, con il più alto, il più basso e i paesi alla pari; il titolo del grafico dichiara la selezione («8 paesi su 27, quelli con il rapporto più alto»), l'Italia è la sola barra in primario, una linea tratteggiata in ogni riga segna l'UE-27 dello stesso anno sulla stessa scala, e una frase la nomina con il suo valore; nei dettagli la tabella ha tutti i 27 paesi [consegna; AGENTS.md p.3]. (selettore: `#paesi`)
- **PRF-15.** Domanda 4 → una scheda per governo della cronologia, in ordine di tempo; ognuna dice le date con la durata in mesi e, a parte, gli anni confrontati (l'ultimo dato non successivo all'anno dell'insediamento e quello non successivo all'anno della fine); il governo in carica dice «in carica» e «periodo parziale» e arriva all'ultimo anno con il dato italiano; le barre partono dallo zero al centro sulla stessa scala in tutte le schede, con la cifra a parte; nessuna variazione è riportata a un anno; il limite di lettura («non l’effetto di un governo») si vede senza aprire nulla [consegna, «Governi»]. (selettore: `#governi`)
- **PRF-06.** Leggere una variazione della pressione fiscale → è in punti («+1,3 punti», «invariata»), non in percentuale; «punti percentuali» per esteso nella nota della domanda 1 [#37; README DS].
- **PRF-16.** Domanda 5 → la cifra è il peso delle imposte sui redditi delle società in Italia, in % del PIL, nell'ultimo anno che hanno Italia, Germania, Francia, Spagna e UE-27; cinque barre su una scala da zero, l'Italia in primario; un dato provvisorio porta «(p)» e la didascalia lo dice; il riquadro che dice che è una voce sola (D51B_C2) e non l'aliquota di una società si legge senza aprire nulla [consegna, Imprese; data-plan]. (selettore: `#imprese`)
- **PRF-17.** Aprire un link della pagina di prima (`?governo=renzi`, `?paesi=…`, `#come-va-card`, `#come-va`) → la pagina porta alla domanda nuova (`#governi`, `#paesi`, `#livello`) e l'indirizzo resta senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **PRF-07.** Italia e UE-27 confrontate su anni diversi: la domanda 1 si ferma all'ultimo anno che hanno tutte e due; l'anno con il solo dato italiano resta nella storia, detto [D38].
- **PRF-18.** Una causa («perché», «per colpa», «grazie a», «crisi», «covid») o una classifica dei governi; a 390 px uno scorrimento di lato [AGENTS.md p.3; consegna, «Governi»].

## Le mie tasse (`/le-mie-tasse`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Le mie tasse»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/taxes-model.ts`; le quattro tabelle dei dettagli e la ricerca della classe le accende `src/site/taxes-page.ts`. Una fonte sola, `irpef.json`: MEF, Dipartimento delle Finanze, il calcolo dell'IRPEF per classi di reddito complessivo (ammontari in migliaia di euro, riga ufficiale TOTALE); rapporti, fasce, quote e medie di classe sono calcoli del portale. La pagina mostra l'IRPEF osservata nelle dichiarazioni, non il simulatore a scaglioni (`src/site/irpef.ts`, che resta per l'esempio del vocabolario). Ritirati con il modello A2 lo scontrino che divideva una stima a scaglioni fra le missioni dello Stato, i campi «Cambia il reddito», i contributi e «Lo sapevi?»: TAS-02, TAS-03, TAS-04, TAS-05, TAS-06, TAS-07, TAS-08, TAS-09, TAS-10, TAS-11, TAS-12, TAS-13, TAS-14, TAS-15, TAS-16, TAS-17, TAS-18, TAS-19, TAS-20, TAS-22, TAS-23 e TAS-24 (TAS-25 era già ritirato).

### All'apertura

- **TAS-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Quanto pesa l’IRPEF sui redditi dichiarati?» («How much IRPEF is reported relative to declared income?»), uguale alla domanda del menu, già nell'HTML servito [NAV_LINKS; consegna, Le mie tasse].
- **TAS-26.** Leggere la prima frase → in grassetto: «Nelle dichiarazioni relative al <anno> risultano <x> miliardi di euro di IRPEF netta su <y> miliardi di reddito complessivo al netto della cedolare secca. Il rapporto è circa <z> euro di IRPEF ogni 100 euro di reddito. È un rapporto fra totali, non l’aliquota di ogni contribuente.» (con lo snapshot di oggi 197,4, 1.052,9 e 18,7, anno d'imposta 2024, dalla riga ufficiale TOTALE); già nell'HTML (`npm run build:leads`) e riscritta dallo snapshot (SITO-03), in italiano e in inglese [consegna; data-plan, «MEF: distribuzione, medie e IRPEF»]. (selettore: `#tasse-intro-answer`)
- **TAS-27.** Scorrere la pagina → «Domanda 1 di 4» accanto alla frase, poi «Quanto risulta di IRPEF ogni 100 euro di reddito?», «Quanti contribuenti ci sono in ogni fascia e quale quota dell’IRPEF viene da quella fascia?» e «Qual è la media nella classe che comprende il tuo reddito?»; nessuna scheda scura; in fondo «Continua» verso `/redditi` e le altre domande del gruppo [modello A2].

### Le quattro domande

- **TAS-28.** Domanda 1 → la cifra è l'IRPEF netta ogni 100 € di reddito complessivo al netto della cedolare secca (imposta netta / reddito della riga TOTALE × 100); due barre sulla stessa scala da zero, il reddito in grigio e l'IRPEF in primario; il riquadro «una sola imposta, l’IRPEF … non calcola le tasse di nessuno» si legge senza aprire nulla; nei dettagli la riga TOTALE come la pubblica il MEF (in migliaia di euro) e la frase che dice di quanto la somma delle classi arrotondate differisce dal totale, senza correggerla [consegna; acceptance, IRPEF]. (selettore: `#classe`)
- **TAS-29.** Domanda 2 → la cifra è il rapporto più alto fra le cinque fasce disgiunte (fino a 20.000; oltre 20.000 fino a 35.000; oltre 35.000 fino a 50.000; oltre 50.000 fino a 100.000; oltre 100.000 €); cinque righe sulla stessa scala da zero, la più alta in primario; ogni riga si apre e dice le classi MEF che contiene e i due totali della fascia; il riquadro «non sono gli scaglioni di legge» si legge senza aprire nulla, e «scaglioni» porta al vocabolario [consegna; acceptance, IRPEF]. (selettore: `#rapporto`)
- **TAS-30.** Domanda 3 → una coppia di barre per fascia: percentuale di tutti i contribuenti e percentuale dell’IRPEF totale dichiarata. Le barre partono dallo stesso zero, su una scala comune (0–50% nello snapshot attuale). I denominatori restano i totali ufficiali MEF, scritti sopra il grafico. Nei dettagli conteggi, imposte, quote e scarto di arrotondamento; nessuna rinormalizzazione.
- **TAS-31.** Domanda 4 → all'apertura la cifra è un esempio dichiarato: l'IRPEF netta media della classe che comprende 30.000 € (imposta netta della classe divisa per tutti i suoi contribuenti, anche quelli senza imposta). Dopo un importo valido, cifra, classe e nota in evidenza seguono il valore scritto, anche cambiando tema. Dopo una modifica, svuotare il campo toglie il risultato precedente e dà un invito; un testo che non è un importo toglie il risultato precedente, dà una richiesta comprensibile e `aria-invalid="true"`. L'esempio iniziale non resta accanto a una risposta personale diversa; −2.000, −1.000, 0, 1.000, 20.000, 20.001, 29.000, 30.000, 35.000, 35.001, 100.000 e 1.000.000 € cadono nelle stesse classi di RED-26; il risultato dice i limiti della classe, la sua IRPEF netta media, quanti contribuenti ha e quanti hanno un'imposta netta, la fascia della domanda 2 e che non è il calcolo dell'imposta del lettore; il reddito scritto non lascia la pagina [consegna, Ricerca classe; acceptance, IRPEF]. (selettore: `#tax-search-amount`, `#tax-search-result`)
- **TAS-32.** Aprire un link della pagina di prima (`#tax-details`, `#tax-boundary`, `#tax-change`, `#tax-form`, `#tax-receipt`) → la pagina porta alla domanda nuova (`#classe-dettagli`, aperto; `#fascia`; `#classe`) e l'indirizzo prende l'ancora nuova [consegna: le ancore pubbliche si migrano in modo esplicito].
- **TAS-21.** La parola «scaglioni» (nella domanda 2) → porta al vocabolario (SITO-30), nella lingua della pagina [#33; integrazione 903cd4a; modello A2].

### Da non vedere mai

- **TAS-33.** Lo scontrino, una stima dell'IRPEF del lettore («paghi», «la tua IRPEF stimata») o l'imposta detta incassata: l'imposta netta è quella dichiarata; le classi statistiche MEF chiamate scaglioni; il rapporto calcolato sul reddito complessivo che comprende la cedolare secca [consegna; data-plan; AGENTS.md p.3].

## Redditi (`/redditi`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Redditi»): l'apertura con la risposta, poi tre domande che si seguono. Frasi, cifre e larghezze delle barre e degli intervalli le scrive `scripts/build-leads.ts` da `src/site/income-model.ts`; le quattro tabelle dei dettagli e la ricerca della classe le accende `src/site/income-page.ts`. Una fonte sola, `income.json`: MEF, Dipartimento delle Finanze (contribuenti e ammontari del reddito complessivo per classe e per età); fasce, quote, classi dei quantili e medie sono calcoli del portale. Ritirati con il modello A2 la tabella a calore per età, il menu «Fascia d'età», «Mostra tutte le 34 classi MEF» (le 34 classi stanno nelle tabelle dei dettagli) e il confronto «quanti dichiarano meno di te» (la consegna chiede la classe, non una posizione): RED-02, RED-03, RED-04, RED-05, RED-06, RED-07, RED-08, RED-09, RED-10, RED-11, RED-12, RED-13, RED-14, RED-15, RED-16, RED-17, RED-18, RED-19 e RED-20.

### All'apertura

- **RED-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Come si distribuiscono i redditi dichiarati?» («How is reported income distributed?»), uguale alla domanda del menu, già nell'HTML servito [NAV_LINKS; consegna, Redditi].
- **RED-22.** Leggere la prima frase → in grassetto: «Nel <anno> circa <x> contribuenti su 100 hanno dichiarato fino a 20.000 euro di reddito complessivo. Le dichiarazioni sono quelle presentate nel <anno+1>.» (con lo snapshot di oggi 47,1 nell'anno d'imposta 2024; «fra <a> e <b>» se le celle nascoste danno due decimi diversi); già nell'HTML (`npm run build:leads`) e riscritta dallo snapshot (SITO-03), in italiano e in inglese [consegna, Redditi]. (selettore: `#redditi-intro-answer`)
- **RED-23.** Scorrere la pagina → «Domanda 1 di 3» accanto alla frase, poi «Come cambia il reddito dichiarato con l'età?» e «In quale classe rientra un reddito dichiarato?»; nessuna scheda scura; in fondo «Continua» verso `/ricchezza` e le altre domande del gruppo [modello A2].

### Le tre domande

- **RED-24.** Domanda 1 → totale ufficiale e cinque fasce con i conteggi pubblicati. Il residuo non assegnabile resta incluso nel totale ed è spiegato nei dettagli, senza una sesta barra. Aprire una fascia mostra intervalli e classi ufficiali. Nessuna normalizzazione o stima dei valori nascosti.
- **RED-25.** Domanda 2 → per ogni età (0–14, 15–24, 25–44, 45–64, 65 e oltre) la classe della mediana come cifra e, sulla stessa scala in euro, la linea dal P10 al P90, il riquadro dal primo al terzo quartile, il tratto pieno della classe della mediana e il cerchio della media; sono classi possibili con i loro limiti, mai importi interpolati; la media («Media 21.102 € (calcolo del portale).») solo dove il MEF pubblica tutti gli importi e i conteggi dell'età (oggi 25–44 e 45–64), altrove «Media non disponibile» e nessun cerchio; la classe più alta resta aperta; nei dettagli la tabella P10…P90 e media per età e i conteggi MEF per classe ed età, con «n.d.» dove la cella non è pubblicata [consegna, Redditi; data-plan, «MEF: distribuzione, medie e IRPEF»]. (selettore: `#eta`)
- **RED-26.** Domanda 3 → il campo vuoto dà un invito, un testo che non è un importo una richiesta comprensibile e `aria-invalid="true"`; −2.000, −1.000, 0, 1.000, 20.000, 20.001, 29.000, 30.000, 35.000, 35.001, 100.000 e 1.000.000 € cadono in «minore di -1.000», «da -1.000 a 0», «zero», «da 0 a 1.000», «da 15.000 a 20.000», «da 20.000 a 26.000», «da 26.000 a 29.000», «da 29.000 a 35.000» (30.000 e 35.000), «da 35.000 a 40.000», «da 90.000 a 100.000» e «oltre 300.000»: nelle classi positive il limite inferiore è escluso e quello superiore incluso; il risultato dice i limiti della classe, la fascia della prima domanda, i contribuenti della classe e il suo reddito medio dove si può calcolare, mai una percentuale o «quanti dichiarano meno di te» [consegna, Ricerca classe]. (selettore: `#income-amount`, `#income-search-result`)
- **RED-27.** Aprire un link della pagina di prima (`#fonti-redditi`, `#personal-title`, `#income-overview`) → la pagina porta alla domanda nuova (`#apertura-dettagli`, aperto; `#posizione`; `#apertura`) e l'indirizzo prende l'ancora nuova [consegna: le ancore pubbliche si migrano in modo esplicito].

### Da non vedere mai

- **RED-21.** I nomi ufficiali delle classi MEF sostituiti o nascosti: restano nelle righe che si aprono, nella tabella delle 34 classi (anche in inglese) e nel risultato della ricerca [#38; CLAUDE.md].
- **RED-28.** La vecchia tabella a calore, il confronto «dichiarano meno di te» o un percentile stimato dentro una classe; una cella nascosta scritta come zero; un massimo inventato per la classe aperta [consegna, Redditi; AGENTS.md p.3].

## Ricchezza (`/ricchezza`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Ricchezza»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/wealth-model.ts`; `src/site/wealth-page.ts` disegna la linea della seconda domanda, scrive le tabelle dei dettagli e accende la ricerca dell'intervallo. Una fonte sola, i Conti distributivi sulla ricchezza (DWA) della Banca d'Italia, sperimentali; il 40% in mezzo, il rapporto fra media e mediana e le differenze fra due anni sono calcoli del portale. Ritirati con il modello A2: RIC-05, RIC-07, RIC-08, RIC-09, RIC-12…RIC-18, RIC-20, RIC-22…RIC-25 (le schede con `?scene=`, «Dove ti collochi?» con la posizione stimata «circa», le cinque «Altre domande», «Rivalutato a oggi» e «Condividi» non ci sono più).

### All'apertura

- **RIC-01.** Aprire la pagina → l'`h1` è «Quanto possiede una famiglia italiana?», la domanda del menu (in inglese «How much does an Italian household own?») [consegna, Ricchezza].
- **RIC-02.** Leggere la prima frase, in grassetto → «Nel <periodo>, metà delle famiglie italiane aveva un patrimonio netto fino a <X> euro, l'altra metà da lì in su.», con la mediana dell'ultimo periodo pubblicato; la stessa cifra è la risposta della prima domanda e la soglia p50 della quarta [acceptance.md: «parità di valore»]. Già nell'HTML, uguale dopo il caricamento. (selettore: `#ricchezza-intro-answer`)
- **RIC-03.** `h1` e frase prima di qualunque comando; nessun «Come pubblicato / Rivalutato a oggi» (tutte le cifre sono come pubblicate); nella prima domanda la cifra sta sopra le barre [modello A2].
- **RIC-04.** Scorrere la pagina → «Domanda 1 di 4» accanto alla frase (`#mediana`), poi «È più o meno che nel 2010?» (`#storia`), «Quanto patrimonio ha il 10% più ricco?» (`#concentrazione`), «E la tua famiglia, dove si colloca?» (`#soglie`); nessun dettaglio «Altre domande», nessuna scheda scura; in fondo «Continua» verso `/debito-pubblico` [consegna, Ricchezza].

### Le quattro domande

- **RIC-26.** «Patrimonio netto», «mediana» e «media» sono spiegati la prima volta, e portano al vocabolario: il patrimonio netto nell'apertura (beni meno debiti, non il reddito), mediana e media nel riquadro della prima domanda; la nota dice la media con il suo rapporto sulla mediana, «calcolo del portale» [AGENTS.md p.4; data-plan: «mediana e media sono patrimonio netto, non reddito»].
- **RIC-06.** Domanda 3 → la quota del 10% più ricco è la stessa nella risposta e nella sua riga; le tre righe (metà meno ricca, 40% in mezzo, 10% più ricco) sommano 100 su una scala da 0 a 100; la riga del 40% in mezzo dice «calcolo del portale» [acceptance.md: «quote che sommano 100»; data-plan: il complemento è un calcolo del portale].
- **RIC-28.** Domanda 2 → la linea della mediana dal 2010, in euro correnti, con «Tutti gli anni» e il confronto nei dettagli del grafico. Scegliere un anno sulla linea (anche con le frecce) cambia la risposta: «Patrimonio netto mediano, dal 2010 al <anno>» e la differenza, calcolo del portale; l'anno va nell'indirizzo come `?anno=`, l'ultimo anno (quello di partenza) no [SITO-19].
- **RIC-27.** Domanda 4 → scrivere un patrimonio fra due soglie → «Fra la soglia pX (…) e la soglia pY (…)» e «Fra il X% e il Y% delle famiglie ha un patrimonio netto più basso», senza «circa» e senza un percentile stimato; un patrimonio uguale a una soglia è «Esattamente la soglia pX»; fra p20 e p40 non c'è una soglia pubblicata e la risposta lo rispetta [acceptance.md: «soglie p20…p90 senza percentile interpolato; input 0, 178.262 e 800.000 euro»].
- **RIC-10.** Scrivere un patrimonio sotto la prima soglia pubblicata (0, o uno negativo) o sopra l'ultima (800.000 €) → la ricerca dice solo «Sotto la soglia p20» o «Sopra la soglia p90» e che non si può dire di più [AGENTS.md p.3].
- **RIC-11.** Svuotare il campo → nessuna risposta; la ricerca chiede di scrivere un importo.
- **RIC-30.** Scrivere un testo che non è un importo → la ricerca lo dice e il campo è `aria-invalid="true"`; il patrimonio scritto non entra mai nell'indirizzo, non si salva e non parte [consegna: «non inviare o persistere»].
- **RIC-29.** Aprire un link della pagina di prima → `?scene=distribuzione` (e `#wealth-distribuzione`, `#wealth-distanza`) porta alla domanda 3, `#wealth-locator` alla 4, `?scene=quanto&anno=2015` alla 2 con il 2015 scelto; `scene`, `voce` e l'anno di un'altra scheda escono dall'indirizzo; le schede che non ci sono più (composizione, scenario, costi della casa, depositi) portano in cima.
- **RIC-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo e la pagina inglese resta in cima [integrazione 0faf054].
- **RIC-31.** A 390, 820 e 1280 px, con tutti i dettagli aperti → nessuno scorrimento di lato e nessun errore in console.
- **RIC-33.** La storia del patrimonio affianca euro correnti e corretti con il NIC ISTAT sulla stessa scala. La tabella conserva entrambe le serie; la correzione si ferma all’ultimo anno completo coperto dall’indice, senza stime per il trimestre 2026. Metodo e fonte nei dettagli.
- **RIC-32.** Senza `wealth.json` → la ricerca dice che non è disponibile e il grafico che non c'è, invece di restare spenti; frasi e barre restano quelle dell'HTML (da confermare).

### Da non vedere mai

- **RIC-21.** «Qui puoi vedere…» nella frase in cima [#39].

## Catalogo (`/catalogo`)

### All'apertura

- **CAT-01.** Aprire la pagina → l’`h1` è «Da dove vengono i numeri?»; la pagina non sta nei gruppi del menu e ci si arriva dal piè di pagina, con «Fonti dei dati» [consegna A2; PR #70]. ECCEZIONE a SITO-01: non c’è una domanda del menu da confrontare.
- **CAT-02.** Subito sotto il titolo → la frase-risposta collega le pagine di dati alle fonti ufficiali, distinguendo BDAP per il bilancio dello Stato, Eurostat per il debito e Banca d’Italia per la ricchezza. Seguono fonte→pagine, perimetri e file JSON, con codici dataset, collegamenti ufficiali e date di lettura ricavati dagli snapshot. La mappa completa sta in un dettaglio; i conteggi dei file non sono usati come prova di qualità. Il catalogo BDAP resta chiuso e non chiede dati fino all’apertura [consegna A2; PR #70]. (selettori: `.home-lead`, `#fonti`, `#mappa`, `#copertura`, `#controllo`, `#catalogo`)
- **CAT-03.** Prima schermata a 390×844 → titolo e frase-risposta leggibili; la ricerca BDAP e i suoi filtri restano nel dettaglio chiuso «Altre domande: che cosa pubblica il MEF su BDAP?». Arrivare con `#catalogo` lo apre; al suo interno tema, contenuto e copertura restano nel dettaglio «Filtra per tema, contenuto e copertura» [consegna A2; PR #70].

### Controlli

- **CAT-04.** Scrivere nella ricerca → le schede si filtrano e la riga dei risultati dice quante sono, con il contatore concordato ; alla prima resa e dopo ogni filtro si vedono cinque schede [pagina; AGENTS.md p.4; D38]. (selettore: `#search`, `#result-count`, `#result-label`)
- **CAT-05.** Cercare una parola che non c'è → «Nessuna pubblicazione trovata» con il suggerimento di allargare la ricerca [pagina]. (selettore: `#empty-state`)
- **CAT-06.** Premere «/» fuori da un campo → il fuoco va nella ricerca; dentro un campo «/» si scrive come un carattere qualsiasi. ⌘K e Ctrl+K restano al browser [HIG Accessibility: «Avoid overriding system-defined keyboard shortcuts»].
- **CAT-07.** Aprire «Filtra per tema, contenuto e copertura» e toccare un tema o scegliere un contenuto, un tema MEF o una copertura → i risultati si filtrano [#38 c.4]. (selettore: `details.catalog-filters`, `#theme-strip`, `#content-filter`, `#theme-filter`, `#cadence-filter`)
- **CAT-08.** Premere «Azzera filtri» → ricerca e filtri si svuotano e tornano tutti i risultati [#38]. (selettore: `#reset-filters`)
- **CAT-09.** Premere «Pubblicazioni» o «Famiglie» → il catalogo passa da un livello all'altro; conteggi ed etichette seguono; la pillola scelta ha `aria-pressed="true"` [pagina]. (selettore: `[data-mode]`) Se il lettore torna alle famiglie mentre arrivano le pubblicazioni, un eventuale errore tardivo non cancella le famiglie già disponibili [regressione PR #70].
- **CAT-10.** Aprire «Famiglie e pubblicazioni: cosa cambia» → la spiegazione dei due livelli [pagina].
- **CAT-11.** Premere una scheda di famiglia o «Apri la scheda ↗» → si apre una finestra con il dettaglio (titolo e descrizione del MEF, i file); dentro, una pubblicazione apre la sua scheda; la finestra si chiude con la × o con Esc e il fuoco torna alla scheda che l’ha aperta. (selettore: `#dataset-dialog`)
- **CAT-12.** Premere «Mostra altre …» → arrivano altre schede (12 sotto i 1050 px, 24 da lì, dopo le cinque della prima resa); con una sola rimasta il pulsante lo dice al singolare [pagina; AGENTS.md p.4]. (selettore: `#load-more`)
- **CAT-13.** Arrivare con `/catalogo#atlante`, anche dal piè di pagina della stessa pagina → si aprono il catalogo BDAP e il dettaglio «Dentro i file: dieci sistemi di dati, campo per campo», e la pagina ci arriva [consegna A2; PR #70].
- **CAT-14.** Arrivare con `/catalogo#copertura` («Che cosa misurano i dati» nel piè di pagina) → la pagina arriva a «Che cosa misurano, e che cosa resta fuori?» [consegna A2; PR #70].

### Da non vedere mai

- **CAT-15.** Contatori non concordati («1 pubblicazioni», «1 famiglie») [AGENTS.md p.4].
- **CAT-16.** I filtri aperti nella prima schermata del telefono [#38 c.4].

### Difetti noti

- **CAT-17.** Su `/en/catalogo` il filtro «Coverage» con «Monthly» → lo stesso numero di famiglie di «Mensile» su `/catalogo` [#38]. Era un DIFETTO NOTO, corretto nell'integrazione del 1° ottobre 2026.

## Vocabolario (`/vocabolario`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Vocabolario»): l'`h1` resta «Che cosa vuol dire?», la risposta d'apertura spiega una parola, «accertato», e tre domande la seguono («Che cosa significa questa parola?», «Un esempio concreto», «Dove lo incontro e qual è la fonte?»); sotto, tutte le 23 voci con le loro ancore, ognuna con le pagine del sito e la sua fonte. La consegna chiede di non obbligare il lettore a un percorso di grafici o a un gioco: le tre domande sono testo, gli esempi da toccare restano dentro le voci, chiusi. Frase con i conteggi, indice, definizione della prima domanda e voci le scrive `scripts/build-vocabulary.ts` da `src/site/vocabolario.ts`. Ritirato con il modello A2: nessun ID (VOC-02, VOC-04, VOC-06, VOC-13, VOC-16 e VOC-19 riscritti sullo stesso comportamento).

### All'apertura

- **VOC-01.** Aprire la pagina → l'`h1` è «Che cosa vuol dire?»; la pagina non è nel menu e ci si arriva dal link «Vocabolario» nel piè di pagina di ogni pagina (anche nella copia statica) e dalle parole collegate nelle pagine [#33]. ECCEZIONE a SITO-01: non c'è una domanda del menu da confrontare.
- **VOC-02.** Leggere l'apertura → la risposta spiega «accertato» (il diritto a incassare, non i soldi già arrivati); la frase subito sotto, scritta dal registro, dice quante parole ci sono (23) e quante hanno un esempio (4) [#33; consegna A2]. (selettori: `[data-vocabulary-lead]`, `[data-vocabulary-count]`)
- **VOC-03.** Registrare le richieste di rete all'apertura → nessuno snapshot scaricato: i dati arrivano solo quando si apre un esempio [#33].
- **VOC-04.** Nell'apertura → «Indice delle 23 parole», chiuso all'arrivo; aperto, pillole da 44 px per gruppo, che sul telefono vanno a capo [#33; consegna A2]. (selettore: `.home-hero details.page-detail`, `.vocabulary-index a`)
- **VOC-05.** Scorrere la pagina → le parole nell'ordine in cui le incontra un lettore: bilancio dello Stato, tasse, debito prezzi e lavoro, famiglie [#33].
- **VOC-06.** Leggere una voce → al massimo due frasi, le pagine del sito dove compare («Sul sito:», fra cui ogni pagina che porta lì con un link), la sua fonte («Fonte:») e in inglese, accanto alla parola tradotta, il nome italiano usato dalle fonti [#33; consegna, «Riferimenti»]. (selettore: `.vocabulary-entry`)
- **VOC-23.** Sotto l'apertura → tre domande su «accertato», «Domanda n di 3»: che cosa significa (la definizione è quella della voce, parola per parola), un esempio concreto (accertato, riscosso, versato in una tabella di tre righe, «accertato ≠ riscosso» in evidenza) e dove la incontri (la pagina «Previsto e speso» e la fonte della Ragioneria Generale dello Stato); i link portano alle voci `#riscosso`, `#versato`, `#impegno`, `#pagato` [consegna A2].
- **VOC-24.** Leggere le tre domande → nessun importo: l'esempio della dichiarazione è illustrativo, dichiarato «senza importi inventati»; i numeri veri stanno nell'esempio della voce «Versato» [consegna A2].

### Controlli

- **VOC-07.** Premere una pillola dell'indice → la pagina arriva alla parola (`#<parola>`) [#33].
- **VOC-08.** Arrivare con `/vocabolario#<parola>` → la pagina arriva alla parola e nessun esempio si apre da solo [#33].
- **VOC-09.** Premere «Guarda con un esempio» → l'esempio si apre solo adesso e scarica solo il suo snapshot; il pulsante ha `aria-expanded="true"` e dice come chiuderlo [#33]. (selettore: `[data-example]`, `[data-example-panel]`)
- **VOC-10.** Esempio dell'inflazione: muovere il cursore dell'anno di partenza → quanti euro servono oggi per quello che in quell'anno costava 100 €, con lo stesso calcolo di «Rivalutato a oggi», detto calcolo del portale [#33]. (selettore: `[data-example-range]`)
- **VOC-11.** Esempio dell'IRPEF: muovere il cursore del reddito → il reddito diviso fra gli scaglioni, con aliquota marginale e media, detto stima del portale, senza detrazioni; a 30.000 € l'IRPEF è 7.100 € (dal 29 ottobre 2026 /le-mie-tasse mostra l'IRPEF dichiarata, non questa stima) [#33; integrazione 3d7844e].
- **VOC-12.** Esempio della mediana: muovere il cursore dell'anno → media e mediana della Banca d'Italia; la quota di famiglie sotto la media è un intervallo fra due soglie, non un numero interpolato [#33].
- **VOC-13.** Esempio del versato: muovere il cursore dell'anno → la cifra grande è il versato in Tesoreria ogni 100 € accertati; le barre danno accertato, riscosso e versato ogni 100 €, una cifra ciascuna; i miliardi stanno nella riga sotto, con le stesse somme di /previsto-e-speso, dallo stesso snapshot (`execution.json`); il cursore parte dall'anno che /previsto-e-speso mostra (lì accertato e versato stanno nei dettagli della domanda sulle entrate) [#33; 8a2dacd; modello A2].
- **VOC-14.** Chiudere un esempio e riaprirlo → resta com'era, col cursore dove il lettore l'aveva lasciato (da confermare).
- **VOC-15.** Bloccare lo snapshot di un esempio e aprirlo → l'esempio dice che i dati non sono arrivati, senza fermare la pagina (da confermare la frase).
- **VOC-16.** Seguire i collegamenti «Sul sito:» e «Fonte:» delle voci → nessun 404; le pagine del sito nella lingua della pagina; una fonte per voce, su domini ufficiali (Ragioneria Generale dello Stato, Normattiva, Agenzia delle Entrate, Eurostat, ISTAT, Banca d'Italia, CPT) [#33; consegna, «Riferimenti»].
- **VOC-17.** La home, unica pagina A2 con «Rivalutato a oggi», collega quella nota alla voce del vocabolario. Debito, Pensioni e Ricchezza non rivalutano importi e non richiedono quel collegamento.

### Da non vedere mai

- **VOC-18.** Un esempio aperto all'arrivo, anche arrivando da un'ancora [#33].
- **VOC-19.** Il rendiconto (`execution.json`) scaricato prima che il lettore apra l'esempio del versato; `analyses.json` (7 MB) scaricato dalla pagina [#33; modello A2].
- **VOC-20.** Una definizione di più di due frasi [#33].
- **VOC-21.** Un grafico ECharts negli esempi: sono barre HTML e un cursore [#33].
- **VOC-22.** Cifre come «7100 €» senza separatore negli esempi [integrazione 3d7844e; #35 c.1].

## Il viaggio di un euro (`/viaggio-di-un-euro`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Il viaggio di un euro»): l'apertura con la risposta, poi tre domande che si seguono. Frasi, cifre, il waterfall e le barre dei panieri le scrive `scripts/build-leads.ts` da `src/site/euro-journey-model.ts`; `src/site/euro-journey-page.ts` scrive le tabelle dei dettagli, il litro di benzina e le aliquote IVA. Il caso è uno solo, quello Eurostat dello stipendio medio (`P1_NCH_AW100`, single senza figli), nell'ultimo anno pubblicato: un caso modellato, non una busta paga. La consegna (29 ottobre 2026) nomina il «costo del lavoro» nel titolo, e prevale sulla regola del 7 ottobre che lo teneva nel solo metodo. Ritirati con il modello A2: VIA-04, VIA-06, VIA-08…VIA-12, VIA-14, VIA-16 e VIA-22 (le tre schede leggere con «Condividi», la scala a quattro tappe, lo scontrino e il giorno di liberazione, la serie dal 2002, la scheda del litro con l'anno nell'indirizzo, l'elenco delle aliquote in fondo e il divieto di «costo del lavoro» fuori dal metodo non ci sono più).

### All'apertura

- **VIA-01.** Aprire la pagina → l'`h1` è «Quanto resta nel carrello da 100 euro di costo del lavoro?», la domanda del menu (in inglese «How much of €100 in labour cost ends up in the basket?»); nel menu la pagina sta nel gruppo «Dove ti collochi?», accanto a Le mie tasse [consegna, Il viaggio di un euro; #30].
- **VIA-02.** Leggere la prima frase, in grassetto → «Nel <anno>, nel caso Eurostat di una persona single senza figli con lo stipendio medio, di ogni 100 euro di costo del lavoro restano circa <N> euro di beni e servizi nel carrello, dopo contributi, imposta sul reddito, IVA e accise.», con N il residuo del waterfall; sotto, che è un esempio modellato dal portale, non la busta paga di una persona, che cos'è il costo del lavoro e che il carrello non sono soldi che si ricevono. Già nell'HTML, uguale dopo il caricamento [consegna; data-plan, «Viaggio dei 100 euro»]. (selettore: `#viaggio-intro-answer`)
- **VIA-03.** Guardare la pagina → il lettore non deve scrivere nulla: un'unità sola (100 euro di costo del lavoro), nessun comando sopra le figure e l'ultimo anno pubblicato [#30].
- **VIA-23.** Scorrere la pagina → «Domanda 1 di 3» accanto alla frase (`#viaggio`), poi «Che cosa significa «stipendio medio»?» (`#stipendio-medio`) e «Quanto resta in carrelli diversi?» (`#carrelli`); ogni domanda ha la risposta (che cosa misura, la cifra, una nota), la figura, una didascalia e un solo «Dettagli, metodo e fonte» con il metodo, la fonte ↗ e il file dei dati; nessuna scheda scura; in fondo «Continua» verso `/le-mie-tasse` [consegna, Il viaggio di un euro].

### Le tre domande

- **VIA-24.** Domanda 1 → il waterfall: sei righe su una scala sola da 0 a 100 euro, «Costo del lavoro» 100, poi le quattro uscite col meno (contributi del datore, contributi del lavoratore, imposta sul reddito, IVA e accise nel carrello), ognuna con «Restano …» sotto, e «Beni e servizi nel carrello» che riparte da zero, nel colore della risposta. Ogni «Restano» è il precedente meno l'uscita scritta sulla riga, le cifre sono quelle del modello (`roundedJourney`) e ogni barra galleggia fra quello che restava e quello che resta; la risposta dice «Circa <N> €». Il riquadro fuori dai dettagli dice che le uscite sono arrotondate a euro interi ciascuna per conto suo, che il carrello è il residuo e che non è una busta paga osservata [acceptance.md: «continuità di ogni passaggio 100→45; componenti e residuo arrotondati dichiarati; caso modellato distinto da busta paga»].
- **VIA-25.** Aprire i dettagli della domanda 1 → il metodo (fonte e calcoli del portale: contributi del datore, IVA e accise stimate, quote e arrotondamento) e la tabella del viaggio: per ogni passaggio gli euro l'anno, la quota su 100 con un decimale e la cifra del grafico; l'ultima riga dice «<N>, il residuo» [data-plan: «calcoli dai valori non arrotondati; chiusura con il residuo dichiarato»].
- **VIA-26.** Domanda 2 → la risposta è il salario lordo annuo del caso, con il costo per il datore nella nota; la tabella di quattro righe (persona, salario lordo annuo, costo annuo per il datore, come si spende il netto) ha le cifre dello snapshot; la didascalia nomina il caso `P1_NCH_AW100`; il riquadro spiega media e mediana, con i link al vocabolario. Nei dettagli i tre single Eurostat (67%, 100% e 167% del salario medio) dello stesso anno [consegna; data-plan: «non è stipendio mediano né famiglia rappresentativa»].
- **VIA-27.** Domanda 3 → cinque panieri, dal valore dei beni più alto al più basso, con lo stesso caso, lo stesso anno e gli stessi 100 euro di costo del lavoro; le barre su una scala che parte da zero; la risposta «Da <min> a <max> €»; il riquadro fuori dai dettagli dice che pane e latte e la sola benzina sono scenari estremi del modello, non abitudini osservate. Un paniere senza il dato dell'anno è omesso dal grafico e indicato per esteso nella nota, mai trasformato in zero [acceptance.md: «stesso profilo/anno fra panieri; paniere ordinato»; data-plan].
- **VIA-28.** Aprire i dettagli della domanda 3 → il metodo dei panieri, la frase del litro di benzina (prezzo, prezzo senza tasse, accisa e IVA, IVA sull'accisa, divisione del portale), la tabella dei panieri e le aliquote IVA, ognuna con la sua norma e il link al testo ufficiale su Normattiva (nella versione in vigore al 31 dicembre 2025) o su EUR-Lex [#30].
- **VIA-29.** Aprire un link della pagina di prima → `#journey-coins` porta alla domanda 1, `#journey-carts`, `#journey-fuel` e `#journey-laws-more` alla 3; `?anno=` (l'anno del litro) esce dall'indirizzo.
- **VIA-15.** Aprire tutti gli «apri» a 390 px, chiaro e scuro → nessuno scorrimento orizzontale, nessuna didascalia tagliata [#30].
- **VIA-30.** Senza `euro-journey.json` → frasi, waterfall e panieri restano quelli scritti nell'HTML; le tabelle dei dettagli dicono che non sono disponibili, invece di restare vuote (da confermare).

### Da non vedere mai

- **VIA-17.** Un modulo da compilare o un campo in cui scrivere [#30].
- **VIA-18.** Il gasolio in qualunque scheda [#30].
- **VIA-19.** «a tempo pieno» nella definizione dello stipendio medio [#30].
- **VIA-20.** Cifre da quattro numeri senza il punto delle migliaia («1962 €») o separate da «€» su due righe [#30; integrazione 162603a].
- **VIA-21.** L'indicazione ↔ del trascinamento sui grafici della pagina [#30].
- **VIA-31.** «100 euro di lavoro» o «100 euro del tuo lavoro» in qualunque punto; il carrello detto come denaro che «arriva» («arrivano nel carrello»). In inglese: «euros of work», «reach the cart» [riscontro del proprietario, 7 ottobre 2026].

## Disuguaglianza (`/disuguaglianza`)

Sul modello A2 dal 29 ottobre 2026 (consegna in `docs/design/developer-handoff/`, «Disuguaglianza»): l'apertura con la risposta, poi quattro domande che si seguono. Frasi, cifre e larghezze delle barre le scrive `scripts/build-leads.ts` da `src/site/inequality-model.ts`; i quattro grafici e le sei tabelle dei dettagli li disegna `src/site/inequality-page.ts`. Una fonte sola, `inequality.json`: Eurostat, indagine EU-SILC (per l'Italia la conduce l'ISTAT), con il rapporto S80/S20 (`ilc_di11`), le quote dei quinti (`ilc_di01`), il reddito disponibile equivalente medio (`ilc_di03`), il rischio di povertà (`ilc_li02`) e la sua soglia in euro (`ilc_li01`); posizioni, variazioni e medie stimate dei quinti sono calcoli del portale. Il gruppo del menu resta «Dove ti collochi?», accanto a Redditi e Ricchezza. Ritirati con il modello A2 l'indice di Gini, le tre schede con la scelta dell'anno, la classifica breve, il pulsante «Condividi» e i link `?scene=`/`?anno=`: DIS-02, DIS-03, DIS-04, DIS-05, DIS-06, DIS-07, DIS-08, DIS-09, DIS-10, DIS-11, DIS-12, DIS-13, DIS-14, DIS-15 e DIS-17.

### All'apertura

- **DIS-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Quanto distano i redditi alti da quelli bassi?» («How far apart are high and low incomes?»), uguale alla domanda del menu, e sta già nell'HTML servito, prima di qualunque script [#54; NAV_LINKS; consegna, Disuguaglianza].
- **DIS-19.** Leggere la prima frase → in grassetto: «Con i redditi del <anno−1> (indagine <anno>), il 20% più ricco delle persone in Italia ha ricevuto in tutto <x> volte il reddito del 20% più povero; nell’UE-27 il rapporto è <y>.», sull'ultima indagine che hanno tutti i 27 paesi e l'UE-27 (con lo snapshot di oggi il 2025: 5,13 e 4,62), due decimali come li pubblica Eurostat; già nell'HTML (`npm run build:leads`) e riscritta dallo snapshot (SITO-03), in italiano e in inglese [consegna, Disuguaglianza]. (selettore: `#disuguaglianza-intro-answer`)
- **DIS-20.** Scorrere la pagina → «Domanda 1 di 4» … «Domanda 4 di 4»: la prima risponde alla domanda dell'`h1` accanto alla frase, poi «Questa distanza si sta riducendo?», «Come si dividono 100 euro di reddito?» e «Quanti sono a rischio di povertà?»; nessuna scheda scura; in fondo «Continua» e le altre domande del gruppo [modello A2].

### Le quattro domande

- **DIS-21.** Domanda 1 → la cifra è il rapporto S80/S20 italiano («5,13 volte»); la nota dà l'UE-27 e la posizione dell'Italia fra i 27 paesi dal rapporto più alto, detta calcolo del portale («6ª su 27»; a pari valore la stessa posizione, «a pari merito»); due righe, Italia in primario e UE-27 a righe, su una scala da zero che contiene anche il rapporto più alto dei 27; il riquadro che dice che S80/S20 confronta il reddito complessivo di due gruppi del 20% e non il reddito di chi sta all'80° e al 20° percentile si legge senza aprire nulla; nei dettagli la tabella ha i 27 paesi con la posizione («=» a pari merito) e, in fondo, l'UE-27 [consegna, Disuguaglianza: «S80/S20 distinto da percentili»]. (selettore: `#distanza`)
- **DIS-22.** Domanda 2 → la cifra è la media stimata del quinto più povero dall'indagine di undici anni prima all'ultima, in euro correnti, con gli anni dei redditi nell'etichetta («6.091 → 9.379 €», redditi 2013 e 2024); la nota dice di quanto è sceso o salito il rapporto S80/S20 nello stesso periodo, di quanto sono cambiate le due medie stimate e il rapporto della prima indagine EU-SILC (2004); il riquadro che le medie sono stime del portale (media × 5 × quota ÷ 100) su quote arrotondate, in euro correnti non corretti per l'inflazione, si legge senza aprire nulla; due grafici con due scale (il rapporto per anno d'indagine, Italia piena e UE-27 tratteggiata da quando c'è; le medie stimate per anno del reddito), i buchi restano buchi e «I valori, anno per anno» scrive «n.d.» dove manca il dato [consegna, Disuguaglianza: «medie dei quinti dichiarate stime nominali»]. (selettore: `#storia`)
- **DIS-23.** Domanda 3 → cinque righe, dal quinto più povero al più ricco, con la quota pubblicata detta in euro su 100 («7,5 €» … «38,7 €») su una scala da zero; il quinto più ricco è la risposta e la sola barra in primario; la nota dice che le cinque quote pubblicate sommano 100,0; il riquadro che «su 100 €» non sono 100 euro a testa né una paga si legge senza aprire nulla; la didascalia dice che il rapporto S80/S20 si calcola sui valori non arrotondati; nei dettagli la tabella ha i cinque quinti e la somma [consegna, Disuguaglianza: «cinque quote su 100»]. (selettore: `#quinti`)
- **DIS-24.** Domanda 4 → quota italiana e confronto con l’UE nella stessa indagine, con due barre da zero. La soglia è spiegata separatamente con esempi per una persona sola e due adulti con due figli sotto i 14 anni, redditi e anno d’indagine. “Come sono cambiati nel tempo?” apre le due serie storiche con titoli distinti, da zero; la soglia crescente non implica più persone a rischio.
- **DIS-25.** Leggere le etichette delle quattro risposte, in italiano e in inglese → ognuna dice l'anno dell'indagine e quello dei redditi («indagine 2025 (redditi 2024)»; la seconda gli anni dei redditi confrontati) [consegna, Disuguaglianza: «indagine/reddito distinguibili»].
- **DIS-26.** Aprire un link della pagina di prima (`?scene=gini&anno=2020`, `?scene=europe`, `?scene=poverty&anno=2015`, `#inequality-poverty`, `#inequality-gini`) → la pagina porta alla domanda nuova (`#poverta` per la povertà, `#distanza` per il resto) e l'indirizzo resta senza parametri [consegna: le ancore pubbliche si migrano in modo esplicito].
- **DIS-16.** In fondo alla pagina → il rimando «Continua: quanto possiede una famiglia italiana…» porta a `/ricchezza` (a `/en/ricchezza` in inglese), una pagina che risponde [#54].

### Da non vedere mai

- **DIS-18.** «Primo» o «ultimo» detti come migliore o peggiore [AGENTS.md p.3; #54].
- **DIS-27.** Il rapporto S80/S20 detto come il reddito di una persona o di un percentile, le medie stimate dei quinti presentate come importi pubblicati da Eurostat o come il reddito più basso o più alto di qualcuno, un aumento in euro correnti presentato come potere d'acquisto [consegna, Disuguaglianza; AGENTS.md p.3].

## Pagina ritirata (`/in-un-grafico`)

- **GRA-01.** Aprire `/in-un-grafico` o la vecchia estensione `.html` → redirect permanente a `/catalogo`; la versione inglese rimanda a `/en/catalogo`. Il vecchio nome non compare più nel menu né nella sitemap. Il PIL resta in Crescita; il confronto omogeneo fra interessi e istruzione è nei dettagli del Debito pubblico.
- **GRA-02.** Il confronto interessi/istruzione usa lo stesso anno del rendiconto e il solo bilancio dello Stato: interessi e altri oneri finanziari autorizzati contro la somma delle missioni 022 e 023; i nomi ufficiali e la somma del portale sono dichiarati in IT e EN.

## Riepilogo per la suite

### Da confermare

Comportamenti che le fonti scritte non stabiliscono (visti solo nel codice, o non visti). Le osservazioni restano nel rapporto; le asserzioni sono bloccanti anche per questi comportamenti.

- SITO-11: sotto i 992 px l'interruttore del tema sta nel pannello del menu, con l'etichetta scritta.
- SITO-16: la home inglese: il link EN della home porta a `/en/` (barra finale), il documento dice `/en` (in produzione `trailingSlash: false` la riporta a `/en`) [CLAUDE.md].
- SITO-20: le righe chiuse dei gruppi nel pannello dicono quante pagine contengono.
- SITO-21: col pannello aperto la pagina sotto non scorre e non prende il fuoco.
- SITO-22: allargando a 992 px il pannello aperto si chiude.
- SITO-33: Esc e ritorno del fuoco per l’elenco degli anni.
- SITO-44: Home e Fine sul grafico.
- SITO-45: un tocco senza trascinare toglie il confronto; dove va il fuoco dopo la × del pannello.
- SITO-49: sulle serie in quota la differenza è in punti.
- SITO-50: la frase del pannello sugli anni di previsione.
- SITO-52: la soglia di 768 px fra finestra dal basso e riquadro; il fuoco sull'anno scelto all'apertura di «Tutti gli anni» e di nuovo sul pulsante alla chiusura.
- SITO-53: il nome accessibile «Tutti gli anni, scelto il <anno>».
- SITO-54: il confronto parte dall'anno prima; in «A» gli anni fino a «Da» sono disattivati.
- RIC-32: il messaggio della ricerca e del grafico senza `wealth.json`.
- VOC-14: l'esempio riaperto resta com'era.
- VOC-15: la frase quando i dati di un esempio non arrivano.
- VIA-30: le tabelle senza `euro-journey.json`.
- SITO-69: se l'ingresso a dissolvenza e scorrimento (`stage-in`, 320 ms) che il grafico ripete a ogni scelta di anno o di voce conta come «barre o linee che si animano» (visto su /pensioni, /debito-pubblico e /ricchezza) [#31; #35; #39].
- SITO-42: se, scegliendo un anno dopo aver scelto una voce, la voce deve restare: su /pensioni, scheda del finanziamento, la voce torna a «Contributi» e `voce` esce dall'indirizzo [#35].

### Da confermare all'unione


### Difetti noti (fallimenti attesi)

Nessuno. Gli ultimi (SITO-08, DEB-17, PEN-04, RIC-06, RIC-18, RIC-23, SITO-34) sono stati corretti con la #45 o riscritti per decisione del proprietario (PEN-04), nell'integrazione del 2 ottobre 2026.

### Eccezioni dichiarate

- HOME-02: sulla home le frecce del carosello stanno sopra la prima scheda [main #22; #37].
- CAT-01, VOC-01: /catalogo e /vocabolario non sono nel menu, quindi il loro `h1` non si confronta con una domanda del menu [#38; #33].
- SITO-13: dopo un cambio di tema il riquadro europeo di /debito-pubblico torna alle scelte iniziali [#40].

### Regressioni della consegna finale

- **HOME-50.** Rivalutare il grafico storico della home → didascalia e valori in tabella indicano gli euro dell’anno base ISTAT; tornare a «Come pubblicato» ripristina i valori nominali. La frase storica resta esplicitamente nominale.
- **DEB-14.** Aprire strumenti e durate → le componenti con flag Eurostat `p` dichiarano i dati provvisori, in entrambe le lingue; il confronto opzionale con l’istruzione dichiara il perimetro Stato e le autorizzazioni.
- **SITO-75.** Aprire un confronto del debito con `da.*`, `a.*` e un’ancora, anche con ECharts lento → intervallo e URL restano ripristinabili dopo reload e cambio lingua; si eliminano solo i parametri obsoleti.
- **PRF-LEAD.** Leggere la pagina della pressione fiscale senza JavaScript → la frase dice imposte e contributi in rapporto al PIL, non l’IRPEF delle dichiarazioni individuali.

## Regola generale dei grafici, 30 ottobre 2026

Il totale precede le parti quando queste lo compongono davvero. Le parti condividono il denominatore e occupano intervalli consecutivi, senza normalizzare discrepanze o nascondere valori mancanti. Scarti con segni diversi richiedono un dominio che contenga tutti i passaggi e lo zero. Confronti e classifiche parziali restano esplicitamente tali. Nei grafici principali niente codici della fonte, flag abbreviati o «n.d.»: solo nomi comprensibili e valori disponibili; mancanze spiegate per esteso fuori dal disegno. Codici e note originali restano nei dettagli.
