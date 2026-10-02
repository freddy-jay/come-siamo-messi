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

## Misure comuni

- **Larghezze.** 390×844 (telefono), 820×1180 e 1280×800. L'altezza conta solo per la prima schermata, sempre a 390×844.
- **Temi.** `localStorage["come-siamo-messi:tema"]` vale `"light"` o `"dark"`, scritto con `page.addInitScript` prima del caricamento [brief].
- **Lingue.** Ogni controllo vale per la pagina italiana e per la gemella inglese sotto `/en/` (la home inglese è `/en`, senza barra finale [CLAUDE.md]), salvo dove è scritto altrimenti.
- **Dati caricati.** La frase-risposta della pagina è stata scritta (non è vuota, non contiene `.value-skeleton`) e i contenitori principali non hanno più `aria-busy="true"`.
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

- **SITO-26.** In fondo a ogni pagina → il piè di pagina elenca tutte le pagine del menu per gruppo, con la loro domanda, e i link «Vocabolario», «Catalogo dei dati», «Atlante dei sistemi» (`/catalogo#atlante`), «Quali domande reggono i dati» (`/catalogo#copertura`) e la fonte della pagina ↗ [CLAUDE.md; #33; richiesta]. (selettore: `footer[data-footer]`, `.footer-pages`)
- **SITO-27.** Seguire ogni link interno di intestazione e piè di pagina, in italiano e in inglese → nessun 404; i link delle pagine inglesi restano sotto `/en/` [CLAUDE.md; richiesta]. Lo stesso giro va fatto anche sulla cartella `dist/`, quella che Vercel serve: una pagina o un file che manca da `site-assets.json` lì risponde 404 [CLAUDE.md].
- **SITO-28.** Aprire una pagina con JavaScript spento → intestazione e piè di pagina hanno le copie statiche dei link; si leggono l'`h1` e, dove c'è, la frase di riserva [CLAUDE.md; #40].
- **SITO-29.** Arrivare in fondo a ogni pagina del menu, tranne la home → il blocco «Altre domande · <gruppo>» elenca le altre pagine dello stesso gruppo con la loro domanda [rev. #24; #35; #37]. Su /catalogo e /vocabolario il blocco non c'è (da confermare). (selettore: `.related-questions`)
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

- **SITO-51.** Sopra ogni serie storica delle schede (dalla #45 la fila sta fra la risposta e il grafico) → la fila degli anni: gli ultimi tre anni come pulsanti (quello scelto ha `aria-pressed="true"`), «Tutti gli anni ▾» e, da 768 px, «Confronta due anni»; sotto i 768 px «Confronta due anni» sta dentro l'elenco di «Tutti gli anni» [#35 c.3; #45]. (selettore: `.timeline-controls`, `.year-chip[data-year]`, `[data-all-years]`, `[data-compare-start].compare-inline`, `.year-picker-compare`)
- **SITO-52.** Premere «Tutti gli anni» → sul telefono si apre una finestra dal basso, sul computer un riquadro sotto il pulsante, con tutti gli anni (la soglia fra i due, 768 px: da confermare); scegliere un anno → il riquadro si chiude e l'anno diventa quello scelto; la × o Esc → si chiude senza cambiare [#35]. All'apertura il fuoco va sull'anno scelto, alla chiusura torna su «Tutti gli anni» (da confermare). (selettore: `dialog.year-picker`, `[popover].year-picker`, `[data-years-close]`)
- **SITO-53.** Scegliere un anno che non è fra gli ultimi tre → il nome accessibile di «Tutti gli anni» lo dice: «Tutti gli anni, scelto il <anno>» (da confermare).
- **SITO-54.** Premere «Confronta due anni» → compaiono i menu «Da» e «A» e il confronto parte; cambiare «Da» o «A» → il pannello del confronto si aggiorna; «Esci dal confronto» → il confronto sparisce [#35 c.3]. Il confronto parte dall'anno prima di quello scelto, e in «A» gli anni fino a «Da» sono disattivati (da confermare). (selettore: `[data-compare-from]`, `[data-compare-to]`, `[data-compare-exit]`)
- **SITO-55.** Nelle schede in euro premere «Rivalutato a oggi» → la voce è scelta (`aria-pressed="true"`, il gruppo ha `data-euro-state="real"`); tutte le schede in euro della pagina passano agli euro di oggi; sotto la cifra rivalutata compare la cifra come pubblicata; gli anni che l'indice ISTAT non copre restano disegnati, tratteggiati, con una riga che lo dice; l'indirizzo prende `?euro=oggi`. Spegnerlo → tutto torna come pubblicato ed `euro` esce dall'indirizzo [#35 c.3; #39]. (selettore: `.euro-switch`, `[data-euro-mode]`)
- **SITO-56.** Guardare una scheda in quota → al posto dell'interruttore una riga dice che una quota non cambia con l'inflazione [#39]. Nelle schede che contano persone una riga dice che l'inflazione non le cambia (da confermare).
- **SITO-57.** Aprire un indirizzo con `?euro=oggi`, su qualunque pagina, anche la home → la pagina si apre già in euro di oggi [#35]. Passando a un'altra pagina la scelta non si porta dietro: ogni pagina parte come pubblicata (da confermare).
- **SITO-58.** Premere «Condividi» nel piede di una scheda → sul computer l'indirizzo va negli appunti e il pulsante dice «Link copiato» per circa due secondi; sul telefono si apre la condivisione del sistema. In tutti e due i casi l'indirizzo porta la scheda e le scelte: `?scene=<scheda>`, anno, voce, misura, `euro=oggi` se acceso, confronto `da.<pagina>.<scheda>` e `a.<pagina>.<scheda>` [#35 c.3; #36; #39; richiesta]. (selettore: `.playground-share`)
- **SITO-59.** Aprire in una pagina nuova l'indirizzo copiato → stessa scheda, stesso anno, stessa voce, stessa misura, stesso confronto evidenziato col suo pannello, stesso stato di «Rivalutato a oggi» [#35; #36; #39; richiesta].
- **SITO-60.** Aprire un indirizzo con `?scene=<scheda>` che non è la prima → la pagina scorre fino alla scheda (bordo superiore a circa 96 px dal bordo della finestra), apre il `details` chiuso che la contiene e scorre solo dopo che le schede sopra hanno preso la loro altezza. Con la prima scheda, o senza `?scene=`, la pagina resta in cima [#35 c.8; #39 c.3].
- **SITO-61.** Nel piede di ogni scheda → «Metodo e limiti» chiuso, che si apre al tocco; accanto la fonte con il suo collegamento [#35 c.3]. (selettore: `details.card-method`)
- **SITO-62.** Guardare le schede → nessuna ha l'occhiello «Analisi interattiva»; sotto la prima scheda non c'è una fila di ancore; nessun mazzo di schede da scegliere [#35; #39; rev. #24].

### Impaginazione delle schede

- **SITO-73.** In ogni scheda, a 390, 820, 1280 e 1440 px, con i `details` aperti → nessuna fascia vuota supera il 20% dell'altezza della scheda né 200 px: sul computer nessuna colonna resta vuota sotto il grafico o sotto il testo [richiesta; anteprima del 1° ottobre 2026: su /pensioni, /debito-pubblico, /ricchezza e /regioni la colonna del grafico era vuota per il 30–69%]. (misura: «Fascia vuota» nelle Misure comuni)
- **SITO-74.** In ogni scheda contare le cifre con la loro unità, anche quelle scritte nel grafico → la stessa cifra compare al massimo due volte: nella risposta e nel grafico [richiesta; anteprima del 1° ottobre 2026: una scheda a barre di /pensioni diceva «319,3 mld €» quattro volte]. (misura: «Cifre ripetute» nelle Misure comuni)
- **SITO-75.** Aprire un indirizzo con `?scene=<scheda>&voce=<voce>&anno=<anno>` (per esempio `/pensioni?scene=funding&voce=contributions`) → si apre la scheda nominata, con la voce e l'anno scelti già applicati (la voce ha `aria-pressed="true"`), e senza difetti di impaginazione: nessuno scorrimento orizzontale (SITO-05), nessuna fascia vuota (SITO-73), nessuna cifra ripetuta (SITO-74) [richiesta; #35 c.8]. Lo scorrimento fino alla scheda è SITO-60.

### Schede leggere (D38 «Un grafico, un messaggio»)

Dal 2 ottobre 2026 (decisione D38 del design system, PR #47–#50) ogni scheda di dati è leggera (`article.playground-light`): la domanda, una cifra di risposta prima di ogni comando, un grafico che disegna solo quello che risponde, una riga di didascalia, e tutto il resto dentro un solo «Dettagli, metodo e fonte». Le domande in più stanno dietro «Altre domande su …» (`details.page-detail`, chiuso), e restano schede: i controlli qui sotto le aprono prima di misurare.

- **SITO-76.** In ogni scheda leggera, in italiano e in inglese → un solo dettaglio `details.card-details`, «Dettagli, metodo e fonte» («Details, method and source»), e nessun altro dettaglio nella scheda; fa eccezione «Scegli una voce» di /previsto-e-speso, che è la riga dei comandi [D38; #47; #48; #49; #50].
- **SITO-77.** A 390 px, con i «Dettagli» chiusi → ogni scheda leggera è alta al massimo 675 px (0,8 della prima schermata); su /regioni, dove il lettore cerca la sua riga in una classifica, al massimo 844 px [D38].
- **SITO-78.** Guardare i grafici delle schede leggere → nessuna legenda, né HTML né del grafico: le etichette stanno sul grafico, e se una chiave serve sta in parole colorate nella didascalia [D38].
- **SITO-79.** Cercare «Come pubblicato / Rivalutato a oggi» → al massimo una volta per pagina, nell'apertura sotto la frase (sulla home nella sezione del conto), mai dentro una scheda; /pensioni, /debito-pubblico e /ricchezza ce l'hanno [D38]. (selettore: `main .section-heading #value-mode-switch`, `[data-value-mode]`)
- **SITO-80.** Sulle schede con la serie nel tempo, scegliere un anno sul grafico (freccia ← col fuoco sul grafico) → l'anno scelto cambia e la cifra della risposta passa a quell'anno: la risposta dice l'anno scelto [D38; D31].
- **SITO-81.** Nelle schede a elenco (una riga per voce: nome, barra, «% · €»), toccare una riga → la riga è scelta (`aria-pressed="true"`) e «Dettagli» parla di quella voce [D38]. (selettore: `button[data-stage-key="slice"]`)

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
- **HOME-03.** Sotto il carosello → la sezione del conto si apre con la domanda di «I conti» nel menu, «Da dove arrivano i soldi e dove finiscono?» (è un `h2`), e con la frase «Nel <anno> il bilancio dello Stato autorizzava <X> mld € di spese a fronte di <Y> mld € di entrate previste.» Frase e domanda vengono prima del menu «Anno» e di «Come pubblicato / Rivalutato a oggi», nell'ordine del documento e sullo schermo. A 390 px la domanda sta nella prima schermata; la frase può toccare la piega (misurato nella #37) [#37]. (selettore: `#conti .account-head h2`, `[data-account-answer]`)
- **HOME-04.** A 820 e 1280 px → la stessa frase c'è anche sul computer, scritta dal codice per l'anno e la lettura scelti; nell'HTML resta il testo di riserva con i numeri dello snapshot [#37].
- **HOME-05.** Registrare le richieste di rete all'apertura → la home chiede solo gli snapshot delle cinque schede del carosello, `state-account.json` e `inflation.json`; nessuna richiesta a `/data/analyses.json` [#37].
- **HOME-06.** Contare le schede del carosello → cinque, una per pagina: /debito-pubblico, /pensioni, /lavoro, /ricchezza, /redditi [#37]. L'ordine è questo (da confermare). (selettore: `.question-slide[data-slide]`)
- **HOME-07.** Guardare una scheda → la fonte, la domanda (`h2`), la cifra, la frase che la spiega, un piccolo grafico degli ultimi anni e «Apri la pagina»; niente ↗ (D36: ↗ solo per i collegamenti che escono dalla pagina) [main #22; #37]. (selettore: `[data-slide-value]`, `[data-slide-lead]`, `[data-slide-spark]`, `.question-slide-open`)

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
- **HOME-17.** Toccare una barra del piccolo grafico di una scheda → il suggerimento mostra la cifra nel formato del sito («3.095,9 mld €»), mai il numero grezzo (da confermare).
- **HOME-18.** Cambiare «Anno» → la frase del conto, l'elenco o il diagramma e «Un dato, tanti anni» passano all'anno scelto; all'apertura l'anno è l'ultimo del rendiconto [#37]. (selettore: `#account-year`)
- **HOME-19.** Premere «Rivalutato a oggi» → gli importi passano agli euro di oggi e la frase del conto aggiunge «Importi rivalutati a euro <anno>.»; si apre il pannello «100 euro di ieri non sono 100 euro di oggi.» e l'esempio disegna i suoi due passaggi [#37; #31]. (selettore: `#value-mode-switch [data-value-mode="real"]`, `#inflation-panel.open`)
- **HOME-20.** Premere la × del pannello → il pannello si chiude. Premere «Rivalutato a oggi» → l'indirizzo prende `?euro=oggi` (una scelta esplicita diventa condivisibile; solo le pagine non toccate non scrivono l'indirizzo). Premere «Come pubblicato» → gli importi tornano come pubblicati, la frase perde la nota ed `euro` esce dall'indirizzo [#37]. (selettore: `#inflation-panel-close`)
- **HOME-21.** A 820 px → la riga dell'anno e della rivalutazione va a capo intera; nessuna parola si spezza dentro una pillola («Come / pubblicato») [#37].
- **HOME-22.** Sotto i 768 px → al posto del diagramma un elenco: «Entrate previste» e «Spese autorizzate», le spese per macroaggregato con i nomi riscritti (Interventi e trasferimenti, Investimenti, Funzionamento dello Stato, Interessi e oneri sul debito). Le quattro più grandi si vedono subito, le altre dietro «Tutte le 7 voci di spesa», un sommario col triangolo del browser e il colore dei comandi [#37]. (selettore: `[data-account-ledger]`, `details.account-ledger-more`)
- **HOME-23.** Scegliere un anno con un numero diverso di voci → il sommario lo dice: nel 2005 «Tutte le 8 voci di spesa» [#37].
- **HOME-24.** Aprire «Tutte le 7 voci di spesa», poi cambiare anno → l'elenco resta aperto [#37].
- **HOME-25.** Toccare la riga «Interessi e oneri sul debito» → si apre il dettaglio col nome riscritto come titolo e, sotto, «Nel rendiconto: “Oneri del debito pubblico”» (il nome ufficiale resta raggiungibile, AGENTS.md p.2), e il suo importo (105,7 mld € nel 2025, misurato nella #37); la cifra della riga è la stessa del dettaglio [#37]. (selettore: `[data-ledger-row]`, `#sankey-detail`)
- **HOME-26.** Toccare «Entrate tributarie» → il dettaglio si apre; la × lo chiude [#37]. (selettore: `#detail-close`)
- **HOME-27.** Scegliere il 2023 → le due righe di variazione, «−3,6% rispetto al 2022» delle entrate e «+2,6%» delle spese, sono tutte e due in `--muted`, la entrata col meno vero e la parola (il rosso scrive un valore negativo, non giudica una variazione ordinaria: README DS); l'importo «Da finanziare» resta nell'inchiostro e il rosso sta solo nella sua barra; nei due temi [#37].
- **HOME-28.** Sotto i 768 px premere «Apri il flusso completo» → l'elenco sparisce e compare il diagramma, con sotto la frase su «Da finanziare» («la differenza tra spese autorizzate ed entrate previste: non è un'entrata e non è automaticamente nuovo debito»); il pulsante ha `aria-expanded="true"` [#37]. Premendolo di nuovo («Torna all'elenco») torna l'elenco (da confermare). (selettore: `[data-flow-toggle]`)
- **HOME-29.** Da 768 px → il diagramma si vede subito; sotto non ci sono tessere che ripetono le cifre della frase; al loro posto la frase su «Da finanziare» [#37].
- **HOME-30.** Toccare un flusso o un nodo del diagramma → si apre il dettaglio della voce con il suo grafico nel tempo e la scomposizione; l'indirizzo prende `?detail=<voce>` (e `child`, `leaf` al secondo livello); «← Indietro» risale di un livello, la × chiude [CLAUDE.md]. (selettore: `#account-sankey`, `#sankey-back`, `#detail-close`)
- **HOME-31.** Aprire in una pagina nuova un indirizzo con `?detail=<voce>` → la home si apre col dettaglio di quella voce già aperto [CLAUDE.md].
- **HOME-32.** Sul grafico del dettaglio e su «Un dato, tanti anni» → valgono i gesti di SITO-42…SITO-50 [CLAUDE.md]. (selettore: `#detail-chart`, `#history-chart`)
- **HOME-33.** Cambiare «Scegli il dato» → grafico e spiegazione di «Un dato, tanti anni» passano al dato scelto [pagina]. (selettore: `#history-measure`)
- **HOME-34.** Sotto il grafico di «Un dato, tanti anni» → la cifra dell'anno scelto, detta come previsione definitiva («<anno>, previsione definitiva: <X> mld €») [#37].
- **HOME-35.** Sotto il conto → due frasi: le cifre sono previsioni definitive (spese autorizzate ed entrate previste, non pagato o incassato) e il link «Il confronto con quanto è stato pagato e incassato è in Previsto e speso →», che porta a /previsto-e-speso [#37]. «previsioni definitive» nella nota porta al vocabolario; «Da finanziare» e «spese autorizzate» portano al vocabolario nella frase sotto il diagramma e nell'elenco del telefono (da confermare all'unione: la #33 collegava la nota vecchia, che la #37 ha riscritto; il ramo d'integrazione fa così in 903cd4a).

### Da non vedere mai

- **HOME-36.** Una sesta scheda nel carosello, la scheda «Dove vanno le mie tasse?» o il contatore «Domanda N di 6» [#37; rev. #24].
- **HOME-37.** Le pastiglie dei temi sopra il carosello (Tutte, Lo Stato, Dove ti collochi?, E rispetto agli altri?) [#37].
- **HOME-38.** «Quali movimenti meritano attenzione?» e le bolle delle anomalie [#37; richiesta].
- **HOME-39.** La griglia «Le altre domande» o il blocco «Altre domande» sulla home: le pagine si trovano nel menu e nel piè di pagina [#37; richiesta]. La scheda che la #30 aggiungeva a quella griglia non deve farla tornare: il viaggio di un euro sta nel menu e nel piè di pagina (da confermare all'unione; il ramo d'integrazione fa così in 83339a9).
- **HOME-40.** Tre tessere sotto il diagramma che ripetono le cifre della frase; la nota lunga di nove righe; una seconda definizione di «Da finanziare» [#37].
- **HOME-41.** L'importo «Da finanziare» scritto in rosso [#37].

### Difetti noti

- **HOME-42.** A 390 px, col flusso completo aperto, il diagramma non taglia i nomi («Entrate tributarie», «Spesa in conto capitale» interi) [#37]. Era un DIFETTO NOTO, corretto nell'integrazione del 1° ottobre 2026.

## Previsto e speso (`/previsto-e-speso`)

### All'apertura

- **PES-01.** Aprire la pagina → l'`h1` è «Quanto era previsto e quanto è uscito davvero?» [#38 c.1].
- **PES-02.** Leggere la prima frase, in grassetto → «Nel <anno> lo Stato aveva autorizzato <X> mld € di spese e nell'anno ne ha pagati <Y> mld €: <Z> mld € sono rimasti sulla carta.», sulle spese finali dell'ultimo anno. Z è X meno Y calcolato sui valori pieni, quindi sulle cifre arrotondate può scostarsi di 0,1 (nella #38: 941,6 − 843,9 e 97,6; nell'integrazione del 1° ottobre 2026: 97,7) [#38 c.1]. (selettore: `#execution-answer`)
- **PES-03.** Subito dopo la frase → «autorizzato» spiegato come previsione definitiva, e somme e differenza dette calcoli del portale [#38 c.1].
- **PES-04.** Prima schermata a 390×844, italiano e inglese → titolo, frase e prima cifra delle tessere; nessun comando [#38; #38 c.6].
- **PES-05.** Confrontare la frase con le tessere → «autorizzato» è la previsione definitiva della tessera delle spese e «pagati» è il pagato di sola competenza della stessa tessera [#38 c.1]. (selettore: `#execution-summary`)
- **PES-06.** Leggere la nota sotto la risposta della scheda delle spese («Pagato nell'anno») → tiene la proporzione («su 100 euro autorizzati, <n> non sono stati pagati nell'anno: calcolo del portale») e non ripete l'importo rimasto sulla carta [#38 c.1].

### Controlli

- **PES-07.** Nel pannello «Voce per voce» scegliere spesa o entrate → il percorso passa dal piano di partenza ai soldi davvero mossi per quell'ambito [pagina]. (selettore: `#playground-controls [data-control="mode"]`)
- **PES-08.** Cambiare l'anno → percorso e cifre passano a quell'anno [pagina]. (selettore: `[data-control="year"]`)
- **PES-09.** Cambiare la voce → percorso e cifre passano a quella voce; la voce di partenza è il totale [pagina]. (selettore: `[data-control="category"]`)
- **PES-10.** Leggere le cifre sotto il percorso → ogni quota o differenza porta «calcolo del portale»; dove la base è zero o manca la quota è «n.d.» [brief 4; AGENTS.md p.3].
- **PES-11.** Premere «apri la pubblicazione sulle spese ↗» o «… sulle entrate ↗» → si apre in una scheda nuova la pubblicazione BDAP [CLAUDE.md]. (da confermare le etichette)
- **PES-12.** Le parole «previsione definitiva», «impegni», «accertato» → portano al vocabolario (SITO-30) [#33] (da confermare all'unione: la #38 ha riscritto la frase-risposta che la #33 collegava; il ramo d'integrazione tiene le glosse in 903cd4a).

### Da non vedere mai

- **PES-13.** «ha speso» o «ha incassato» detti dell'autorizzato o del previsto; «lo Stato ha speso» al posto di «ha pagato» nella frase-risposta [CLAUDE.md; brief 4].
- **PES-14.** Il rimasto sulla carta ripetuto in euro nella nota della tessera delle spese [#38 c.1].
- **PES-15.** In inglese a 390 px, la cifra pagata sotto la piega [#38 c.6].

## Debito pubblico (`/debito-pubblico`)

### All'apertura

- **DEB-01.** Aprire la pagina → l'`h1` è «Quanto debito abbiamo e chi lo possiede?» [#39].
- **DEB-02.** Leggere la prima frase → «A fine <anno> il debito pubblico italiano vale <X> mld €, il <p>% del PIL.»: prima l'importo in euro, poi la quota sul PIL, dell'ultimo anno, sempre come pubblicata, anche con «Rivalutato a oggi» scelto [#39; rev. #24]. (selettore: `#debito-intro-answer`)
- **DEB-03.** Subito dopo la frase → il PIL spiegato fra parentesi («prodotto interno lordo») [#39].
- **DEB-04.** Prima schermata a 390×844 → `h1`, frase, la cifra della prima scheda e l'inizio del grafico dello stock (non serve che stia tutto intero); la fila degli anni sta fra la cifra e il grafico; prima della frase nessun comando [#39; #45; design system, 03-page-anatomy «The first screen»]. (selettore: `#debt-playground`)
- **DEB-05.** Scorrere la pagina → in quest'ordine: la scheda dello stock, «Quanto ci costano gli interessi?», «Chi possiede il debito pubblico italiano?», due dettagli chiusi («In che forma è il debito: titoli, prestiti, depositi» e «Con quale durata è emesso il debito»), poi il confronto europeo «Siamo davvero i più indebitati d'Europa?»; in fondo «Continua» e le altre domande del gruppo [#39; #40].

### Controlli

- **DEB-06.** Nella scheda dello stock premere «In euro» o «In % del PIL» → grafico e cifra grande passano alla misura scelta; sotto la cifra grande c'è l'altra misura dello stesso anno [#39]. (selettore: `#debt-playground-stage .view-switch [data-stage-key]`)
- **DEB-07.** Scegliere un anno (fila degli anni o grafico) → la cifra grande segue l'anno scelto; valgono SITO-42…SITO-54 [#39].
- **DEB-08.** In «In % del PIL» → al posto del commutatore «Come pubblicato / Rivalutato a oggi» la riga che dice perché una quota non cambia con l'inflazione [#39].
- **DEB-09.** In «In euro», scegliere «Rivalutato a oggi» → gli anni prima dell'inizio dell'indice ISTAT (oggi il 2003) restano disegnati e tratteggiati; sotto la cifra rivalutata c'è la cifra come pubblicata [#39].
- **DEB-10.** Con «Rivalutato a oggi» scelto scegliere il 2000 → la cifra resta in euro come pubblicati e lo dice [#39].
- **DEB-11.** Con «Rivalutato a oggi» scelto confrontare il 2000 con un anno coperto → confronto rifiutato come in SITO-48; il pannello chiude con «oppure torna a «Come pubblicato»» [#39].
- **DEB-12.** Nella scheda degli interessi → fila degli anni, «Rivalutato a oggi» e, con «Rivalutato a oggi» scelto, la cifra come pubblicata sotto quella rivalutata [#39]; i gesti di SITO-42…SITO-54 [#39].
- **DEB-13.** Nella scheda degli interessi premere «In % delle spese finali» → la cifra e il grafico passano alla quota sulle spese finali, detta calcolo del portale; «In euro» torna agli importi [#39; CLAUDE.md]. Il saldo senza interessi (saldo primario) accanto resta in euro in tutte e due le viste, perché la quota di un saldo non ha senso [CLAUDE.md]; è detto a parole, «in rosso» o «in attivo» (da confermare). (selettore: `#debt-interest [data-stage-key="unit"]`, `#debt-interest [data-playground-answer]`, `.playground-readout`)
- **DEB-14.** Nella scheda «Chi possiede il debito pubblico italiano?» toccare una barra, o il suo pulsante sotto il grafico → la cifra grande diventa la voce scelta, con gli euro nella nota: «<voce>, <anno> · <p>% · <X> mld € su <T> mld €» [#39]. (selettore: `#debt-holders [data-stage-key]`)
- **DEB-15.** Con una voce scelta, cambiare anno → la voce resta quella scelta [#39].
- **DEB-16.** Aprire «In che forma è il debito…» e «Con quale durata…» → le schede si disegnano all'apertura e funzionano come DEB-14 e DEB-15 [#39].
- **DEB-17.** Aprire `?scene=holders&anno=2021&voce=householdsOther` → la pagina scorre ai detentori (a circa 96 px dal bordo) con il 2021 e quella voce scelta [#39]. Aprire `?scene=maturity&…` → si apre il dettaglio della durata e la pagina ci scorre [#39]. Vale anche quando la libreria dei grafici arriva dopo i dati (D33): il test la ritarda di 800 ms. Era un DIFETTO NOTO, corretto con la #45.
- **DEB-18.** Premere «Condividi» su una scheda e aprire l'indirizzo in una pagina nuova → SITO-58 e SITO-59 [#39]. La scheda degli interessi ha «Condividi» (da confermare).
- **DEB-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo, niente `?scene=stock&misura=gdpShare`, e la pagina inglese resta in cima [integrazione 0faf054].
- **DEB-20.** Nel riquadro europeo → lo stesso confronto di /europa senza il menu «Che cosa confrontiamo»: si scelgono anno e misura, la classifica si apre intera, la serie storica ha i suoi paesi; valgono EUR-06…EUR-14 [#40]. (selettore: `[data-europe="debt"]`)
- **DEB-21.** Nel riquadro europeo guardare le pillole della misura → la pillola della quota sulla spesa non c'è, perché al debito non si applica, e la nota accanto dice perché [#40].

### Da non vedere mai

- **DEB-22.** Il comando «Come pubblicato / Rivalutato a oggi» in cima, il mazzo di schede o l'esploratore «Una domanda alla volta» [#39].
- **DEB-23.** Una prima frase che apre con un rapporto o una differenza da rileggere («17,3 punti sotto il 2020 … +517,7 mld €») invece che con l'importo e la quota sul PIL [rev. #24].
- **DEB-24.** Anni pubblicati spariti dal grafico perché l'indice ISTAT non li copre [#39].
- **DEB-25.** La cifra grande che resta sul totale dell'anno quando si tocca una barra delle scomposizioni [#39].

## Pensioni (`/pensioni`)

### All'apertura

- **PEN-01.** Aprire la pagina → l'`h1` è «Quanto costano le pensioni e chi le paga?» [#35].
- **PEN-02.** Leggere la prima frase → «Nel <anno> in Italia le pensioni sono costate <X> mld €.», ultimo anno pubblicato da Eurostat, sempre come pubblicata (con lo snapshot della #36: 2024, 350,4 mld €) [#35; #36]. (selettore: `#pensioni-intro-answer`)
- **PEN-03.** Subito dopo → ESSPROS spiegato fra parentesi (le statistiche europee sulla protezione sociale) e la frase che nel bilancio dello Stato ne passa solo una parte [#35; rev. #24].
- **PEN-04.** Prima schermata a 390×844 → sopra la piega l'intestazione, l'occhiello, la domanda, la frase-risposta e la cifra della prima scheda; del grafico della spesa si vede l'inizio (non serve che stia tutto intero); prima della frase nessun comando; l'unico comando ammesso nella prima schermata è la fila degli anni, fra la cifra e il grafico [#35; #36; #45; design system, 03-page-anatomy «The first screen»].
- **PEN-05.** Scorrere la pagina → quattro schede sempre aperte, in quest'ordine: la spesa (la prima, senza titolo suo: la sua domanda è l'`h1`), «Da dove arrivano i soldi delle pensioni?», «Quante persone lavorano per ogni pensionato?», «Quanti beneficiari, per tipo di pensione?»; poi due dettagli chiusi, «Le pensioni nel bilancio dello Stato» e «Chi si avvicina alla pensione: le previsioni di popolazione»; in fondo «Continua» e le altre domande del gruppo [#35; #36]. (selettore: `#pensions-playground`, `#pensions-funding`, `#pensions-workers`, `#pensions-pensioners`, `#pension-state-detail`, `#pension-projections`)
- **PEN-06.** Da 992 px → ogni scheda sta in una colonna sola da 1020 px, centrata: risposta, fila degli anni, grafico, cifre di contorno, interruttore e piede partono tutti dal bordo sinistro del grafico; una scheda su due colonne (risposta e grafico affiancati) è un errore [#35 c.8].

### Controlli

- **PEN-07.** Scheda della spesa: scegliere un anno → cifre e grafico passano a quell'anno; valgono SITO-42…SITO-55 [#35].
- **PEN-08.** Scheda della spesa: scegliere «Rivalutato a oggi» → importi rivalutati, cifra come pubblicata sotto, anni scoperti tratteggiati; confrontare il 1995 col 2023 → confronto rifiutato fra due basi diverse (SITO-48) [#35].
- **PEN-09.** Scheda del finanziamento: toccare una barra o una voce (contributi, fiscalità generale, altre entrate) → la voce scelta ha `aria-pressed="true"` ed entra nell'indirizzo; la cifra grande resta il totale delle entrate dell'anno, e la quota di ogni voce sul totale sta sulla sua barra, con la didascalia «Quote sul totale: calcolo del portale» (una cifra ha un posto solo); la fila degli anni sotto le barre cambia l'anno [#35]. (selettore: `#pensions-funding [data-stage-key]`)
- **PEN-10.** Scheda del finanziamento: leggere il testo → nessun «qui sopra» che nella scheda a due colonne non sia vero; la voce è nominata («la voce “Fiscalità generale”») [#35].
- **PEN-11.** Scheda degli occupati per pensionato: guardarla a 390 px dall'arrivo sul suo bordo → titolo, le due definizioni (occupati da 15 a 64 anni, media dell'anno; pensionati al 31 dicembre, contati una volta), la cifra e il grafico si leggono senza scorrere dentro la scheda; dalla #45 la fila degli anni sta fra la cifra e il grafico (misurato: grafico fra circa 394 e 674 px dal bordo della scheda) [#36; #45].
- **PEN-12.** Stessa scheda, all'apertura → la risposta è «<anno> · <r> · occupati per ogni pensionato · calcolo del portale: occupati ÷ pensionati», con due decimali, sull'ultimo anno che ha tutte e due le serie (con lo snapshot della #36: 2024, 1,46) [#36].
- **PEN-13.** Stessa scheda, scegliere un anno in cui una serie manca (2025, 2006) → sul grafico quell'anno è un buco, non un punto stimato; la risposta scrive «n.d.» con il motivo: per il 2025 i pensionati non ancora pubblicati da Eurostat, per il 2006 la serie degli occupati che parte dal 2009 [#36].
- **PEN-14.** Stessa scheda, sotto il grafico → occupati e pensionati dell'anno scelto, in milioni [#36]. «Metodo e limiti» dice: due rilevazioni diverse; chi lavora e ha già una pensione è in tutti e due i conteggi; gli occupati con più di 64 anni non sono contati; l'interruzione di serie 2018 degli occupati; perché il numero non coincide con la scheda dei beneficiari [#36]. Il limite visibile nel piede, sopra «Metodo e limiti», dice che il rapporto non dice quanto paga ciascun occupato [D36].
- **PEN-15.** Stessa scheda, passare sul 2018 → la linea è tratteggiata sull'interruzione di serie degli occupati e il suggerimento lo dice [#36].
- **PEN-16.** Stessa scheda, confrontare il 2009 col 2024 → il pannello dice «+0,13 occupati per ogni pensionato» e la variazione percentuale (+9,7% con lo snapshot della #36) [#36].
- **PEN-17.** Aprire `?scene=workers&anno=2015` → la pagina scorre alla scheda degli occupati per pensionato, sul 2015 [#36].
- **PEN-18.** Scheda dei beneficiari: sotto il grafico → la riga sul 2017–2019: i beneficiari di vecchiaia calano e quelli di invalidità crescono (le due cifre), con «calcolo del portale», e la frase che Eurostat non segnala un'interruzione di serie in quegli anni e non ne spiega il motivo. Se lo snapshot porta il flag `b` in quegli anni → la linea è tratteggiata e la frase lo dice [#35].
- **PEN-19.** Aprire «Le pensioni nel bilancio dello Stato» → la scheda si disegna all'apertura: la missione «Politiche previdenziali», stanziata e non spesa, con «In euro / In % delle spese finali», «Rivalutato a oggi» e la fila degli anni; il testo dice che è solo la voce del bilancio dello Stato, non il costo di tutte le pensioni [#35; CLAUDE.md].
- **PEN-20.** Aprire «Chi si avvicina alla pensione…» e cambiare «Età» (65, 66, 67 anni) → la serie passa a quell'età; gli anni dopo l'ultimo osservato sono detti previsione Eurostat e la linea lo segna [#35]. (selettore: `#pensions-retirement [data-control="age"]`)
- **PEN-21.** Aprire `?scene=retirement&eta=65&anno=2030` → il dettaglio delle previsioni si apre, sui 65 anni e sul 2030 [#35].
- **PEN-22.** Aprire `?scene=funding&anno=2015&voce=generalGovernment` → la scheda del finanziamento sul 2015 con la fiscalità generale scelta [#35].
- **PEN-23.** Aprire `?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023` → «Rivalutato a oggi» scelto, il 2010 scelto, il confronto 2008 → 2023 evidenziato col suo pannello; la pagina resta in cima perché è la prima scheda [#35].
- **PEN-24.** Premere «Condividi» su ogni scheda → SITO-58 e SITO-59 [#35; #36].
- **PEN-25.** Schede che contano persone (occupati per pensionato, beneficiari, previsioni) → nessun commutatore «Come pubblicato / Rivalutato a oggi»; una riga dice che l'inflazione non le cambia (da confermare).

### Da non vedere mai

- **PEN-26.** Il mazzo di schede, la fila di ancore sotto la prima scheda, l'occhiello «Analisi interattiva» [#35; rev. #24].
- **PEN-27.** Una spiegazione del calo 2017–2019 che la fonte non dà [#35; rev. #24].
- **PEN-28.** Il rapporto occupati/pensionati con un decimale solo, un anno stimato o una linea prolungata nel futuro [#36].
- **PEN-29.** «0» al posto di un anno che manca in una delle due serie [#36].
- **PEN-30.** `?voce=contributions`, `?scene=spend` o altri valori di partenza nell'indirizzo senza che il lettore li abbia scelti [#35 c.8].

## Lavoro (`/lavoro`)

### All'apertura

- **LAV-01.** Aprire la pagina → l'`h1` è «Come cambia il lavoro in Italia?» [#37].
- **LAV-02.** Leggere la prima frase → «Con il governo <nome>, dal T<n> <anno> (il <n-esimo> trimestre, da <mese> a <mese>) al T<n> <anno>, gli occupati sono <quanti> in più (o in meno), i disoccupati <quanti> in più (o in meno) e gli inattivi <quanti> in più (o in meno).», sul governo in carica e fino all'ultimo trimestre pubblicato (con i dati della #34: fino al T2 2026) [#37; #34]. (selettore: `[data-come-va-lead]`)
- **LAV-03.** Prima schermata a 390×844 → nessun comando; sotto la frase la scheda: domanda e risposta sugli occupati, poi il grafico con il nome di ogni pannello, nessuna legenda a colori (il grafico parte a circa 540 px); disoccupati e inattivi come cifre di contorno e i comandi vengono dopo il grafico [#37; D26].
- **LAV-04.** Leggere il titolo della scheda → «Quante persone lavorano, cercano lavoro o non lo cercano?», che dice che cosa mostra il grafico [#37; rev. #24]. «occupati» porta al vocabolario da «Metodo e limiti», nel piede della scheda [#33; D36].

### Controlli

- **LAV-05.** Premere «Dall'inizio di ogni governo» → il grafico mostra le persone in più o in meno rispetto all'ultimo trimestre prima dell'insediamento di ogni governo; «Quante persone» torna ai livelli; la pillola scelta ha `aria-pressed="true"` [#37; pagina]. (selettore: `[data-view="levels"]`, `[data-view="delta"]`)
- **LAV-06.** Cambiare «Evidenzia un governo» → la fascia di quel governo si evidenzia sul grafico [#37]; cifre della scheda (risposta e contorno) e frase in cima passano alle variazioni di quel governo (da confermare). (selettore: `select[data-government]`)
- **LAV-07.** Toccare una fascia del grafico → quel governo si evidenzia, come col menu (da confermare).
- **LAV-08.** Aprire «Apri tutti i valori (<n> trimestri, dal <anno>)» → la tabella scorre dentro il suo riquadro e la didascalia sta sopra, intera, anche a 390 px [#30].
- **LAV-09.** Aprire «Metodo e limiti» → le serie Eurostat col codice, il metodo delle variazioni «durante il governo» detto calcolo del portale, il collegamento alla cronologia ufficiale dei governi [#37; CLAUDE.md]; fuori dal dettaglio, nel piede, «Fonte: Eurostat, indagine sulle forze di lavoro · apri la serie ↗» [D36].
- **LAV-10.** Leggere le cifre delle tessere e della frase a 820 e 1280 px → «324 mila», «804 mila» e simili non vanno mai a capo fra cifra e unità [#35 c.1; #31].

### Da non vedere mai

- **LAV-11.** Comandi fra le tessere e il grafico [#37].
- **LAV-12.** Il titolo di scheda «Serie storica» [rev. #24].
- **LAV-13.** La didascalia di una tabella tagliata a 390 px (come «Il governo di o» su /crescita prima della #30) [#30].

## Regioni (`/regioni`)

### All'apertura

- **REG-01.** Aprire la pagina → l'`h1` è «Quali regioni versano più di quanto ricevono?», con sopra l'occhiello «Conti Pubblici Territoriali · Presidenza del Consiglio» [#40; D9].
- **REG-02.** Leggere la prima frase → «Nel <anno>, <n> territori su 21 (19 regioni più Trento e Bolzano) hanno versato più di quanto hanno ricevuto.» in grassetto, poi «In cima <regione>, con un residuo di +<x> mld €; in fondo <regione>, con −<y> mld €.», per l'anno scelto [#40]. (selettore: `[data-regions-lead]`, `[data-lead="regions-ends"]`)
- **REG-03.** Subito dopo → la definizione del residuo fiscale, detto calcolo del portale sui Conti Pubblici Territoriali (CPT); la definizione si legge anche con JavaScript spento [#40]; «residuo fiscale» porta al vocabolario, in italiano e in inglese [#33; integrazione 903cd4a].
- **REG-04.** Prima schermata a 390×844 → nessun comando prima della frase; il primo è la fila degli anni sotto la risposta della scheda della classifica (D26, a circa 600 px); la classifica parte sotto la frase [#40].
- **REG-05.** A 1280 px → l'apertura del sito su due colonne (occhiello e titolo, frase), allineate in alto entro 8 px [#40; D9].

### Controlli

- **REG-06.** Nella classifica cambiare «Anno» → classifica, frase in cima e cifre passano a quell'anno [#40]. La scelta va nell'indirizzo (`?anno`) [D30]. (selettore: la fila degli anni, `.year-chip[data-year]`, `[data-all-years]`)
- **REG-07.** Guardare la classifica a 390 px → tutti i 21 nomi e tutti i 21 valori sono scritti, col segno e il meno vero; un asse solo per tutte le righe (misurato nella #40: da −20 a +60, tacche ogni 20); le barre corte restano corte, non si allungano per farsi vedere [#40].
- **REG-08.** Toccare una regione nella classifica, sul nome o in un punto qualsiasi della riga → la scheda che segue apre la storia di quella regione e la pagina ci arriva [#40].
- **REG-09.** Sotto la classifica → la riga sul Lazio (i CPT assegnano la spesa per personale, acquisti e investimenti alla regione dove stanno uffici e opere, quindi le sedi centrali dei ministeri a Roma contano come spesa del Lazio), col collegamento alla Guida ai Conti Pubblici Territoriali, paragrafo 5.1, che si apre in una scheda nuova. La riga dice la regola, non quanto pesa [#40].
- **REG-10.** Nella storia di una regione cambiare «Regione», «Anno» o «Mostra» («Residuo» / «Entrate e spese») → grafico, risposta e cifre seguono; i comandi stanno subito sotto il grafico [#40]. (selettore: `#regions-history [data-control="region"]`, la fila degli anni `.year-chip[data-year]`, `[data-regions-show]`)
- **REG-11.** Aprire «Quanto spende lo Stato in ogni regione?» → il grafico nasce all'apertura, con la spesa dello Stato per regione (BDAP); cambiare «Misura» («Per abitante», «In miliardi», «% del PIL») o «Anno» → il grafico segue [#40]. Misura e anno vanno nell'indirizzo (`?misura`, `?anno`) [D30]. (selettore: `#regions-state`, `[data-regions-measure]`, la fila degli anni)
- **REG-12.** Nella spesa dello Stato in miliardi → l'asse si ferma alla regione più alta, non al totale Italia, con tacche intere [#40].
- **REG-13.** Nella spesa dello Stato → una riga avverte che è solo il bilancio dello Stato e non la spesa pubblica totale delle due schede sopra, quindi i grafici non si confrontano (da confermare la frase).
- **REG-14.** Aprire «Tutti i valori in tabella» in una scheda → la tabella scorre dentro il suo riquadro e il piede della scheda resta dentro la scheda [#40 c.6].
- **REG-15.** Aprire «Metodo e limiti» di ogni scheda → il metodo; in quelle della classifica e della storia, la frase sul paragrafo 5.3 della guida CPT: senza correzioni la differenza fra entrate e spese non dà residui fiscali significativi [#40].
- **REG-16.** Fare una scelta, cambiare tema, poi cambiare di nuovo anno → la pagina si è rimontata e ha tenuto le scelte del lettore, rilette dall'indirizzo [D30]; dopo, ogni cambio risponde una volta sola, menu e titoli restano coerenti, la console è pulita [#40 c.5].
- **REG-17.** Cercare i comandi → qui non ci sono «Come pubblicato / Rivalutato a oggi» né «Confronta due anni»; «Condividi» sta nel piede di ogni scheda, le scelte (anno, regione, misura) vanno nell'indirizzo e il link IT/EN le porta; a pagina appena aperta l'indirizzo non ha parametri [#40; D30; D36].

### Da non vedere mai

- **REG-18.** Il pulsante «← Tutte le regioni» o il mazzo di tre domande [#40].
- **REG-19.** Il menu della regione prima della classifica [rev. #24].
- **REG-20.** Una percentuale del residuo fiscale (una grandezza che cambia segno) [brief 4].
- **REG-21.** Un nome o un valore mancante nella classifica a 390 px [#40].
- **REG-22.** Una frase che dice quanto pesa l'effetto delle sedi centrali sul residuo del Lazio [#40].

## Europa (`/europa`)

### All'apertura

- **EUR-01.** Aprire la pagina → l'`h1` è «E rispetto ai francesi? Ai tedeschi?», con sopra l'occhiello «Eurostat · 27 Stati UE» [#40; D9].
- **EUR-02.** Leggere la prima frase → la risposta in grassetto: «Nel <anno> il debito pubblico italiano vale il <p>% del prodotto interno lordo (PIL): il <posizione> valore più alto tra i 27 Stati UE (il più alto: <paese>).», col PIL sciolto la prima volta [#40]. (selettore: `[data-europe-lead]`)
- **EUR-03.** Prima schermata a 390×844 → nessun comando fra il titolo e la risposta; nella scheda della classifica prima la risposta, poi le barre, poi i comandi (misurato nella #40: risposta a 410 px, barre a 803 px) [#40].
- **EUR-04.** In inglese a 390 px → la risposta sta nella prima schermata; le barre possono cominciare sulla piega (misurato: 842 px) [#40].

### Controlli

- **EUR-05.** Cambiare «Che cosa confrontiamo» (13 voci) → classifica, frase in cima e serie storica passano alla voce scelta [#40]. (selettore: `[data-control="metric"]`)
- **EUR-06.** Cambiare «Anno» → la classifica passa a quell'anno [#40]. Se la voce scelta non ha quell'anno, la pagina passa all'ultimo anno comune e lo dice (da confermare la frase). (selettore: `[data-control="year"]`)
- **EUR-07.** Premere una pillola della misura (quota sul PIL, quota sulla spesa, euro per abitante) → classifica e frase passano a quella misura; la pillola scelta ha `aria-pressed="true"` [#40]. (selettore: `[data-europe-unit]`)
- **EUR-08.** Scegliere il debito, la spesa totale o le pensioni → la pillola della quota sulla spesa non si mostra e la nota accanto dice perché [#40]. Se era scelta, la misura torna alla quota sul PIL e la pagina lo dice (da confermare).
- **EUR-09.** Guardare la classifica → nomi e posizioni hanno tutti lo stesso peso; l'Italia si riconosce dal pallino azzurro accanto al nome e dalla fascia della sua riga (`--row-italy`), larga quanto il grafico, nomi compresi [#40].
- **EUR-10.** Guardare la linea tratteggiata → porta il valore UE-27 e lo scarto fra Italia e UE-27; il riquadro della risposta non li ripete [#40].
- **EUR-11.** A classifica chiusa → al massimo cinque righe: Italia, Francia e Germania (i paesi della domanda) e i primi della classifica, nell'ordine vero; una nota dice quanti paesi salta [D22; #40]. Premere «Apri la classifica completa» → i 27 Stati [#31; #40]; il pulsante dice come richiuderla e ha `aria-expanded="true"` (da confermare). (selettore: `[data-expand]`)
- **EUR-12.** Aprire «Tutti i valori in tabella» → la tabella della classifica [CLAUDE.md].
- **EUR-13.** Nella serie storica («Come è cambiato nel tempo», aperta) → le linee dell'Italia e dei paesi scelti; le pastiglie della legenda accendono e spengono la loro linea; «Aggiungi o rimuovi paesi» aggiunge paesi fino a un massimo, oltre il quale le altre caselle si spengono e una nota dice perché (da confermare); «Apri tutti i valori storici» apre la tabella [CLAUDE.md]. (selettore: `[data-toggle-geo]`, `[data-history-geo]`)
- **EUR-14.** Aprire «Metodo e limiti» della classifica → fonte esclusiva Eurostat, con i collegamenti alle tabelle usate [CLAUDE.md].
- **EUR-15.** Fare una scelta e cambiare tema → la pagina si ridisegna e tiene le scelte del lettore, rilette dall'indirizzo [#40; D30].
- **EUR-16.** Leggere le cifre → formato del sito, col meno vero [#40; rev. #24].

### Da non vedere mai

- **EUR-17.** Schede di argomento o comandi fra l'`h1` e la risposta [rev. #24; #40].
- **EUR-18.** Il nome dell'Italia con un peso diverso dagli altri paesi [#40; rev. #24].
- **EUR-19.** La pillola della quota sulla spesa visibile per debito, spesa totale o pensioni [#40].
- **EUR-20.** Il valore UE-27 ripetuto tre volte nella prima schermata [#40].
- **EUR-21.** «primo» usato per dire «migliore»: l'ordine è dal valore più alto al più basso; a classifica aperta la nota dice «Dal valore più alto al più basso, non dal migliore al peggiore.», chiusa dice quali paesi restano e quanti ne salta [AGENTS.md p.3; README DS].

## Crescita (`/crescita`)

### All'apertura

- **CRE-01.** Aprire la pagina → l'`h1` è «Cresciamo quanto gli altri?» [#37].
- **CRE-02.** Leggere la prima frase → «Dal T<n> <anno> al T<n> <anno>, con il governo <nome>, il PIL italiano è cresciuto del <p>%. Nello stesso periodo la media UE-27 è cresciuta del <q>%. Il trimestre di partenza è spiegato fra parentesi («T<n> <anno> (il <n-esimo> trimestre, da <mese> a <mese>)»); se la serie UE-27 finisce in un altro trimestre, la seconda frase è «La media UE-27, fino al T<n> <anno>, …» [D36].» [#37]. (selettore: `[data-come-va-lead]`)
- **CRE-03.** Prima schermata a 390×844 → sotto la frase domanda e risposta della scheda, poi la glossa del PIL, poi il grafico (parte a circa 630 px); nessun comando; la cifra UE-27 viene dopo il grafico [D26] [#37; rev. #24]. «PIL» porta al vocabolario [#33; integrazione 903cd4a].
- **CRE-04.** Leggere il titolo della scheda → «Quanto è cresciuto il PIL dal 2000?», che non ripete la domanda della pagina [#37].

### Controlli

- **CRE-05.** Premere una pastiglia della legenda → la linea di quel paese si spegne o si riaccende; la pastiglia resta in legenda (da confermare). (selettore: `[data-legend] [data-toggle-geo]`)
- **CRE-06.** Cambiare «Evidenzia un governo» → la fascia di quel governo si evidenzia sul grafico [#37]; cifre della scheda (risposta e contorno) e frase in cima passano a quel governo (da confermare).
- **CRE-07.** Toccare una fascia del grafico → quel governo si evidenzia (da confermare).
- **CRE-08.** Aprire «Aggiungi o rimuovi paesi» e spuntare un paese → entra nel grafico e nella legenda, con il colore che ha anche su /europa; oltre il massimo le caselle si spengono e una nota dice perché (da confermare).
- **CRE-09.** Aprire «Apri tutti i valori (…)» → la tabella scorre nel suo riquadro, didascalia sopra e intera a 390 px [#30].
- **CRE-10.** Aprire «Metodo e limiti» → la variazione durante un governo è detta calcolo del portale sull'indice Eurostat [#37; CLAUDE.md]; nel piede «Fonte: Eurostat, conti nazionali trimestrali · apri la serie ↗» [D36].

### Da non vedere mai

- **CRE-11.** La glossa del PIL sotto il grafico [rev. #24].
- **CRE-12.** Comandi prima del grafico [#37].
- **CRE-13.** La cifra dell'indice prima di dire la sua base («2015 = 100») [rev. #24] (da confermare come si legge oggi).

## Pressione fiscale (`/pressione-fiscale`)

### All'apertura

- **PRF-01.** Aprire la pagina → l'`h1` è «Quanto pesano tasse e contributi sul PIL?» [#37].
- **PRF-02.** Leggere la prima frase → «Con il governo <nome> la pressione fiscale è passata dal <a>% del <anno> al <b>% del <anno>: <d> punti percentuali in più (o in meno), con l'articolo che segue la pronuncia (dall’, all’) [D36].», con l'Italia sull'ultimo anno pubblicato per l'Italia (con lo snapshot della #37: 43,1% del 2025), non sull'ultimo anno in comune con la UE-27; segue il confronto con la UE-27 [#37; rev. #24; pagina]. (selettore: `[data-come-va-lead]`)
- **PRF-03.** Prima schermata a 390×844 → domanda e risposta della scheda, poi la glossa della pressione fiscale, poi il grafico (parte a circa 636 px); nessun comando; la cifra UE-27 viene dopo il grafico [D26] [#37]. «pressione fiscale» porta al vocabolario [#33; integrazione 903cd4a].
- **PRF-04.** Leggere il titolo della scheda → «Com'è cambiata la pressione fiscale dal 1995?» [#37].

### Controlli

- **PRF-05.** Legenda, «Evidenzia un governo», fasce del grafico, «Aggiungi o rimuovi paesi», «Apri tutti i valori (…)» e «Metodo e limiti» → si comportano come CRE-05…CRE-10 [#37; #30].
- **PRF-06.** Leggere una variazione della pressione fiscale → è in punti («+1,4 punti» nelle cifre; «1,4 punti percentuali in più» la prima volta, nella frase in testa, D36), non in percentuale [#37; README DS].

### Da non vedere mai

- **PRF-07.** La risposta sul 2024 comune con la UE-27 invece che sull'ultimo anno dell'Italia [rev. #24; #37].
- **PRF-08.** La glossa della pressione fiscale sotto il grafico [rev. #24].

## Le mie tasse (`/le-mie-tasse`)

### All'apertura

- **TAS-01.** Aprire la pagina → l'`h1` è «Dove vanno le mie tasse?» [#38 c.2].
- **TAS-02.** Leggere la prima frase, col reddito di esempio del modulo (30.000 €) → «Con un reddito di 30.000 € paghi circa 7.100 € di IRPEF (stima del portale). Divisa come la spesa dello Stato, la voce più grande è “<voce>”: il <p>%, cioè <e> €.» L'IRPEF viene dagli scaglioni dichiarati nel metodo della pagina, quindi 7.100 € è un valore fisso finché non cambiano; voce, quota ed euro vengono dal rendiconto [#38 c.7; rev. #24]. (selettore: `#tax-answer`)
- **TAS-03.** Prima schermata a 390×844 → la frase, poi il totale dello scontrino in grande, uguale all'IRPEF della frase e nel colore delle risposte (`--primary`), poi le prime tre righe [#38 c.2; #38 c.7].
- **TAS-04.** Sotto i 1200 px → lo scontrino viene prima del modulo; da 1200 px lo scontrino sta a sinistra, modulo e contributi a destra [#38 c.2].
- **TAS-05.** Guardare lo scontrino → le prime cinque righe aperte; le altre otto nel dettaglio «Altre 8 righe dello scontrino», chiuso sotto i 1200 px e aperto da 1200 px accanto al modulo [#38 c.2]. (selettore: `#tax-receipt`, `details.tax-receipt-more`)
- **TAS-06.** Confrontare la frase con lo scontrino → la voce più grande della frase è la prima riga, con la stessa quota e gli stessi euro [#38 c.7].
- **TAS-07.** Sotto lo scontrino → la riga del prestito, fuori dal totale e detta calcolo del portale: «Il bilancio <anno> autorizzava <X> mld € di spese a fronte di <Y> mld € di entrate previste: la differenza si copre con prestiti. Nella stessa proporzione, le spese autorizzate a tuo nome superano la tua IRPEF di circa <Z> € (calcolo del portale).» [#38 c.7]. (selettore: `#tax-borrowed`)

### Controlli

- **TAS-08.** Scrivere un altro reddito in «Reddito imponibile annuo» → frase, totale, righe, riga del prestito e «Lo sapevi?» si aggiornano [#38]. (selettore: `#tax-income`)
- **TAS-09.** Provare 30.000, 50.000, 12.345 e 250.000 € → in ogni caso le righe, in euro interi, sommano esattamente al totale, e il totale è l'IRPEF; per 50.000 € l'IRPEF stimata è 13.700 € [#38 c.7; #38].
- **TAS-10.** Premere «Usa il reddito medio dichiarato (<importo>)» → il reddito diventa quell'importo e tutto si aggiorna [README DS: il pulsante dice che cosa succede; pagina]. (selettore: `#tax-average`)
- **TAS-11.** Correggere a mano «IRPEF stimata: puoi correggerla» → la frase dice «… paghi <X> € di IRPEF, l'importo scritto da te.»; lo scontrino divide quell'importo e le righe sommano a quello; la nota del modulo dice qual era la stima del portale (da confermare) [#38; #38 c.7]. (selettore: `#tax-amount`)
- **TAS-12.** Mettere il reddito a 0 → nessuno scontrino di righe a 0 €: la pagina chiede di scrivere un reddito o l'IRPEF, e la riga del prestito sparisce (da confermare le frasi) [#38 prova lo zero].
- **TAS-13.** Scrivere un reddito oltre il massimo del campo (10.000.000 €) → (da confermare).
- **TAS-14.** Togliere dallo snapshot il dettaglio per missione (`page.route` su `state-account.json`) → frase e scontrino dicono che lo scontrino non si può compilare, invece di restare vuoti o «in caricamento» [#38 c.2].
- **TAS-15.** Toccare una riga dello scontrino → la riga si apre e dice che cosa contiene, col nome ufficiale «Nel rendiconto: “…”»; `aria-expanded` segue; il fuoco resta sulla riga [CLAUDE.md]. (selettore: `[data-mission]`)
- **TAS-16.** Le righe piegate si raggiungono solo a dettaglio «Altre 8 righe» aperto: toccarne una la apre, e il dettaglio resta come l'ha lasciato il lettore (TAS-17), senza aprirsi o chiudersi da solo [#38 c.2].
- **TAS-17.** Aprire o chiudere «Altre 8 righe», poi scrivere un altro reddito → il dettaglio resta come il lettore l'ha lasciato [#38 c.2].
- **TAS-18.** Guardare il riquadro dei contributi → separato dallo scontrino, che riguarda solo l'IRPEF; dice che i contributi vanno all'INPS, non allo Stato [CLAUDE.md; #38 c.7].
- **TAS-19.** Leggere «Lo sapevi?» → parte dalla tua IRPEF: gli interessi sono gli euro della riga del debito pubblico dello scontrino, e la velocità della spesa dice «il bilancio autorizza … di spese al secondo» [#38 c.7].
- **TAS-20.** Premere «Cambia il reddito ↓» e «Fonte e metodo ↓» → la pagina scende al modulo e al metodo [pagina].
- **TAS-21.** Le parole «scaglioni» e «contributi» → portano al vocabolario (SITO-30) [#33; integrazione 903cd4a].

### Da non vedere mai

- **TAS-22.** Righe dello scontrino che non sommano al totale, o un totale diverso dall'IRPEF della frase (per esempio l'IRPEF più il prestito, come l'8.859 € di prima) [#38 c.7].
- **TAS-23.** Il totale dello scontrino nell'inchiostro invece che nel colore delle risposte [#38 c.2; rev. #24].
- **TAS-24.** «lo Stato spende» invece di «il bilancio autorizza» [#38 c.7].
- **TAS-25.** Sotto i 1200 px, il modulo prima dello scontrino [#38 c.2].

## Redditi (`/redditi`)

### All'apertura

- **RED-01.** Aprire la pagina → l'`h1` è «Quanto dichiarano gli italiani, e tu dove ti collochi?» [#38 c.3].
- **RED-02.** Leggere la prima frase → «Nel <anno> hanno dichiarato un reddito <n> milioni di persone. Sotto i 20.000 euro l'anno: <p>% di loro. Sopra i 50.000: <q>%.», senza promesse («Qui vedi come…») [#38 c.3]. (selettore: `[data-income-lead]`)
- **RED-03.** A 390 px, sotto la frase → «Fonte e metodo ↓» e «Dove ti collochi? ↓» su una riga, tutti e due alti 44 px [#38 c.3].
- **RED-04.** Prima schermata a 390×844 → dopo `h1` e frase, il menu «Fascia d'età» sopra la tabella, poi la tabella con l'intestazione e le prime tre fasce. ECCEZIONE DICHIARATA a SITO-01: il menu sta sopra la tabella [#38]. (selettore: `#income-distribution-age`)
- **RED-05.** Sotto i 768 px → la tabella mostra una colonna d'età alla volta; da 768 px la tabella è intera e il menu «Fascia d'età» sparisce [#38 c.3].
- **RED-06.** Sotto i 768 px → «Tocca o clicca una fascia…» sta sotto la tabella [#38 c.3].

### Controlli

- **RED-07.** Cambiare «Fascia d'età» → la tabella mostra la colonna scelta (tutte le età, 0–14, 15–24, 25–44, 45–64, 65 e oltre) [#38 c.3].
- **RED-08.** Toccare una fascia della tabella → si apre la riga dei valori dettagliati; con una colonna sola, la colonna resta larga (misurato: 246 px) e non si stringe [#38 c.3]. Toccarla di nuovo o chiuderla → la riga si chiude e il fuoco torna sul pulsante della fascia (da confermare). (selettore: `.income-band-button[data-income-row]`)
- **RED-09.** Premere «Mostra tutte le 34 classi MEF» → la tabella passa dalle 9 fasce riassuntive alle 34 classi ufficiali, coi loro nomi; il pulsante ha `aria-pressed="true"`; premerlo di nuovo torna alle 9 fasce [CLAUDE.md; #38]. (selettore: `#income-detail`)
- **RED-10.** Scrivere un reddito, scegliere con chi confrontarsi e premere «Confronta →» → il risultato è un intervallo («<a>–<b>%») di contribuenti che dichiarano meno, mai un punto solo interpolato dentro una classe; si vede il nome ufficiale della classe MEF in cui cade il reddito e quanti contribuenti entrano nel confronto; la posizione sulla barra è detta calcolo del portale [CLAUDE.md; AGENTS.md p.3; #38]. (selettore: `#income-form`, `#income-amount`, `#income-age`, `#income-submit`, `#income-result`)
- **RED-11.** Scegliere una fascia d'età nel confronto → il risultato si riferisce a quella fascia; sotto una riga dà anche il confronto con tutta Italia (da confermare).
- **RED-12.** Premere «Confronta →» col campo vuoto o non numerico → un messaggio d'errore (`role="alert"`) e nessun risultato (da confermare la frase).
- **RED-13.** Reddito 0 o negativo → accettato, con il suo intervallo (da confermare).
- **RED-14.** Reddito molto alto (10.000.000 €) → cade nell'ultima classe ufficiale e l'intervallo lo dice, senza stime oltre la fonte (da confermare).
- **RED-15.** Scrivere cifra per cifra → il risultato si aggiorna dopo una breve pausa, non a ogni tasto (da confermare).
- **RED-16.** Aprire i dettagli del metodo («Un intervallo, non una posizione inventata», «Come trattiamo le celle non pubblicate?», …) → si aprono e si chiudono [pagina].

### Da non vedere mai

- **RED-17.** Una sola percentuale al posto dell'intervallo [CLAUDE.md; AGENTS.md p.3].
- **RED-18.** Il menu «Fascia d'età» visibile da 768 px in su [#38 c.3].
- **RED-19.** La colonna scelta che si stringe quando si apre una fascia [#38 c.3].
- **RED-20.** Ventuno pulsanti-cella nella prima schermata a 390 px [#38].
- **RED-21.** I nomi ufficiali delle classi MEF sostituiti o nascosti [#38; CLAUDE.md].

## Ricchezza (`/ricchezza`)

### All'apertura

- **RIC-01.** Aprire la pagina → l'`h1` è «Quanto sono ricche le famiglie italiane?» [#39].
- **RIC-02.** Leggere la prima frase → «Nel <periodo> la famiglia italiana di mezzo possiede <X> € fra casa, conti e titoli, tolti i debiti. È il patrimonio mediano (metà delle famiglie ha di meno, metà di più).»; le quote del 10% più ricco e della metà meno ricca sono la risposta e le barre della prima scheda (D27); con la mediana spiegata fra parentesi e nessuna promessa [#39; AGENTS.md p.4]. Le cifre vengono dallo snapshot aggiornato dalla #34 (2026, primo trimestre), le parole dalla #39 (da confermare all'unione). (selettore: `[data-wealth-lead]`)
- **RIC-03.** Prima schermata a 390×844 → `h1`, frase e cifra della prima scheda (la quota del 10% più ricco) prima di qualunque comando; la fila degli anni viene sopra le barre [#39].
- **RIC-04.** Scorrere la pagina → tre domande in vista, in quest'ordine: come è divisa la ricchezza fra le fasce, «Dove si colloca la tua famiglia nella classifica?», «Com'è fatta questa ricchezza?»; poi un dettaglio chiuso, «Altre 5 domande sulla ricchezza»; in fondo «Continua» e le altre domande del gruppo [#39]. (selettore: `#wealth-playground`, `#wealth-locator`, `#wealth-composizione`, `#wealth-more`)

### Controlli

- **RIC-05.** Nella prima scheda toccare una barra o il suo pulsante → la cifra grande diventa la quota di quella fascia; cambiare anno → barre e cifra passano a quell'anno [#39].
- **RIC-06.** Confrontare la barra del 10% più ricco con la risposta della prima scheda → la stessa quota (le barre si misurano sul patrimonio di tutte le famiglie: 60,6% e 60,6%, non 60,7%) [#39], anche quando la libreria dei grafici arriva dopo la scheda (il test la ritarda di 800 ms). Era un DIFETTO NOTO, corretto con la #45.
- **RIC-07.** Scegliere un anno in cui una fascia manca → la fascia che manca non fa diventare le altre un nuovo cento per cento, e la scheda lo dice [#39].
- **RIC-08.** Guardare «Dove si colloca…» all'apertura → con lo snapshot della #34 le soglie ufficiali dei decili ci sono e la scheda risponde [#34]. Il campo parte dal patrimonio mediano, scritto col punto delle migliaia («178.262») (da confermare); il pulsante «Usa il patrimonio mediano (<X> €)» scrive la mediana nel campo e la scheda risponde [README DS: il pulsante dice che cosa succede]. (selettore: `#wealth-amount`, `#wealth-median`)
- **RIC-09.** Scrivere un patrimonio fra due soglie (per esempio 500.000 €) → la posizione, detta con «circa» ed etichettata come stima del portale sulle soglie della Banca d'Italia [CLAUDE.md; #39]. (selettore: `#wealth-placement-headline`)
- **RIC-10.** Scrivere un patrimonio sotto la prima soglia pubblicata o sopra l'ultima → nessuna posizione più fine di quella che le soglie permettono: la scheda dice solo che la famiglia sta sotto o sopra, e che i dati pubblici non distinguono di più [CLAUDE.md; AGENTS.md p.3] (da confermare le frasi).
- **RIC-11.** Svuotare il campo → nessuna posizione; la scheda chiede di scrivere un importo (da confermare).
- **RIC-12.** Aprire «E senza contare la casa?» → la risposta usa le medie ufficiali della fascia e dice che una classifica ufficiale senza la casa non esiste [CLAUDE.md].
- **RIC-13.** Aprire «Come stimiamo la posizione» → il metodo; la scheda resta come pubblicata, quindi «Rivalutato a oggi» delle altre schede non la cambia [#39].
- **RIC-14.** Nella scheda «Com'è fatta questa ricchezza?» scegliere una fascia, «Confronta le fasce», una voce o un anno → grafico e cifre seguono; negli importi vale «Rivalutato a oggi» [#39].
- **RIC-15.** Aprire «Altre 5 domande sulla ricchezza» → le cinque schede si disegnano all'apertura, in quest'ordine: «Com'è cambiata nel tempo?», «Quanto è lontana la cima?», «E se le case valessero di più?», «Chi fatica a pagare la casa?», «Quanto c'è su conti e depositi?» [#39].
- **RIC-16.** In «Com'è cambiata nel tempo?» cambiare misura (mediana, media, totale) sotto il grafico → la serie cambia; con «Rivalutato a oggi» scelto la serie è rivalutata [#39]. «la famiglia di mezzo» e «media» portano al vocabolario [integrazione 903cd4a].
- **RIC-17.** In «E se le case valessero di più?» cambiare il rincaro (10, 20, 30%) → la simulazione cambia ed è detta simulazione del portale [#39; pagina].
- **RIC-18.** Aprire `/ricchezza?scene=conti&misura=d10&anno=2020` o `?scene=quanto&misura=total&anno=2015` → il dettaglio si apre e la pagina porta alla scheda (a circa 96 px dal bordo), con misura e anno scelti [#39]. Era un DIFETTO NOTO, corretto con la #45.
- **RIC-19.** Su una pagina appena aperta premere EN → nessun parametro nell'indirizzo (niente `?scene=distribuzione&anno=…&voce=d10`) e la pagina inglese resta in cima [integrazione 0faf054; #39].
- **RIC-20.** Premere «Condividi» su una scheda → SITO-58 e SITO-59 [#39].

### Da non vedere mai

- **RIC-21.** «Qui puoi vedere…» nella frase in cima [#39].
- **RIC-22.** Più di tre domande in vista fuori dal dettaglio «Altre 5 domande» [#39; rev. #24].
- **RIC-23.** La barra del 10% più ricco con una quota diversa dalla risposta della prima scheda, a ogni larghezza e nei due temi, anche con i grafici in ritardo [#39; D29]. Era un DIFETTO NOTO, corretto con la #45.
- **RIC-24.** Il comando «Come pubblicato / Rivalutato a oggi» in cima, il mazzo o l'esploratore «Una domanda alla volta» [#39].
- **RIC-25.** Una posizione precisa sotto la prima soglia o sopra l'ultima, o una posizione senza «circa» fra due soglie [CLAUDE.md; AGENTS.md p.3].
- **RIC-26.** «mediana» o «media» senza la spiegazione fra parentesi la prima volta [AGENTS.md p.4].

## Catalogo (`/catalogo`)

### All'apertura

- **CAT-01.** Aprire la pagina → l'`h1` è «Quali dati pubblica il MEF?»; la pagina non sta nei gruppi del menu e ci si arriva dal piè di pagina e dal link «Catalogo dei dati» [#38 c.4; CLAUDE.md]. ECCEZIONE a SITO-01: non c'è una domanda del menu da confrontare.
- **CAT-02.** Subito sotto il titolo → i conteggi dello snapshot, «<n> pubblicazioni del Ministero dell'Economia e delle Finanze (MEF) · <n> famiglie di dati · <n> temi» (con lo snapshot della #34: 3.660 pubblicazioni), poi una frase che apre con la risposta in cifre (la quota delle pubblicazioni sui conti dello Stato, dai temi dello snapshot; con lo snapshot della #34: 59%) e spiega che cos'è una famiglia e che cosa aggiunge il portale [#38 c.4; #34; D33]. (selettore: `#dataset-count`, `#family-count`, `#theme-count`, `#catalog-answer`)
- **CAT-03.** Prima schermata a 390×844 → titolo, conteggi e frase prima della ricerca; temi, contenuto e copertura sono chiusi nel dettaglio «Filtra per tema, contenuto e copertura» [#38 c.4].

### Controlli

- **CAT-04.** Scrivere nella ricerca → le schede si filtrano e la riga dei risultati dice quante sono, con il contatore concordato [pagina; AGENTS.md p.4]. (selettore: `#search`, `#result-count`, `#result-label`)
- **CAT-05.** Cercare una parola che non c'è → «Nessuna pubblicazione trovata» con il suggerimento di allargare la ricerca [pagina]. (selettore: `#empty-state`)
- **CAT-06.** Premere ⌘K (Ctrl+K su Windows e Linux) → il fuoco va nella ricerca (da confermare).
- **CAT-07.** Aprire «Filtra per tema, contenuto e copertura» e toccare un tema o scegliere un contenuto, un tema MEF o una copertura → i risultati si filtrano [#38 c.4]. (selettore: `details.catalog-filters`, `#theme-strip`, `#content-filter`, `#theme-filter`, `#cadence-filter`)
- **CAT-08.** Premere «Azzera filtri» → ricerca e filtri si svuotano e tornano tutti i risultati [#38]. (selettore: `#reset-filters`)
- **CAT-09.** Premere «Pubblicazioni» o «Famiglie» → il catalogo passa da un livello all'altro; conteggi ed etichette seguono; la pillola scelta ha `aria-pressed="true"` [pagina]. (selettore: `[data-mode]`)
- **CAT-10.** Aprire «Famiglie e pubblicazioni: cosa cambia» → la spiegazione dei due livelli [pagina].
- **CAT-11.** Premere una scheda di famiglia o «Apri la scheda ↗» → si apre una finestra con il dettaglio (titolo e descrizione del MEF, i file); dentro, una pubblicazione apre la sua scheda; la finestra si chiude con la × o con Esc (da confermare). (selettore: `#dataset-dialog`)
- **CAT-12.** Premere «Mostra altre …» → arrivano altre schede; con una sola rimasta il pulsante lo dice al singolare [pagina; AGENTS.md p.4]. (selettore: `#load-more`)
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
- **VOC-13.** Esempio del versato: muovere il cursore dell'anno → la cifra grande è il versato in Tesoreria ogni 100 € accertati; le barre danno accertato, riscosso e versato ogni 100 €, con le stesse somme di /previsto-e-speso (lì il versato sta in «Metodo e limiti» della scheda delle entrate) [#33; 8a2dacd].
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

- **VIA-01.** Aprire la pagina → l'`h1` è «Quanto ci costa ogni euro che spendiamo?»; nel menu la pagina sta nel gruppo «Dove ti collochi?», accanto a Le mie tasse [#30].
- **VIA-02.** Leggere la prima frase → apre, in grassetto, con la risposta: di 100 € che costa il lavoro di chi guadagna lo stipendio medio, quanti arrivano nel carrello (con lo snapshot della #30: 45); poi dove vanno gli altri (contributi, imposte sul reddito, IVA e accise) e lo stipendio medio lordo dell'ultimo anno [#30; D33]. (selettore: `[data-euro-lead]`)
- **VIA-03.** Guardare la pagina → il lettore non deve scrivere nulla: un'unità sola (100 € di costo del lavoro), un comando solo («Chi lavora») e l'ultimo anno pubblicato [#30].
- **VIA-04.** Guardare le cinque schede → ognuna è la scheda condivisa del sito: la domanda, la risposta (che cosa misura e l'anno, la cifra, una nota), la figura, le cifre di contorno (o la scoperta in un riquadro), il piede «Metodo e limiti · Fonte … ↗ · Condividi»; ogni calcolo del portale è etichettato sulla scheda [#30; D26; D36].

### Controlli

- **VIA-05.** Premere una scelta di «Chi lavora» (stipendio basso, medio, alto; famiglia monoreddito con due figli) → le cifre passano a quel caso e la scelta ha `aria-pressed="true"`; all'apertura è scelto lo stipendio medio [#30]. Quali schede cambiano, e se cambia anche la frase in cima (da confermare). (selettore: `button[data-case]`)
- **VIA-06.** Prima scheda, «Dove finiscono 100 euro del tuo lavoro?» → le 100 monete e la risposta «N su 100»; sotto, nelle cifre di contorno, la scoperta (quante monete escono prima della busta paga, quanto deve costare il lavoro per mettere 1 € nel carrello); il piede dice che è un calcolo del portale e che IVA e accise sono una stima; le monete che restano a te hanno il colore della risposta [#30].
- **VIA-07.** Premere «Guarda il viaggio» → le monete si muovono passo per passo, con una didascalia che dice il passo (da confermare; e con `prefers-reduced-motion` da confermare). (selettore: `[data-play]`)
- **VIA-08.** Aprire «Lo scontrino in euro» e «Il giorno di liberazione» → si aprono lo scontrino in euro e il giorno di liberazione del caso scelto [#30].
- **VIA-09.** Seconda scheda, «Con 100 euro del tuo lavoro, quanto finisce nel carrello?» → i carrelli, in ordine decrescente, dall'alto, da quello in cui arriva di più (pane e latte) a quello in cui arriva meno (benzina); la cifra di contorno dice che contributi e imposte pesano uguale in ogni carrello e cambiano solo IVA e accise; «Apri tutti i valori» apre la tabella, il metodo sta in «Metodo e limiti» [#30; D26].
- **VIA-10.** Terza scheda, «In un litro di benzina, quante tasse ci sono?» → le tasse sul prezzo del litro (euro e percentuale) e la parte che è IVA pagata sull'accisa; il piede della scheda dice che accisa e IVA le divide il portale con l'aliquota di legge [#30; D26].
- **VIA-11.** Aprire «Dal 2005 a oggi, anno per anno» e toccare un anno sul grafico → il litro disegnato sopra passa a quell'anno; l'ultima settimana del Bollettino è la cifra di contorno della scheda, la tabella sta nell'«apri» [#30; D26].
- **VIA-12.** Quarta scheda, «Dal 2002 a oggi è cambiato qualcosa?» → quanto arrivava nel carrello nel primo e nell'ultimo anno; nella cifra di contorno la distanza fra stipendio basso e alto; nel piede «Calcolo del portale su dati Eurostat» e da quando Eurostat calcola in un altro modo; «Metodo e limiti» spiega il cambio di modello (OCSE fino al 2023, JRC/EUROMOD dal 2024, linea tratteggiata sul grafico); «Apri tutti i valori» apre la tabella [#30; D26].
- **VIA-13.** Quinta scheda, «Che fine hanno fatto 1.000 euro del 2002?» → la risposta: quanto valgono in BTP tolte le tasse; nelle cifre di contorno sotto il materasso (1.000 €), quanti ne servono per le stesse cose e le tasse pagate; la scoperta sulle tasse pagate sugli interessi; «Apri il conto, anno per anno» apre grafico, anni in cui il BTP ha reso meno dell'inflazione e tabella; le aliquote sugli interessi stanno in «Metodo e limiti» [#30; D26].
- **VIA-14.** Aprire «Le aliquote di legge e i dati della pagina» in fondo e «Metodo e limiti» delle schede → che cosa viene dalla fonte e che cosa è calcolo del portale; ogni aliquota con la sua norma e il link al testo ufficiale, su Normattiva (nella versione in vigore al 31 dicembre 2025) o su EUR-Lex [#30].
- **VIA-15.** Aprire tutti gli «apri» a 390 px, chiaro e scuro → nessuno scorrimento orizzontale, nessuna didascalia tagliata [#30].
- **VIA-16.** Premere EN dopo una scelta di «Chi lavora» → la scelta sta nell'indirizzo (`?profilo=`) e la pagina inglese riparte da quella scelta; tornare allo stipendio medio toglie il parametro [#30; D30] (da confermare).

### Da non vedere mai

- **VIA-17.** Un modulo da compilare o un campo in cui scrivere [#30].
- **VIA-18.** Il gasolio in qualunque scheda [#30].
- **VIA-19.** «a tempo pieno» nella definizione dello stipendio medio [#30].
- **VIA-20.** Cifre da quattro numeri senza il punto delle migliaia («1962 €») o separate da «€» su due righe [#30; integrazione 162603a].
- **VIA-21.** L'indicazione ↔ del trascinamento sui grafici della pagina [#30].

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
- SITO-56: la riga delle schede che contano persone.
- SITO-57: `?euro=oggi` non passa alle altre pagine.
- HOME-06: l'ordine delle cinque schede del carosello.
- HOME-10: frecce disattivate agli estremi.
- HOME-12: ← e → muovono il carosello solo col fuoco sulla fila.
- HOME-16: una scheda senza snapshot resta con domanda e fonte.
- HOME-17: il suggerimento del piccolo grafico nel formato del sito.
- HOME-28: «Torna all'elenco» riporta l'elenco.
- PES-11: le etichette dei collegamenti alle pubblicazioni BDAP.
- DEB-13: il saldo primario detto a parole («in rosso», «in attivo»).
- DEB-18: «Condividi» sulla scheda degli interessi.
- PEN-25: la riga delle schede che contano persone.
- LAV-06, CRE-06: tessere e frase in cima seguono il governo scelto.
- LAV-07, CRE-07: il tocco su una fascia evidenzia il governo.
- REG-13: la frase che avverte che la spesa dello Stato non si confronta con le schede sopra.
- EUR-06: il passaggio automatico all'ultimo anno comune, con l'avviso.
- EUR-08: la misura che torna alla quota sul PIL, con l'avviso.
- EUR-11: il testo per richiudere la classifica e `aria-expanded`.
- EUR-13, CRE-08: il limite di paesi nella scelta e la nota che lo dice.
- CRE-05: le pastiglie della legenda spengono e riaccendono le linee.
- CRE-13: come si legge oggi la cifra dell'indice rispetto alla sua base.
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
- CAT-06: ⌘K o Ctrl+K porta alla ricerca.
- CAT-11: la finestra del catalogo si chiude con × o Esc.
- VOC-14: l'esempio riaperto resta com'era.
- VOC-15: la frase quando i dati di un esempio non arrivano.
- VIA-05: quali schede cambiano con «Chi lavora», e se cambia la frase in cima.
- VIA-07: «Guarda il viaggio» e `prefers-reduced-motion`.
- VIA-16: la scelta di «Chi lavora» passa alla pagina inglese con `?profilo=`.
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
