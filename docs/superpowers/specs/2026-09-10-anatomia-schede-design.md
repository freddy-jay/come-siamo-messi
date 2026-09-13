# Anatomia condivisa delle schede e selettore della misura: disegno

Data: 2026-09-10, rivisto l'11. Ramo: `claude/anatomia-condivisa-redesign-03a922`, da `main`,
con `5f38135` portato dentro l'11 settembre.

## Estensione autorizzata il 13 settembre 2026

Correzione di leggibilità verificata con cache 222: le tre cifre di Lavoro occupano
righe distinte sotto 768 px, evitando che «thousand» venga tagliato. Nei passi
contabili cifra e unità restano su una riga; sul desktop scarti e metodo seguono
entrambe le colonne, anche nelle scene legacy di `/analisi`. L'altezza adattiva
delle timeline non si applica ai passi contabili.

Le percentuali della distribuzione della ricchezza usano lo stesso denominatore
ufficiale nella risposta, nella legenda e sulle barre. Le quote arrotondate non sono
rinormalizzate a 100%; l'eventuale scarto della somma è dichiarato nel metodo.
In inglese si conservano i titoli ufficiali «Rendiconto generale dello Stato» e
«Politiche previdenziali» anche nei riferimenti sintetici, così come i titoli dei
Conti distributivi di Banca d'Italia e dei Conti Pubblici Territoriali.

Home: carosello conservato, registro iniziale a tutte le larghezze; entrate e spese
affiancate da 992 px, in colonna sotto. Risposta prima di anno e rivalutazione,
sei voci di spesa e un’espansione nativa per le altre. Sankey creato su richiesta,
dettaglio accessibile da ogni voce, chiusura a 44 px e ritorno del focus al registro.
`conto_anno` rende indipendente l’anno del conto dalle scene che usano `anno`;
i vecchi link restano accettati. Nominale, ISTAT NIC e anno base accompagnano i
valori rivalutati; confronti su basi diverse sono esclusi. Dati mancanti dichiarati.

Le mie tasse: domanda nell’h1, voce principale dello scontrino prima dei campi,
reddito iniziale dimostrativo dichiarato (30.000 €), senza attribuirgli una mediana
che lo snapshot per classi non identifica puntualmente. Cinque righe subito visibili,
le altre in un dettaglio nativo che resta aperto durante aggiornamenti e cambio tema.
Importo manuale, stima del portale e proporzioni del rendiconto restano distinti.
I contributi seguono lo scontrino a tutta larghezza; da 992 px i tre importi sono
affiancati, per evitare una colonna lunga accanto a una ricevuta compatta.
Restano visibili euro e quote insieme: non aggiungere tab decorative per informazioni
già leggibili. Il primo schermo deve dare un fatto utile senza compilare il modulo.

Prestazioni: menu e tema si attivano prima dei dati. Ogni pagina importa soltanto
i renderer necessari; carosello solo in Home, nota condivisa senza import di intere
pagine. Verificare nel browser le dipendenze transitive, gli errori di rete e le
interazioni, oltre al confronto locale delle richieste e dei byte scaricati.

Lavoro, Crescita e Pressione fiscale: una domanda nell’h1 e sintesi da snapshot;
card con risposta, grafico, controlli e fonti in ordine di lettura. Desktop 34/66,
timeline 360–720 px adattiva, 240/300 px su telefono/tablet. I tre pannelli Lavoro
mantengono almeno 500 px sul telefono e 540 px su desktop: sono scale diverse,
non tre linee con una scala comune. Governi elencati fuori dalla tela in un dettaglio
nativo. Il titolo di Lavoro non attribuisce causalmente al governo i posti creati.

Controller persistente: tema, lingua e URL conservano governo, vista, paesi e linee
spente; la selezione vuota è esplicita. Sintesi Italia/UE con base e ultimo periodo
comuni, dati insufficienti dichiarati; le serie complete mantengono gli ultimi dati
anche quando uno dei due confronti si ferma prima. La pressione fiscale resta una
quota sul PIL, non un importo personale in euro. Nessuna rivalutazione NIC di quote,
conteggi o indici di volume già a prezzi costanti.

Lettura dei punti: periodo, governo attribuito e valori sopra la tela. Il parametro
`periodo` conserva la lettura senza spostare la sintesi del governo. Per le serie
trimestrali, un cursore nativo con bersaglio di 44 px permette frecce/Home/End e touch;
per quella annuale si riusano recenti e Tutti gli anni. I valori delle linee nascoste
non compaiono nella riga; quelli mancanti restano “n.d.”. Le variazioni Lavoro
dichiarano la base del proprio governo. I tre assi mantengono un margine comune
sufficiente anche alle unità inglesi, senza abbreviazioni non spiegate.

Previsto e speso: risposta numerica prima della spiegazione; spiegazione espandibile,
quattro passi contabili in colonna sotto 768 px. La colonna dei controlli desktop
non può andare a capo dietro il palco; la correzione condivisa copre anche /analisi.

Redditi: domanda e quote dello snapshot prima dei controlli; sotto 768 px una sola
distribuzione, nazionale inizialmente, selezionabile per età senza alterare il confronto
personale. Tutte le colonne sul desktop, selezione conservata al resize, classi MEF e
dettagli sempre raggiungibili. Catalogo: conteggi e ricerca a tutta larghezza, temi e
filtri dentro una sezione espandibile. Paginazione e conteggi esistenti preservati;
atlante chiuso dopo i risultati, apribile anche dai successivi accessi a `#atlante`.


Applicazione a Europa: domanda dell’handoff nell’h1; quattro confronti rapidi e altre
nove voci espandibili. Si mantiene «Istruzione», coerente col perimetro COFOG, invece
del più ristretto «Scuola» del mockup. Risposta e posizione sono compatte; la classifica
HTML conserva nomi completi, ranghi effettivi, Francia/Germania e aggregato separato.
Le barre hanno altezza per riga, lo storico è una sezione successiva con tela 240/300 px
e adattamento desktop 360–720 px. Anni e misura seguono la classifica nel DOM, a sinistra
su desktop. Paesi e linee spente persistono anche cambiando anno/voce/tema/lingua.
La fonte segue la tela sul telefono e resta nella colonna sinistra sul desktop.
Il cambio d’anno della classifica non ridisegna lo storico; i formatter sono riutilizzati.
La rivalutazione per abitante è condivisa dalle due schede: rapporto ISTAT NIC
fra anno base e anno osservato, uguale per tutti i paesi e dichiarato come base
italiana comune, senza promettere inflazione nazionale o correzioni del costo
della vita. Nominali affiancati, percentuali invariate, curve separate dove manca
l’indice. Classifica calcolata sui valori visualizzati e arrotondati. Lo storico
ha anno/valori sopra la tela e controlli anni, confronto Da/A e uscita dopo la tela
sul telefono, a sinistra sul desktop; riepilogo del confronto sotto le due colonne.
Anno storico e anno della classifica sono distinti; tastiera, tocco e trascinamento
modificano lo storico. Link e cambio lingua conservano `annostorico`, `da`, `a` e
`euro`. La tabella storica resta nominale; i confronti su basi diverse non hanno delta.

Applicazione a Regioni: la classifica usa righe HTML con nome completo, barra e
valore; la sintesi conserva le prime e ultime quattro voci e quella selezionata,
raccogliendo separatamente le restanti positive e negative in somme dichiarate.
L'espansione mostra tutti i territori. Lo storico segue la classifica e condivide
anno e territorio; BDAP resta un approfondimento separato con le tre misure originali.
Su desktop la timeline si adatta fra 360 e 720 px alla card, dopo aver compattato
testi e riferimenti; telefono e tablet usano le basi 240 e 300 px. La rivalutazione
NIC è condivisa dalle schede in euro; quote sul PIL escluse, nominale e anno base
espliciti. Il confronto nello storico segue la lettura (residuo o entrate e spese),
con riepilogo leggibile in colonna su telefono. La curva si interrompe al cambio di
base e gli anni non rivalutabili sono tratteggiati. Tabelle nominali dichiarate,
confronti su basi diverse senza delta. Selezione con tastiera/tocco e confronto anche
tramite drag; i controlli Da/A restano l'accesso esplicito. I cambi sono immediati,
senza riavviare l'animazione della linea a ogni anno.

Il goal successivo include il riordino completo delle 13 pagine IT/EN e la verifica
di /analisi solo italiana. Le esclusioni storiche più sotto descrivono la prima PR,
non limitano il nuovo incarico. Piano: ../plans/2026-09-13-riordino-design-pr24.md.

- Una domanda e risposta principale per pagina; schede secondarie con titolo breve.
- Priorità confermata dall'utente: facilità d'uso, curiosità e piacere di interrogare
  i dati. Poche azioni comprensibili e risposta veloce hanno precedenza sulla perfezione
  formale. Il selettore anni viene alleggerito dopo il feedback del 13 settembre:
  anni recenti sottolineati, accesso completo e confronto progressivo dopo il grafico.
  La tela si legge prima dei comandi; il valore selezionato rimane sopra la tela.
- Pensioni: ESSPROS in apertura, poi finanziamento e beneficiari; missione 025 e
  proiezioni in dettagli espandibili. Le scene precedenti hanno sezioni equivalenti,
  i link le aprono e i confronti conservano le chiavi originarie. Un cambio anno
  aggiorna soltanto la sua scheda; le sezioni chiuse non inizializzano grafici invisibili.
- Ordine DOM mobile leggibile e coerente con il focus; tab sotto la tela quando
  cambiano lettura, sopra quando scelgono serie. Desktop: controlli della lettura a sinistra.
- Se cambia lo stesso grafico, usare role="group" e aria-pressed; conservare anche
  la quarta misura dove esiste, senza eliminarla per rispettare il limite delle bozze.
- Desktop: colonne 34/66 con risposta, controlli, metriche compatte e piede a sinistra.
  Il grafico occupa la larghezza utile e cresce in altezza solo dopo la compattazione.
  Le basi 240/300 px restano per mobile/tablet; 360 px desktop diventa una base,
  non un'altezza fissa. Sparkline, composizioni e classifiche hanno proporzioni proprie.
  Implementazione playground: limite superiore 720 px per non amplificare le note espanse;
  contenimento dimensionale della tela per evitare retroazioni fra SVG e griglia.
  Metodo espandibile, fonte sempre visibile nella colonna della risposta.
- URL: ogni scena dichiara le sue chiavi effettive; anno e misura non si perdono
  condividendo o cambiando lingua. I confronti delle serie usano coppie di anni nei
  parametri da.<grafico> e a.<grafico>, con suffisso della scena quando presente.
- Anni recenti insieme a Tutti gli anni: dialog modale sotto 768 px, popover nativo
  alle larghezze superiori, Esc/Chiudi/resize con ritorno del focus. Confronta espone Da/A
  e uscita esplicita; restano trascinamento e Maiusc+frecce. Adozione delle altre pagine
  da verificare durante il loro riordino.
- La produzione del documento prima/dopo segue implementazione e QA, a dati congelati.
- Debito: stock persistente in apertura; Forma, Detentori e Durata condividono una
  scheda con tab sopra il contenuto. Il cambio lettura mantiene l'anno disponibile.
  Forma usa una barra al 100% delle tre componenti ufficiali, le altre due viste
  conservano righe categoriali. Interessi: sintesi e miniatura visibili, serie completa
  e saldo espandibili, fonte BDAP distinta da Eurostat, inflazione disponibile in entrambe.
  Gli anchor delle vecchie scene aprono la composizione con le sue tab, quelli degli
  interessi aprono lo storico. Il passaggio casuale del puntatore durante lo scorrimento
  non cambia la scheda che viene conservata nel link.
- Inflazione: valore nominale accanto al rivalutato, ISTAT NIC e anno base. Gli anni senza
  indice restano consultabili come nominali, con tratteggio e separazione della linea;
  il confronto non sottrae valori su basi diverse. Le barre nominali sono tratteggiate.
  Commit/push autorizzati sul branch della PR; merge riservato all'utente.
- Ricchezza: quattro sezioni principali (patrimonio, composizione, distribuzione,
  simulazione delle case); distanza, costi della casa e depositi nell'espansione
  “Altre 3 domande”. Questa mappatura adatta i richiami del mockup alle sette scene
  effettive e alla successiva richiesta di aprire con la mediana. Il calcolatore viene
  dopo patrimonio e andamento. Nessuna scena scompare; anno e confronto mantengono
  i parametri precedenti. I link diretti aprono i dettagli e saltano alla destinazione
  senza animare uno scorrimento lungo. Gli approfondimenti conservano a loro volta
  Metodo e limiti espandibili. Le interazioni ridisegnano solo la propria scheda.

Fonte: handoff «Revisione e specifica · 9 settembre 2026» (`App evaluation and update checklist.zip`,
`design_handoff_mobile_first/`), specifiche 1 e 3 di 5, nella versione che contiene la schermata
`euro-switch` e la sezione «La correzione per l'inflazione è un interruttore, non un tab». Mockup delle
nove pagine a 390 e 1280 px, con i testi e le cifre di oggi:
https://claude.ai/code/artifact/c085841e-60da-4f40-8e31-2df38a492e6d

## Che cosa si vuole

Nove pagine hanno un grafico: `/pensioni`, `/debito-pubblico`, `/ricchezza`, `/regioni`, `/europa`,
`/lavoro`, `/crescita`, `/pressione-fiscale`, `/previsto-e-speso`. Oggi compongono la stessa scheda in
cinque modi: `mountPlayground` (`src/site/app/playground.ts`), le `.analysis-card` fisse nell'HTML, la
copia a mano del playground in `src/site/regioni.ts`, il DOM di `src/site/europe.ts` e le schede di
`src/site/come-va.ts`. Si costruisce un ordine solo, una volta, e ci si portano sopra le nove pagine.
Poi un selettore della misura unico al posto di `.unit-switch`, `.view-switch` e dei menu a tendina con
poche voci.

## Decisioni prese

1. **Si parte da `main`, non dalla PR #21.** La PR #21 (`claude/uiux-feedback-implementation-1ec3b3`)
   era un primo giro da un handoff precedente, in conflitto con `main` su circa 31 file e smentita in
   più punti dal nuovo documento (frecce ‹ › sui chip degli anni, niente pannello «Tutti gli anni»,
   tab sopra il grafico). È stata chiusa senza unirla il 10 settembre.
2. **Il passaggio 3 dell'ordine di lavoro è già in parte fatto.** `main` contiene la PR #23: nel
   pannello del telefono i gruppi sono richiusi e sono righe da 56 px con il conteggio delle pagine.
   Della specifica del menu restano la ricerca e la decisione sulla barra fissa in basso, che il
   documento rimanda a dopo la misura di «seconda pagina visitata».
3. **Struttura, non contenuto.** Ogni pagina tiene domande, cifre, note, fonti e comandi di oggi:
   cambiano ordine, posto e forma. Riscrivere le pagine come nei mockup (mazzi tolti, schede fuse,
   Sankey sotto la piega) è un passaggio a sé.
4. **L'anatomia è per pagina, non per scheda.** I mockup (`mk-pensioni.png`, `mk-pensioni-d.png`,
   `mk-debito.png`) mettono una volta sola, sopra le schede, l'occhiello «tema · fonte», la domanda
   che è l'h1, il blocco risposta e la fila degli anni; la scheda porta solo un titolino sopra la
   tela («Dal 2000 a oggi»), il grafico, la legenda e il piede. La prima stesura di questo documento
   la descriveva per scheda: era sbagliata, e sul mazzo di `/ricchezza`, che è di sette schede,
   avrebbe ripetuto sette volte lo stesso occhiello, la stessa domanda e la stessa fila di anni.
5. **Il selettore della misura (specifica 3) entra in questo lavoro**, al posto di `.unit-switch`, del
   `.view-switch` che cambia lettura e dei menu con due-quattro voci.
6. **La correzione per l'inflazione è un interruttore, non un tab.** Questa era la decisione aperta
   della prima stesura, che elencava cinque opzioni senza raccomandare. Il documento del designer la
   chiude: interruttore su ogni scheda in euro, con uno stato solo per pagina. La sua riga «Scartato»
   elenca esattamente le altre quattro opzioni di quella tabella, e dice che i tab
   («Miliardi · % del PIL · Euro di oggi») erano «le prime bozze di questa specifica». Il disegno è
   nella sezione «L'interruttore degli euro di oggi», più sotto.

7. **Una PR sola, non due.** Era l'altra domanda aperta della prima stesura. Il documento organizza
   il lavoro in cinque passaggi e ne vuole «un PR per passaggio»; le tab del modo non sono un
   passaggio, stanno dentro il passaggio 1 insieme agli altri comandi condivisi. Quindi non hanno una
   PR propria. Questo lavoro è la metà del passaggio 1 che non dipende dalla specifica 2: anatomia,
   tab, interruttore, riga «anno · valore», altezze, piede, righe di legenda, sparkline. La fila degli
   anni con il pannello e il comando Confronta sono l'altra metà e seguono; finché non arrivano, il
   select dell'anno resta e prende i 44 px sul select stesso.

## Aperto

Tre cose. Nessuna blocca il passaggio 1: per ognuna qui c'è la regola con cui si lavora finché il
designer non dice altro.

### 1. Le tab stanno sopra o sotto il grafico

Il documento dice tutte e due le cose. Nella specifica 1 i comandi stanno «sempre sopra il grafico:
anno, poi modo di lettura, poi il confronto»; nella specifica 3 la riga di tab «sta sotto il grafico e
non sopra perché cambia la lettura, non il dato». I suoi mockup fanno tutte e due: sotto in Pensioni,
Ricchezza e nella scheda principale del Debito, sopra nella scheda «Com'è fatto» del Debito
(Forma · Chi lo possiede · Durata).

Regola con cui si lavora: **sotto il grafico quando la tab rilegge la stessa serie** (Miliardi · % del
PIL, Mediana · Media · Totale), **sopra quando sceglie quale serie si vede** (Forma · Chi lo possiede ·
Durata). Nel primo caso il lettore guarda e poi decide come rileggere; nel secondo la tab è la domanda
della scheda, e senza di lei il grafico non esiste. Nella scheda a due colonne le tab del primo tipo
stanno in fondo alla colonna sinistra.

### 2. Il perimetro del selettore della misura

Tre differenze fra il documento e questa spec, tutte piccole:

- **`/lavoro`.** Il documento dice che ha «una lettura sola» e non usa le tab. Ma
  `src/site/come-va.ts` ha un `.view-switch` con nome accessibile «Come leggere le serie», che
  cambia esattamente la lettura. Regola: entra, perché è la stessa scelta scritta una quarta volta.
- **`/le-mie-tasse`.** Il documento la elenca (Euro · Al giorno · %); questa spec tiene la pagina
  fuori. Regola: il componente si costruisce ora, la pagina lo adotta nel passaggio 2 del documento,
  insieme allo scontrino e alla mediana precompilata.
- **«Mostra» di Regioni** (due voci). Non è nell'elenco del documento ma sono due letture: entra.

Da correggere nel documento, non qui: attribuisce `.unit-switch` a `/regioni`. Nel codice
`.unit-switch` esiste in un punto solo, dentro `mountUnitSwitch` in `src/site/app/playground.ts`,
ed è l'euro/quota di
Pensioni, Debito e Ricchezza.

### 3. La sparkline entra nel passaggio 1

Il documento la definisce come il secondo e unico altro tipo di grafico (linea sola in `--primary`,
2 px, punto sull'ultimo valore, da 36 a 70 px, mai barre in piccolo) e la usa nella scheda scura
«Quanti pensionati» del mockup desktop. La prima stesura la teneva fuori.

Il componente c'è già: `renderEchartsSparkline` in `src/site/app/charts.ts`, con
`shape: "bars" | "line"` fra le sue opzioni. Ma il default di `charts.ts` non decide niente: la
chiamata è una sola, in `drawSpark` dentro `src/site/app/questions.ts`, e passa sempre
`shape: answer.shape ?? "bars"`. La forma la scelgono le schede, una per una, e cambiare il default
non avrebbe effetto.

E le due schede che oggi disegnano barre non sono serie storiche in miniatura: sono distribuzioni,
le 34 classi di reddito del MEF e le missioni di spesa, e `questions.ts` scrive accanto a ognuna il
perché: «conta la lunghezza di ogni barra, che è un conteggio». Il documento argomenta contro le
serie storiche disegnate a barre, dove le differenze sono pochi pixel e la direzione è l'unica cosa
leggibile: è un'altra cosa.

Regola con cui si lavora: una serie storica è sempre una linea, e il `?? "bars"` della chiamata
sparisce perché ogni scheda dichiara la sua forma; una distribuzione resta a barre e la ragione
resta scritta. Prima di implementare va chiesto al designer, perché la lettera di «mai barre in
piccolo» toglierebbe anche le distribuzioni.

## L'anatomia (specifica 1)

### Quello che sta una volta per pagina

1. **Occhiello e domanda.** Filo 22×2 px `--primary`, occhiello 14 px 700 `--muted` nella forma
   «tema · fonte» («Pensioni · Eurostat»), poi l'h1 con la domanda: 32 px sotto i 768 px, 48 px sopra,
   `--tracking-tight`. Oggi gli h1 vanno da 40 a 56 px e ogni pagina si scrive il suo `clamp()`
   (`.section-heading h1`, `.regions-page h1`, `.come-va-page h1`, `.income-intro h1`). Il titolo
   prende un ruolo in `:root` come le cifre, altrimenti torna a scollegarsi come si erano scollegate
   le cifre prima di `test/type-scale.test.ts`.
2. **Risposta.** `--surface-soft`, bordo sinistro 4 px `--primary`, padding 16 px; etichetta 14 px
   `--muted`, cifra 40 px 700 `--primary`, frase 16 px `--ink` che dice che cosa significa. La base è
   `.europe-answer` in `public/styles.css`, che ha già fondo, bordo e raggio giusti. La cifra
   prende la misura da `--type-answer`, oggi `clamp(28px, 3vw, 40px)`: alzare il minimo a 40 px resta
   dentro `test/type-scale.test.ts`, perché `--type-figure` arriva a 32.
3. **Fila degli anni.** Etichetta «ANNO» e «Tutti gli anni» sulla prima riga, chip sulla seconda. È la
   specifica 2, fuori da questo passaggio: finché non arriva, il select resta e prende
   `min-height: 44px` sul select stesso, e l'anno si scrive nella frase della risposta. Il documento è
   esplicito: i chip senza il pannello sono l'unica opzione peggiore di oggi.

### Quello che sta in ogni scheda

4. **Titolo della scheda e Confronta.** Titolino 16 px 700 sopra la tela, a sinistra; il chip
   «Confronta» da 44 px a destra (specifica 4, fuori da questo passaggio).
5. **Riga «anno · valore».** In `--font-mono` 14 px sopra la tela, scritta con `textContent` da
   `renderEchartsTimeLine`, `mountCategoryBars` e `mountStackedBar`. Il valore scelto non vive solo nel
   tooltip: su un telefono il tooltip chiede di tenere il dito premuto, cioè è una risposta che spesso
   non arriva. Quando il dato di quell'anno non è pubblicato, la riga lo dice e non stima nulla.
6. **Grafico.** Altezza `--chart-height`, variabile nuova da definire in `:root`: 240 px sotto i 576,
   300 fino a 991, 360 da 992. Eccezioni dichiarate, con l'altezza decisa dal numero di righe: barre
   per categoria, le 21 regioni (righe da 44 px, perché si toccano), la classifica europea, i tre
   pannelli di `/lavoro` (300 px sotto i 992, non 500 come oggi). Sotto i 992 px nessun nome di
   categoria dentro la tela: i nomi dei governi escono, diventano chip sopra il grafico, e la riga
   sopra la tela nomina il governo del trimestre scelto.
7. **Legenda a righe.** Griglia `12px minmax(0,1fr) auto minmax(44px,auto)`, allineamento `start`,
   pallino 10×10 con `margin-top: 7px` perché resti sulla prima riga del nome, valore e quota in
   `--font-mono` 500 con `tabular-nums`. La riga cresce: «Contributi di lavoratori e imprese» è il nome
   più lungo del portale e a 390 px sta su due righe. Le cifre di contorno di oggi (le altre voci di
   `.playground-readout`) diventano righe senza pallino. Ogni serie che sta nel grafico sta anche in
   legenda con il suo colore; un residuo senza fetta propria va scritto che è un residuo.
8. **Tab della misura**, e sotto **l'interruttore degli euro di oggi**. Le due sezioni qui sotto.
9. **Piede.** La nota di metodo, poi la fonte 14 px `--muted` a sinistra e **Condividi** 14 px 700
   `--primary` a destra (`navigator.share`, altrimenti copia del link). Il link porta lo stato della
   scheda (`?anno=`, `?modo=`, `?euro=`, `?voce=`, più `scheda=` quando la pagina ne ha più d'una) e la
   pagina lo ripristina al caricamento.

### Quello che chiude la pagina

10. **Prossime domande.** Tre righe alte 56 px, 16 px 700, freccia `--primary`: il link «Continua» di
    oggi per primo, poi le pagine che seguono nello stesso gruppo di `NAV_LINKS`. La riga «Continua»
    sparisce. È `renderRelatedQuestions` in `src/site/app/nav.ts`.

### Da 992 px

La scheda principale va a `grid-template-columns: .34fr .66fr`: a sinistra risposta, fila degli anni,
tab, interruttore e piede; a destra titolino, riga «anno · valore» e grafico. Il piede resta nella
colonna sinistra, come nel mockup: la prima stesura lo faceva occupare le due colonne, ma nel mockup di
Pensioni la nota lunga («Gli ultimi due anni non sono ancora pubblicati») ci sta senza allargarsi.

Questa è la regola che risolve la composizione larga di oggi: nella scheda degli interessi del debito, a
1280 px, le colonne dei valori misurano 182 e 164 px dentro una scheda larga 1320, quindi il numero che
dovrebbe dominare sta in un angolo e restano ottocento pixel vuoti.

### Pagina per pagina

- **Pensioni**: è la pagina con i nomi di legenda più lunghi, quindi la riga di legenda si prova qui
  per prima. La distinzione fra la missione 025 del bilancio e la spesa ESSPROS resta scritta.
- **Debito pubblico**: forma, detentori e durata diventano una scheda sola con tre tab sopra un'unica
  barra al 100%; gli interessi restano la scheda scura, con la sparkline; «E rispetto agli altri paesi
  UE?» diventa una riga-link a `/europa?voce=debito` invece di un rimando in basso che si chiama
  «prima».
- **Ricchezza**: il calcolatore resta com'è (è un modulo, non un grafico); le sette schede diventano
  quattro visibili più «Altre 3 domande»; «La posizione fra due soglie è una stima del portale» resta.
- **Regioni**: `regioni.ts` passa alle stesse classi; righe da 44 px; la chiave dei colori va nelle
  righe di legenda; gli aggregati («Altre 5 in attivo») vanno su `--surface-track`, in corsivo, in
  `--muted`, senza barra e con la parola «sommate» scritta, perché tredici territori sommati non sono
  confrontabili con la Lombardia.
- **Europa**: la scheda non ha titolo, la domanda è l'h1; «Che cosa confrontiamo» sta sopra la
  risposta, che dipende da lei; lo storico diventa una seconda scheda con i paesi come righe di
  legenda.
- **Lavoro, Crescita, Pressione fiscale**: il primo riquadro diventa la risposta, ogni serie ha una
  riga di legenda, i nomi dei governi escono dalla tela sotto i 992 px; dove il 2025 manca la riga dice
  quali paesi si fermano al 2024, invece di lasciare la cella vuota.
- **Previsto e speso**: nessun grafico. Il posto del grafico tiene i quattro passi dalla legge di
  bilancio al pagato, in colonna sotto i 768 px, con gli scarti scritti accanto alle frecce.

## Il selettore della misura (specifica 3)

- **Un componente.** `<div class="mode-tabs" role="tablist" aria-label="Misura">` con un
  `<button role="tab" aria-selected data-mode>` per opzione. `createModeTabs(host, options, current,
  onChange)`, senza stato proprio; con una sola opzione non disegna nulla; ← → spostano il fuoco,
  Invio e Spazio attivano. Riga alta 44 px, 14 px 700, tab attivo in `--ink` con un filo 2 px
  `--primary` sotto, gli altri in `--muted`, 20 px fra un tab e l'altro.
- **Mai un tab solo, mai tab per simmetria.** Solo se il dato ha almeno due letture vere.
- **Mai più di tre.** È il motivo per cui la correzione dell'inflazione non entra qui: su Ricchezza
  farebbe 6 e 8 tab.
- **Che cosa cambia.** Grafico, riga sopra la tela, cifra e frase della risposta, legenda, `?modo=`
  nell'URL. L'anno scelto resta.
- **Che cosa sostituisce.** `.unit-switch` (`playground.ts`); il `.view-switch` di `/lavoro`
  (`come-va.ts`); i menu con due-quattro voci che cambiano lettura: Misura di Debito (2), di
  Ricchezza (3 e 4), di Europa (3) e di Regioni (3), Mostra di Regioni (2), Ambito di Previsto e speso
  (2). Il `.view-switch` del catalogo cambia vista e non lettura, e resta.

## L'interruttore degli euro di oggi

Com'è oggi: un comando solo in cima a home, `/pensioni`, `/debito-pubblico` e `/ricchezza`
(`#value-mode-switch`), che rivaluta ogni scheda in euro della pagina, non tocca quote, conteggi e
indici, non vale prima del 2003 e si azzera a ogni caricamento (`valueMode: "nominal"`,
`createAppState` in `src/site/context.ts`, scritto dal clic sul listener di
`elements.valueModeSwitch` in `src/site/app.ts`).

Come diventa, dal documento e dalla schermata `euro-switch`:

- **Dove.** Riga da 44 px subito sotto le tab, sopra il piede, solo nelle schede in euro. Il bersaglio è
  tutta la riga, non il pomello.
- **Forma.** `<button role="switch" aria-checked>` 44×26, raggio 80 px, pista `--line-strong` da spento
  e `--primary` da acceso, pomello 20 px `--card`. Etichetta «In euro di oggi» 14 px 700 `--ink`, e
  sotto, in 12 px `--muted`, «Vale per tutte le schede in euro di questa pagina».
- **Portata.** Uno stato per pagina: accendere quello di una scheda accende anche gli altri, e la frase
  lo dice prima che succeda. Lo stato resta dov'è oggi, `AppState.valueMode`: nessuna scheda tiene
  stato proprio, tutte leggono lo stesso valore e chiamano lo stesso `onChange`.
- **Che cosa cambia.** Tutte le schede in euro della pagina insieme: grafico, riga sopra la tela
  («2022 · euro di oggi»), cifra ed etichetta della risposta, legenda, e la fonte aggiunge
  «· ISTAT NIC».
- **Che cosa resta scritto.** Da acceso, sotto un filo `--line`, la risposta tiene il valore pubblicato:
  «Come pubblicato: 178.112 €. Rivalutato con l'indice ISTAT dei prezzi». Da spento dice «In euro come
  pubblicati dalla fonte». È il vincolo di accettazione della sezione sui principi: nessuna scheda
  mostra una cifra rivalutata senza la cifra pubblicata accanto.
- **Dove non c'è.** Schede in quota, conteggio o indice: al suo posto una riga 12 px `--muted`, «Una
  quota non cambia con l'inflazione: questa scheda resta uguale». Le schede che oggi si escludono da
  sole tengono la loro frase («Questa scheda resta come pubblicata», in
  `src/site/app/playground.ts`).
- **Prima del 2003.** L'indice ISTAT parte dal 2003. Gli anni precedenti restano come pubblicati, nel
  grafico sono barre tratteggiate (un pattern, non una tinta nuova, altrimenti `test/theme.test.ts`
  cade e il tema scuro perde il tratteggio), sotto la tela una nota in `--surface-soft` dice da quale a
  quale anno, e il tooltip su quegli anni dice «come pubblicato».
- **Stato.** `?euro=oggi` accanto a `?anno=` e `?modo=`, ripristinato al caricamento. Non si porta da
  una pagina all'altra: ogni pagina parte come pubblicata, come oggi.
- **Che cosa sostituisce.** `#value-mode-switch` e la `.analysis-toolbar` in testa a home, pensioni,
  debito e ricchezza, e il `details` «Come vengono rivalutati gli euro» che sta sotto di loro: la
  spiegazione passa nella riga della risposta. Vanno tolti dalle pagine italiane e dalle gemelle
  inglesi insieme, comprese `analisi.html` finché resta pubblicata.

## Allineamento con i principi di design

I dieci principi di `AGENTS.md`, e che cosa chiede ognuno a questo lavoro. Dove il nuovo disegno tira
in direzione opposta, è scritto.

1. **Una domanda per pagina, la risposta per prima.** Il riordino rafforza il principio: la risposta
   passa subito sotto la domanda, prima dei comandi. Una tensione c'è, ed è nella home: il mockup manda
   il Sankey sotto la piega dietro «Vedi come diagramma». Il documento stesso lo chiama uno scambio.
   Non è in questo passaggio, e quando arriva si decide guardando questo principio, non la lunghezza
   della pagina.
2. **Fonte e inferenza restano separate.** È il punto su cui l'interruttore poteva fare danno: da
   acceso, la cifra grande è un calcolo del portale. Il disegno tiene «Come pubblicato: …» nella
   risposta e aggiunge «· ISTAT NIC» alla fonte. Vincolo di accettazione: nessuna scheda mostra una
   cifra rivalutata senza la cifra pubblicata accanto e senza nominare l'indice. Restano visibili anche
   «è un calcolo del portale» delle regioni e «è una stima» della ricchezza.
3. **Mai dire più di quanto dicono i dati.** Le barre tratteggiate prima del 2003 esistono per questo.
   La riga «anno · valore» non stima nulla quando il dato manca: dice che non è pubblicato. Gli
   aggregati di `/regioni` perdono la barra, perché una somma di tredici territori non si confronta con
   una regione. La classifica europea resta «dal valore più alto al più basso, non dal migliore al
   peggiore».
4. **Italiano semplice, senza voce da macchina.** Ogni stringa nuova («In euro di oggi», «Vale per
   tutte le schede in euro di questa pagina», «Tutti gli anni», «Confronta», «Condividi») nasce dentro
   `` t`…` `` e va in `src/site/i18n/en.ts` (`node scripts/i18n-keys.ts --missing`). I conteggi passano
   da `countLabel` (`src/site/app/format.ts`). Niente trattini lunghi. «Qui sopra» e «qui sotto»
   vanno riverificati: l'anatomia sposta blocchi, e a 390 px l'ordine è quello della colonna singola.
5. **Mobile first e due temi.** Tutti i token citati esistono già in `public/styles.css`, e quelli
   che cambiano con il tema sono definiti in tutti e due i blocchi: `--surface-soft`, `--surface-track`, `--line-strong`, `--line`, `--ink`,
   `--paper`, `--card`, `--muted`, `--primary`, `--primary-strong`, `--font-mono`, `--tracking-tight`,
   `--radius`, `--type-answer`. L'unica nuova è `--chart-height`, che va definita in `:root` e
   ridefinita alle due larghezze. Nessun esadecimale nuovo e nessun `rgba()` fuori dai due blocchi:
   `test/theme.test.ts` lo verifica sui moduli emessi. Ogni bersaglio a 44 px sul comando, non
   sull'etichetta che lo contiene. Il tratteggio delle barre e la pista dell'interruttore vanno visti
   nei due temi: in scuro `--line-strong` su `--card` è il contrasto che decide se l'interruttore
   spento si vede.
6. **Invitare a guardare nei dati, senza obbligare.** Il primo schermo resta leggibile senza toccare
   nulla: risposta, anno e grafico. Il passo in più resta e cresce: «Tutti gli anni», la nota di
   metodo, il link alla pubblicazione, «Altre 3 domande» su Ricchezza, «Mostra altre 6» sul catalogo.
7. **Trovabilità.** Le tre prossime domande vengono da `NAV_LINKS` via `renderRelatedQuestions`:
   nessun elenco scritto a mano nelle pagine, altrimenti si scollegano dal registro. Il gruppo di
   `/lavoro` resta come sta finché non si decide il nome: spostarla in «E rispetto agli altri?»
   mette insieme le tre pagine governo per governo, ma quel nome promette un confronto internazionale
   che la pagina non fa.
8. **Bilingue con l'italiano come sorgente.** Ogni pagina italiana toccata ha la gemella sotto
   `public/en/` con gli stessi id (`test/i18n.test.ts`). I nomi dei parametri restano italiani anche
   sotto `/en` (`?anno=`, `?modo=`, `?euro=`): sono chiavi di stato, non testo del lettore, e cambiarli
   per lingua romperebbe i link condivisi fra le due versioni. Si traducono le etichette, non le
   chiavi. I nomi ufficiali delle fonti restano italiani in tutte e due le lingue.
9. **Un solo passo di build, niente framework.** `createModeTabs` e l'interruttore vivono in
   `src/site/app/charts.ts`, con export con nome. Il modo è un'unione chiusa con `switch` esaustivo e
   `assertNever`; niente `any`, niente `@ts-ignore`, nessun cast che non sia `as const`
   (`npm run check:escapes`). Nessuno stato a livello di modulo: il valore del modo e quello
   dell'interruttore viaggiano dentro `AppContext`, come già fa `chartCompare`. Il colore si legge
   chiamando `siteTheme()` dentro la funzione che disegna, mai da una costante presa al momento
   dell'import: è il bug che `regioni.ts` aveva con le sue sette costanti di colore. `refreshTheme()`
   resta l'unico punto che rilegge la tavolozza, una volta per cambio di tema e non a ogni render.
10. **Verifica prima di dichiarare fatto.** `npm run check` verde a ogni passaggio, poi la pagina
    aperta a 390, 820 e 1280 px, in italiano e in inglese, nei due temi, e `?v=` alzato in tutte le
    pagine IT ed EN (`test/i18n.test.ts` controlla che coincidano). I test non vedono la resa grafica:
    la verifica a occhio non è facoltativa.

Nessuna pagina nuova, quindi la lista «Aggiungere una pagina» non si applica. `site-assets.json` non
cambia: i componenti nuovi stanno dentro `charts.ts`, che è già emesso e già in elenco.

## Fuori da questo lavoro

Home, Le mie tasse, Redditi e il calcolatore di Ricchezza; i chip degli anni con «Tutti gli anni»
(specifica 2); il comando Confronta (specifica 4); la ricerca nel menu e la barra fissa in basso.

E le quattro cose che il documento mette fuori sequenza. Sono state verificate oggi, una per una:

| | Stato verificato |
|---|---|
| `sync:regions` | `public/data/territorial-accounts.json` e `state-spending-regions.json` hanno `years` che finisce al 2023, e nessuno script di `package.json` li tocca. È l'unica voce che vale un dato vecchio a schermo, e il documento la vuole subito e da sola. |
| `/analisi` | è in `site-assets.json`, ma non in `NAV_LINKS`, non in `public/sitemap.xml`, non in `public/llms.txt`, e non ha la gemella `public/en/analisi.html`. O si pubblica davvero, o si toglie la riga. |
| Bersagli sotto i 44 px | `.tax-input-field` non ha `min-height` in `public/styles.css`; il `summary` di `/redditi` nemmeno. |
| Raggruppamento delle migliaia | Risolto il 13 settembre: `numberFormatter`, `decimalFormatter` e `axisNumberFormatter` usano `useGrouping: "always"`. Si legge «3.095,9» in IT e «3,095.9» in EN, senza cambiare precisione o dati. |

## Verifica, a ogni passaggio

`npm run check`; pagina aperta a 390, 820 e 1280 px, in italiano e in inglese, nel tema chiaro e in
quello scuro; `/code-review` e critica di design; `?v=` alzato in tutte le pagine.

## Da sapere

- Il selettore IT/EN a 44 px sta su un ramo a parte, `fix/lang-toggle-tap-target`, ancora aperto.
- `claude/language-switch-navbar-f27333` non esiste più su origin. Nel frattempo la PR #23 ha deciso
  la stessa cosa in `main`: la lingua resta in barra a ogni larghezza, tema e catalogo vanno in fondo
  al pannello.
