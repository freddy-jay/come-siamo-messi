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
- **(da confermare).** Le fonti scritte non lo stabiliscono: l'ho visto solo nel codice, oppure non l'ho visto affatto. Il test lo segnala ma non deve bloccare finché il proprietario non conferma. L'elenco completo è in fondo.
- **(da confermare all'unione).** Due PR toccano la stessa cosa e dicono «chi entra per secondo risolve». Il controllo dice lo stato finale voluto.
- **DIFETTO NOTO.** Un difetto dichiarato nel «Resta aperto» di una PR e non corretto. Il test va scritto come fallimento atteso (`test.fail`) finché qualcuno non lo corregge.
- **ECCEZIONE DICHIARATA.** Una deroga consapevole a un controllo di `SITO`.

## Come si esegue

- **Sul proprio computer, sempre.** `npm run e2e` esegue la suite intera (la prima volta serve `npx playwright install chromium`). Va eseguita prima di aprire o aggiornare una pull request che tocca pagine, grafici o moduli condivisi. Un file solo: `npm run build:site`, poi `node --test --test-concurrency=1 --test-global-setup=test/e2e/global-setup.ts test/e2e/<file>.e2e.ts`.
- **In CI, una volta e su richiesta.** `.github/workflows/e2e.yml` non parte a ogni push. Gira subito prima del merge, a lavoro finito, in uno di due modi: con l'etichetta `e2e` sulla pull request (`gh pr edit <n> --add-label e2e`), oppure a mano da «Run workflow» (`gh workflow run e2e --ref <ramo> -f gruppo=<gruppo>`), dove si può scegliere la suite intera o un gruppo solo di file. Finché l'etichetta resta, ogni push riavvia la suite: si toglie prima di spingere altri commit.
- **Che cosa non la avvia.** Una pull request che cambia solo documenti o snapshot (`public/data/`) non avvia la suite nemmeno con l'etichetta: per quei casi resta «Run workflow».
- **Perché.** Il repository è privato e i minuti di GitHub Actions sono contati: una suite intera in CI ne costa circa 47. Non si rilancia un'esecuzione fallita per vedere se passa: il fallimento si riproduce sul proprio computer, con le schermate di `verifica/e2e/`. I numeri stanno in `CLAUDE.md`, «Minuti di GitHub Actions».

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
- **Cifre ripetute (SITO-74).** Prima si aprono tutti i `details`. In ogni scheda si legge il testo visibile, compresi i `<text>` degli SVG dei grafici, per blocchi (così «<b>319,3</b> mld €» resta una cifra sola); il testo nascosto (anche `.visually-hidden`) e le celle delle tabelle non contano. Conta una cifra scritta come dato: con l'unità (€, %, punti, mld, mln, mila, milioni, miliardi; in inglese bn, m, k, million, billion, thousand) e con la virgola decimale, il separatore delle migliaia o una scala. Anni, numeri nudi e percentuali intere che nominano un gruppo («il 10% più ricco», «oltre il 40% del reddito») non contano. La stessa cifra, spazi e segno del meno uniformati, può comparire al massimo due volte (`repeatedFigures()`).
- **Condividi nei test.** Sul computer `navigator.share` può esistere: per provare la copia negli appunti va tolto o sostituito con uno stub, e il contesto deve avere il permesso `clipboard-read`.

## Tutto il sito

### Apertura

- **SITO-01.** Aprire ogni pagina del menu a 390×844 → nella prima schermata l'`h1` visibile è la domanda del menu, parola per parola, e sotto c'è la frase-risposta con almeno una cifra vera dello snapshot; tutte e due prima di qualunque comando [brief 1; AGENTS.md p.1; #35; #39; #40; #38; #37; richiesta]. ECCEZIONI DICHIARATE: /catalogo e /vocabolario (non sono nel menu: CAT-01, VOC-01), /redditi (il menu «Fascia d'età» sta sopra la tabella, ma dopo `h1` e frase: RED-04).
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
- **SITO-13.** Fare una scelta in una pagina, poi cambiare tema → la pagina si ridisegna e tiene le scelte del lettore [CLAUDE.md]: anche /regioni ed /europa, che si rimontano ma rileggono la scelta dall'indirizzo [D30; #40], e /lavoro, /crescita e /pressione-fiscale. Il riquadro europeo di /debito-pubblico, che non scrive l'indirizzo, torna alle scelte iniziali: comportamento dichiarato [#40].
- **SITO-14.** Cambiare tema, poi ridimensionare 1280 → 390 → 1280 px su /regioni, /europa e /lavoro → nessun errore in console, in particolare nessun «Cannot read properties of null (reading 'getWidth')» [#31].

### Lingua

- **SITO-15.** A ogni larghezza → il selettore IT/EN è visibile nella barra, mai dentro il pannello del menu [CLAUDE.md; brief 3]. (selettore: `.lang-toggle`; la lingua corrente è `[aria-current="true"]`, l'altra è `a[hreflang]`)
- **SITO-16.** Su una pagina appena aperta, senza toccare nulla, premere EN → si apre `/en/<pagina>` (dalla home: `/en`) senza parametri `?`, in cima (`scrollY` 0), con l'`h1` inglese. Da una pagina inglese, IT riporta alla gemella italiana allo stesso modo [#35 c.8; integrazione 0faf054; richiesta].
- **SITO-17.** Scegliere un anno nella prima scheda di /pensioni, poi premere EN → la pagina inglese si apre con lo stesso anno e resta sul titolo [#35 c.8].
- **SITO-18.** Scegliere un anno nella scheda del finanziamento di /pensioni, poi premere EN → l'indirizzo porta `?scene=funding&anno=<anno>`, senza la voce di partenza, e la pagina scorre fino a quella scheda [#35 c.8].
- **SITO-19.** Su ogni pagina → il link dell'altra lingua porta solo le scelte fatte dal lettore (e l'eventuale `#ancora`); i valori di partenza di una scheda non finiscono mai nell'indirizzo [#35 c.8; integrazione 0faf054; richiesta].

### Menu e intestazione

- **SITO-20.** Sotto i 992 px premere l'hamburger → si apre il pannello; il pulsante dice «Chiudi il menu» (`aria-expanded="true"`); è aperto solo il gruppo della pagina corrente, gli altri sono righe chiuse che si aprono con un tocco [main #23; richiesta]. Ogni riga chiusa dice quante pagine contiene (da confermare). (selettore: `.nav-toggle`, `#primary-nav.open`, `.nav-group-toggle`)
- **SITO-21.** Con il pannello aperto: toccare un gruppo → si apre o si chiude solo quello; toccare un link → si va alla pagina; premere Esc → il pannello si chiude e il fuoco torna sull'hamburger; toccare fuori dal pannello → si chiude [main #23; richiesta]. Mentre è aperto, la pagina sotto non scorre e non prende il fuoco (da confermare).
- **SITO-22.** Allargare la finestra a 992 px o più con il pannello aperto → il pannello si chiude e la pagina torna a scorrere (da confermare).
- **SITO-23.** Da 992 px premere un gruppo del menu («Lo Stato», «Dove ti collochi?», «E rispetto agli altri?») → si apre la sua tendina con etichetta e domanda di ogni pagina, una tendina alla volta; Esc la chiude e rimette il fuoco sul pulsante del gruppo; un clic fuori la chiude [CLAUDE.md; richiesta]. (selettore: `.nav-group-toggle[aria-expanded]`, `#nav-group-stato`, `#nav-group-tu`, `#nav-group-confronti`)
- **SITO-24.** Sotto i 992 px scorrere verso il basso → l'intestazione si ritira; scorrere verso l'alto → riappare [README DS].
- **SITO-25.** Premere «Fonte: …» nell'intestazione → si apre in una scheda nuova la fonte dichiarata dalla pagina (MEF, Eurostat, Banca d'Italia, MEF · Finanze o CPT) [CLAUDE.md]. (selettore: `.source-link`)

### Piè di pagina e navigazione

- **SITO-26.** In fondo a ogni pagina → il piè di pagina elenca tutte le pagine del menu per gruppo, con la loro domanda, e i link «Vocabolario», «Catalogo dei dati», «Atlante dei sistemi» (`/catalogo#atlante`), «Quali domande reggono i dati» (`/catalogo#copertura`) e la fonte della pagina ↗ [CLAUDE.md; #33; richiesta]. (selettore: `footer[data-footer]`, `.footer-pages`) Sul telefono l'elenco delle pagine sta piegato sotto «Tutte le pagine» (aperto da 768 px): le pagine restano nel documento.
- **SITO-27.** Seguire ogni link interno di intestazione e piè di pagina, in italiano e in inglese → nessun 404; i link delle pagine inglesi restano sotto `/en/` [CLAUDE.md; richiesta]. Lo stesso giro va fatto anche sulla cartella `dist/`, quella che Vercel serve: una pagina o un file che manca da `site-assets.json` lì risponde 404 [CLAUDE.md].
- **SITO-28.** Aprire una pagina con JavaScript spento → intestazione e piè di pagina hanno le copie statiche dei link; si leggono l'`h1` e, dove c'è, la frase di riserva [CLAUDE.md; #40].
- **SITO-29.** Arrivare in fondo a ogni pagina del menu, tranne la home → un blocco solo, «Dove andare adesso»: prima la prossima tappa (la striscia «Il bilancio in 4 domande» e il link al capitolo dopo, se la pagina li ha), poi «Altre domande · <gruppo>» con al più tre altre pagine dello stesso gruppo, nell'ordine del menu, senza quelle che la tappa nomina già [WWDC17 «Essential Design Principles»: una sola risposta a «where can I go?»; docs/storia-e-focus.md; sostituisce l'elenco completo, 28 ottobre 2026]. Su /catalogo e /vocabolario il blocco non c'è (da confermare). (selettore: `.related-questions`)
- **SITO-30.** Seguire un collegamento al vocabolario da qualunque pagina (`/vocabolario#<parola>`, in inglese `/en/vocabolario#<parola>`) → si arriva a una parola che esiste, nella lingua della pagina; nel testo di partenza la glossa fra parentesi resta [#33].

### Comandi, tastiera, bersagli

- **SITO-31.** Misurare ogni comando visibile (pulsanti, pillole, cerchi ×, frecce e punti del carosello, anni, menu nella loro scatola, interruttori, IT/EN, hamburger) → almeno 44×44 px, alle tre larghezze [AGENTS.md p.5; README DS; brief; richiesta]. Per le caselle di spunta si misura l'etichetta che le contiene (da confermare).
- **SITO-32.** Partire dall'inizio della pagina e premere Tab fino in fondo → si raggiunge ogni comando, nell'ordine in cui si vede; ogni comando col fuoco mostra lo stesso anello: contorno pieno di 2 px nel colore `--focus`, a 2 px di distanza (sulle celle dense della tabella di `/redditi` l'anello sta dentro il comando, `focus-offset-inset` del design system, a -2 px); sui pannelli scuri `--focus-inverse`; nei campi l'anello sta sulla scatola `.field-box`, non sul menu o sul campo che contiene [README DS; #31; richiesta]. Eccezione: sotto i 992 px l'hamburger prende il fuoco prima di IT/EN, che sulla barra gli sta a sinistra, perché a pannello aperto il fuoco passa dal pulsante ai gruppi.
- **SITO-33.** Con una finestra, una tendina o un pannello aperto → Esc lo chiude e il fuoco torna sul comando che l'ha aperto [richiesta]. Vale per il menu (SITO-21, SITO-23); per l'elenco degli anni e la finestra del catalogo (da confermare).

### Numeri e parole

- **SITO-34.** Leggere ogni cifra scritta dal portale in italiano → formato italiano: separatore delle migliaia sempre, da 1.000 in su («3.095,9 mld €», «7.100 €», «1.962 €»); virgola decimale; spazio indivisibile fra cifra e unità, quindi nessun a capo fra «324» e «mila»; meno vero U+2212 sui negativi («−3,6%»); «+» sulle variazioni. Gli anni restano senza separatore [#35 c.1; #31; #30; README DS; richiesta].
- **SITO-35.** Stesse cifre in inglese → meno vero U+2212 [#31]; il resto del formato inglese (da confermare).
- **SITO-36.** Dove un dato manca → «n.d.» con il motivo, mai «0», «0 €» o una casella vuota [brief 4; AGENTS.md p.3; richiesta].
- **SITO-37.** Dove una quota o una variazione ha una base negativa o che cambia segno → nessuna percentuale, oppure una frase che spiega perché manca [brief 4; AGENTS.md p.3; CLAUDE.md].
- **SITO-38.** Accanto a ogni numero elaborato dal portale (quote, pro capite, rapporti, stime, rivalutazioni, intervalli) → l'etichetta sul posto: «calcolo del portale», «stima del portale» o una frase equivalente [brief 4; AGENTS.md p.2; README DS].
- **SITO-39.** Dove le cifre sono previsioni definitive → «spese autorizzate», «entrate previste», «previsione definitiva»; per l'esecuzione «pagato», «riscosso», «accertato», «versato» [CLAUDE.md; README DS; brief 4].
- **SITO-40.** Leggere i contatori → concordano nel numero: «1 pubblicazione», «2 pubblicazioni» [AGENTS.md p.4; README DS].
- **SITO-41.** Leggere «qui sopra» e «qui sotto» nella colonna singola del telefono → la cosa indicata sta davvero sopra o sotto [AGENTS.md p.4].

### Grafici nel tempo

Valgono per le serie storiche con la scelta dell'anno: home («Un dato, tanti anni» e il grafico del dettaglio), /pensioni, /debito-pubblico (debito e interessi) e le serie nel tempo di /ricchezza. Non valgono per /europa, /lavoro, /crescita, /pressione-fiscale e /viaggio-di-un-euro, i cui grafici sono scritti a mano e non hanno trascinamento né fila degli anni [#40; #30]: i loro gesti sono nelle loro sezioni. /regioni ha la fila degli anni (gli ultimi tre e «Tutti gli anni ▾»), senza «Confronta due anni» né trascinamento [#40; D26].

- **SITO-42.** Toccare o cliccare un anno sul grafico → la cifra grande e le cifre sotto il grafico passano a quell'anno, e il punto scelto è segnato [CLAUDE.md; README DS; richiesta].
- **SITO-43.** Trascinare da un anno a un altro → la fascia fra i due anni si evidenzia e sotto il grafico compare il pannello del confronto: «<anno> → <anno>», la differenza e, quando ha senso, la variazione percentuale [CLAUDE.md; README DS; richiesta]. (selettore: `.timeline-compare`)
- **SITO-44.** Col fuoco sul grafico premere ← o → → l'anno scelto si sposta di uno; Maiusc+← o Maiusc+→ → si apre o si allarga il confronto a partire dall'anno scelto; Esc → il confronto sparisce [CLAUDE.md; richiesta]. Home e Fine portano al primo e all'ultimo anno (da confermare). (selettore: il grafico è `[role=slider]`, con `aria-valuetext="<anno>: <valore>"`)
- **SITO-45.** Col confronto aperto, un tocco senza trascinare → il confronto sparisce e l'anno toccato diventa quello scelto (da confermare). Premere la × del pannello → il confronto sparisce (da confermare dove torna il fuoco). (selettore: `[data-compare-clear]`, nome accessibile «Azzera il confronto»)
- **SITO-46.** Confrontare due anni su una serie in euro con «Come pubblicato» scelto → il pannello aggiunge la differenza al netto dell'inflazione («Rivalutato a oggi, il <anno> vale …»), oppure dice che l'indice ISTAT non copre uno dei due anni. Con «Rivalutato a oggi» scelto → dice che i valori sono già rivalutati [CLAUDE.md].
- **SITO-47.** Confrontare due valori di segno opposto → nessuna percentuale, e una riga dice perché. Due valori negativi → la percentuale misura la grandezza, e il pannello lo dice [CLAUDE.md].
- **SITO-48.** Con «Rivalutato a oggi» scelto, confrontare un anno coperto dall'indice ISTAT con uno scoperto → il pannello non calcola la differenza fra due basi diverse e dice come fare: scegliere due anni coperti oppure tornare a «Come pubblicato» [#35; #39].
- **SITO-49.** Confrontare due anni su una serie in quota → la differenza è in punti, non in percentuale (da confermare).
- **SITO-50.** Scegliere un intervallo che contiene anni di previsione → il pannello dice che non sono solo dati osservati [CLAUDE.md, fascia «Previsione»] (da confermare la frase).

### Scheda condivisa (/pensioni, /debito-pubblico, /ricchezza)

- **SITO-51.** Sopra ogni serie storica delle schede (dalla #45 la fila sta fra la risposta e il grafico) → dentro «Dettagli, metodo e fonte»: «Tutti gli anni ▾» (nome accessibile «Tutti gli anni, scelto il <anno>»; l'anno scelto è premuto nell'elenco) e, da 768 px, «Confronta due anni»; sotto i 768 px «Confronta due anni» sta dentro l'elenco di «Tutti gli anni». Nessuna fila di anni recenti: l'anno si sceglie sul grafico [#35 c.3; #45; D38]. (selettore: `details.card-details .timeline-controls`, `.year-picker .year-chip[data-year]`, `[data-all-years]`, `[data-compare-start].compare-inline`, `.year-picker-compare`)
- **SITO-52.** Premere «Tutti gli anni» (dentro «Dettagli, metodo e fonte») → sul telefono si apre una finestra dal basso, sul computer un riquadro sotto il pulsante, con tutti gli anni (la soglia fra i due, 768 px: da confermare); scegliere un anno → il riquadro si chiude e l'anno diventa quello scelto; la × o Esc → si chiude senza cambiare [#35]. All'apertura il fuoco va sull'anno scelto, alla chiusura torna su «Tutti gli anni» (da confermare). (selettore: `dialog.year-picker`, `[popover].year-picker`, `[data-years-close]`)
- **SITO-53.** Scegliere un anno → il nome accessibile di «Tutti gli anni» lo dice: «Tutti gli anni, scelto il <anno>» (da confermare).
- **SITO-54.** Premere «Confronta due anni» (dentro «Dettagli, metodo e fonte») → compaiono i menu «Da» e «A» e il confronto parte; cambiare «Da» o «A» → il pannello del confronto si aggiorna; «Esci dal confronto» → il confronto sparisce [#35 c.3]. Il confronto parte dall'anno prima di quello scelto, e in «A» gli anni fino a «Da» sono disattivati (da confermare). (selettore: `[data-compare-from]`, `[data-compare-to]`, `[data-compare-exit]`)
- **SITO-55.** Nell'apertura della pagina premere «Rivalutato a oggi» (il commutatore è uno per pagina, SITO-79) → la voce è scelta (`aria-pressed="true"`); tutte le schede in euro della pagina passano agli euro di oggi; la cifra grande dice «rivalutati a oggi» e la cifra come pubblicata sta nei dettagli («Come pubblicato: …»); gli anni che l'indice ISTAT non copre restano disegnati, tratteggiati, con una riga che lo dice; l'indirizzo prende `?euro=oggi`. Spegnerlo → tutto torna come pubblicato ed `euro` esce dall'indirizzo [#35 c.3; #39; D38]. (selettore: `#value-mode-switch`, `[data-value-mode]`)
- **SITO-56.** Con «Rivalutato a oggi» guardare una scheda in quota → la quota non cambia; nei dettagli la cifra in euro resta «come pubblicati dalla fonte» e il pannello del confronto dice che un rapporto non cambia con l'inflazione [#39; D38]. Ritirato con D38: la riga per scheda al posto dell'interruttore e quella delle schede che contano persone (tolti l'interruttore per scheda e «Quanti beneficiari»).
- **SITO-57.** Aprire un indirizzo con `?euro=oggi`, su qualunque pagina, anche la home → la pagina si apre già in euro di oggi [#35]. Passando a un'altra pagina la scelta non si porta dietro: ogni pagina parte come pubblicata (da confermare).
- **SITO-58.** Premere «Condividi» (dentro «Dettagli, metodo e fonte») di una scheda → sul computer l'indirizzo va negli appunti e il pulsante dice «Link copiato» per circa due secondi; sul telefono si apre la condivisione del sistema. In tutti e due i casi l'indirizzo porta la scheda e le scelte: `?scene=<scheda>`, anno, voce, misura, `euro=oggi` se acceso, confronto `da.<pagina>.<scheda>` e `a.<pagina>.<scheda>` [#35 c.3; #36; #39; richiesta]. (selettore: `.playground-share`)
- **SITO-59.** Aprire in una pagina nuova l'indirizzo copiato → stessa scheda, stesso anno, stessa voce, stessa misura, stesso confronto evidenziato col suo pannello (il pannello sta nei dettagli, che l'indirizzo apre: SITO-75), stesso stato di «Rivalutato a oggi» [#35; #36; #39; richiesta; D38].
- **SITO-60.** Aprire un indirizzo con `?scene=<scheda>` che non è la prima → la pagina scorre fino alla scheda (bordo superiore a circa 96 px dal bordo della finestra), apre il `details` chiuso che la contiene e scorre solo dopo che le schede sopra hanno preso la loro altezza. Con la prima scheda, o senza `?scene=`, la pagina resta in cima [#35 c.8; #39 c.3]. Ritirato con D38: `?scene=pensioners` su /pensioni (la scheda «Quanti beneficiari» è stata tolta); restano `funding` e `workers`.
- **SITO-61.** In ogni scheda → «Dettagli, metodo e fonte» chiuso, che si apre al tocco e mostra il metodo e la fonte con il suo collegamento [#35 c.3; D38]. (selettore: `details.card-details`, `.card-method-text`, `.playground-foot a[href^="http"]`)
- **SITO-62.** Guardare le schede → nessuna ha l'occhiello «Analisi interattiva»; sotto la prima scheda non c'è una fila di ancore; nessun mazzo di schede da scegliere [#35; #39; rev. #24].

### Impaginazione delle schede

- **SITO-73.** In ogni scheda, a 390, 820, 1280 e 1440 px, con i `details` aperti → nessuna fascia vuota supera il 20% dell'altezza della scheda né 200 px: sul computer nessuna colonna resta vuota sotto il grafico o sotto il testo [richiesta; anteprima del 1° ottobre 2026: su /pensioni, /debito-pubblico, /ricchezza e /regioni la colonna del grafico era vuota per il 30–69%]. (misura: «Fascia vuota» nelle Misure comuni)
- **SITO-74.** In ogni scheda contare le cifre con la loro unità, anche quelle scritte nel grafico → la stessa cifra compare al massimo due volte: nella risposta e nel grafico [richiesta; anteprima del 1° ottobre 2026: una scheda a barre di /pensioni diceva «319,3 mld €» quattro volte]. (misura: «Cifre ripetute» nelle Misure comuni)
- **SITO-75.** Aprire un indirizzo con `?scene=<scheda>&voce=<voce>&anno=<anno>` (per esempio `/pensioni?scene=funding&voce=contributions`) → si apre la scheda nominata, con la voce e l'anno scelti già applicati (la voce ha `aria-pressed="true"`), e senza difetti di impaginazione: nessuno scorrimento orizzontale (SITO-05), nessuna fascia vuota (SITO-73), nessuna cifra ripetuta (SITO-74) [richiesta; #35 c.8]. Lo scorrimento fino alla scheda è SITO-60. Con D38 vale anche per le schede spostate dietro «Altre domande su …» (`?scene=retirement` su /pensioni; `instruments`, `maturity` su /debito-pubblico; `composizione`, `distanza`, `scenario`, `gradino`, `conti` su /ricchezza): il dettaglio si apre e, a 390 px, la scheda nominata arriva nella metà alta della finestra [D38]. Un indirizzo con un confronto (`?da.<chiave>=…&a.<chiave>=…`, come lo dà «Condividi») apre i «Dettagli, metodo e fonte» di quella scheda, con il pannello del confronto in vista e i due anni scritti [D38; #47].

### Schede leggere (D38 «Un grafico, un messaggio»)

Dal 2 ottobre 2026 (decisione D38 del design system, PR #47–#50) ogni scheda di dati è leggera (`article.playground-light`): la domanda, una cifra di risposta prima di ogni comando, un grafico che disegna solo quello che risponde, una riga di didascalia, e tutto il resto dentro un solo «Dettagli, metodo e fonte». Le domande in più stanno dietro «Altre domande su …» (`details.page-detail`, chiuso), e restano schede: i controlli qui sotto le aprono prima di misurare.

- **SITO-76.** In ogni scheda leggera, in italiano e in inglese → un solo dettaglio `details.card-details`, «Dettagli, metodo e fonte» («Details, method and source»), e nessun altro dettaglio nella scheda; fa eccezione «Scegli una voce» di /previsto-e-speso, che è la riga dei comandi [D38; #47; #48; #49; #50].
- **SITO-77.** A 390 px, con i «Dettagli» chiusi → ogni scheda leggera è alta al massimo 675 px (0,8 della prima schermata); su /regioni, dove il lettore cerca la sua riga in una classifica, al massimo 844 px [D38].
- **SITO-78.** Guardare i grafici delle schede leggere → nessuna legenda, né HTML né del grafico: le etichette stanno sul grafico, e se una chiave serve sta in parole colorate nella didascalia [D38].
- **SITO-79.** Cercare «Come pubblicato / Rivalutato a oggi» → al massimo una volta per pagina, nell'apertura sotto la frase (sulla home nella sezione del conto), mai dentro una scheda; /pensioni, /debito-pubblico e /ricchezza ce l'hanno [D38]. (selettore: `main .section-heading #value-mode-switch`, `[data-value-mode]`)
- **SITO-80.** Sulle schede con la serie nel tempo, scegliere un anno sul grafico (freccia ← col fuoco sul grafico) → l'anno scelto cambia e la cifra della risposta passa a quell'anno: la risposta dice l'anno scelto [D38; D31].
- **SITO-81.** Nelle schede a elenco (una riga per voce: nome, barra, «% · €»), toccare una riga → la riga è scelta (`aria-pressed="true"`) e «Dettagli» parla di quella voce [D38]. (selettore: `button[data-stage-key="slice"]`)

### Il bilancio in 4 domande

Dal 2 ottobre 2026 (PR #51) le pagine delle entrate, delle spese, di «Da finanziare» e del debito sono un percorso guidato: una striscia in fondo a ogni tappa (`nav.budget-path`, scritta nell'HTML da `scripts/build-budget-path.ts`) dice a che punto si è e porta alla tappa dopo. Nessuna pagina nuova e nessuna cifra nuova.

- **SITO-82.** Aprire `/#conti` (la home), `/previsto-e-speso`, `/?detail=financingGap` e `/debito-pubblico`, in italiano e in inglese → in ogni pagina c'è la striscia «Il bilancio in 4 domande» («The budget in 4 questions»), con «Capitolo <n> di 4» e la domanda del capitolo, e le quattro tappe nell'ordine «1 Entrate», «2 Spese», «3 Da finanziare», «4 Debito» («Revenue», «Spending», «To be financed», «Debt») che puntano a `/#conti`, `/previsto-e-speso`, `/?detail=financingGap`, `/debito-pubblico` (in inglese sotto `/en`: `/en#conti`, `/en/previsto-e-speso`, `/en?detail=financingGap`, `/en/debito-pubblico`); solo la tappa della pagina ha `aria-current="step"`: 1 sulla home, 2 su `/previsto-e-speso`, 3 su `/?detail=financingGap` (anche se l'HTML dice 1, la pagina lo riscrive quando i dati arrivano), 4 su `/debito-pubblico` [#51]. (selettore: `nav.budget-path[data-budget-path]`, `.budget-path-steps a`)
- **SITO-83.** Toccare «Continua: <domanda della tappa dopo> →» → il link punta alla tappa seguente e la pagina che si apre porta la striscia su quella tappa (1 → 2 → 3 → 4): da `/previsto-e-speso` a `/?detail=financingGap`, dove «Da finanziare» è aperto; da quella al debito; la tappa 4 non ha «Continua», è la fine. Toccare ognuna delle quattro tappe porta alla sua pagina, con la striscia sulla tappa toccata; in inglese si resta sotto `/en` [#51]. (selettore: `.budget-path .next-chapter a`)
- **SITO-84.** Aprire la home → vicino alla testata c'è il rimando «Il bilancio in 4 domande →» che porta alla striscia nella sezione del conto (`#conti`); c'è solo sulla home [#51]. (selettore: `.budget-path-entry a`)
- **SITO-85.** A 390, 820 e 1280 px → le quattro tappe e il «Continua» sono bersagli alti almeno 44 px; a 1280 px, dove la domanda sta su una riga, il «Continua» è alto circa 45 px (fra 44 e 50). A 390 px una domanda lunga va a capo e il link cresce, mai sotto 44 px [#51; AGENTS.md p.5].
- **SITO-86.** Sulla home, a 390 px, toccare la riga «Da finanziare» dell'elenco completo (nei «Dettagli» del conto; l'elenco corto del telefono non la ha) → il dettaglio si apre, l'indirizzo scrive `?detail=financingGap` e la striscia passa al capitolo 3 («Continua» verso il debito); chiudere il dettaglio → la striscia torna al capitolo 1 [#51].
- **SITO-87.** Con JavaScript spento → home, `/previsto-e-speso` e `/debito-pubblico` hanno già la striscia nell'HTML, con le quattro tappe, la tappa giusta e il «Continua» giusto (la home sul capitolo 1), così non si sposta niente quando il codice parte [#51; D33].

### Assi dei grafici (D39 «Grafici più puliti»)

Dal 3 ottobre 2026 (decisione D39, PR #56) l'asse dei valori di ogni grafico porta l'unità una volta sola, sopra la tacca più alta, e numeri nudi sulle altre tacche; le tacche sono in Titillium, 3 o 4 righe, senza linea d'asse. I controlli leggono le tacche dal grafico stesso: la scala calcolata da ECharts passata al formatter che la pagina gli ha dato.

- **SITO-88.** A 390 e a 1280 px, con i dettagli aperti, guardare ogni asse dei valori con le etichette accese → l'unità («mld €», «%», «punti», …) è scritta una volta sola, sulla tacca più alta; le altre tacche sono numeri nudi, senza unità [D39; #56].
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

### All'apertura

- **HOME-01.** Aprire `/` → l'`h1` «Come siamo messi?» si vede, nella prima schermata, e sotto una riga nomina le fonti ufficiali (Ragioneria generale dello Stato, ISTAT, Eurostat, Banca d'Italia, …), tutte e due sopra il carosello [D34; #37]. (selettore: `main h1`, `.hero-lead`)
- **HOME-02.** Prima schermata a 390×844 → il carosello delle domande: «Domanda 1 di 5» e la prima scheda, «Quanto debito abbiamo e chi lo possiede?», con la cifra (il debito in mld €, l'anno, la quota di quello che l'Italia produce in un anno), poi i cinque punti. Le frecce ‹ › stanno sopra la prima scheda: ECCEZIONE DICHIARATA, scelta della #22 [#37]. Sotto titolo e fonti (HOME-01), nella prima schermata i comandi sono solo le due frecce e i cinque punti; i titoli delle schede sono `h2` [#37]. (selettore: `[data-question-carousel]`, `[data-question-counter]`)
- **HOME-03.** Sotto il carosello → la sezione del conto si apre con la domanda di «I conti» nel menu, «Da dove arrivano i soldi e dove finiscono?» (è un `h2`), e con la cifra della scheda del conto: etichetta «<anno>, spese autorizzate dal bilancio dello Stato», cifra grande «<X> mld €» e nota «a fronte di <Y> mld € di entrate previste». Cifra e domanda vengono prima del menu «Anno» e di «Come pubblicato / Rivalutato a oggi», che stanno in «Dettagli, metodo e fonte» della scheda del conto (D38), nell'ordine del documento e sullo schermo. A 390 px la domanda sta nella prima schermata; la cifra può toccare la piega (misurato nella #37) [#37; integrazione aaf06e26]. (selettore: `#conti .account-head h2`, `[data-account-answer]`)
- **HOME-04.** A 820 e 1280 px → la stessa cifra (etichetta, cifra grande e nota) c'è anche sul computer, scritta dal codice per l'anno e la lettura scelti; l'HTML prerenderizzato ha le stesse tre parti, con i numeri dello snapshot [#37; integrazione aaf06e26].
- **HOME-05.** Registrare le richieste di rete all'apertura → la home chiede solo gli snapshot delle cinque schede del carosello, `state-account.json` e `inflation.json`; nessuna richiesta a `/data/analyses.json` [#37].
- **HOME-06.** Contare le schede del carosello → cinque, una per pagina: /debito-pubblico, /pensioni, /lavoro, /ricchezza, /redditi [#37]. L'ordine è questo (da confermare). (selettore: `.question-slide[data-slide]`)
- **HOME-07.** Guardare una scheda → la fonte, la domanda (`h2`), la cifra, la frase che la spiega, un piccolo grafico degli ultimi anni e «Apri la pagina»; niente ↗ (D36: ↗ solo per i collegamenti che escono dalla pagina) [main #22; #37]. (selettore: `[data-slide-value]`, `[data-slide-lead]`, `[data-slide-spark]`, `.question-slide-open`)
- **HOME-43.** Sotto la cifra del conto, sull'ultimo anno e con «Come pubblicato» → una riga piccola «circa <n> € di spese autorizzate per abitante · calcolo del portale» («about €<n> of authorised spending per resident · a portal calculation»): le spese autorizzate dell'anno diviso i residenti in Italia al 1° gennaio dello stesso anno (Eurostat, `demo_pjan`, in `europe.json`), arrotondato alle decine di euro (con lo snapshot di oggi «circa 15.970 €»); i dettagli dicono i due ingressi e le date della fonte, e che la riga compare solo sull'ultimo anno e con «Come pubblicato»; la riga è già nell'HTML senza JavaScript [#53; AGENTS.md p.2]. (selettore: `[data-lead="account-per-head"]`, `[data-lead="account-per-head-method"]`)
- **HOME-44.** Scegliere un altro anno in «Anno» (nei dettagli del conto) → la riga per abitante non si vede; tornare all'ultimo anno → si vede di nuovo, la stessa [#53].
- **HOME-45.** Scegliere «Rivalutato a oggi» → la riga per abitante non si vede (direbbe una cifra di un'altra base); tornare a «Come pubblicato» → si vede di nuovo [#53].

### Controlli

- **HOME-08.** Premere › («Domanda successiva») → il carosello passa alla scheda dopo; il contatore dice «Domanda 2 di 5» e il secondo punto è quello attivo [main #22]. (selettore: `[data-question-step="1"]`)
- **HOME-09.** Premere ‹ («Domanda precedente») → torna alla scheda prima, contatore e punti seguono [main #22]. (selettore: `[data-question-step="-1"]`)
- **HOME-10.** Sulla prima scheda ‹, sull'ultima › → non portano oltre e risultano disattivati (da confermare).
- **HOME-11.** Premere il punto N («Vai alla domanda N») → il carosello va alla scheda N; il contatore segue [main #22]. (selettore: `[data-dot]`)
- **HOME-12.** Col fuoco sulla fila delle schede premere ← o → → la fila passa alla scheda prima o dopo; le stesse frecce fuori dal carosello non la muovono (da confermare). (selettore: `[data-question-track]`)
- **HOME-13.** Scorrere la fila col dito → contatore e punti seguono la scheda in testa [main #22].
- **HOME-14.** Premere «Apri la pagina» su una scheda → si apre la pagina della scheda, nella lingua della home (`/en/…` in inglese) [main #22].
- **HOME-15.** Nel carosello non c'è un ↗ né un pulsante di condivisione (D36); l'unico collegamento di ogni scheda, «Apri la pagina», porta alla pagina della scheda senza stato, nella lingua della home [D36; #37].
- **HOME-16.** Bloccare lo snapshot di una scheda (`page.route` con errore) → quella scheda resta con domanda e fonte e senza cifra; le altre rispondono e la home non si rompe (da confermare).
- **HOME-17.** Ritirato con D38: la scheda del carosello è tutta un solo bersaglio di tocco, per scelta, e il piccolo grafico non ha suggerimento.
- **HOME-18.** In «Dettagli, metodo e fonte» della scheda del conto cambiare «Anno» → la frase del conto, l'elenco o il diagramma e «Un dato, tanti anni» (dietro «Di più: la serie storica») passano all'anno scelto; all'apertura l'anno è l'ultimo del rendiconto [#37]. (selettore: `#account-year`)
- **HOME-19.** In «Dettagli, metodo e fonte» della scheda del conto premere «Rivalutato a oggi» → gli importi passano agli euro di oggi e la nota della cifra del conto diventa «a fronte di … di entrate previste · importi rivalutati a euro <anno>»; si apre il pannello «100 euro di ieri non sono 100 euro di oggi.» e l'esempio disegna i suoi due passaggi [#37; #31]. (selettore: `#value-mode-switch [data-value-mode="real"]`, `#inflation-panel.open`)
- **HOME-20.** Premere la × del pannello → il pannello si chiude. Premere «Rivalutato a oggi» → l'indirizzo prende `?euro=oggi` (una scelta esplicita diventa condivisibile; solo le pagine non toccate non scrivono l'indirizzo). Premere «Come pubblicato» → gli importi tornano come pubblicati, la nota perde «· importi rivalutati a euro <anno>» ed `euro` esce dall'indirizzo [#37; integrazione aaf06e26]. (selettore: `#inflation-panel-close`)
- **HOME-21.** A 820 px → la riga dell'anno e della rivalutazione va a capo intera; nessuna parola si spezza dentro una pillola («Come / pubblicato») [#37].
- **HOME-22.** Sotto i 768 px → al posto del diagramma un elenco solo: le quattro voci di spesa più grandi con i nomi riscritti (Interventi e trasferimenti, Investimenti, Funzionamento dello Stato, Interessi e oneri sul debito), nome, barra e mld €, e una riga per entrate previste e «da finanziare»; in «Dettagli, metodo e fonte» l'elenco completo «Entrate previste» e «Spese autorizzate» con tutte le voci di spesa [#37; D38]. (selettore: `[data-account-ledger]`, `[data-account-ledger-full]`)
- **HOME-23.** Scegliere un anno con un numero diverso di voci → l'elenco completo dei dettagli lo segue: nel 2005 le voci di spesa sono 8 [#37; D38].
- **HOME-24.** Aprire «Dettagli, metodo e fonte» della scheda del conto, poi cambiare anno → i dettagli restano aperti con l'elenco completo [#37; D38].
- **HOME-25.** Toccare la riga «Interessi e oneri sul debito» dell'elenco in vista → si apre il dettaglio col nome riscritto come titolo e, sotto, «Nel rendiconto: “Oneri del debito pubblico”» (il nome ufficiale resta raggiungibile, AGENTS.md p.2), e il suo importo (105,7 mld € nel 2025, misurato nella #37); la cifra della riga è la stessa del dettaglio; la riga mostra «<p>% · <X> mld €» (quota delle spese finali, poi importo) [#37; integrazione aaf06e26]. (selettore: `[data-ledger-row]`, `#sankey-detail`)
- **HOME-26.** In «Dettagli, metodo e fonte» toccare «Entrate tributarie» → il dettaglio si apre; la × lo chiude [#37]. (selettore: `#detail-close`)
- **HOME-27.** Scegliere il 2023 → nell'elenco completo dei dettagli, le due righe di variazione, «−3,6% rispetto al 2022» delle entrate e «+2,6%» delle spese, sono tutte e due in `--muted`, la entrata col meno vero e la parola (il rosso scrive un valore negativo, non giudica una variazione ordinaria: README DS); l'importo «Da finanziare» resta nell'inchiostro e il rosso sta solo nella sua barra; nei due temi [#37].
- **HOME-28.** Ritirato con D38: sul telefono il pulsante «Apri il flusso completo» non c'è più; il conto è il solo elenco (il diagramma ridivideva lo stesso totale in un secondo disegno).
- **HOME-29.** Da 768 px → il diagramma si vede subito; sotto non ci sono tessere che ripetono le cifre della frase; al loro posto la frase su «Da finanziare» [#37].
- **HOME-30.** Toccare un flusso o un nodo del diagramma → si apre il dettaglio della voce con il suo grafico nel tempo e la scomposizione; l'indirizzo prende `?detail=<voce>` (e `child`, `leaf` al secondo livello); «← Indietro» risale di un livello, la × chiude [CLAUDE.md]. (selettore: `#account-sankey`, `#sankey-back`, `#detail-close`)
- **HOME-31.** Aprire in una pagina nuova un indirizzo con `?detail=<voce>` → la home si apre col dettaglio di quella voce già aperto [CLAUDE.md].
- **HOME-32.** Sul grafico del dettaglio e su «Un dato, tanti anni» → valgono i gesti di SITO-42…SITO-50 [CLAUDE.md]. (selettore: `#detail-chart`, `#history-chart`)
- **HOME-33.** Aprire «Di più: la serie storica», poi cambiare «Scegli il dato» → grafico e spiegazione di «Un dato, tanti anni» passano al dato scelto [pagina]. (selettore: `#history-measure`)
- **HOME-34.** Aprire «Di più: la serie storica», poi sotto il grafico di «Un dato, tanti anni» → la cifra dell'anno scelto, detta come previsione definitiva («<anno>, previsione definitiva: <X> mld €») [#37].
- **HOME-35.** Sotto il conto → due frasi: le cifre sono previsioni definitive (spese autorizzate ed entrate previste, non pagato o incassato) e il link «Il confronto con quanto è stato pagato e incassato è in Previsto e speso →», che porta a /previsto-e-speso; la nota di fonte sta dentro «Dettagli, metodo e fonte» del conto [#37; integrazione aaf06e26]. «previsioni definitive» nella nota porta al vocabolario; «Da finanziare» e «spese autorizzate» portano al vocabolario nella frase sotto il diagramma e nell'elenco del telefono (da confermare all'unione: la #33 collegava la nota vecchia, che la #37 ha riscritto; il ramo d'integrazione fa così in 903cd4a).

### Da non vedere mai

- **HOME-36.** Una sesta scheda nel carosello, la scheda «Dove vanno le mie tasse?» o il contatore «Domanda N di 6» [#37; rev. #24].
- **HOME-37.** Le pastiglie dei temi sopra il carosello (Tutte, Lo Stato, Dove ti collochi?, E rispetto agli altri?) [#37].
- **HOME-38.** «Quali movimenti meritano attenzione?» e le bolle delle anomalie [#37; richiesta].
- **HOME-39.** La griglia «Le altre domande» o il blocco «Altre domande» sulla home: le pagine si trovano nel menu e nel piè di pagina [#37; richiesta]. La scheda che la #30 aggiungeva a quella griglia non deve farla tornare: il viaggio di un euro sta nel menu e nel piè di pagina (da confermare all'unione; il ramo d'integrazione fa così in 83339a9).
- **HOME-40.** Tessere che ripetono le cifre della frase; la nota lunga di nove righe; una seconda definizione di «Da finanziare», anche con «Dettagli, metodo e fonte» aperto (sul telefono la definizione sta sotto l'elenco completo) [#37; D38].
- **HOME-41.** L'importo «Da finanziare» scritto in rosso [#37].

### Difetti noti

- **HOME-42.** Alla larghezza più stretta col diagramma (820 px; sul telefono il diagramma non c'è più con D38) il diagramma non taglia i nomi («Entrate tributarie», «Spesa in conto capitale» interi) [#37; D38]. Era un DIFETTO NOTO, corretto nell'integrazione del 1° ottobre 2026.

## Previsto e speso (`/previsto-e-speso`)

### All'apertura

- **PES-01.** Aprire la pagina → l'`h1` è «Quanto era previsto e quanto è uscito davvero?» [#38 c.1].
- **PES-02.** Leggere la prima frase, in grassetto → «Nel <anno> lo Stato aveva autorizzato <X> mld € di spese e nell'anno ne ha pagati <Y> mld €: <Z> mld € sono rimasti sulla carta.», sulle spese finali dell'ultimo anno. Z è X meno Y calcolato sui valori pieni, quindi sulle cifre arrotondate può scostarsi di 0,1 (nella #38: 941,6 − 843,9 e 97,6; nell'integrazione del 1° ottobre 2026: 97,7) [#38 c.1]. (selettore: `#execution-answer`)
- **PES-03.** Subito dopo la frase → «autorizzato» spiegato come previsione definitiva, e somme e differenza dette calcoli del portale [#38 c.1].
- **PES-04.** Prima schermata a 390×844, italiano e inglese → titolo, frase e prima cifra delle tessere; nessun comando [#38; #38 c.6].
- **PES-05.** Confrontare la frase con la scheda delle spese → «autorizzato» è la tappa «Autorizzato» (previsione definitiva) e «pagati» la tappa «Pagato nell'anno» (pagato di sola competenza) del suo percorso, dello stesso anno dell'etichetta «Spese, <anno>: …» [#38 c.1; D38]. (selettore: `#spese-finali .flow-step`)
- **PES-06.** Aprire «Dettagli, metodo e fonte» della scheda delle spese → la proporzione «Su 100 euro autorizzati · <anno>: <n> non pagati», detta calcolo del portale, senza ripetere l'importo rimasto sulla carta [#38 c.1; D38].

### Controlli

- **PES-07.** Nella scheda «Le previsioni erano corrette?», aperto «Scegli una voce», scegliere spesa o entrate → il percorso passa dal piano di partenza ai soldi davvero mossi per quell'ambito; il percorso della spesa è «Previsione iniziale + Variazioni», quello delle entrate resta di quattro tappe (previsione definitiva, accertato, riscosso, versato) [pagina; integrazione aaf06e26]. (selettore: `#playground-controls [data-control="mode"]`)
- **PES-08.** Cambiare l'anno → percorso e cifre passano a quell'anno; la scena mostra la previsione iniziale, la previsione definitiva e il pagato stanno in «Dettagli, metodo e fonte» [pagina; integrazione aaf06e26]. (selettore: `[data-control="year"]`)
- **PES-09.** Cambiare la voce → percorso e cifre passano a quella voce; la voce di partenza è il totale; la scena mostra la previsione iniziale, la previsione definitiva e il pagato stanno in «Dettagli, metodo e fonte» [pagina; integrazione aaf06e26]. (selettore: `[data-control="category"]`)
- **PES-10.** Leggere la risposta e, in «Dettagli, metodo e fonte», le cifre della scheda voce per voce → ogni quota o differenza porta «calcolo del portale»; dove la base è zero o manca la quota è «n.d.» [brief 4; AGENTS.md p.3].
- **PES-11.** Premere «apri la pubblicazione sulle spese ↗» o «… sulle entrate ↗» → si apre in una scheda nuova la pubblicazione BDAP [CLAUDE.md]. Le pubblicazioni stanno in «Dettagli, metodo e fonte» di ogni scheda [D38].
- **PES-12.** Le parole «previsione definitiva», «impegni», «accertato» → portano al vocabolario (SITO-30) [#33] (da confermare all'unione: la #38 ha riscritto la frase-risposta che la #33 collegava; il ramo d'integrazione tiene le glosse in 903cd4a).

### Da non vedere mai

- **PES-13.** «ha speso» o «ha incassato» detti dell'autorizzato o del previsto; «lo Stato ha speso» al posto di «ha pagato» nella frase-risposta [CLAUDE.md; brief 4].
- **PES-14.** Il rimasto sulla carta scritto più di una volta nella scheda delle spese: sta nella risposta («<Z> mld € rimasti sulla carta») e non si ripete nei dettagli [#38 c.1; D38; D27].
- **PES-15.** In inglese a 390 px, la cifra della scheda delle spese («€<Z>bn left on paper») sotto la piega [#38 c.6; D38].

## Debito pubblico (`/debito-pubblico`)

### All'apertura

- **DEB-01.** Aprire la pagina → l'`h1` è «Quanto debito abbiamo e chi lo possiede?» [#39].
- **DEB-02.** Leggere la prima frase → «A fine <anno> il debito pubblico italiano vale <X> mld €, il <p>% del PIL.»: prima l'importo in euro, poi la quota sul PIL, dell'ultimo anno, sempre come pubblicata, anche con «Rivalutato a oggi» scelto [#39; rev. #24]. (selettore: `#debito-intro-answer`)
- **DEB-03.** Subito dopo la frase → il PIL spiegato fra parentesi («prodotto interno lordo») [#39].
- **DEB-04.** Prima schermata a 390×844 → `h1`, frase, la cifra della prima scheda e l'inizio del grafico dello stock (non serve che stia tutto intero); fra la cifra e il grafico nessun comando dell'anno («Tutti gli anni ▾» sta in «Dettagli, metodo e fonte»); prima della frase nessun comando [#39; D38; design system, 03-page-anatomy «The first screen»]. (selettore: `#debt-playground`)
- **DEB-05.** Scorrere la pagina → in quest'ordine: «Quanto è grande il debito?», «Quanto ci costano gli interessi?», «Chi possiede il debito?», un dettaglio chiuso «Altre domande sul debito» con dentro «In che forma è il debito?» e «Con quale durata è emesso il debito?», poi il confronto europeo, il cui unico titolo è quello della scheda «Dove si colloca l'Italia?» (l'apertura della sezione è tolta); in fondo «Continua» e le altre domande del gruppo [#39; #40; D38; integrazione aaf06e26].

### Controlli

- **DEB-06.** Nella scheda dello stock → il grafico e la cifra grande sono la sola quota sul PIL, senza interruttore della misura; in «Dettagli, metodo e fonte» c'è il debito in euro dello stesso anno, che segue l'anno scelto [#39; D38]. (selettore: `#debt-playground-readout`)
- **DEB-07.** Scegliere un anno (sul grafico, con le frecce o da «Tutti gli anni ▾» nei dettagli) → la cifra grande segue l'anno scelto; valgono SITO-42…SITO-54 [#39].
- **DEB-08.** Ritirato con D38: la scheda dello stock non ha più un commutatore da sostituire; il commutatore è uno per pagina, nell'apertura, e gli euro nei dettagli dicono «euro come pubblicati dalla fonte».
- **DEB-09.** Ritirato con D38: la scheda dello stock non disegna più gli euro, solo la quota sul PIL; nessun grafico in euro della pagina ha anni prima dell'indice ISTAT.
- **DEB-10.** Con «Rivalutato a oggi» scelto nell'apertura scegliere il 2000 nella scheda dello stock → la quota resta uguale e il debito in euro dei dettagli resta come pubblicato e lo dice («euro come pubblicati dalla fonte») [#39; D38].
- **DEB-11.** Ritirato con D38: il confronto dello stock è in punti di PIL, che non si rivalutano, e la serie in euro degli interessi (dal 2003) sta tutta dentro l'indice ISTAT.
- **DEB-12.** Nella scheda degli interessi → «Tutti gli anni ▾» nei dettagli; con «Rivalutato a oggi» scelto nell'apertura la cifra grande è rivalutata e «Come pubblicato: <X> mld €» sta nei dettagli [#39; D38]; i gesti di SITO-42…SITO-54 [#39].
- **DEB-13.** Nella scheda degli interessi → nessun interruttore della misura; in «Dettagli, metodo e fonte» la quota sulle spese finali, detta calcolo del portale; la riga del saldo primario non c'è più [#39; D38; CLAUDE.md]. (selettore: `#debt-interest-readout`)
- **DEB-14.** Nella scheda «Chi possiede il debito?» (un elenco: nome, barra, «<p>% · <X> mld €» sulla stessa riga) toccare una riga, sul nome o sulla barra → la riga è scelta e in testa a «Dettagli, metodo e fonte», che si apre, c'è la voce: «<voce>, <anno> · <p>% · <X> mld € · <descrizione>» [#39; D38]. (selettore: `#debt-holders button.bar-row`)
- **DEB-15.** Con una voce scelta, cambiare anno → la voce resta quella scelta [#39].
- **DEB-16.** Aprire «Altre domande sul debito» → «In che forma è il debito?» e «Con quale durata è emesso il debito?» si disegnano all'apertura e funzionano come DEB-14 e DEB-15 [#39].
- **DEB-17.** Aprire `?scene=holders&anno=2021&voce=householdsOther` → la pagina scorre ai detentori (a circa 96 px dal bordo) con il 2021 e quella voce scelta [#39]. Aprire `?scene=maturity&…` → si apre «Altre domande sul debito» e la pagina scorre alla scheda della durata [#39; D38]. Vale anche quando la libreria dei grafici arriva dopo i dati (D33): il test la ritarda di 800 ms. Era un DIFETTO NOTO, corretto con la #45.
- **DEB-18.** Premere «Condividi» su una scheda e aprire l'indirizzo in una pagina nuova → SITO-58 e SITO-59 [#39]. «Condividi» sta in «Dettagli, metodo e fonte»; anche la scheda degli interessi ce l'ha.
- **DEB-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo, niente `?scene=stock&misura=gdpShare`, e la pagina inglese resta in cima [integrazione 0faf054].
- **DEB-20.** Nel riquadro europeo → una scheda leggera di classifica, senza il menu «Che cosa confrontiamo» e senza riquadro della risposta: anno e misura stanno in «Dettagli, metodo e fonte», dove la tabella è la classifica completa; la didascalia segue anno e misura; la serie storica, chiusa dietro «Com'è cambiato dal <primo anno>?», ha i suoi paesi; valgono EUR-06…EUR-14 [#40; D38; integrazione aaf06e26]. (selettore: `[data-europe="debt"]`)
- **DEB-21.** Nel riquadro europeo guardare le pillole della misura → la pillola della quota sulla spesa non c'è, perché al debito non si applica; la nota che lo spiegava è tolta con D38 [#40; D38].
- **DEB-26.** Scheda dello stock → sul grafico c'è una sola nota sul salto più ampio fra due anni consecutivi della quota sul PIL: «<anno>: <+n,n> punti in un anno» (con lo snapshot di oggi «2020: +20,5 punti in un anno»); l'anno e i punti sono la differenza delle due quote pubblicate in `debt.json`, arrotondata a un decimale; nessun'altra nota nella pagina; la didascalia dice «Nota sul grafico: calcolo del portale.» e il nome del grafico la ripete per esteso; la nota non dice una causa [#53; AGENTS.md p.3].
- **DEB-27.** Scegliere «Rivalutato a oggi» nell'apertura → la nota sul salto resta, la stessa: la quota sul PIL è un rapporto e non cambia con la rivalutazione [#53].

### Da non vedere mai

- **DEB-22.** Il comando «Come pubblicato / Rivalutato a oggi» più di una volta, fuori dall'apertura o dentro una scheda (SITO-79); il mazzo di schede o l'esploratore «Una domanda alla volta» [#39; D38].
- **DEB-23.** Una prima frase che apre con un rapporto o una differenza da rileggere («17,3 punti sotto il 2020 … +517,7 mld €») invece che con l'importo e la quota sul PIL [rev. #24].
- **DEB-24.** Anni pubblicati spariti dal grafico perché l'indice ISTAT non li copre [#39].
- **DEB-25.** La cifra grande che resta sul totale dell'anno quando si tocca una barra delle scomposizioni [#39].

## Pensioni (`/pensioni`)

### All'apertura

- **PEN-01.** Aprire la pagina → l'`h1` è «Quanto costano le pensioni e chi le paga?» [#35].
- **PEN-02.** Leggere la prima frase → «Nel <anno> in Italia le pensioni sono costate <X> mld €.», ultimo anno pubblicato da Eurostat, sempre come pubblicata (con lo snapshot della #36: 2024, 350,4 mld €) [#35; #36]. (selettore: `#pensioni-intro-answer`)
- **PEN-03.** Subito dopo → ESSPROS spiegato fra parentesi (le statistiche europee sulla protezione sociale) e la frase che nel bilancio dello Stato ne passa solo una parte [#35; rev. #24].
- **PEN-04.** Prima schermata a 390×844 → sopra la piega l'intestazione, l'occhiello, la domanda, la frase-risposta e la cifra della prima scheda; del grafico della spesa si vede l'inizio (non serve che stia tutto intero); prima della frase nessun comando; l'unico comando ammesso nella prima schermata è il commutatore «Come pubblicato / Rivalutato a oggi» della pagina, sotto la frase e prima della prima scheda; l'anno si sceglie sul grafico (misurato a 390: cifra fino a 598 px, grafico da 614) [#35; #36; D38; design system, 03-page-anatomy «The first screen»].
- **PEN-05.** Scorrere la pagina → tre schede aperte, in quest'ordine: «Quanto spendiamo per le pensioni?», «Quante persone lavorano per ogni pensionato?», «Da dove arrivano i soldi?»; poi «Altre domande sulle pensioni», chiuso, con «Quanto costano le pensioni nel bilancio dello Stato?» e «Quante persone si avvicinano alla pensione?»; «Quanti beneficiari» non c'è più (D38); in fondo «Continua» e le altre domande del gruppo [#35; #36]. (selettore: `#pensions-playground`, `#pensions-workers`, `#pensions-funding`, `#pension-more`)
- **PEN-06.** Da 992 px → ogni scheda sta in una colonna sola e il grafico è largo quanto la scheda meno i 24 px di rientro per lato (nessuna fascia vuota a destra): risposta, didascalia, sommario «Dettagli, metodo e fonte», cifre di contorno e piede partono tutti dal bordo sinistro del grafico (bordo del contenuto); una scheda su due colonne (risposta e grafico affiancati) è un errore [#35 c.8].

### Controlli

- **PEN-07.** Scheda della spesa: scegliere un anno dal grafico (frecce, Home, Fine, tocco) o da «Tutti gli anni ▾» nei dettagli → cifre e grafico passano a quell'anno; valgono SITO-42…SITO-55 [#35].
- **PEN-08.** Scheda della spesa: scegliere «Rivalutato a oggi» → (commutatore nell'apertura della pagina) importi rivalutati, la cifra come pubblicata fra le cifre di contorno nei dettagli, anni scoperti tratteggiati; confrontare il 1995 col 2023 → confronto rifiutato fra due basi diverse (SITO-48) [#35].
- **PEN-09.** Scheda del finanziamento: una lista, una riga per voce con «quota · euro» sulla riga (didascalia «Quote: calcolo del portale»; integrazione aaf06e26); la risposta è detta in parole («Metà dai contributi, metà dalle tasse di tutti»); toccare una riga → `aria-pressed="true"`, la voce entra nell'indirizzo, i dettagli si aprono con i suoi euro per primi; «Tutti gli anni» nei dettagli cambia l'anno [#35; D38]. (selettore: `#pensions-funding button.bar-row[data-stage-key="slice"]`)
- **PEN-10.** Scheda del finanziamento: leggere il testo → nessun «qui sopra» che nella scheda a due colonne non sia vero; la voce è nominata («la voce “Tasse di tutti”») [#35].
- **PEN-11.** Scheda degli occupati per pensionato: guardarla a 390 px dall'arrivo sul suo bordo → titolo, cifra, grafico e didascalia si leggono senza scorrere (misurato: grafico fra circa 158 e 438 px dal bordo della scheda, didascalia fino a 504, scheda alta 551 px, al massimo 675); le due definizioni (occupati da 15 a 64 anni, media dell'anno; pensionati al 31 dicembre, contati una volta) stanno nel metodo, nei dettagli [D38] [#36; #45].
- **PEN-12.** Stessa scheda, all'apertura → la risposta è «<anno>, occupati per pensionato · <r>» (la didascalia dice «calcolo del portale»), con due decimali, sull'ultimo anno che ha tutte e due le serie (con lo snapshot della #36: 2024, 1,46) [#36].
- **PEN-13.** Stessa scheda, scegliere un anno in cui una serie manca (2025, 2006) → sul grafico quell'anno è un buco, non un punto stimato; la risposta scrive «n.d.» con il motivo: per il 2025 i pensionati non ancora pubblicati da Eurostat, per il 2006 la serie degli occupati che parte dal 2009 [#36].
- **PEN-14.** Stessa scheda, nei dettagli → occupati e pensionati dell'anno scelto, in milioni [#36]. «Metodo e limiti» dice: due rilevazioni diverse; chi lavora e ha già una pensione è in tutti e due i conteggi; gli occupati con più di 64 anni non sono contati; l'interruzione di serie 2018 degli occupati [#36]. La didascalia dice che il rapporto è un calcolo del portale e spiega il tratteggio del cambio di serie; il limite (il rapporto non dice quanto paga ciascun occupato) sta nei dettagli, o nella didascalia se non c'è tratteggio [D36; integrazione aaf06e26].
- **PEN-15.** Stessa scheda, passare sul 2018 → la linea è tratteggiata sull'interruzione di serie degli occupati e il suggerimento lo dice [#36].
- **PEN-16.** Stessa scheda, confrontare il 2009 col 2024 → il pannello dice «+0,13 occupati per ogni pensionato» e la variazione percentuale (+9,7% con lo snapshot della #36) [#36].
- **PEN-17.** Aprire `?scene=workers&anno=2015` → la pagina scorre alla scheda degli occupati per pensionato, sul 2015 [#36].
- **PEN-18.** Dettagli della scheda della spesa, nel metodo → la riga sul 2017–2019: i beneficiari di vecchiaia calano e quelli di invalidità crescono (le due cifre), con «calcolo del portale», e la frase che Eurostat non segnala un'interruzione di serie in quegli anni e non ne spiega il motivo [#35].
- **PEN-19.** Aprire «Altre domande sulle pensioni» → la scheda «Quanto costano le pensioni nel bilancio dello Stato?» si disegna all'apertura: la missione «Politiche previdenziali», stanziata e non spesa, con «In euro / In % delle spese finali» e «Tutti gli anni» nei dettagli; nessun commutatore suo (vale quello della pagina); il testo dice che è solo la voce del bilancio dello Stato, non il costo di tutte le pensioni [#35; CLAUDE.md].
- **PEN-20.** Aprire «Altre domande sulle pensioni», scheda «Quante persone si avvicinano alla pensione?» e cambiare «Età» (65, 66, 67 anni) → la serie passa a quell'età; gli anni dopo l'ultimo osservato sono detti previsione Eurostat e la linea lo segna [#35]. (selettore: `#pensions-retirement [data-control="age"]`)
- **PEN-21.** Aprire `?scene=retirement&eta=65&anno=2030` → «Altre domande sulle pensioni» si apre sulla scheda delle previsioni, sui 65 anni e sul 2030 [#35].
- **PEN-22.** Aprire `?scene=funding&anno=2015&voce=generalGovernment` → la scheda del finanziamento sul 2015 con la fiscalità generale scelta [#35].
- **PEN-23.** Aprire `?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023` → «Rivalutato a oggi» scelto, il 2010 scelto, il confronto 2008 → 2023 evidenziato sul grafico, col suo pannello nei dettagli; la pagina resta in cima perché è la prima scheda [#35].
- **PEN-24.** Premere «Condividi» su ogni scheda → SITO-58 e SITO-59 [#35; #36].
- **PEN-25.** Nessuna scheda ha un commutatore «Come pubblicato / Rivalutato a oggi»: ce n'è uno solo, nell'apertura della pagina [D38]. (La riga «l'inflazione non le cambia» è «Ritirata con D38: il commutatore è uno per pagina e le schede non ne portano note».)
- **PEN-31.** Scheda della spesa, «Come pubblicato» → sul grafico c'è una sola nota sul salto più ampio fra due anni consecutivi della serie, scritta accanto al punto: «<anno>: <+n,n> mld € in un anno» (con lo snapshot di oggi «2023: +22,6 mld € in un anno»); l'anno e la cifra sono quelli di `pensions.json` (differenza dei totali di due anni di fila, un decimale), e nessun'altra nota nella pagina; la didascalia dice «Nota sul grafico: calcolo del portale.» e il nome del grafico per lo screen reader ripete la nota per esteso; la nota non dice una causa [#53; AGENTS.md p.3]. (selettore: `#pensions-playground .card-caption`; il testo è l'etichetta di un punto del grafico)
- **PEN-32.** Scheda della spesa, scegliere «Rivalutato a oggi» → la nota sul salto sparisce (la linea disegna altri valori, e un salto in euro come pubblicati non vale per quelli rivalutati): nessun punto con la nota sul grafico, nessuna «Nota sul grafico» nella didascalia né nel nome del grafico; tornare a «Come pubblicato» → la nota torna, la stessa [#53]. (selettore: `#value-mode-switch [data-value-mode]`)
- **PEN-33.** Scheda della spesa, a lettura: la serie è in moneta nazionale (`MIO_NAC` in `pensions.json`, gli anni della lira già convertiti al cambio fisso), quindi senza i salti del cambio: la cifra di contorno «Dal 1990 al 2024» dice «+260,2 mld €» con lo snapshot di oggi, cioè l'ultimo totale meno il primo, in miliardi con un decimale (calcolo del portale); il metodo nei dettagli dice che gli anni della lira sono convertiti in euro al cambio fisso, come Eurostat li pubblica [#53]. (selettore: `#pensions-playground .playground-readout`, `.card-method-text`, dentro `details.card-details`)

### Da non vedere mai

- **PEN-26.** Il mazzo di schede, la fila di ancore sotto la prima scheda, l'occhiello «Analisi interattiva» [#35; rev. #24].
- **PEN-27.** Una spiegazione del calo 2017–2019 che la fonte non dà [#35; rev. #24].
- **PEN-28.** Il rapporto occupati/pensionati con un decimale solo, un anno stimato o una linea prolungata nel futuro [#36].
- **PEN-29.** «0» al posto di un anno che manca in una delle due serie [#36].
- **PEN-30.** `?voce=contributions`, `?scene=spend` o altri valori di partenza nell'indirizzo senza che il lettore li abbia scelti [#35 c.8]. Toccare una voce scrive `?scene=funding&voce=…`: la scheda della scelta è una scelta del lettore (D30).

## Lavoro (`/lavoro`)

### All'apertura

- **LAV-01.** Aprire la pagina → l'`h1` è «Come cambia il lavoro in Italia?» [#37].
- **LAV-02.** Leggere la prima frase → «Con il governo <nome>, dal T<n> <anno> (il <n-esimo> trimestre, da <mese> a <mese>) al T<n> <anno>, gli occupati sono <quanti> in più (o in meno), i disoccupati <quanti> in più (o in meno) e gli inattivi <quanti> in più (o in meno).», sul governo in carica e fino all'ultimo trimestre pubblicato (con i dati della #34: fino al T2 2026) [#37; #34]. (selettore: `[data-come-va-lead]`)
- **LAV-03.** Prima schermata a 390×844 → sotto la frase la scheda: domanda, risposta sulla serie scelta, il segmento «Occupati · Disoccupati · Inattivi» (unico comando), il grafico con una serie sola e la fascia del governo, nessuna legenda (grafico da circa 596 px, scheda 666 px); da 480 px i nomi dei governi sono scritti sulle fasce [D38] [#37; D26].
- **LAV-04.** Leggere il titolo della scheda → «Quante persone lavorano, cercano lavoro o non lo cercano?», che dice che cosa mostra il grafico [#37; rev. #24]. «occupati» porta al vocabolario dal metodo, dentro «Dettagli, metodo e fonte» [#33; D38].

### Controlli

- **LAV-05.** Premere una voce del segmento «Occupati · Disoccupati · Inattivi» → il grafico mostra solo quella serie, la risposta e la didascalia la seguono, la voce ha `aria-pressed="true"` ed entra nell'indirizzo (`?serie=`); la frase in testa resta sulle tre [D38]. (selettore: `[data-series]`) (Riscritto con D38: la vista «Dall'inizio di ogni governo» è stata tolta.)
- **LAV-06.** Scegliere un governo sul grafico (frecce o tocco) → la fascia di quel governo si evidenzia, le righe della tabella lo seguono, `?governo=` [D38]; risposta della scheda e frase in cima passano alle variazioni di quel governo (da confermare). (selettore: `[data-chart]` con `aria-valuetext`)
- **LAV-07.** Toccare una fascia del grafico → quel governo si evidenzia, come con le frecce sul grafico (da confermare).
- **LAV-08.** Aprire «Dettagli, metodo e fonte» → la tabella scorre dentro il suo riquadro e la didascalia sta sopra, intera, anche a 390 px [#30].
- **LAV-09.** Aprire «Dettagli, metodo e fonte» → il metodo delle variazioni detto calcolo del portale e la regola dei governi; nel piede «Fonte: Eurostat, indagine sulle forze di lavoro · lfsi_emp_q ↗ · une_rt_q ↗ · lfsq_igan ↗ · Governi: cronologia ufficiale ↗» [#37; CLAUDE.md; D38].
- **LAV-10.** Leggere le cifre della risposta e della frase a 820 e 1280 px → «324 mila», «804 mila» e simili non vanno mai a capo fra cifra e unità [#35 c.1; #31].
- **LAV-14.** Serie «Occupati» → sul grafico c'è una sola nota sul salto più ampio fra due trimestri consecutivi: «T<n> <anno>: <±n,n mln> in un trimestre» (con lo snapshot di oggi «T2 2020: −1,0 mln in un trimestre»); il trimestre e la cifra sono quelli di `come-va.json` (differenza degli occupati di due trimestri di fila, persone in migliaia, scritte in milioni con un decimale), e nessun'altra nota nella pagina; la didascalia (su due righe) dice «variazione e nota: calcolo del portale» e il nome del grafico ripete la nota per esteso; la nota non dice una causa; scegliendo i disoccupati o gli inattivi la nota non c'è [#53; AGENTS.md p.3].

### Da non vedere mai

- **LAV-11.** Sopra il grafico altri comandi oltre al segmento delle tre serie [D38].
- **LAV-12.** Il titolo di scheda «Serie storica» [rev. #24].
- **LAV-13.** La didascalia di una tabella tagliata a 390 px, qualunque serie sia scelta (come «Il governo di o» su /crescita prima della #30) [#30].

## Regioni (`/regioni`)

### All'apertura

- **REG-01.** Aprire la pagina → l'`h1` è «Quali regioni versano più di quanto ricevono?», con sopra l'occhiello «Conti Pubblici Territoriali · Presidenza del Consiglio» [#40; D9].
- **REG-02.** Leggere la prima frase → «Nel <anno>, per abitante, in cima c'è <regione>, che ha versato <x> € più di quanto ha ricevuto; in fondo <regione>, che ha ricevuto <y> € più di quanto ha versato.» in grassetto, poi «<n> territori su 21 (19 regioni più Trento e Bolzano) versano più di quanto ricevono.», per l'anno scelto; gli euro a testa sono arrotondati alle decine e hanno il separatore delle migliaia [#40; rethink regioni]. (selettore: `[data-regions-lead]`, `[data-lead="regions-ends"]`)
- **REG-03.** Subito dopo → la definizione del residuo fiscale: senza gli interessi sul debito e per abitante, calcoli del portale sui Conti Pubblici Territoriali (CPT) e sugli abitanti Eurostat; la definizione si legge anche con JavaScript spento [#40]; «residuo fiscale» porta al vocabolario, in italiano e in inglese [#33; integrazione 903cd4a].
- **REG-04.** Prima schermata a 390×844 → nessun comando prima della frase; nella prima scheda, sotto la risposta, la fila degli anni (gli ultimi tre e «Tutti gli anni ▾»), poi la classifica; la classifica parte sotto la frase [#40; rethink regioni].
- **REG-05.** A 1280 px → l'apertura del sito è una colonna: occhiello, titolo e sotto la frase-risposta, sullo stesso bordo sinistro della prima scheda [linee guida di Apple, Layout: «place the most important items near the top and leading side»; sostituisce D9, 28 ottobre 2026].

### Controlli

- **REG-06.** Nella prima scheda scegliere un anno dalla fila degli anni o da «Tutti gli anni ▾» → classifica, frase in cima, risposta, didascalia, tabella e le altre due schede passano a quell'anno; gli anni vanno dal primo con gli abitanti Eurostat di tutti i territori (2001) all'ultimo CPT. La scelta va nell'indirizzo (`?anno`) [D30]. (selettore: `#regions-residual .year-chip[data-year]`, `[data-all-years]`)
- **REG-07.** Guardare la classifica a 390 px → tutti i 21 nomi e tutti i 21 valori in euro a testa sono scritti, col segno e il meno vero; un asse solo per tutte le righe: ogni barra è lunga quanto il suo valore; niente tacche, le cifre stanno sulle righe; le barre sono grigie tranne quella della regione scelta, l'unica nel colore della risposta [D38; rethink regioni].
- **REG-08.** Toccare una regione nella classifica, sul nome o in un punto qualsiasi della riga → la risposta della prima scheda, la riga in evidenza e le altre due schede passano a quella regione, senza spostare la pagina; la scelta va nell'indirizzo (`?regione`) [rethink regioni].
- **REG-09.** Sotto la classifica la didascalia chiude con «Il Lazio conta anche la spesa dei ministeri con sede a Roma: vedi Dettagli.»; nei dettagli la nota sul Lazio (i CPT assegnano la spesa per personale, acquisti e investimenti alla regione dove stanno uffici e opere, quindi le sedi centrali dei ministeri a Roma contano come spesa del Lazio), col collegamento alla Guida ai Conti Pubblici Territoriali, paragrafo 5.1, che si apre in una scheda nuova. La riga dice la regola, non quanto pesa [#40].
- **REG-10.** Nella seconda scheda, «Com'è cambiata la tua regione dal 2001?», cambiare «Regione» → la linea del residuo per abitante dal 2001, la risposta («<x> € nel 2001, <y> € nel <anno>») e la tabella seguono; la classifica sopra mette in evidenza la stessa regione. Toccare un anno sulla linea → tutte le schede passano a quell'anno [rethink regioni]. (selettore: `#regions-history [data-control="region"]`)
- **REG-11.** Nella seconda scheda, «Confronta due anni» o trascinare sulla linea → la fascia fra i due anni e il riquadro del confronto con la differenza in euro a testa; dove l'indice ISTAT copre i due anni, anche la differenza in euro di oggi. Il confronto va nell'indirizzo (`?da.regione=`, `?a.regione=`) [rethink regioni; D30].
- **REG-12.** Nella terza scheda, «Perché? Quanto entra e quanto si spende» → due barre con nome, «Entrate pubbliche» e «Spese pubbliche, senza interessi», in euro a testa per la regione e l'anno scelti, sulla stessa scala per tutte le regioni e tutti gli anni; la didascalia dice i valori dell'Italia; nei dettagli gli interessi attribuiti alla regione, a testa [rethink regioni].
- **REG-13.** Ritirato con il rethink di /regioni: la spesa dello Stato per regione (BDAP) non sta più sulla pagina, perché ha un perimetro diverso dal residuo e la scheda stessa diceva di non confrontarla.
- **REG-14.** Aprire «Dettagli, metodo e fonte» in una scheda → la tabella scorre dentro il suo riquadro e il piede della scheda resta dentro la scheda [#40 c.6].
- **REG-15.** Aprire «Dettagli, metodo e fonte» di ogni scheda → il metodo: che cosa c'è dentro (né prestiti né la loro restituzione), perché togliamo gli interessi (i CPT li contano nella regione di chi possiede i titoli; quanti sono nell'ultimo anno e le due regioni con più interessi), il paragrafo 5.3 della guida CPT, la divisione per abitanti Eurostat e perché le schede partono dal 2001 [#40; rethink regioni].
- **REG-16.** Fare una scelta, cambiare tema, poi cambiare di nuovo anno → la pagina si è rimontata e ha tenuto le scelte del lettore, rilette dall'indirizzo [D30]; dopo, ogni cambio risponde una volta sola, menu e titoli restano coerenti, la console è pulita [#40 c.5].
- **REG-17.** Cercare i comandi → qui non c'è «Come pubblicato / Rivalutato a oggi»; «Confronta due anni» sta nella seconda scheda; «Condividi» sta nel piede di ogni scheda, le scelte (anno, regione) vanno nell'indirizzo e il link IT/EN le porta; a pagina appena aperta l'indirizzo non ha parametri [#40; D30; D36; rethink regioni].
- **REG-23.** Nella tabella della prima scheda → per ogni territorio entrate, spese senza interessi e residuo in euro a testa, poi il residuo in miliardi senza e con gli interessi: la differenza come la si leggerebbe sui totali pubblicati resta raggiungibile [rethink regioni].

### Da non vedere mai

- **REG-18.** Il pulsante «← Tutte le regioni» o il mazzo di tre domande [#40].
- **REG-19.** Il menu della regione prima della classifica [rev. #24].
- **REG-20.** Una percentuale del residuo fiscale (una grandezza che cambia segno) [brief 4].
- **REG-21.** Un nome o un valore mancante nella classifica a 390 px [#40].
- **REG-22.** Una frase che dice quanto pesa l'effetto delle sedi centrali sul residuo del Lazio [#40].
- **REG-24.** Un residuo per abitante del 2000, o di un anno senza gli abitanti di tutti i territori: le schede per abitante partono dal 2001 [rethink regioni].

## Europa (`/europa`)

### All'apertura

- **EUR-01.** Aprire la pagina → l'`h1` è «E rispetto ai francesi? Ai tedeschi?», con sopra l'occhiello «Eurostat · 27 Stati UE» [#40; D9].
- **EUR-02.** Leggere la prima frase → la risposta in grassetto, che è quella della prima scheda (EUR-22): «Nel <anno> l’Italia spende più della UE-27 soprattutto in <voce>, <+n,n> punti percentuali di PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce), e meno soprattutto in <voce>, <−n,n> punti.», con «ciascuna» dopo i punti quando più voci hanno lo stesso scarto, poi «Scarti in punti di PIL: calcolo del portale su dati Eurostat. Più sotto, la classifica dei 27 Stati a partire dal debito pubblico.»; la scrive `npm run build:leads` nell'HTML e la pagina la riscrive dallo snapshot (integrazione 58652e58, SITO-03); non dipende da nessuna scelta del lettore, quindi non cambia con voce, anno o misura della classifica; il PIL è sciolto la prima volta («prodotto interno lordo») [#40; #52; 66c326a7; ritirato: la frase sul debito e sulla posizione dell'Italia, «il <posizione> valore più alto tra i 27 Stati UE»; la posizione la dicono le barre della classifica]. (selettore: `[data-europe-lead]`)
- **EUR-03.** Prima schermata a 390×844 → nessun comando fra il titolo e la risposta; nella scheda della classifica una sola fila di comandi («Voce») sopra le barre, poi la didascalia, poi «Dettagli, metodo e fonte» con «Anno» e la misura; nessun riquadro della risposta [D38] [#40].
- **EUR-04.** In inglese a 390 px → la risposta sta nella prima schermata [#40].
- **EUR-22.** Aprire la pagina → la prima scheda dopo la frase d'apertura è «Dove spendiamo più e meno degli altri?» («Where do we spend more and less than the others?»), `#europa-spesa`, prima della scheda della classifica e della serie storica; la sua risposta dice «<anno>, la voce più sopra la UE-27, in punti percentuali di PIL (calcolo del portale)» e «<voce>: <+n,n> punti», la voce più lontana dalla UE-27 con lo scarto (Italia meno UE-27, un decimale, il meno vero), calcolati sull'ultimo anno in cui l'Italia e la UE-27 hanno tutte e dieci le voci: con lo snapshot di oggi 2024, «Protezione sociale: +1,7 punti»; in inglese «Social protection: +1.7 points» [#52]. (selettore: `[data-lead="europe-spending-card-value"]`)
- **EUR-23.** Guardare il grafico della scheda → un grafico a punti con dieci righe, una per funzione di spesa pubblica (COFOG), dalla voce in cui l'Italia sta più sopra la UE-27 alla voce in cui sta più sotto (a pari scarto l'ordine dei codici COFOG); ogni riga ha il nome della voce, un punto blu per l'Italia, un punto grigio scuro per la UE-27 e un punto chiaro per ogni altro Stato che ha il dato; le posizioni sono le quote sul PIL di `europe.json`, l'asse parte da zero [#52]. (selettore: `[data-spending-chart]`)
- **EUR-24.** Leggere le etichette del grafico → i valori dell'Italia e della UE-27 di ogni riga sono scritti sul grafico in due colonne intestate «Italia» e «UE-27», numeri nudi con un decimale, e l'unità «% del PIL» è scritta una volta sola in testa al grafico (D39; #56): nessuna legenda a parte; a 390, 820 e 1280 px nessuna etichetta esce dal riquadro del grafico; nei «Dettagli, metodo e fonte» la tabella dà Italia, UE-27 e scarto delle dieci voci [#52; D38].

### Controlli

- **EUR-05.** Cambiare «Voce» (13 voci) → classifica (barre, posizione dell'Italia sulla sua riga, tabella, didascalia) e serie storica passano alla voce scelta; la frase in cima non cambia (EUR-02; ritirato: «frase in cima passa alla voce scelta», 66c326a7); il titolo della scheda della serie storica è la domanda «Com'è cambiato dal <primo anno>?» e la voce scelta è nominata nella didascalia sotto il grafico [#40; integrazione aaf06e26]. (selettore: `[data-control="metric"]`)
- **EUR-06.** Cambiare «Anno» (dentro «Dettagli, metodo e fonte») → la classifica passa a quell'anno, la frase in cima resta quella della spesa per funzione [#40; 66c326a7]. Se la voce scelta non ha quell'anno, la pagina passa all'ultimo anno comune e lo dice (da confermare la frase). (selettore: `[data-control="year"]`)
- **EUR-07.** Premere una pillola della misura (quota sul PIL, quota sulla spesa, euro per abitante; dentro «Dettagli, metodo e fonte») → classifica e didascalia passano a quella misura (la frase in cima non cambia: ritirato «frase che passa a quella misura», 66c326a7); la pillola scelta ha `aria-pressed="true"` [#40]. (selettore: `[data-europe-unit]`)
- **EUR-08.** Scegliere il debito, la spesa totale o le pensioni → la pillola della quota sulla spesa non si mostra [#40]. Ritirato con D38: la nota «% della spesa» accanto alle pillole. Se era scelta, la misura torna alla quota sul PIL e la pagina lo dice (da confermare).
- **EUR-09.** Guardare la classifica → nomi e posizioni hanno tutti lo stesso peso; l'Italia si riconosce dal pallino azzurro accanto al nome e dalla fascia della sua riga (`--row-italy`), larga quanto il grafico, nomi compresi [#40].
- **EUR-10.** Guardare la linea tratteggiata → è etichettata UE-27; il valore UE-27 sta nella didascalia della tabella (nei dettagli), la scheda non lo ripete; ritirato: «il valore UE-27 nella frase in cima», che dal 66c326a7 parla della spesa per funzione. Ritirato con D38: la riga «Differenza Italia-UE27»
- **EUR-11.** La classifica breve → Italia, Francia, Germania e la testa della classifica (fino a cinque righe), nell'ordine vero; dove la classifica salta dei posti una riga «… altri N paesi …» («… un altro paese …»); poi l'ultimo paese della classifica [D38; integrazione aaf06e26]. La classifica completa (27 Stati, tutte le 27 righe) è la tabella dei dettagli. Ritirato con D38: «Apri la classifica completa» e il suo «da confermare»
- **EUR-12.** Aprire «Dettagli, metodo e fonte» → la tabella della classifica [CLAUDE.md].
- **EUR-13.** La scheda della serie storica, il cui titolo è la domanda «Com'è cambiato dal <primo anno>?» (la voce scelta è nominata nella didascalia sotto il grafico), parte chiusa [D38; integrazione aaf06e26]; aperto, le linee dell'Italia e della UE-27; nei dettagli «Aggiungi paesi» aggiunge una linea fino a 4 paesi oltre all'Italia, oltre il limite il menu non offre altri paesi e una nota dice perché (da confermare); «×» toglie un paese; la tabella dà i valori. (selettore: `[data-history-add]`, `[data-history-remove]`, `[data-history-note]`)
- **EUR-14.** Aprire «Dettagli, metodo e fonte» della classifica → fonte esclusiva Eurostat, con i collegamenti alle tabelle usate [CLAUDE.md].
- **EUR-15.** Fare una scelta e cambiare tema → la pagina si ridisegna e tiene le scelte del lettore, rilette dall'indirizzo [#40; D30].
- **EUR-16.** Leggere le cifre → formato del sito, col meno vero [#40; rev. #24].
- **EUR-25.** Aprire «Come è cambiato nel tempo?» → il grafico disegna tutti gli altri Stati come linee di contesto, grigie e sottili, senza punti (26 con lo snapshot di oggi: i 27 Stati meno l'Italia), e dà il nome solo al più alto e al più basso dell'ultimo anno; l'Italia è la linea blu più spessa e sta sopra le altre, la UE-27 è tratteggiata; nessuno Stato che il lettore non ha scelto ha una tinta propria [#52]. (selettore: `[data-history]`)

### Da non vedere mai

- **EUR-17.** Schede di argomento o comandi fra l'`h1` e la risposta [rev. #24; #40].
- **EUR-18.** Il nome dell'Italia con un peso diverso dagli altri paesi [#40; rev. #24].
- **EUR-19.** La pillola della quota sulla spesa visibile per debito, spesa totale o pensioni [#40].
- **EUR-20.** Il valore UE-27 della classifica ripetuto tre volte fra ciò che si vede della pagina (dettagli chiusi) [#40; dal 66c326a7 la prima schermata è la frase d'apertura e la scheda della spesa, e il controllo non chiede più che il valore compaia almeno una volta].
- **EUR-21.** «primo» usato per dire «migliore»: l'ordine è dal valore più alto al più basso; la didascalia sotto le barre dice «dal valore più alto al più basso, non dal migliore al peggiore»; i posti saltati li dice la riga di buco (EUR-11) [AGENTS.md p.3; README DS].

## Crescita (`/crescita`)

### All'apertura

- **CRE-01.** Aprire la pagina → l'`h1` è «Cresciamo quanto gli altri?» [#37].
- **CRE-02.** Leggere la prima frase → «Dal T<n> <anno> al T<n> <anno>, con il governo <nome>, il PIL italiano (prodotto interno lordo: il valore di tutto ciò che il paese produce) è cresciuto del <p>%. Nello stesso periodo la media UE-27 è cresciuta del <q>%. Il trimestre di partenza è spiegato fra parentesi («T<n> <anno> (il <n-esimo> trimestre, da <mese> a <mese>)»); se la serie UE-27 finisce in un altro trimestre, la seconda frase è «La media UE-27, fino al T<n> <anno>, …» [D36].» [#37]. (selettore: `[data-come-va-lead]`) Il PIL è glossato fra parentesi alla prima volta, dentro la frase; la riga di glossa dopo la frase non c'è più [D38; AGENTS.md p.4; integrazione 743faaa0]
- **CRE-03.** Prima schermata a 390×844 → la frase con la glossa del PIL fra parentesi, poi domanda e risposta della scheda, «Governo ▾» (unico comando), il grafico (parte a circa 607 px, scheda 650 px); la UE-27 ha il suo valore in fondo alla sua linea [D26; D38] [#37; rev. #24]. Ritirato: il collegamento «PIL» al vocabolario, che stava nella riga di glossa tolta con la glossa fra parentesi (integrazione 743faaa0).
- **CRE-04.** Leggere il titolo della scheda → «Di quanto è cresciuto il PIL con questo governo?», che non ripete la domanda della pagina [#37].

### Controlli

- **CRE-05.** Ritirato con D38: nessuna legenda, i nomi stanno in fondo alle linee; i paesi si tolgono col loro pulsante in «Aggiungi paesi» (CRE-08).
- **CRE-06.** Cambiare «Governo ▾» → il grafico va dal punto zero del governo al suo ultimo trimestre, ogni linea parte da 100 (calcolo del portale) e la didascalia lo spiega con un esempio fisso («105 vuol dire +5%»: la cifra vera sta nella risposta e sulla linea, D27); la tabella evidenzia le sue righe; `?governo=` [D38]; risposta e frase in cima passano a quel governo (da confermare).
- **CRE-07.** Ritirato con D38: su /crescita non ci sono fasce dei governi, il governo si sceglie con «Governo ▾».
- **CRE-08.** Nei dettagli scegliere un paese in «Aggiungi paesi» → entra nel grafico, in tabella e nell'indirizzo (`?paesi=`), con un pulsante «× » che lo toglie; oltre il massimo il menu offre solo gli aggregati e una nota dice perché (da confermare).
- **CRE-09.** Aprire «Dettagli, metodo e fonte» → la tabella scorre nel suo riquadro, didascalia sopra e intera a 390 px [#30].
- **CRE-10.** Aprire «Dettagli, metodo e fonte» → l'indice ricalcolato a 100 sul punto zero del governo è detto calcolo del portale sull'indice Eurostat; nel piede «Fonte: Eurostat, conti nazionali trimestrali · namq_10_gdp ↗» [#37; CLAUDE.md; D38]
- **CRE-14.** Scegliere «Governo ▾» il Conte II (`?governo=conte-ii`) → sulla linea dell'Italia c'è una sola nota sul calo più forte fra due trimestri consecutivi del PIL: «T<n> <anno>: <−n,n%>» su una riga sola (con lo snapshot di oggi «T2 2020: −12,5%»; «in un trimestre» lo dice il nome del grafico); il trimestre e la percentuale sono calcolati su `come-va.json` (indice del PIL in volume, variazione sul trimestre prima, un decimale), e nessun'altra nota nella pagina; la didascalia dice «Nota sul grafico: calcolo del portale.» e il nome del grafico la ripete per esteso; la nota non dice una causa [#53; AGENTS.md p.3].
- **CRE-15.** Scegliere un governo il cui grafico non contiene i due trimestri del calo (per esempio il Conte I) → nessuna nota sul grafico e nessuna «Nota sul grafico» nella didascalia: la nota c'è solo dove il punto c'è [#53].

### Da non vedere mai

- **CRE-11.** La glossa del PIL sotto il grafico o ripetuta (oggi sta nella frase d'apertura) [rev. #24].
- **CRE-12.** Sopra il grafico altri comandi oltre a «Governo ▾» [D38].
- **CRE-13.** Una cifra dell'indice nella risposta o nella frase; che cosa vuol dire 100 lo dice la didascalia del grafico [rev. #24] (da confermare).

## Pressione fiscale (`/pressione-fiscale`)

### All'apertura

- **PRF-01.** Aprire la pagina → l'`h1` è «Quanto pesano tasse e contributi sul PIL?» [#37].
- **PRF-02.** Leggere la prima frase → «Con il governo <nome> la pressione fiscale è passata dal <a>% del <anno> al <b>% del <anno>: <d> punti percentuali in più (o in meno), con l'articolo che segue la pronuncia (dall’, all’) [D36].», con Italia e UE-27 sugli stessi anni, fino all'ultimo con i dati di tutti e due (snapshot attuale: dal 41,7% del 2022 al 42,4% del 2024), poi «Nella UE-27, negli stessi anni, dal …% al …%: il <anno> è l'ultimo anno con i dati di tutti e due.», poi la glossa della pressione fiscale [D38] [#37; rev. #24; pagina]. (selettore: `[data-come-va-lead]`)
- **PRF-03.** Prima schermata a 390×844 → la frase con la glossa della pressione fiscale, poi domanda e risposta della scheda, «Governo ▾» (unico comando), il grafico (parte a circa 659 px, scheda 671 px); la UE-27 ha il suo valore in fondo alla sua linea [D26; D38] [#37]. «pressione fiscale» porta al vocabolario [#33; integrazione 903cd4a].
- **PRF-04.** Leggere il titolo della scheda → «Di quanto è cambiata la pressione fiscale con questo governo?» [#37].

### Controlli

- **PRF-05.** «Governo ▾», «Aggiungi paesi» e «Dettagli, metodo e fonte» → si comportano come CRE-06, CRE-08, CRE-09, CRE-10 [#37; #30].
- **PRF-06.** Leggere una variazione della pressione fiscale → è in punti («+0,7 punti» nella risposta; «1,4 punti percentuali in più» la prima volta, nella frase in testa, D36), non in percentuale [#37; README DS].

### Da non vedere mai

- **PRF-07.** Italia e UE-27 confrontate su anni diversi (l'Italia al 2025, la UE-27 al 2024): l'anno italiano in più sta nei dettagli e la didascalia lo dice [D38]. (Rovesciato con D38.)
- **PRF-08.** La glossa della pressione fiscale sotto il grafico [rev. #24].

## Le mie tasse (`/le-mie-tasse`)

### All'apertura

- **TAS-01.** Aprire la pagina → l'`h1` è «Dove vanno le mie tasse?» [#38 c.2].
- **TAS-02.** Leggere la prima frase, col reddito di esempio del modulo (30.000 €) → «Con un reddito di 30.000 € paghi circa 7.100 € di IRPEF (stima del portale). Divisa come la spesa dello Stato, la voce più grande è “<voce>”: il <p>%, cioè <e> €.» L'IRPEF viene dagli scaglioni dichiarati nel metodo della pagina, quindi 7.100 € è un valore fisso finché non cambiano; voce, quota ed euro vengono dal rendiconto [#38 c.7; rev. #24]. (selettore: `#tax-answer`)
- **TAS-03.** Prima schermata a 390×844 → la frase, poi il totale dello scontrino in grande, uguale all'IRPEF della frase e nel colore delle risposte (`--primary`), poi le prime tre righe [#38 c.2; #38 c.7].
- **TAS-04.** Sotto i 1200 px → il modulo sta chiuso («Cambia il reddito») dentro la scheda dello scontrino e i contributi stanno sotto la scheda; da 1200 px la scheda sta a sinistra e i contributi a destra, sulla stessa riga [#38 c.2; integrazione aaf06e26].
- **TAS-05.** Guardare lo scontrino → sul telefono (sotto i 768 px) le prime quattro righe aperte e le altre nove in «Altre 9 righe dello scontrino»; da 768 px cinque righe aperte e «Altre 8 righe dello scontrino»; il dettaglio è chiuso sotto i 1200 px e aperto da 1200 px; ogni riga dice solo gli euro, la quota sta nella tabella di «Dettagli, metodo e fonte» [#38 c.2; D38; integrazione aaf06e26]. (selettore: `#tax-receipt`, `details.tax-receipt-more`)
- **TAS-06.** Confrontare la frase con lo scontrino → la voce più grande della frase è la prima riga, con la stessa quota e gli stessi euro [#38 c.7].
- **TAS-07.** Sotto lo scontrino, in «Dettagli, metodo e fonte» → la riga del prestito, fuori dal totale e detta calcolo del portale: «Il bilancio <anno> autorizzava <X> mld € di spese a fronte di <Y> mld € di entrate previste: la differenza si copre con prestiti. Nella stessa proporzione, le spese autorizzate a tuo nome superano la tua IRPEF di circa <Z> € (calcolo del portale).» [#38 c.7; D38]. (selettore: `#tax-borrowed`)

### Controlli

- **TAS-08.** Scrivere un altro reddito in «Reddito imponibile annuo» (i campi stanno in «Cambia il reddito», dentro la scheda dello scontrino, chiuso all'arrivo) → frase, totale, righe, riga del prestito e «Lo sapevi?» si aggiornano [#38]. (selettore: `#tax-income`)
- **TAS-09.** Provare 30.000, 50.000, 12.345 e 250.000 € (i campi stanno in «Cambia il reddito», dentro la scheda dello scontrino, chiuso all'arrivo) → in ogni caso le righe, in euro interi, sommano esattamente al totale, e il totale è l'IRPEF; per 50.000 € l'IRPEF stimata è 13.700 € [#38 c.7; #38].
- **TAS-10.** Premere «Usa il reddito medio dichiarato (<importo>)» (i campi stanno in «Cambia il reddito», dentro la scheda dello scontrino, chiuso all'arrivo) → il reddito diventa quell'importo e tutto si aggiorna [README DS: il pulsante dice che cosa succede; pagina]. (selettore: `#tax-average`)
- **TAS-11.** Correggere a mano «IRPEF stimata: puoi correggerla» (i campi stanno in «Cambia il reddito», dentro la scheda dello scontrino, chiuso all'arrivo) → la frase dice «… paghi <X> € di IRPEF, l'importo scritto da te.»; lo scontrino divide quell'importo e le righe sommano a quello; la nota del modulo dice qual era la stima del portale (da confermare) [#38; #38 c.7]. (selettore: `#tax-amount`)
- **TAS-12.** Mettere il reddito a 0 → nessuno scontrino di righe a 0 €: la pagina chiede di scrivere un reddito o l'IRPEF, e la riga del prestito sparisce (da confermare le frasi) [#38 prova lo zero].
- **TAS-13.** I due campi sono di testo con tastierino numerico (`type="text" inputmode="numeric"`), così «30.000» con il punto delle migliaia si legge 30.000 € e non 30; all'uscita dal campo il numero si riscrive con il separatore [HIG Text fields: «Validate fields when it makes sense»]. (selettore: `#tax-income`, `#tax-amount`)
- **TAS-14.** Togliere dallo snapshot il dettaglio per missione (`page.route` su `state-account.json`) → frase e scontrino dicono che lo scontrino non si può compilare, invece di restare vuoti o «in caricamento» [#38 c.2].
- **TAS-15.** Toccare una riga dello scontrino → la riga si apre e dice che cosa contiene, col nome ufficiale «Nel rendiconto: “…”»; `aria-expanded` segue; il fuoco resta sulla riga [CLAUDE.md]. (selettore: `[data-mission]`)
- **TAS-16.** Le righe piegate si raggiungono solo a dettaglio «Altre 8 righe» aperto: toccarne una la apre, e il dettaglio resta come l'ha lasciato il lettore (TAS-17), senza aprirsi o chiudersi da solo [#38 c.2].
- **TAS-17.** Aprire o chiudere «Altre 8 righe», poi scrivere un altro reddito → il dettaglio resta come il lettore l'ha lasciato [#38 c.2].
- **TAS-18.** Guardare il riquadro dei contributi → separato dallo scontrino, una cifra sola in vista (quello che il datore versa per la tua pensione) e la frase che non vanno allo Stato; nei suoi dettagli: lo scontrino riguarda solo l'IRPEF, i contributi vanno all'INPS [CLAUDE.md; #38 c.7; D38].
- **TAS-19.** Leggere «Lo sapevi?» → in vista due riquadri (gli interessi che non comprano niente, la sanità che non ha una riga sua), gli altri dietro «Di più»; parte dalla tua IRPEF: gli interessi sono gli euro della riga del debito pubblico dello scontrino, e la velocità della spesa dice «il bilancio autorizza … di spese al secondo» [#38 c.7].
- **TAS-20.** Premere «Cambia il reddito ↓» → si apre il dettaglio «Cambia il reddito» della scheda, con i campi in vista; premere «Fonte e metodo ↓» → la pagina scende al metodo [pagina; integrazione aaf06e26].
- **TAS-21.** Le parole «scaglioni» e «contributi» → portano al vocabolario (SITO-30) [#33; integrazione 903cd4a].

### Da non vedere mai

- **TAS-22.** Righe dello scontrino che non sommano al totale, o un totale diverso dall'IRPEF della frase (per esempio l'IRPEF più il prestito, come l'8.859 € di prima) [#38 c.7].
- **TAS-23.** Il totale dello scontrino nell'inchiostro invece che nel colore delle risposte [#38 c.2; rev. #24].
- **TAS-24.** «lo Stato spende» invece di «il bilancio autorizza» [#38 c.7].
- **TAS-25.** Ritirato: il modulo non è più una sezione a sé, sta chiuso dentro la scheda dello scontrino dietro «Cambia il reddito»; la sua posizione la controlla TAS-04 (integrazione aaf06e26).

## Redditi (`/redditi`)

### All'apertura

- **RED-01.** Aprire la pagina → l'`h1` è «Quanto dichiarano gli italiani, e tu dove ti collochi?» [#38 c.3].
- **RED-02.** Leggere la prima frase → «Nel <anno> hanno dichiarato un reddito <n> milioni di persone. Sotto i 20.000 euro l'anno: <p>% di loro. Sopra i 50.000: <q>%.», senza promesse («Qui vedi come…») [#38 c.3]. (selettore: `[data-income-lead]`)
- **RED-03.** A 390 px, sotto la frase → «Fonte e metodo ↓» e «Dove ti collochi? ↓» su una riga, tutti e due alti 44 px [#38 c.3].
- **RED-04.** Prima schermata a 390×844 → dopo `h1` e frase, il menu «Fascia d'età» sopra la tabella; il modulo del confronto («Confronta →») sta dopo la tabella [#48; integrazione aaf06e26]. ECCEZIONE DICHIARATA a SITO-01: il menu sta sopra la tabella [#38]. (selettore: `#income-distribution-age`)
- **RED-05.** Sotto i 768 px → la tabella mostra una colonna d'età alla volta; da 768 px la tabella è intera e il menu «Fascia d'età» sparisce [#38 c.3].
- **RED-06.** Sotto i 768 px → l'invito «Scegli una fascia.» sta nella didascalia sotto la tabella, seguito dalla dichiarazione della fascia «> 100» del portale [#38 c.3; D38; integrazione 055691b3].

### Controlli

- **RED-07.** Cambiare «Fascia d'età» → la tabella mostra la colonna scelta (tutte le età, 0–14, 15–24, 25–44, 45–64, 65 e oltre) [#38 c.3].
- **RED-08.** Toccare una fascia della tabella → si apre la riga dei valori dettagliati; con una colonna sola, la colonna resta larga (misurato: 246 px) e non si stringe [#38 c.3]. Toccarla di nuovo o chiuderla → la riga si chiude e il fuoco torna sul pulsante della fascia (da confermare). (selettore: `.income-band-button[data-income-row]`)
- **RED-09.** Aprire «Dettagli, metodo e fonte» sotto la tabella e premere «Mostra tutte le 34 classi MEF» → la tabella passa dalle 8 fasce riassuntive alle 34 classi ufficiali, coi loro nomi; il pulsante ha `aria-pressed="true"`; premerlo di nuovo torna alle 8 fasce; la fascia «> 100» riunisce le classi MEF sopra i 100.000 € e la didascalia lo dice [CLAUDE.md; #38; integrazione aaf06e26]. (selettore: `#income-detail`)
- **RED-10.** Scrivere un reddito, scegliere con chi confrontarsi e premere «Confronta →» → la cifra grande dice in decimi quanti contribuenti dichiarano meno («Fra 7 e 8 su 10 dei contribuenti italiani dichiarano meno di te», senza decimali né complemento); nei dettagli l'intervallo esatto («<a>–<b>%»), mai un punto solo interpolato dentro una classe, e quanti contribuenti entrano nel confronto; in vista il nome ufficiale della classe MEF in cui cade il reddito; la posizione sulla barra è detta calcolo del portale [CLAUDE.md; AGENTS.md p.3; #38]. (selettore: `#income-form`, `#income-amount`, `#income-age`, `#income-submit`, `#income-result`)
- **RED-11.** Scegliere una fascia d'età nel confronto → il risultato si riferisce a quella fascia; nei dettagli una riga dà anche il confronto con tutta Italia (da confermare).
- **RED-12.** Premere «Confronta →» col campo vuoto o non numerico → un messaggio d'errore (`role="alert"`) e nessun risultato (da confermare la frase).
- **RED-13.** Reddito 0 o negativo → accettato, con il suo intervallo (da confermare).
- **RED-14.** Reddito molto alto (10.000.000 €) → cade nell'ultima classe ufficiale e l'intervallo lo dice, senza stime oltre la fonte (da confermare).
- **RED-15.** Scrivere cifra per cifra → il risultato si aggiorna dopo una breve pausa, non a ogni tasto (da confermare).
- **RED-16.** Aprire «Dettagli, metodo e fonte» sotto la tabella → si apre e mostra almeno cinque titoli del metodo («Un intervallo, non una posizione inventata», «Come trattiamo le celle non pubblicate?», …); premerlo di nuovo lo chiude [pagina; D38].

### Da non vedere mai

- **RED-17.** Una sola percentuale al posto dell'intervallo [CLAUDE.md; AGENTS.md p.3].
- **RED-18.** Il menu «Fascia d'età» visibile da 768 px in su [#38 c.3].
- **RED-19.** La colonna scelta che si stringe quando si apre una fascia [#38 c.3].
- **RED-20.** Ventuno pulsanti-cella nella prima schermata a 390 px [#38].
- **RED-21.** I nomi ufficiali delle classi MEF sostituiti o nascosti [#38; CLAUDE.md].

## Ricchezza (`/ricchezza`)

### All'apertura

- **RIC-01.** Aprire la pagina → l'`h1` è «Quanto sono ricche le famiglie italiane?» [#39].
- **RIC-02.** Leggere la prima frase → «Nel <periodo> la famiglia italiana di mezzo possiede <X> € fra casa, conti e titoli, tolti i debiti. È il patrimonio mediano (metà delle famiglie ha di meno, metà di più).»; la prima scheda è «Quanto possiede la famiglia di mezzo?» (la mediana); le quote del 10% più ricco e della metà meno ricca sono la risposta e le righe di «Quanto ne ha il 10% più ricco?» (D27, D38); con la mediana spiegata fra parentesi e nessuna promessa [#39; AGENTS.md p.4]. Le cifre vengono dallo snapshot aggiornato dalla #34 (2026, primo trimestre), le parole dalla #39 (da confermare all'unione). (selettore: `[data-wealth-lead]`)
- **RIC-03.** `h1` e frase prima di qualunque comando; il primo comando è «Come pubblicato / Rivalutato a oggi», sotto la frase [D38]; nella prima scheda la cifra (la mediana) sta sopra il grafico e nessun comando viene prima del grafico; «Tutti gli anni ▾» sta nei dettagli
- **RIC-04.** Scorrere la pagina → tre domande in vista, in quest'ordine: «Quanto possiede la famiglia di mezzo?», «Dove ti collochi?», «Quanto ne ha il 10% più ricco?»; poi un dettaglio chiuso, «Altre domande sulla ricchezza»; in fondo «Continua» e le altre domande del gruppo [#39]. (selettore: `#wealth-playground`, `#wealth-locator`, `#wealth-distribuzione`, `#wealth-more`)

### Controlli

- **RIC-05.** In «Quanto ne ha il 10% più ricco?» toccare una riga (nome o barra) → la riga è segnata e la sua quota compare nei dettagli; la risposta resta la quota del 10% più ricco [D38]; cambiare anno → righe e cifra passano a quell'anno
- **RIC-06.** Confrontare la riga del 10% più ricco con la risposta della sua scheda («Quanto ne ha il 10% più ricco?») → la stessa quota (le barre si misurano sul patrimonio di tutte le famiglie: 60,6% e 60,6%, non 60,7%) [#39], anche quando la libreria dei grafici arriva dopo la scheda (il test la ritarda di 800 ms). Era un DIFETTO NOTO, corretto con la #45.
- **RIC-07.** Scegliere un anno in cui una fascia manca → la fascia che manca non fa diventare le altre un nuovo cento per cento, e la scheda lo dice [#39].
- **RIC-08.** Guardare «Dove si colloca…» all'apertura → con lo snapshot della #34 le soglie ufficiali dei decili ci sono e la scheda risponde [#34]. Il campo parte dal patrimonio mediano, scritto col punto delle migliaia («178.262») (da confermare); il pulsante «Usa il patrimonio mediano (<X> €)» scrive la mediana nel campo e la scheda risponde [README DS: il pulsante dice che cosa succede]. (selettore: `#wealth-amount`, `#wealth-median`)
- **RIC-09.** Scrivere un patrimonio fra due soglie (per esempio 500.000 €) → la posizione, detta con «circa» ed etichettata come stima del portale sulle soglie della Banca d'Italia [CLAUDE.md; #39]. (selettore: `#wealth-placement-headline`)
- **RIC-10.** Scrivere un patrimonio sotto la prima soglia pubblicata o sopra l'ultima → nessuna posizione più fine di quella che le soglie permettono: la scheda dice solo che la famiglia sta sotto o sopra, e che i dati pubblici non distinguono di più [CLAUDE.md; AGENTS.md p.3] (da confermare le frasi).
- **RIC-11.** Svuotare il campo → nessuna posizione; la scheda chiede di scrivere un importo (da confermare).
- **RIC-12.** Aprire «E senza contare la casa?» → la risposta usa le medie ufficiali della fascia e dice che una classifica ufficiale senza la casa non esiste [CLAUDE.md].
- **RIC-13.** Aprire «Come stimiamo la posizione» → il metodo; la scheda resta come pubblicata, quindi «Rivalutato a oggi» della pagina, in testa, non la cambia [#39; D38].
- **RIC-14.** Nella scheda «Com'è fatta questa ricchezza?» (in «Altre domande sulla ricchezza») scegliere una fascia, «Confronta le fasce», una voce o un anno → grafico e cifre seguono; negli importi vale «Rivalutato a oggi» della pagina, in testa [#39; D38].
- **RIC-15.** Aprire «Altre domande sulla ricchezza» → le cinque schede si disegnano all'apertura, in quest'ordine: «Com'è fatta questa ricchezza?», «Quanto è lontana la cima?», «E se le case valessero di più?», «Chi fatica a pagare la casa?», «Quanto c'è su conti e depositi?» [#39].
- **RIC-16.** «Quanto possiede la famiglia di mezzo?» disegna la mediana; media e totale stanno fra le cifre dei dettagli; con «Rivalutato a oggi» la serie è rivalutata; la mediana porta al vocabolario. Ritirato con D38: il commutatore mediana / media / totale
- **RIC-17.** In «E se le case valessero di più?» cambiare il rincaro (10, 20, 30%) → la simulazione cambia ed è detta simulazione del portale [#39; pagina].
- **RIC-18.** Aprire `/ricchezza?scene=conti&misura=d10&anno=2020` o `?scene=composizione&voce=deposits&anno=2015` → il dettaglio si apre e la pagina porta alla scheda (a circa 96 px dal bordo), con misura e anno scelti [#39]. `?scene=quanto&anno=2015` porta la prima scheda al 2015 e lascia chiuso il dettaglio. Era un DIFETTO NOTO, corretto con la #45.
- **RIC-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo (niente `?scene=distribuzione&anno=…&voce=d10`) e la pagina inglese resta in cima [integrazione 0faf054; #39].
- **RIC-20.** Premere «Condividi» su una scheda → SITO-58 e SITO-59 [#39].

### Da non vedere mai

- **RIC-21.** «Qui puoi vedere…» nella frase in cima [#39].
- **RIC-22.** Più di tre domande in vista fuori dal dettaglio «Altre domande sulla ricchezza» [#39; rev. #24].
- **RIC-23.** La riga del 10% più ricco con una quota diversa dalla risposta della sua scheda («Quanto ne ha il 10% più ricco?»), a ogni larghezza e nei due temi, anche con i grafici in ritardo [#39; D29]. Era un DIFETTO NOTO, corretto con la #45.
- **RIC-24.** «Come pubblicato / Rivalutato a oggi» più di una volta, o dentro una scheda: c'è una volta sola, nell'apertura sotto la frase [D38]; il mazzo o l'esploratore «Una domanda alla volta»
- **RIC-25.** Una posizione precisa sotto la prima soglia o sopra l'ultima, o una posizione senza «circa» fra due soglie [CLAUDE.md; AGENTS.md p.3].
- **RIC-26.** «mediana» o «media» senza la spiegazione fra parentesi la prima volta [AGENTS.md p.4].

## Catalogo (`/catalogo`)

### All'apertura

- **CAT-01.** Aprire la pagina → l'`h1` è «Quali dati pubblica il MEF?»; la pagina non sta nei gruppi del menu e ci si arriva dal piè di pagina e dal link «Catalogo dei dati» [#38 c.4; CLAUDE.md]. ECCEZIONE a SITO-01: non c'è una domanda del menu da confrontare.
- **CAT-02.** Subito sotto il titolo → i conteggi dello snapshot, «<n> pubblicazioni del Ministero dell'Economia e delle Finanze (MEF) · <n> famiglie di dati · <n> temi» (con lo snapshot della #34: 3.660 pubblicazioni), poi una frase che apre con la risposta in cifre (la quota delle pubblicazioni sui conti dello Stato, dai temi dello snapshot; con lo snapshot della #34: 59%) e spiega che cos'è una famiglia e che cosa aggiunge il portale [#38 c.4; #34; D33]. (selettore: `#dataset-count`, `#family-count`, `#theme-count`, `#catalog-answer`)
- **CAT-03.** Prima schermata a 390×844 → titolo, conteggi e frase prima della ricerca; temi, contenuto e copertura sono chiusi nel dettaglio «Filtra per tema, contenuto e copertura» [#38 c.4].

### Controlli

- **CAT-04.** Scrivere nella ricerca → le schede si filtrano e la riga dei risultati dice quante sono, con il contatore concordato ; alla prima resa e dopo ogni filtro si vedono cinque schede [pagina; AGENTS.md p.4; D38]. (selettore: `#search`, `#result-count`, `#result-label`)
- **CAT-05.** Cercare una parola che non c'è → «Nessuna pubblicazione trovata» con il suggerimento di allargare la ricerca [pagina]. (selettore: `#empty-state`)
- **CAT-06.** Premere «/» fuori da un campo → il fuoco va nella ricerca; dentro un campo «/» si scrive come un carattere qualsiasi. ⌘K e Ctrl+K restano al browser [HIG Accessibility: «Avoid overriding system-defined keyboard shortcuts»].
- **CAT-07.** Aprire «Filtra per tema, contenuto e copertura» e toccare un tema o scegliere un contenuto, un tema MEF o una copertura → i risultati si filtrano [#38 c.4]. (selettore: `details.catalog-filters`, `#theme-strip`, `#content-filter`, `#theme-filter`, `#cadence-filter`)
- **CAT-08.** Premere «Azzera filtri» → ricerca e filtri si svuotano e tornano tutti i risultati [#38]. (selettore: `#reset-filters`)
- **CAT-09.** Premere «Pubblicazioni» o «Famiglie» → il catalogo passa da un livello all'altro; conteggi ed etichette seguono; la pillola scelta ha `aria-pressed="true"` [pagina]. (selettore: `[data-mode]`)
- **CAT-10.** Aprire «Famiglie e pubblicazioni: cosa cambia» → la spiegazione dei due livelli [pagina].
- **CAT-11.** Premere una scheda di famiglia o «Apri la scheda ↗» → si apre una finestra con il dettaglio (titolo e descrizione del MEF, i file); dentro, una pubblicazione apre la sua scheda; la finestra si chiude con la × o con Esc (da confermare). (selettore: `#dataset-dialog`)
- **CAT-12.** Premere «Mostra altre …» → arrivano altre schede (12 sotto i 1050 px, 24 da lì, dopo le cinque della prima resa); con una sola rimasta il pulsante lo dice al singolare [pagina; AGENTS.md p.4]. (selettore: `#load-more`)
- **CAT-13.** Arrivare con `/catalogo#atlante`, anche dal piè di pagina della stessa pagina → il dettaglio «Le schede dei dieci sistemi» si apre da solo e la pagina ci arriva [#38 c.4].
- **CAT-14.** Arrivare con `/catalogo#copertura` («Quali domande reggono i dati» nel piè di pagina) → la pagina arriva alla sezione della copertura [CLAUDE.md].

### Da non vedere mai

- **CAT-15.** Contatori non concordati («1 pubblicazioni», «1 famiglie») [AGENTS.md p.4].
- **CAT-16.** I filtri aperti nella prima schermata del telefono [#38 c.4].

### Difetti noti

- **CAT-17.** Su `/en/catalogo` il filtro «Coverage» con «Monthly» → lo stesso numero di famiglie di «Mensile» su `/catalogo` [#38]. Era un DIFETTO NOTO, corretto nell'integrazione del 1° ottobre 2026.

## Vocabolario (`/vocabolario`)

### All'apertura

- **VOC-01.** Aprire la pagina → l'`h1` è «Che cosa vuol dire?»; la pagina non è nel menu e ci si arriva dal link «Vocabolario» nel piè di pagina di ogni pagina (anche nella copia statica) e dalle parole collegate nelle pagine [#33]. ECCEZIONE a SITO-01: non c'è una domanda del menu da confrontare.
- **VOC-02.** Leggere la prima frase → scritta dal registro, dice quante parole ci sono (23) e quante hanno un esempio (4) [#33]. (selettore: `[data-vocabulary-lead]`)
- **VOC-03.** Registrare le richieste di rete all'apertura → nessuno snapshot scaricato: i dati arrivano solo quando si apre un esempio [#33].
- **VOC-04.** In cima → un indice di pillole da 44 px, per gruppo, che sul telefono va a capo [#33]. (selettore: `.vocabulary-index a`)
- **VOC-05.** Scorrere la pagina → le parole nell'ordine in cui le incontra un lettore: bilancio dello Stato, tasse, debito prezzi e lavoro, famiglie [#33].
- **VOC-06.** Leggere una voce → al massimo due frasi, le pagine del sito dove compare («Sul sito:»), e in inglese, accanto alla parola tradotta, il nome italiano usato dalle fonti [#33]. (selettore: `.vocabulary-entry`)

### Controlli

- **VOC-07.** Premere una pillola dell'indice → la pagina arriva alla parola (`#<parola>`) [#33].
- **VOC-08.** Arrivare con `/vocabolario#<parola>` → la pagina arriva alla parola e nessun esempio si apre da solo [#33].
- **VOC-09.** Premere «Guarda con un esempio» → l'esempio si apre solo adesso e scarica solo il suo snapshot; il pulsante ha `aria-expanded="true"` e dice come chiuderlo [#33]. (selettore: `[data-example]`, `[data-example-panel]`)
- **VOC-10.** Esempio dell'inflazione: muovere il cursore dell'anno di partenza → quanti euro servono oggi per quello che in quell'anno costava 100 €, con lo stesso calcolo di «Rivalutato a oggi», detto calcolo del portale [#33]. (selettore: `[data-example-range]`)
- **VOC-11.** Esempio dell'IRPEF: muovere il cursore del reddito → il reddito diviso fra gli scaglioni, con aliquota marginale e media, detto stima del portale, senza detrazioni; a 30.000 € l'IRPEF è 7.100 €, come su /le-mie-tasse [#33; integrazione 3d7844e].
- **VOC-12.** Esempio della mediana: muovere il cursore dell'anno → media e mediana della Banca d'Italia; la quota di famiglie sotto la media è un intervallo fra due soglie, non un numero interpolato [#33].
- **VOC-13.** Esempio del versato: muovere il cursore dell'anno → la cifra grande è il versato in Tesoreria ogni 100 € accertati; le barre danno accertato, riscosso e versato ogni 100 €, una cifra ciascuna; i miliardi stanno nella riga sotto, con le stesse somme di /previsto-e-speso (lì il versato sta in «Metodo e limiti» della scheda delle entrate) [#33; 8a2dacd].
- **VOC-14.** Chiudere un esempio e riaprirlo → resta com'era, col cursore dove il lettore l'aveva lasciato (da confermare).
- **VOC-15.** Bloccare lo snapshot di un esempio e aprirlo → l'esempio dice che i dati non sono arrivati, senza fermare la pagina (da confermare la frase).
- **VOC-16.** Seguire i collegamenti «Sul sito:» e quelli della nota sul metodo → nessun 404; le pagine del sito nella lingua della pagina; le fonti su domini ufficiali (Ragioneria Generale dello Stato, Normattiva, Agenzia delle Entrate, Eurostat, ISTAT, Banca d'Italia, CPT) [#33].
- **VOC-17.** Da /pensioni, /debito-pubblico e /ricchezza → un collegamento al vocabolario per la rivalutazione c'era nella nota di «Rivalutato a oggi», che la #35 e la #39 hanno tolto: se e dove rimetterlo è da decidere (da confermare all'unione) [integrazione 3d7844e].

### Da non vedere mai

- **VOC-18.** Un esempio aperto all'arrivo, anche arrivando da un'ancora [#33].
- **VOC-19.** `analyses.json` (7 MB) scaricato prima che il lettore apra l'esempio del versato [#33].
- **VOC-20.** Una definizione di più di due frasi [#33].
- **VOC-21.** Un grafico ECharts negli esempi: sono barre HTML e un cursore [#33].
- **VOC-22.** Cifre come «7100 €» senza separatore negli esempi [integrazione 3d7844e; #35 c.1].

## Il viaggio di un euro (`/viaggio-di-un-euro`)

### All'apertura

- **VIA-01.** Aprire la pagina → l'`h1` è «La tua azienda spende 100 euro per te. Quanti diventano spesa nel carrello?» (dice chi paga, e non chiama il carrello denaro che «arriva»); nel menu la pagina sta nel gruppo «Dove ti collochi?», accanto a Le mie tasse [#30; riscontro del proprietario, 7 ottobre 2026].
- **VIA-02.** Leggere la prima frase → apre, in grassetto, con la risposta: «45.» (quanti dei 100 € che l'azienda spende per te diventano spesa nel carrello, per lo stipendio medio), poi passa dalla cifra che il lettore conosce: «Sul tuo conto ne arrivano 53; 8 sono IVA e accise in quello che compri.» Le tre cifre sono quelle del modello, e 53 − 8 = 45. Il carrello non è denaro ricevuto: la frase non dice mai che «arrivano 45» [#48; D33; D38; riscontro del proprietario, 7 ottobre 2026]. (selettore: `[data-euro-lead]`)
- **VIA-03.** Guardare la pagina → il lettore non deve scrivere nulla: un'unità sola (100 € che l'azienda spende per te), nessun comando sopra le figure e l'ultimo anno pubblicato [#30].
- **VIA-04.** Guardare le tre schede → ognuna è la scheda leggera (D38): la domanda, una cifra (che cosa misura e l'anno), la figura, una didascalia, un solo «Dettagli, metodo e fonte» con metodo, fonte ↗ e «Condividi»; ogni calcolo del portale è etichettato [#48; D38].

### Controlli

- **VIA-05.** Ritirato con D38: il comando «Chi lavora» è stato tolto, la pagina segue solo lo stipendio medio.
- **VIA-06.** Prima scheda, «Il viaggio di 100 euro» → una scala di quattro tappe, ognuna con la sua barra su un binario lungo 100: «L’azienda spende per te» 100 (sotto: «il tuo lordo più i contributi che versa lei»), «Il tuo lordo in busta paga», «Il tuo netto, sul conto», «Spesa nel carrello»; fra una tappa e l'altra le uscite col meno («contributi che versa l’azienda», «contributi che versi tu», «imposte sul tuo reddito», «IVA e accise in quello che compri»). Ogni tappa è la precedente meno le uscite scritte in mezzo, le cifre sono quelle del modello (`coinMilestones` sulle monete di `allocateCoins`) e ogni barra è lunga quanto la sua cifra; la risposta «N su 100» con l'etichetta «Stipendio medio, <anno>: spesa nel carrello su 100 euro che l’azienda spende per te»; la didascalia dice «Stipendio basso: N su 100. Stipendio alto: M.», poi «Lavoratore single che spende tutto il netto nella spesa media» e che è un calcolo del portale su dati Eurostat; fuori dai dettagli non compare «costo del lavoro». I dettagli aprono con la frase sui contributi («non spariscono»: pagano soprattutto le pensioni; le imposte i servizi pubblici), poi le due cifre di contorno (quanto deve spendere l'azienda per 1 € di spesa nel carrello; quanto spende per 100 € di lordo in busta paga), poi che cosa sono i 100 euro, che il netto è quello che arriva sul conto e che la spesa nel carrello «non sono soldi che ricevi»; il metodo dice che IVA e accise sono una stima e nomina una volta sola il nome tecnico («per Eurostat è il costo del lavoro»); la barra e la cifra del carrello hanno il colore della risposta [#48; D38; D39; riscontro del proprietario, 7 ottobre 2026].
- **VIA-07.** Ritirato con D38: niente pulsante di animazione (D23).
- **VIA-08.** Aprire i dettagli della prima scheda → lo scontrino in euro e il giorno di liberazione dello stipendio medio; lo scontrino usa i nomi della scala («Quello che l’azienda spende per te», «Il tuo lordo in busta paga», «Spesa nel carrello») [#48; D38].
- **VIA-09.** Seconda scheda, «Dipende da che cosa compri» → i carrelli, in ordine decrescente, dall'alto, da pane e latte a benzina, una barra sola per carrello; la risposta «Da X € con pane e latte a Y € con la benzina»; la didascalia dice che contributi e imposte, uguali per tutti, non sono disegnati; tabella e metodo nei dettagli [#48; D38].
- **VIA-10.** Terza scheda, «In un litro di benzina» → «X € di tasse su Y €» e la barra delle tasse sul prezzo; nei dettagli la parte di IVA pagata sull'accisa; la didascalia dice che la divisione fra accisa e IVA è del portale [#48; D38].
- **VIA-11.** Aprire i dettagli della benzina e toccare un anno sul grafico → la risposta e il litro passano a quell'anno; nei dettagli l'ultima settimana del Bollettino e la tabella [#30; D26; D38].
- **VIA-12.** Aprire i dettagli della prima scheda → «Dal 2002 a oggi»: il grafico per i tre stipendi, la tabella con «(b)» sugli anni di interruzione; il metodo spiega il cambio di modello (OCSE fino al 2023, EUROMOD dal 2024, linea tratteggiata sul grafico) [#48; D38].
- **VIA-13.** Ritirato con D38: la scheda del risparmio in BTP è stata tagliata.
- **VIA-14.** Aprire «Le aliquote di legge e i dati della pagina» in fondo e il metodo nei dettagli delle schede → che cosa viene dalla fonte e che cosa è calcolo del portale; ogni aliquota con la sua norma e il link al testo ufficiale, su Normattiva (nella versione in vigore al 31 dicembre 2025) o su EUR-Lex [#30].
- **VIA-15.** Aprire tutti gli «apri» a 390 px, chiaro e scuro → nessuno scorrimento orizzontale, nessuna didascalia tagliata [#30].
- **VIA-16.** Toccare un anno sul grafico della benzina e premere EN → l'anno sta nell'indirizzo (`?anno=`) e la pagina inglese riparte da quell'anno, coi dettagli della benzina aperti [#48; D30] (da confermare).

### Da non vedere mai

- **VIA-17.** Un modulo da compilare o un campo in cui scrivere [#30].
- **VIA-18.** Il gasolio in qualunque scheda [#30].
- **VIA-19.** «a tempo pieno» nella definizione dello stipendio medio [#30].
- **VIA-20.** Cifre da quattro numeri senza il punto delle migliaia («1962 €») o separate da «€» su due righe [#30; integrazione 162603a].
- **VIA-21.** L'indicazione ↔ del trascinamento sui grafici della pagina [#30].
- **VIA-22.** «100 euro di lavoro» o «100 euro del tuo lavoro» in qualunque punto; «costo del lavoro» fuori dai dettagli (dentro resta una volta sola, nel metodo, come nome tecnico di Eurostat); il carrello detto come denaro che «arriva» («arrivano nel carrello»). In inglese: «labour cost» fuori dai dettagli, «euros of work», «reach the cart» [riscontro del proprietario, 7 ottobre 2026].

## Disuguaglianza (`/disuguaglianza`)

Tre schede leggere sui dati Eurostat dell'indagine EU-SILC (per l'Italia la conduce l'ISTAT), nello snapshot `inequality.json`; il gruppo del menu è «Dove ti collochi?», accanto a Redditi e Ricchezza.

### All'apertura

- **DIS-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Quanto è diseguale l'Italia?» («How unequal is Italy?»), uguale alla domanda del menu, e sta già nell'HTML servito, prima di qualunque script [#54; NAV_LINKS].
- **DIS-02.** Leggere la prima frase → in grassetto: «Nel <anno> (redditi del <anno−1>) l'indice di Gini dell'Italia è <n>: più alto (o più basso, o uguale) del dato dell'UE-27 (<m>).», con l'ultimo anno in cui esistono sia la serie dell'Italia sia quella dell'UE-27 e un decimale; la frase è già nell'HTML servito, scritta dallo snapshot, e a dati arrivati la pagina mostra la stessa, in italiano e in inglese [#54; D33; AGENTS.md p.1].
- **DIS-03.** Guardare le schede → tre, in quest'ordine: «Come cambia la disuguaglianza dei redditi?» (`#inequality-gini`), «Quante persone sono a rischio di povertà?» (`#inequality-poverty`), «Dove sta l'Italia fra i 27 Stati UE?» (`#inequality-europe`); la pagina inglese ha le stesse tre, con gli stessi `id` e le domande tradotte, e nessuna parola italiana nel testo del lettore [#54; D38; versione inglese].
- **DIS-04.** Leggere la cifra di risposta di ogni scheda → l'ultimo anno pubblicato: l'indice di Gini dell'Italia con un decimale («31,0»), la quota di persone a rischio di povertà con un decimale e «%» («18,6%»), la posizione dell'Italia fra gli Stati UE per indice di Gini («6ª su 27»; se un altro Stato ha la stessa cifra a un decimale, «a pari merito»); la cifra è già nell'HTML servito e dopo il caricamento resta la stessa, in italiano e in inglese [#54; D38; D33].
- **DIS-05.** Leggere didascalia, dettagli e fonte di ogni scheda → la didascalia dice che cosa misura l'indice (0 se tutti hanno lo stesso reddito, 100 se uno solo ha tutto), che cosa vuol dire a rischio di povertà con la mediana spiegata fra parentesi, che «primo» è l'indice più alto e non il peggiore, e che le posizioni sono un calcolo del portale; in «Dettagli, metodo e fonte» la riga della fonte nomina Eurostat, l'indagine EU-SILC e l'ISTAT, dà il codice del dataset (`ilc_di12` per Gini e classifica, `ilc_li02` per la povertà), il collegamento alla serie su `ec.europa.eu` e la data di lettura; la differenza dall'UE-27 è dichiarata «calcolo del portale» [#54; AGENTS.md p.2 e p.3; D38].

### Controlli

- **DIS-06.** Aprire la scheda della classifica → la lista corta ha i primi tre Stati, l'Italia e l'ultimo, nell'ordine vero, ognuno con posizione, nome e indice a un decimale, e fra i salti una riga «… <n> Stati» che dice quanti ne mancano (la somma torna a 27); nei «Dettagli» la tabella ha tutti gli Stati con il dato, dal più alto al più basso, la riga dell'Italia evidenziata e, a pari cifra, la stessa posizione segnata con «=» [#54; D38; AGENTS.md p.3].
- **DIS-07.** Scegliere un anno sul grafico dell'indice di Gini (freccia ← con il fuoco sul grafico) → la risposta passa a quell'anno, nei «Dettagli» la differenza dall'UE-27 è quella delle due cifre mostrate (per esempio «+1,8 punti»), e l'indirizzo diventa `?scene=gini&anno=<anno>` [#54; D31; D29].
- **DIS-08.** Scegliere un anno in cui Eurostat non pubblica il dato dell'UE-27 (la povertà prima del 2013) → il valore dell'UE-27 è «n.d.» con il motivo, non zero, e nessuna differenza viene scritta [#54; AGENTS.md p.3; SITO-36].
- **DIS-09.** Nei «Dettagli» della classifica premere «Tutti gli anni» e scegliere un anno → la posizione dell'Italia, la lista corta e la tabella passano a quell'anno, la risposta dice «a pari merito» negli anni in cui un altro Stato ha la stessa cifra, e l'indirizzo diventa `?scene=europe&anno=<anno>` [#54; D38].
- **DIS-10.** Aprire `/disuguaglianza?scene=<scheda>&anno=<anno>` per ognuna delle tre schede → la pagina porta alla scheda giusta, in vista, con la risposta di quell'anno; stessa cosa in inglese [#54; D30].
- **DIS-11.** Aprire la pagina con `?anno=` di un anno che la serie non ha → la scheda mostra l'ultimo anno pubblicato, senza errori in console [#54].
- **DIS-12.** Scegliere un anno nella scheda della povertà e premere EN → il link porta solo `scene` e `anno`, la pagina inglese si apre su `/en/disuguaglianza?scene=poverty&anno=<anno>`, sulla stessa scheda e sullo stesso anno; IT riporta indietro con la stessa scelta [#54; SITO-19].
- **DIS-13.** Nei «Dettagli» di una scheda premere «Condividi» → l'indirizzo copiato porta `scene` e `anno` della scelta; aprirlo riporta alla stessa scheda e allo stesso anno [#54; D30].
- **DIS-14.** Guardare i grafici nel tempo → Italia in blu e UE-27 in grigio tratteggiato sullo stesso grafico, senza legenda, e l'asse parte da zero, perché l'indice e la quota non si leggano come un crollo [#54; D38; AGENTS.md p.3].
- **DIS-15.** A 390 px, con i «Dettagli» aperti → le righe della classifica non tagliano né il nome né la cifra con la sua nota («provvisorio», «interruzione di serie») e la tabella resta dentro la scheda [AGENTS.md p.5; #54].
- **DIS-16.** In fondo alla pagina → il rimando «Continua: quanto sono ricche le famiglie italiane…» porta a `/ricchezza` (a `/en/ricchezza` in inglese), una pagina che risponde [#54].

### Da non vedere mai

- **DIS-17.** Una cifra senza anno, o un indice di Gini del reddito presentato come quello del patrimonio: la pagina dice che sono due misure diverse [#54; AGENTS.md p.3].
- **DIS-18.** «Primo» o «ultimo» detti come migliore o peggiore [AGENTS.md p.3; #54].

## In un grafico (`/in-un-grafico`)

Sette fatti dei conti pubblici, uno per scheda leggera, ognuna con il rimando alla pagina che lo spiega per intero. Tre schede sono in vista; le altre quattro stanno dietro «Altri quattro fatti: pensionati, redditi, ricchezza e regioni», e i loro dati si scaricano solo quando il lettore lo apre. Il fatto è il titolo della scheda; il gruppo del menu è «Lo Stato».

### All'apertura

- **GRA-01.** Aprire la pagina, in italiano e in inglese → l'`h1` è «Che cosa dicono i conti, in un grafico?» («What do the accounts say, in one chart?»), uguale alla domanda del menu, e sta già nell'HTML servito, prima di qualunque script [#55; NAV_LINKS].
- **GRA-02.** Leggere la prima frase → in grassetto: «Per esempio che nel <anno> il bilancio dello Stato ha autorizzato più spesa per gli interessi sul debito (<a> mld €) che per scuola e università insieme (<b> mld €).», con le due cifre prese dal rendiconto (la riga «Spese per Interessi» e la somma delle missioni 022 e 023); la frase è già nell'HTML servito e dopo il caricamento resta la stessa, in italiano e in inglese [#55; D33; AGENTS.md p.1 e p.3].
- **GRA-03.** Guardare le schede → sette, in quest'ordine: interessi (`insight-interest`), PIL (`insight-growth`), debito in classifica (`insight-debtRank`), e dietro «Altri quattro fatti» chiuso all'apertura: occupati per pensionato (`insight-workers`), redditi (`insight-income`), ricchezza (`insight-wealth`), regioni (`insight-regions`); la pagina inglese ha le stesse sette, con gli stessi `id` [#55; D38].
- **GRA-04.** Leggere titolo e didascalia di ogni scheda → il titolo è il fatto con la sua cifra e il suo anno, preso dallo snapshot da cui viene (BDAP per gli interessi, Eurostat per PIL, debito e occupati, MEF Finanze per i redditi, Banca d'Italia per la ricchezza, CPT per le regioni); titolo e didascalia sono già nell'HTML servito, uguali a quelli di dopo il caricamento, in italiano e in inglese [#55; D33; D38].
- **GRA-05.** Rifare a mano dagli snapshot la cifra di ogni titolo → coincide: interessi (`interestSpending` dell'ultimo anno), PIL (rapporto fra l'ultimo trimestre comune e il primo, e le etichette di fine linea 112,3 e 144,2 sono la stessa crescita più 100), posizione del debito (1 più gli Stati con un valore a un decimale più alto), occupati per pensionato, quota dei redditi sotto i 20.000 euro (la quota sotto più quella sopra fa 100), quota del 10% più ricco (`top10Share` pubblicata), territori con residuo positivo [#55; AGENTS.md p.2].

### Controlli

- **GRA-06.** Guardare il grafico di ogni scheda → mostra solo quel fatto: le barre hanno nome, cifra e larghezza proporzionale al valore (in primario la risposta, in grigio il contesto), i grafici a linee o a colonne sono disegnati con le serie del fatto, l'etichetta accessibile del grafico dice le cifre, e non c'è legenda [#55; D38].
- **GRA-07.** Aprire «Dettagli, metodo e fonte» di una scheda → il metodo (un paragrafo per punto), la tabella dove c'è (la classifica intera del debito, le tappe del PIL, i valori della ricchezza, i territori), la riga «Fonte:» con il nome della fonte, i collegamenti ai dataset ufficiali (con il codice) e la data, e il pulsante «Condividi» [#55; D38; AGENTS.md p.2].
- **GRA-08.** Leggere la didascalia delle schede con una cifra elaborata dal portale (interessi contro scuola e università, PIL, posizione del debito, occupati per pensionato, quota dei redditi, territori) → dice «calcolo del portale» o «sommate dal portale» («portal calculation», «added up by the portal»); la didascalia della ricchezza dice che la quota è «come la pubblica la Banca d'Italia» [#55; AGENTS.md p.2; SITO-38].
- **GRA-09.** Premere «Apri la pagina» di ogni scheda → porta alla pagina che spiega il fatto, nella lingua della pagina: interessi a `/debito-pubblico#debt-interest`, PIL a `/crescita`, debito a `/europa`, occupati a `/pensioni`, redditi a `/redditi`, ricchezza a `/ricchezza`, regioni a `/regioni` (sotto `/en/` in inglese); ogni indirizzo risponde, e l'ancora esiste nella pagina d'arrivo [#55].
- **GRA-10.** Aprire `/in-un-grafico#insight-<id>` per ognuna delle sette schede → la pagina porta alla scheda; se è una delle quattro dietro il dettaglio, «Altri quattro fatti» si apre da solo, i dati arrivano e la scheda è in vista; se è una delle prime tre il dettaglio resta chiuso; stessa cosa in inglese [#55].
- **GRA-11.** Aprire la pagina senza toccare il dettaglio → `pensions.json`, `income.json`, `wealth.json` e `territorial-accounts.json` non vengono scaricati; premendo «Altri quattro fatti» arrivano e le quattro schede si riempiono [#55].
- **GRA-12.** Premere «Condividi» nei «Dettagli» di una scheda → l'indirizzo copiato è quello della pagina con l'ancora della scheda; aprirlo porta a quella scheda [#55; D30].
- **GRA-13.** Aprire la pagina con l'ancora di una scheda e premere EN (o IT) → la pagina dell'altra lingua tiene l'ancora e porta alla stessa scheda [#55; SITO-19].
- **GRA-14.** A 390 px → ogni «Apri la pagina →» è alto almeno 44 px, e le barre non tagliano il nome né la cifra [AGENTS.md p.5; #55].
- **GRA-15.** In fondo alla pagina → il rimando «Continua: da dove arrivano i soldi dello Stato e dove finiscono» porta alla home sull'ancora `#conti` (a `/en#conti` in inglese), e la pagina risponde [#55].

### Da non vedere mai

- **GRA-16.** Un titolo con una cifra che lo snapshot non ha, o una scheda che dice «ha speso» al posto di «spese autorizzate» per il rendiconto [CLAUDE.md; AGENTS.md p.3; #55].
- **GRA-17.** Le quattro schede dietro il dettaglio già aperte o già scaricate all'arrivo [#55].

## Riepilogo per la suite

### Da confermare

Comportamenti che le fonti scritte non stabiliscono (visti solo nel codice, o non visti). Il test li segnala senza bloccare.

- SITO-11: sotto i 992 px l'interruttore del tema sta nel pannello del menu, con l'etichetta scritta.
- SITO-16: la home inglese: il link EN della home porta a `/en/` (barra finale), il documento dice `/en` (in produzione `trailingSlash: false` la riporta a `/en`) [CLAUDE.md].
- SITO-13: /lavoro, /crescita e /pressione-fiscale tengono le scelte dopo un cambio di tema.
- SITO-20: le righe chiuse dei gruppi nel pannello dicono quante pagine contengono.
- SITO-21: col pannello aperto la pagina sotto non scorre e non prende il fuoco.
- SITO-22: allargando a 992 px il pannello aperto si chiude.
- SITO-29: /catalogo e /vocabolario non hanno il blocco «Altre domande».
- SITO-31: le caselle di spunta si misurano sull'etichetta che le contiene.
- SITO-33: Esc e ritorno del fuoco per l'elenco degli anni e la finestra del catalogo.
- SITO-35: il formato inglese dei numeri, oltre al meno vero.
- SITO-44: Home e Fine sul grafico.
- SITO-45: un tocco senza trascinare toglie il confronto; dove va il fuoco dopo la × del pannello.
- SITO-49: sulle serie in quota la differenza è in punti.
- SITO-50: la frase del pannello sugli anni di previsione.
- SITO-52: la soglia di 768 px fra finestra dal basso e riquadro; il fuoco sull'anno scelto all'apertura di «Tutti gli anni» e di nuovo sul pulsante alla chiusura.
- SITO-53: il nome accessibile «Tutti gli anni, scelto il <anno>».
- SITO-54: il confronto parte dall'anno prima; in «A» gli anni fino a «Da» sono disattivati.
- SITO-57: `?euro=oggi` non passa alle altre pagine.
- HOME-06: l'ordine delle cinque schede del carosello.
- HOME-10: frecce disattivate agli estremi.
- HOME-12: ← e → muovono il carosello solo col fuoco sulla fila.
- HOME-16: una scheda senza snapshot resta con domanda e fonte.
- LAV-06, CRE-06: tessere e frase in cima seguono il governo scelto.
- LAV-07: il tocco su una fascia evidenzia il governo.
- EUR-06: il passaggio automatico all'ultimo anno comune, con l'avviso.
- EUR-08: la misura che torna alla quota sul PIL, con l'avviso.
- EUR-13, CRE-08: il limite di paesi nella scelta e la nota che lo dice.
- CRE-13: la didascalia che dice che cosa vuol dire 100.
- TAS-11: la nota del modulo con la stima del portale quando l'IRPEF è scritta a mano.
- TAS-12: frasi e comportamento con reddito 0.
- TAS-13: reddito oltre 10.000.000 €.
- RED-08: il fuoco che torna sul pulsante della fascia.
- RED-11: la riga del confronto con tutta Italia.
- RED-12: la frase d'errore col campo vuoto.
- RED-13: reddito 0 o negativo accettato.
- RED-14: reddito molto alto nell'ultima classe.
- RED-15: il risultato che si aggiorna dopo una pausa.
- RIC-08: il campo che parte dalla mediana.
- RIC-10: le frasi sotto la prima soglia e sopra l'ultima.
- RIC-11: il campo vuoto.
- CAT-06: «/» porta alla ricerca.
- CAT-11: la finestra del catalogo si chiude con × o Esc.
- VOC-14: l'esempio riaperto resta com'era.
- VOC-15: la frase quando i dati di un esempio non arrivano.
- VIA-16: l'anno della benzina passa alla pagina inglese con `?anno=`.
- SITO-69: se l'ingresso a dissolvenza e scorrimento (`stage-in`, 320 ms) che il grafico ripete a ogni scelta di anno o di voce conta come «barre o linee che si animano» (visto su /pensioni, /debito-pubblico e /ricchezza) [#31; #35; #39].
- SITO-38: che cosa conta come numero elaborato dal portale e come «frase equivalente» all'etichetta «calcolo del portale»: non misurabile in modo certo (visto: la scheda «Politiche previdenziali» di /pensioni dice una quota, una variazione e una rivalutazione senza l'etichetta) [#35; #39].
- SITO-42: se, scegliendo un anno dopo aver scelto una voce, la voce deve restare: su /pensioni, scheda del finanziamento, la voce torna a «Contributi» e `voce` esce dall'indirizzo [#35].

### Da confermare all'unione

- HOME-35: le glosse della nota del conto dopo la riscrittura della #37 (il ramo d'integrazione, 903cd4a, collega «previsioni definitive» nella nota, «Da finanziare» e «spese autorizzate» nella frase sotto il diagramma e nell'elenco).
- HOME-39: la griglia «Le altre domande» non torna con la scheda del viaggio della #30 (ramo d'integrazione, 83339a9).
- PES-12: le glosse di /previsto-e-speso dopo la nuova frase-risposta della #38 (ramo d'integrazione, 903cd4a).
- RIC-02: la frase in cima di /ricchezza con le parole della #39 e le cifre della #34.
- VOC-17: il collegamento al vocabolario per la rivalutazione su /pensioni, /debito-pubblico e /ricchezza, rimasto senza posto (ramo d'integrazione, 3d7844e: da decidere).

### Difetti noti (fallimenti attesi)

Nessuno. Gli ultimi (SITO-08, DEB-17, PEN-04, RIC-06, RIC-18, RIC-23, SITO-34) sono stati corretti con la #45 o riscritti per decisione del proprietario (PEN-04), nell'integrazione del 2 ottobre 2026.

### Eccezioni dichiarate

- HOME-02: sulla home le frecce del carosello stanno sopra la prima scheda [main #22; #37].
- RED-04: su /redditi il menu «Fascia d'età» sta sopra la tabella [#38].
- CAT-01, VOC-01: /catalogo e /vocabolario non sono nel menu, quindi il loro `h1` non si confronta con una domanda del menu [#38; #33].
- SITO-13: dopo un cambio di tema il riquadro europeo di /debito-pubblico torna alle scelte iniziali [#40].
