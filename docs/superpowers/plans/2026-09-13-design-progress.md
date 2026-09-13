# Avanzamento del goal design

Il goal completo resta il piano `2026-09-13-riordino-design-pr24.md`.
Questo registro distingue implementazione verificata e lavoro residuo; non è il report finale.

## Consegna finale del 13 settembre

Implementazione e documento prima/dopo verificati sul codice `9ee184e`.
La [consegna](../../design-before-after.md) riporta artefatti, copertura e limiti:
162 coppie iniziali, 27 coppie storiche/link, 48 prove solo dopo, 876 PNG.
HTML controllato nelle 162 combinazioni; PDF di 1.112 pagine con copertura e
segnalibri verificati, pannelli renderizzati controllati a campione.
Check locale, build, traduzioni e verifiche remote del codice superati.
Restano il merge dell'utente e la verifica successiva; il rallentamento Vercel
richiede accesso al deployment protetto per una misura attendibile.
Questa sezione sostituisce gli stati provvisori dello storico sottostante.

## Priorità di prodotto confermata dall'utente

Il sito deve essere prima di tutto facile da usare, piacevole e capace di suscitare
curiosità su come siamo messi. UI e UX si valutano su questo risultato, non sulla
perfezione formale o sul numero di controlli esposti. Risposta immediata, poche azioni
chiare, cambiamenti comprensibili e dettagli accessibili quando servono. Invitare a
provare anni, misure e confronti con interazioni semplici e reversibili; evitare
decorazioni o animazioni che rallentano la lettura e la risposta dei grafici.

L'utente segnala lentezza percepita sul deployment Vercel e insoddisfazione per il
selettore anni: sono osservazioni da verificare, non miglioramenti già acquisiti.
Misurare caricamento e interazioni prima/dopo in condizioni confrontabili; rivedere
la gerarchia del selettore per ridurre ingombro e complessità mantenendo accessibilità
e accesso allo storico. La correttezza dei dati resta un requisito.

## Stato e ripresa

Delega autorizzata esplicitamente dall’utente durante questo goal: usare, se utili,
subagenti per pagina con il modello più leggero e istruzioni meccaniche precise.
Per Redditi e Catalogo sono stati usati due worker gpt-5.6-luna, ragionamento low,
contesto isolato e file assegnati. Scelte di prodotto, integrazione, revisione e
verifiche restano al coordinatore; nessun commit/push delegato.

Misura iniziale del grafo JS compilato a 8cad3a7, browser locale senza cache né
throttling: Europa 31 richieste/1.768.655 byte decodificati, Redditi 30/605.001,
Catalogo 28/578.650. Evidenza `performance-startup-8cad3a7.json` nel checkout
principale. Includeva moduli di pagine non visitate; il blocco caricamento descritto
in fondo corregge questo costo, con una nuova misura prima/dopo a partire da 1ff37b7.
Queste misure non sono Core Web Vitals né una verifica del deployment Vercel.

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

## Blocco inflazione delle tre pagine PR

Le schede pensionistiche statali e interessi hanno il comando locale collegato allo stato
della pagina. Le scene con importi in euro dichiarano il valore nominale accanto alla
rivalutazione, ISTAT NIC e anno base; le somme e simulazioni sono etichettate come calcoli.
Gli anni precedenti all'indice restano selezionabili e nominali: linea tratteggiata separata
dal segmento rivalutato, barra di finanziamento con tratteggio. Il confronto rifiuta basi
monetarie diverse; quote e conteggi restano invariati. Cache-buster 204.

Regressioni browser: prima mancava il comando nelle due schede statiche e il 2000 veniva
sostituito da un anno coperto. `scripts/check-inflation-browser.ts` verifica entrambe,
il ritorno al nominale, i confronti misti e l'invarianza delle quote/conteggi. Accetta
DESIGN_ORIGIN, DESIGN_WIDTH, DESIGN_THEME e DESIGN_LANGUAGE (it/en).
Esecuzione riuscita in tutte le 12 combinazioni delle tre larghezze, due temi e IT/EN.
`npm run check`: 175 test verdi; build: 99 asset; traduzioni mancanti: nessuna.
Le 48 catture in `output/design-before-after/qa-inflation/` sono QA intermedio, non il dopo
finale. Le verifiche visive campionate mostrano tratteggio e controllo sulla card scura;
restano da correggere geometria, cifra/unità e disposizione complessiva.

## Blocco tab e geometria del playground

Il blocco successivo porta Misura alle tab condivise per stock del debito, patrimonio
e depositi (tutte e quattro le opzioni). Stato URL, anno e focus sono conservati; frecce
e Tab restano utilizzabili. Le tab seguono il grafico nel DOM mobile e stanno nella colonna
della risposta sul desktop. Il fallback di una misura non valida della ricchezza è Mediana.

Le schede del playground usano il ruolo card-question, metriche secondarie in righe e
metodo espandibile con fonti sempre visibili. Desktop: 34/66, piede a sinistra e tela larga
quanto la colonna, altezza da 360 fino a 720 px secondo lo spazio. Il limite superiore evita
grafici sproporzionati quando si espandono note lunghe. Il contenimento dimensionale
impedisce all'SVG di determinare l'altezza della griglia. Mobile/tablet restano 240/300 px;
composizioni e barre categoriali mantengono le rispettive altezze. Cache-buster 205.

`check-design-browser.ts` copre anche le quattro misure dei depositi, bersagli da 44 px,
focus, tastiera, apertura del metodo e resize mobile/desktop con dimensioni SVG coerenti
e stabili. Catture intermedie: `output/design-before-after/qa-tabs/`, 36 combinazioni.
Le verifiche visive restano campionate e non sostituiscono la matrice finale di tutte le pagine.
Verifiche: check verde (175 test), build (99 asset), traduzioni mancanti nessuna. Browser:
quattro scene per tutte le sei combinazioni larghezza/tema, con passaggio IT/EN, URL,
tastiera, focus, metodo e resize; nessun errore di esecuzione. Inflazione riverificata
su 390 px, tema scuro, inglese dopo il cambio di layout.

## Lavoro residuo, nell'ordine del piano

### Anni e confronto implementati

`chart-controls.ts` mantiene tre anni recenti e accesso a tutti gli anni. Il pannello
mobile è un dialog modale; il desktop usa un popover nativo nel livello superiore del
browser, per non essere tagliato dai contenitori dei grafici. Esc, Chiudi e resize
restituiscono il focus al comando di apertura. Sulle serie storiche sono disponibili
Confronta, Da/A e uscita esplicita; il trascinamento e Maiusc+frecce restano scorciatoie.
I due estremi devono essere anni distinti e disponibili. Le composizioni delle tre
pagine PR usano lo stesso selettore senza proporre un confronto temporale inesistente.

I confronti sono salvati con `da.<id-grafico>[.<scena>]` e `a.<id-grafico>[.<scena>]`, usando
anni effettivi invece di indici. Le coppie di grafici diversi non si sovrascrivono; anno,
misura e lingua mantengono il confronto. Parametri invalidi o anni non disponibili lo
annullano. Preservare questi identificatori o introdurre alias durante il riordino.

Regressioni: contratto URL in `test/chart-state.test.ts`; browser in
`scripts/check-year-controls-browser.ts` (DESIGN_ORIGIN, DESIGN_WIDTH, DESIGN_THEME).
Copre tre serie, sei composizioni, apertura/chiusura, selezione, focus, resize, round trip
e cambio IT/EN sulle serie. Catture intermedie di pannello e confronto in
`output/design-before-after/qa-years/`: 24 immagini, tre viewport, due temi, IT/EN.
La prima prova desktop mostrava un pannello ritagliato: corretto con Popover API e
verificato sul render. Cache-buster 206, 100 asset nella build, check verde (176 test).
Verifica browser riuscita nelle sei combinazioni larghezza/tema; prova touch aggiuntiva
a 390 px in tema scuro. Anche le regressioni precedenti di misura, resize e inflazione
continuano a passare. Le verifiche complete delle altre pagine restano nel perimetro finale.

### Pensioni e revisione UX dei controlli

Pensioni apre con costo ESSPROS e andamento. Finanziamento della protezione sociale
e beneficiari per prestazione sono sezioni persistenti; missione statale 025 e
proiezioni sono dettagli espandibili. Link scene, anchor e confronto delle proiezioni
aprono le destinazioni equivalenti. Ogni sezione conserva anno e selezione propri;
il cambio lingua cattura la scheda interessata, senza sostituire la risposta iniziale.
Le note distinguono protezione sociale/pensioni e prestazioni/persone uniche.

`mountPlayground` supporta scene fisse e chiavi URL dei grafici indipendenti dai nuovi
id DOM. Le sezioni chiuse non inizializzano tele a dimensione zero. Le interazioni di
una scheda aggiornano quella sola; tema e inflazione aggiornano lo stato condiviso.
Tolto anche il secondo setOption identico che ridisegnava la banda di confronto a ogni
render completo di una serie. Il confronto autonomo continua ad aggiornare la banda.

Dopo il feedback dell'utente, anni recenti e Tutti gli anni seguono il grafico;
la selezione recente è sottolineata, Confronta è un'azione secondaria e apre Da/A.
Anche la chiusura della sintesi del confronto ha un bersaglio di 44×44 px.
I pannelli completi mantengono dialog/popover e ritorno del focus.

Profilo locale prima/dopo delle ottimizzazioni, sugli stessi dati a 390 px: 20 cambi
d'anno da tastiera passano da 100 setOption su tre grafici a 20 sul solo grafico
interessato. Mediana del gestore sincrono 7,8 → 2,1 ms; massimo 13,5 → 4,5 ms.
È una singola prova locale, non una misura INP sul campo o un confronto di caricamento.
Evidenze e driver in `output/design-before-after/performance-before.json`,
`performance-after.json`, `profile-interactions.mjs` nel checkout principale.
La preview Vercel di 890ed24 reindirizza al login: la lentezza percepita dall'utente
non è stata riprodotta sul deployment e rimane da verificare sul sito accessibile.
Il profilo delle risorse rileva inoltre che Pensioni carica anche home.js, wealth.js
e analyses.js attraverso gli import condivisi: approfondire il caricamento iniziale
durante il riordino, prima di attribuire la lentezza al solo rendering dei grafici.

Browser: ordine, risposta nel primo schermo, schede indipendenti senza mutazioni
estranee, scene/anchor precedenti e IT/EN verificati da `check-pensions-order-browser.ts`
alle tre larghezze nei due temi. Stessa matrice per anni/confronto, con touch a 390 px;
inflazione nelle 12 combinazioni larghezza/tema/lingua. Check locale: 176 test verdi;
build: 100 asset; nessuna chiave di traduzione mancante. Cache-buster 207.
Catture intermedie aggiornate in `qa-pensions/`, 12 combinazioni con primo schermo,
pagina completa e dettagli aperti. Il report finale delle 13 pagine rimane da produrre.

### Debito riordinato

Stock e andamento aprono la pagina, con la risposta nel primo schermo. Forma,
Detentori e Durata condividono un contenitore con tab accessibili; solo la lettura
scelta è visibile e inizializza il grafico. Lo stock resta indipendente. L'anno della
composizione passa alla lettura successiva, con fallback all'ultimo disponibile.
Le tre categorie della Forma sono disgiunte e ricostruiscono lo stock (identità
già verificata sui dati da `test/debt.test.ts`): barra al 100%, tutte le voci e fonti
conservate. Detentori e durata mantengono le barre categoriali.

Gli interessi hanno una sintesi dell'ultimo anno BDAP, una miniatura e un comando
di rivalutazione. La serie completa, il saldo primario e le note restano nel dettaglio
espandibile; i link a #interest-chart lo aprono. Il primo caricamento non disegna
la serie nascosta. Selezionarne un anno non ridisegna la miniatura; quest'ultima
registra un solo ResizeObserver per istanza invece di accumularlo a ogni render.
Le nuove superfici rendono esplicito il perimetro dell'amministrazione centrale.

Corrette due regressioni durante la verifica: i vecchi link con scena e anchor del
playground unico ora raggiungono la sezione equivalente (anche Pensioni); il passaggio
casuale del mouse su una card durante lo scorrimento verso il cambio lingua non
sostituisce più la scena selezionata. La scelta è attivata da click/focus o dal cambio
d'anno nel grafico. Corretti contrasto degli anni nella card scura e tipografia della
sintesi degli interessi. Cache-buster 208.

Verificati ordine e vecchi collegamenti di Debito/Pensioni, composizione, anni e
confronto alle tre larghezze nei due temi, con cambio IT/EN. Inflazione riverificata
nelle 12 combinazioni larghezza/tema/lingua. Nuovo driver:
`scripts/check-debt-order-browser.ts`. Catture intermedie in `qa-debt/`: 12 combinazioni,
primo schermo, pagina completa, tre composizioni e interessi aperti. Queste catture
non sostituiscono il report finale. Check locale: 176 test verdi.

### Ricchezza riordinata

Mediana e andamento aprono la pagina; Mediana, Media e Totale restano tab della
stessa risposta. Il calcolatore segue la risposta generale, conservando soglie,
interpolazione dichiarata, estremi e spiegazione della media senza immobili.
Quattro scene sono sezioni persistenti: patrimonio, composizione, distribuzione e
simulazione. Distanza, costi della casa e depositi sono in “Altre 3 domande”. La scelta
adatta il mockup alle sette scene effettive e alla richiesta successiva di mediana prima.

Ogni sezione ha stato indipendente e conserva le chiavi URL dei confronti precedenti.
I vecchi anchor del playground sono tradotti nella sezione equivalente; le espansioni
si aprono e il salto è immediato, evitando lo scorrimento animato di oltre un secondo.
Anche l'anchor diretto, senza parametro scene, conserva la destinazione al cambio lingua.
Metodo e limiti rimangono espandibili anche nelle tre domande già dentro un details.

Compattati testi ripetuti, occhiello e piede. Timeline desktop adattiva; barre
categoriali con 64 px per riga su desktop, 52 px alle larghezze inferiori, più margini
della tela. La simulazione ha righe desktop da almeno 80 px e scala monetaria fissa.
Queste altezze seguono il numero di categorie; non dipendono dall'espansione delle note.

Corrette regressioni sui dati mancanti: la nota di stima resta presente anche senza
medie di gruppo; una composizione di fascia mancante non usa il totale nazionale;
distribuzione e simulazione richiedono tutte le sei fasce e non normalizzano le residue.
I valori invalidi dei filtri sono ricondotti alla lettura effettivamente mostrata.

Profilo locale: venti cambi d'anno chiamano setOption venti volte sul solo patrimonio,
zero sulle altre due tele inizializzate e zero tele nelle domande chiuse. Una singola
prova ha mediana sincrona 2,3 ms e massimo 4,2 ms: non è una misura INP sul deployment.
Evidenza: `output/design-before-after/performance-wealth.json` nel checkout principale.
Il caricamento degli import non necessari e la lentezza Vercel restano nel residuo.

Driver `check-wealth-order-browser.ts`: primo schermo, quattro/tre sezioni, input del
calcolatore conservato, assenza di ridisegni estranei, anchor, confronto, lingua e dati
mancanti. Il driver dell'inflazione copre ora anche tutte le sei scene con valori in euro
di Ricchezza; le quote restano invariate. Catture intermedie `qa-wealth/`: 12 combinazioni
IT/EN, chiaro/scuro, 390/820/1280, con primo schermo, pagina intera, quattro card ed
espansione (84 PNG). Nessun overflow o errore JS nelle catture; ispezione visiva di
primi schermi e card principali nelle tre larghezze e nei due temi. Non è il report finale.
Cache-buster 209. Check locale: 176 test verdi; build 100 asset; traduzioni mancanti {}.

### Residuo aggiornato

Europa, primo blocco: quattro argomenti rapidi e altri nove disponibili; risposta
compatta, classifica HTML con nomi e ranghi completi, Francia/Germania incluse nella
sintesi, UE-27 distinto. Storico successivo con quattro linee iniziali e altezza
adattiva desktop. Tabelle, segnalazioni e metodo conservati. L’URL ripristina voce,
misura, anno, paesi, linee spente, classifica espansa e storico chiuso; tema e lingua
non rimontano né azzerano il controller. I parametri invalidi ricadono su selezioni
valide; una misura senza dati lascia disponibili le alternative. Anchor dello storico
aperto anche dopo il montaggio; nessuna istanza ECharts nelle pagine con storico chiuso.

`check-europe-order-browser.ts` copre link Sanità/euro/2020, reload, tema/lingua,
paesi, quote applicabili, dati mancanti, target e anchor alle tre larghezze nei due
temi. Catture intermedie `qa-europe/`: 12 combinazioni IT/EN/tema/viewport, primo schermo,
pagina completa, classifica, storico e Sanità in euro (60 PNG). Non sono il report finale.
Ispezione visiva di primi schermi e schede alle tre larghezze e nei due temi;
non è stata ispezionata individualmente ogni immagine.

Nota per le catture finali: un locator.screenshot di card lunghe può tagliare il
piede nella versione del browser usata. Verificato il contenuto nel browser e
rigenerate le card di Europa con page.screenshot, fullPage e clip in coordinate
del documento. Usare questo metodo o pannelli controllati nel report finale.
Verifiche del blocco: `npm run check` verde, 176 test; build 100 asset; traduzioni
mancanti {}. Matrice browser ripetuta con asset compilati prima dell’avvio dei test.

Profilo locale `performance-europe.json`: venti cambi anno, zero setOption sullo
storico, mediana sincrona 1,4 ms e massimo 2,5 ms; venti cambi voce, venti setOption,
mediana 5,3 ms e massimo 9,5 ms. Una sola istanza ECharts, zero a storico chiuso.
È una singola prova locale, non INP né misura Vercel. Cache-buster 212.
Europa, secondo blocco: rivalutazione per abitante condivisa e controlli dello
storico completati. ISTAT NIC è dichiarato come base italiana comune per tutti i
paesi, non inflazione nazionale né correzione delle differenze nel costo della vita.
Nominali affiancati, percentuali invariate; segmenti senza indice tratteggiati e
separati, nessun delta su basi miste. Il ranking ricalcola le posizioni sui valori
arrotondati mostrati dopo la conversione (regressione sui pari merito). La tabella
storica resta nominale. Un indice assente o una risposta 503 non bloccano i dati.

Anno e valori sono sopra lo storico; chip, pannello completo e confronto Da/A con
uscita seguono il grafico sul telefono e occupano la colonna sinistra sul desktop.
Il riepilogo del confronto usa una colonna mobile e due desktop. Tastiera Home/End,
frecce, tocco e trascinamento; stato nei parametri `annostorico`, `da`, `a`, `euro`,
conservato anche al cambio lingua/tema. La classifica mantiene il proprio `anno`.

Driver `check-europe-controls-browser.ts` nelle dodici combinazioni viewport/tema/lingua:
calcolo contro snapshot, reload, basi miste, quote invariate, input invalidi, NIC
mancante/503, focus, target, drag e vero tocco a 390 px. Catture `qa-europe-controls/`:
48 PNG e verifica dei dati effettivi delle serie ECharts, senza curve che colleghino
anni nominali e rivalutati. Rigenerate anche le 60 immagini dello stato iniziale e
Sanità in `qa-europe/`. Ispezionate schede nelle tre larghezze e nei due temi, non
ogni immagine individualmente. Report finale ancora da produrre.

`performance-europe-controls.json`: venti cambi d’anno dello storico, venti setOption
su una sola istanza, mediana sincrona 5,8 ms e massimo 9,7 ms in una prova locale.
Non è una misura INP o del deployment. Check locale verde, 177 test. Cache-buster 213.
Caricamento iniziale e Vercel sono ancora da verificare. Snapshot invariati.

Regioni, primo blocco: risposta del territorio selezionato prima della classifica,
storico persistente e dettaglio BDAP inizializzato solo all'apertura. Classifiche in
HTML, nomi completi, sintesi con somme esplicite e tutte le 21 voci raggiungibili.
Regione e anno seguono la stessa selezione nelle due schede CPT; link e anchor
individuano la vista attiva, anche partendo da un anchor senza parametri. Corretta
un'etichetta tagliata sul tablet; timeline desktop adattiva e riferimenti estesi nelle
note. Il controller ora ridisegna al cambio tema preservando le selezioni e i dettagli
aperti, senza creare nuove istanze ECharts né nuovi listener.

Driver aggiunto: `scripts/check-regions-order-browser.ts`, regressione inizialmente
rossa sulla regione dello storico, poi verde alle tre larghezze nei due temi.
Le catture intermedie `qa-regions/` coprono IT/EN, temi e viewport, con primo schermo,
pagina completa, due card e BDAP aperto. Non costituiscono il report finale.
Secondo blocco Regioni: NIC condiviso, nominale e anno base affiancati; quote sul PIL
invariate. Confronto Da/A nello storico, riepilogo distinto per residuo o flussi,
nessun delta fra basi diverse; URL `da`/`a`, `euro=oggi`. Tastiera, tocco e drag
funzionanti. Anni scoperti tratteggiati e separati: verificati anche i dati passati
alle serie ECharts. Tabelle senza rivalutazione dichiarata. Indice mancante e BDAP
indisponibile espliciti, con CPT ancora utilizzabili. Cache-buster 211; snapshot invariati.
Driver `check-regions-controls-browser.ts` in dodici combinazioni IT/EN, temi e viewport,
con controllo numerico contro CPT e NIC, reload/lingua/tema, input invalidi e dati mancanti.
Catture `qa-regions-controls/`: 36 PNG delle due card CPT e del confronto dei flussi
su basi diverse. Riepilogo mobile corretto dopo l'ispezione delle catture.

Profilo locale su venti cambi d'anno: una sola istanza ECharts e venti setOption,
BDAP chiuso non montato. Riutilizzare i formatter Intl riduce la mediana sincrona da
7,2 a 5,0 ms, massimo da 11,7 a 9,6 ms in due prove locali: non è un INP né una misura
del deployment. Evidenza `performance-regions*.json` nel checkout principale.
Verifiche del blocco: `npm run check` verde, 176 test; build di 100 asset; traduzioni
mancanti {}. Driver browser verde in sei combinazioni; catture in dodici combinazioni
senza overflow né errori JS. Ispezione visiva di primi schermi e card alle tre larghezze
nei due temi, non di ogni immagine individualmente.

1. Completare gli stati iniziali aggiuntivi quando si affrontano i relativi controlli.
2. Applicare l'estensione della spec del 13 settembre (già documentata).
3. Preservare confronto e destinazioni delle sezioni dopo i riordini successivi;
   ampliare fallback e verifica sui filtri delle altre scene e sugli anni delle card statiche.
4. Estendere e verificare l'inflazione nelle altre pagine durante il rispettivo riordino.
5. Completare l'adozione dei controlli nelle pagine con renderer autonomi e nelle altre scene.
6. Estendere anatomia alle schede statiche e alle altre pagine, tenere cifre/unità insieme,
   completare legende e verificare tutte le scene, inclusa /analisi.
7. Includere Pensioni nella verifica finale trasversale dopo gli altri riordini.
8. Includere Debito nella verifica finale trasversale dopo gli altri riordini.
9. Includere Ricchezza nella verifica finale trasversale dopo gli altri riordini.
10. Includere Regioni, Europa e le pagine economiche nella verifica trasversale finale;
    completare controllo periodo/valore e audit funzionale di Previsto e speso.
11. Home e Le mie tasse; includere Redditi e Catalogo nella verifica trasversale finale.
12. Navigazione/anchor/fonti e verifica /analisi.
13. QA completo IT/EN, temi, tre viewport, aggiornamento documenti e cache-buster.
14. Produzione e verifica finale di report.html, report.pdf, manifest.json, immagini after.

Commit/push autorizzati per blocchi verificati; merge riservato all'utente. Continuare sullo
stesso branch anche dopo il merge, incorporando main aggiornato senza perdere lavoro.

## Blocco Redditi e Catalogo

Redditi: domanda e risposta dello snapshot, fascia singola sotto 768 px, tutte le
colonne sopra; scelta separata dal confronto personale e conservata al resize.
Intervalli, 34 classi MEF e dettagli conservati. Catalogo: ricerca larga nel primo
schermo, temi e filtri espandibili, atlante dopo i risultati con anchor persistente.
Il coordinatore ha corretto target della ricerca, griglia tablet, disposizione
mobile, token inesistente, gestione ripetuta degli anchor e difetti dei driver.

Verifiche: npm run check verde, 177 test; npm run build pubblica 102 asset;
traduzioni mancanti {}. Driver Redditi IT/EN, due temi e resize alle tre larghezze;
driver Catalogo alle tre larghezze per ricerca, filtri, modi, paginazione,
assenza risultati e anchor ripetuti. QA intermedia in qa-redditi/ e qa-catalogo/:
24 combinazioni con primo schermo, pagina completa e dettagli (72 PNG), più
3 pannelli Redditi; nessun overflow o errore JS. Ispezionati primi schermi e
pannelli rappresentativi delle tre larghezze, nei due temi; non ogni immagine.
Cache-buster 214, snapshot invariati. Il report finale e le misure Vercel restano aperti.

## Blocco pagine economiche e Previsto e speso

Implementati il controller persistente e gli URL di Lavoro, Crescita e Pressione
fiscale: governo, vista, paesi, linee spente e selezione vuota restano al cambio
tema/lingua/reload. Tema sulla stessa istanza ECharts, listener e osservatori liberati
da dispose. DOM risposta-grafico-controlli-fonti; desktop 34/66 e altezza adattiva,
240/300 px nelle viste a un pannello, 500/540 px minimi per i tre pannelli Lavoro.
Elenco dei governi fuori dalla tela, oltre alle fasce e al selettore.

PIL e pressione fiscale: confronto sullo stesso periodo Italia/UE-27, senza
interpolare buchi. Indisponibilità esplicita se manca una base o un termine comune;
le altre serie continuano a funzionare. Snapshot invariati. Il test unitario copre
copertura diversa, buco intermedio, base mancante e solo base senza periodo successivo.
Verifica numerica browser: PIL T3 2022–T2 2026, +2,6%/+4,0%; fisco 2022–2024,
+0,7/−0,2 punti, coerenti con lo snapshot. UE tutta null simulata: confronto
indisponibile dichiarato, grafico ancora funzionante.

Un worker gpt-5.6-luna low ha impaginato solo HTML/CSS di Previsto e speso;
il coordinatore ha integrato, verificato e corretto frecce e controlli. Scoperta
visivamente una regressione condivisa: flex-wrap e flex-basis della vecchia riga
spostavano i menu dietro il palco su desktop. La prova di clic falliva per eventi
intercettati dalle caselle, dopo la correzione passa alle tre larghezze.

Profilo locale di venti cambi governo, una sola istanza: Crescita mediana 7,8 ms,
massimo 11,9 ms; Pressione fiscale 8,5/12,4 ms. Ogni cambio fa ancora tre setOption
(clear, opzione, etichette): non è una misura Vercel né un confronto prima/dopo.
Evidenza: performance-economic-controls.json. Il grafo iniziale di import resta
il prossimo lavoro sulle performance.

Verifiche del blocco: npm run check verde (178 test), npm run build (104 asset),
traduzioni mancanti {}. Driver stato su tre pagine alle tre larghezze; driver
contabile con clic non coperti alle tre larghezze;
QA intermedia di 48 combinazioni sulle quattro pagine e 6 di /analisi solo IT.
Primo schermo, pagina completa e card, con snapshot e temi conservati. Ispezione
visiva di campioni alle tre larghezze e nei due temi, non di ogni PNG individuale.
Controlli periodo/valore direttamente sul grafico e ulteriori stati iniziali/finali
restano da auditare rispetto al piano completo; queste catture non sono il report finale.
Cache-buster 215. Home, Le mie tasse, performance iniziali, navigazione trasversale,
verifica esaustiva e documento prima/dopo sono ancora aperti.

## Blocco caricamento per pagina e Le mie tasse

`app.ts` attiva menu e tema prima degli snapshot. `loadPageModules` importa in
parallelo soltanto i moduli necessari ai nodi della pagina e registra i playground
presenti. Nessun renderer di Pensioni, Debito, Ricchezza, Catalogo o scontrino viene
caricato dalle pagine che non lo usano. La nota condivisa è stata estratta da Home
in `inflation-note.ts`; la descrizione della base monetaria ora vive in `inflation.ts`,
così Debito non importa Pensioni. La nota nominale cita genericamente la fonte,
invece di attribuire a Eurostat anche le serie Banca d’Italia.

Profilo locale sul JS compilato, contesti nuovi senza cache e senza throttling:
`performance-startup-1ff37b7.json` e `performance-startup-lazy-216.json`, nel checkout
principale. Confronto di richieste e byte decodificati, non di tempi di caricamento:
gli interventi HTML dello scontrino non erano congelati nel primo profilo. Nessun
dato personale o snapshot diverso; non è una misura del deployment o dei Core Web Vitals.

| Pagina | Richieste JS prima → dopo | Byte JS prima → dopo |
| --- | --- | --- |
| Home | 29 → 24 | 1.701.076 → 1.500.898 |
| Pensioni | 29 → 22 | 1.701.076 → 1.399.900 |
| Debito | 31 → 24 | 1.769.153 → 1.472.249 |
| Ricchezza | 29 → 21 | 1.701.076 → 1.419.209 |
| Le mie tasse | 28 → 15 | 579.148 → 162.393 |
| Redditi | 30 → 15 | 605.962 → 156.332 |
| Regioni | 30 → 19 | 1.759.172 → 1.374.277 |
| Europa | 31 → 20 | 1.769.153 → 1.384.258 |
| Lavoro/Crescita/Pressione fiscale, ciascuna | 31 → 17 | 1.777.860 → 1.330.509 |
| Previsto e speso | 29 → 22 | 1.701.076 → 1.405.360 |
| Catalogo | 28 → 14 | 579.148 → 146.059 |
| Analisi | 29 → 23 | 1.701.076 → 1.469.339 |

Driver `check-page-loading-browser.ts`: grafo transitivo reale, menu e tema sulle
14 pagine; menu durante snapshot in sospeso e dopo errore 503. Passa. Le regressioni
URL, inflazione, anni, controlli Europa/Regioni, governi, contabilità, Redditi e Catalogo
passano con i parametri predefiniti dei rispettivi driver. È una verifica mirata
del nuovo caricamento, non la matrice esaustiva finale di ogni stato.

Le mie tasse: un worker gpt-5.6-luna low ha eseguito esclusivamente le istruzioni
HTML/CSS; il coordinatore ha integrato comportamento e verifiche. H1, risposta
calcolata sopra i campi, valore iniziale di esempio dichiarato (30.000 €), cinque
righe visibili e otto nell’espansione nativa. L’espansione conserva lo stato durante
gli aggiornamenti; importo manuale distinto dalla stima. Nessuna mediana inventata,
nessuna modifica alle aliquote, ai calcoli, alle fonti o agli snapshot. Dettaglio di
spesa mancante dichiarato, senza lasciare una scheda in caricamento permanente.

`check-taxes-design-browser.ts` passa nelle 12 combinazioni di lingua/tema/larghezza,
con importi automatici/manuali, media, zero, dettaglio “altre voci”, focus, target e
assenza di overflow; inoltre simula il dettaglio di spesa assente. QA intermedia
`qa-taxes/`: 12 combinazioni, primo schermo, pagina completa, card e dettaglio aperto
(48 PNG). Ispezionate card rappresentative alle tre larghezze e in entrambi i temi.

Cache 216; `npm run check` verde (178 test), `npm run build` verde (106 asset),
traduzioni mancanti {}. Restano Home, audit di navigazione/controlli periodo e valore,
matrice finale, report HTML/PDF/manifest, verifica remota e merge dell’utente.
Le misure di caricamento Vercel sono ancora da verificare sul deployment effettivo.

## Home: registro iniziale e stato indipendente

Partenza del blocco: `ae5b1f07e667303cc801698ce50522d379fc9ffc`. Carosello
conservato. Il conto mostra prima importo, anno e natura contabile; segue un registro
con entrate e sei voci principali di spesa, le altre in un’espansione nativa.
Desktop a due colonne, telefono/tablet in colonna. Sankey inizialmente nascosto e
creato soltanto alla richiesta, senza inizializzare un grafico invisibile.

Anno, misura e apertura del diagramma restano nell’URL. Il test ha riprodotto una
collisione: le anomalie riscrivevano `anno` durante il cambio lingua. Il conto usa
ora `conto_anno`, accettando `anno` come ripiego per i vecchi link; le scene mantengono
il proprio stato. Dettagli validati, ritorno del focus al registro e chiusura a 44 px.
Nominale e ISTAT NIC affiancati alla rivalutazione; i confronti fra basi monetarie
diverse non vengono calcolati. Conto o dettaglio assenti sono dichiarati.

Worker gpt-5.6-luna low per HTML/CSS, traduzioni e adattamento meccanico dei driver;
integrazione, scelte di comportamento e verifiche del coordinatore. Nessun dato o
calcolo contabile aggiornato. Cache 217 e `home-layout.css` nella distribuzione.

Verifiche: `npm run check` verde, 178 test; `npm run build` verde, 107 asset;
traduzioni mancanti {}. Il test delle chiavi inutilizzate aveva segnalato due
traduzioni obsolete, rimosse prima del controllo completo finale.
`check-home-design-browser.ts`: 12 combinazioni IT/EN, chiaro/scuro, 390/820/1280;
anno storico, importi nominali/rivalutati, dettagli, reload, lingua, target,
focus, diagramma su richiesta e assenza di overflow. Anche conto assente,
dettaglio assente e parametri invalidi. `check-home-mobile.ts` passa con resize
320/390/820/1280. Il driver caricamento per pagina conferma gli import pertinenti.

QA intermedia `output/design-before-after/qa-home/` nel checkout principale:
12 combinazioni, primo schermo, pagina completa, registro, dettaglio e diagramma
(60 PNG). Ispezionati campioni alle tre larghezze e nei due temi, non ogni PNG.
Il diagramma approfondito conserva etichette abbreviate con tooltip: leggibilità
dei nomi lunghi e accesso equivalente completo restano nell’audit finale.
Queste catture non sostituiscono le 162 coppie richieste per il documento finale.

Restano audit NAV_LINKS e collegamenti, controlli periodo/valore delle pagine
economiche, verifica esaustiva e report HTML/PDF/manifest. Il preview Vercel di ae5b1f0
reindirizza al login: non è stato possibile misurarne le prestazioni con il browser
disponibile. CI e deployment automatico di quel commit erano verdi; nessun merge
effettuato. PR ancora aperta prima di questo blocco.

## Navigazione e lettura del periodo nelle pagine economiche

Partenza: `fae3d6c12000523baa4961b42431d44b778bccb7`, PR aperta. Allineate le domande
di Lavoro, Crescita e Pressione fiscale fra NAV_LINKS, H1 e Home statica IT/EN.
Il Continua di Europa conserva la destinazione Crescita con la domanda aggiornata.
Correlate sempre ricavate dal registro, prima proposta editoriale conservata.
Nessuna pagina, gruppo o telemetria introdotti o rimossi.

`come-va.ts`: periodo, governo attribuito e valori leggibili sopra il grafico.
Trimestri selezionabili con cursore nativo di 44 px e tastiera; anni fiscali con
il controllo condiviso. Mouse e touch aggiornano la lettura. `periodo` conserva
il punto nell’URL, indipendente dal governo confrontato. Nessuna nuova istanza
ECharts quando cambia il punto. La riga esclude linee nascoste, dichiara dati assenti
e, in Lavoro/variazioni, specifica base e natura del calcolo. Restano tutti i dati.

La QA ha confermato un taglio di circa 3 px delle unità inglesi di Lavoro dopo
il caricamento dei font. Il margine dei tre assi resta comune e ora dipende dalla
lunghezza delle etichette: pannelli allineati, unità complete. La regressione attende
anche `document.fonts.ready` prima di controllare i bounding box dei testi SVG.

Un worker gpt-5.6-luna low ha eseguito le sostituzioni meccaniche di navigazione
e scritto il driver. Il coordinatore ha corretto cast, attese su elementi assenti,
conteggio della pagina legacy e gestione dello stato locale nel driver, poi lo ha
eseguito e verificato: 27 pagine IT/EN (Analisi solo IT), 65 destinazioni con hash,
nessun errore. I test esistenti coprono menu statici, sitemap e distribuzione.

`check-economic-period-browser.ts`: 9 scenari (tre pagine × tre larghezze), ciascuno
con passaggio IT→EN, reload, selezione da tastiera/anno, lettura al movimento del
mouse, valori confrontati con lo snapshot, paesi nascosti, dati mancanti UE nel 2025,
istanza del grafico conservata e assenza di overflow. Chiaro a 390/1280, scuro a 820.
`check-come-va-state-browser.ts` passa a 390 px, inclusi governo, vista, tema e stato
vuoto. QA intermedia `qa-period-lavoro/`, `qa-period-crescita/`,
`qa-period-pressione-fiscale/` nel checkout principale: 36 combinazioni, 108 PNG
fra primo schermo, pagina completa e card. Ispezionati campioni, non tutti i PNG.

Cache 218. `npm run check` verde (178 test), `npm run build` verde (107 asset),
traduzioni mancanti {}. Log locale `design-period-check.log`. I driver browser
sono aggiuntivi al comando check. Nessun aggiornamento agli snapshot.

Ancora aperti: etichette complete del Sankey approfondito, verifica del raggruppamento
delle migliaia segnalato nell’handoff, audit finale dei requisiti e matrice esaustiva
di pagine/stati, documento HTML/PDF/manifest con 162 coppie. Le QA intermedie non
costituiscono il prima/dopo finale. Vercel autenticato e merge dell’utente restano
da verificare al momento pertinente; il goal non è concluso.

## Leggibilità finale: diagramma Home e migliaia

Il Sankey opzionale conserva nomi completi, usa il vocabolario semplice già presente
per missioni e macroaggregati e mantiene il nome ufficiale in tooltip e dettaglio.
La nota della Home dichiara la riscrittura. Il nuovo modulo puro
`src/site/app/sankey-layout.ts` avvolge le parole e dimensiona le colonne in base alle
righe, conservando gli importi originali. Le dimensioni minime dei flussi piccoli
sono soltanto di presentazione, come dichiarato nella pagina. Il calcolo del testo
si esegue solo quando il diagramma viene aperto.

Due regressioni unit coprono nomi lunghi e flussi piccoli. La prova browser iniziale
falliva sulle ellissi; quella aggiornata controlla anche sovrapposizioni e bordi SVG.
La revisione visiva ha individuato un ulteriore taglio degli importi dovuto alle righe
rich text: risolto usando testo semplice con il font del sito. Il driver
`check-sankey-labels-browser.ts` passa in IT/EN a 390, 820 e 1280 px.

`numberFormatter`, `decimalFormatter`, `axisNumberFormatter` usano sempre il
raggruppamento: verificati nel browser «3.095», «3.095,9» in IT e «3,095», «3,095.9»
in EN. Precisione invariata. Modifica meccanica affidata a Luna low; integrazione
e verifiche del coordinatore.

Regressioni passate: Home 12 combinazioni più dati mancanti, quattro scenari delle
tre pagine PR per anno/misura/link/lingua, nove scenari dei periodi economici.
`npm run check` passa con 180 test; build con 108 asset; traduzioni mancanti {}.
Un primo lint si è fermato sulla copia temporanea del driver QA nel percorso errato:
copia rimossa dopo confronto degli hash con quella conservata nell'area evidenze,
quindi check completo rieseguito e verde. Cache 219, snapshot invariati.

QA intermedia nel checkout principale: `qa-home-labels/`, 12 combinazioni e 60 PNG
(primo schermo, pagina intera, registro, dettaglio e flusso). Immagini rigenerate
dopo le correzioni; ispezione di campioni, non ancora audit visivo esaustivo.
Ancora da fare: audit dei requisiti rimanenti, matrice finale e stati ulteriori,
report HTML/PDF/manifest, verifiche remote e merge dell'utente.

## Audit delle 162 viste e bersagli touch

Sul commit `326cdc773c7ef9e330568ba4ae6042e19fe9932e` è stata eseguita la matrice
completa dei 162 stati iniziali: snapshot identici al prima, IT/EN e due temi alle
tre larghezze, Analisi solo IT. Evidenze `qa-final-audit/` nel checkout principale,
con 324 PNG e metadati. La scansione automatica non rileva errori JavaScript,
overflow di pagina o testi SVG oltre i bordi. Non equivale alla lettura visiva di
tutti i contenuti e degli stati espansi.

72 combinazioni avevano bersagli sotto 44 px. Sei famiglie di controlli coinvolte:
pallini del carosello, Share inglese, select storico Home, select legacy Analisi,
campo patrimonio e summary metodologico Redditi. Correzioni in `styles.css`:
minimi sul controllo effettivo; pallini grafici conservati dentro un'area di 44 px,
con ritorno a capo disponibile alle larghezze più strette. Nessuna nuova interazione.
Le 36 combinazioni distinte per pagina/lingua/larghezza sono state riprovate in
chiaro con `check-audit-targets.mjs`: nessun bersaglio piccolo né overflow.
La matrice completa sarà rigenerata sul commit corretto.

Il driver Catalogo ora esegue 12 combinazioni con ricerca, filtri, paginazione,
atlante e navigazione degli hash. Estensione meccanica Luna low, ispezionata ed
eseguita dal coordinatore: tutte passate. QA mirata `qa-touch-220/`: 54 ritagli
delle sezioni interessate; campioni ispezionati alle tre larghezze.

La revisione dei ritagli ha trovato anni e valore quasi neri sul pannello blu dello
storico Home quando il sito usa il tema chiaro. Le regole dei controlli sulle card
scure ora coprono anche `.history-panel`, compreso il focus. I picker mantengono
il proprio fondo e colore; non cambiano le scelte o il comportamento.
Ritagli dello storico rigenerati nelle 12 combinazioni. `check-home-mobile.ts`
passa anche il resize a 320 px, oltre a 390/820/1280, in IT/EN.

Cache 220. Check completo verde, 180 test; build verde, 108 asset; traduzioni {}.
Sul precedente commit 326cdc7 i due check remoti e Vercel sono verdi; PR aperta,
merge non effettuato. Il report finale e l'audit degli stati aggiuntivi restano aperti.

## Coerenza delle quote e nomi delle fonti

La matrice `qa-final-audit-220/` sul commit 4746059 copre tutti i 162 stati iniziali
senza errori JavaScript, overflow, controlli piccoli o testi SVG fuori bordo.
`qa-final-states-220/` aggiunge 27 coppie storiche e di condivisione delle tre pagine
principali. Inventario meccanico affidato a Luna low, poi verificato: 189 coppie con
primo schermo e pagina completa; i ritagli delle card sono facoltativi e separati.

La revisione visiva ha coperto Home, Pensioni e Debito nelle 12 combinazioni ciascuna,
poi Ricchezza IT chiaro alle tre larghezze. Non è ancora una revisione visiva esaustiva.
Ha rilevato due incoerenze: nomi ufficiali tradotti in inglese e quota della fascia
più ricca pari a 60,6% nella risposta ma 60,7% su barra e legenda.

I riferimenti EN conservano ora «Rendiconto generale dello Stato», «Politiche
previdenziali», «Conti distributivi sulla ricchezza delle famiglie» e i nomi ufficiali
dei CPT e degli enti titolari. La correzione meccanica dei due ultimi riferimenti
è stata affidata a Luna low e controllata nella diff.
`categoryBarStage` e `mountCategoryBars` accettano un totale esplicito;
la distribuzione Ricchezza passa il patrimonio nazionale, anche al remount dopo resize.
Le altre categorie mantengono la base precedente. La nota metodologica spiega la somma
delle quote arrotondate senza giustificare due percentuali diverse per la stessa fascia.

Regressione browser riprodotta prima del fix (legenda 60,7%) e poi verde nelle 12
combinazioni IT/EN, temi e larghezze. Il driver `check-wealth-order-browser.ts` controlla
anche la coerenza fra risposta, legenda e testo SVG; sei esecuzioni verdi includono
riordino, link storici, lingua, indipendenza dei grafici e dati mancanti.
La QA delle fonti EN copre Home e Pensioni in 12 combinazioni e il dettaglio statale
in sei ritagli. Evidenze nel checkout principale: `qa-official-sources-221/` e
`qa-wealth-shares-221/`. I ritagli isolati della distribuzione nascondono il menu fisso
solo durante la cattura per evitare la sovrapposizione introdotta dal browser.

Cache 221. Check completo verde, 180 test; build verde, 108 asset; traduzioni {}.
La revisione desktop di Le mie tasse ha inoltre rilevato una colonna contributiva
troppo lunga, con vuoto sotto lo scontrino. I contributi ora seguono la ricevuta a
tutta larghezza e i tre importi sono affiancati da 992 px; il DOM conserva l'ordine
input, scontrino, contributi. Driver fiscale verde nelle 12 combinazioni e con dati
mancanti; quattro catture desktop IT/EN e chiaro/scuro ispezionate in
`qa-tax-columns-221/`. Nessuna nuova dipendenza o elaborazione al caricamento.
Le catture finali interessate vanno rigenerate dopo il commit. Restano revisione delle
altre pagine e stati espansi, report HTML/PDF/manifest e verifica del merge dell'utente.

Cache 222. Solo CSS locale: in Lavoro EN a 390 px la terza cifra «−324 thousand»
era tagliata; ora i tre valori sono righe mobili sotto 768 px. In Previsto e speso
EN a 1280 px «bn» si spezzava; ora le cifre restano compatte su una riga. I driver
economici passano a 390/820/1280 px; il driver di Previsto e speso passa nelle 12
combinazioni IT/EN, chiaro/scuro e tre viewport. Nessuna nuova dipendenza o caricamento.
La verifica visiva di /analisi ha rilevato lo stesso spazio vuoto del percorso
contabile desktop: l'eccezione di griglia è ora condivisa e circoscritta alle scene
con passi contabili. Il driver aggiunge sei prove legacy verdi, senza trasformare
la pagina in bilingue. Check finale 222 verde, 180 test; build verde, 108 asset;
traduzioni mancanti: {}. Restano catture aggiornate, documento finale e merge dell'utente.
