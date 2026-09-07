# Come siamo messi? Critica di design

## Quadro generale

Il sito fa bene la cosa più difficile: quasi ogni scheda dichiara la fonte, distingue il dato pubblicato dal calcolo del portale e rifiuta le percentuali su basi che cambiano segno (`shareOf`, `compareSummary`, le note di confine). La resa mobile regge: `report.json` non registra scorrimento orizzontale su nessuna delle tredici pagine.

I tre problemi trasversali sono altrove. Primo: **il confine fonte/calcolo è dichiarato lontano dal numero**, dentro `<details>` chiusi o nel piè di pagina, proprio dove il numero è più grande e più citabile (+987 mila con Meloni, +52,5 mld della Lombardia, 36,8% delle pensioni). Secondo: **le scritte che spiegano i numeri sono le meno leggibili della pagina**, 9-11px a 3,1-4,0:1 di contrasto, mentre i comandi principali stanno sotto i 44px di bersaglio. Terzo: **i grafici a barre e le serie storiche non sono governabili da tastiera**: `role="slider"` senza `aria-valuenow`, `role="img"` che nasconde i valori, selezione legata al solo click.

Sotto, quattordici casi in cui un testo dice il contrario del grafico che gli sta accanto: sono i rilievi in Priorità.

## Problemi ricorrenti (stessa componente condivisa, non ripetuti pagina per pagina)

- **R1 · Micro-etichette illeggibili.** `styles.css:248, 255, 366, 581, 607, 1170`: 0,56-0,7rem (9-11px) in #77847c / #78847d / #6f7d74, contrasto 3,1-4,0:1, sotto la soglia AA di 4,5:1. Sono le etichette che dicono di che cosa è il numero e le note di confine. Correzione: `var(--muted)` #5f6c65 e minimo 0,68rem. Pagine: index, previsto-e-speso, le-mie-tasse, pensioni, debito-pubblico, regioni, lavoro, crescita, pressione-fiscale, redditi, catalogo.
- **R2 · Slider senza valore.** `app.js:1710` mette `role="slider"` (sovrascrivendo `role="img"`) e `app.js:1745` imposta solo `aria-valuetext`: mancano `aria-valuenow`, `aria-valuemin`, `aria-valuemax` in tutto il file. Pagine: index, pensioni, debito-pubblico, ricchezza.
- **R3 · Barre categoriali senza tastiera.** `mountCategoryBars` (`app.js:2162, 2222`) produce un `div role="img"` con aria-label generico e selezione via `chart.on("click")`, senza `[data-stage-key]`: il gestore da tastiera di `mountPlayground` (`app.js:1455`) non ha nulla da agganciare, a differenza di `mountStackedBar` (`app.js:2095`). Pagine: pensioni, debito-pubblico (3 scene), ricchezza (2 scene).
- **R4 · Traccia che finge il 100%.** `app.js:2177` non fissa `xAxis.max` mentre `:2189` disegna `showBackground` a piena larghezza: la barra riempie l'88% di una traccia che vale il 38% del totale. Pagine: pensioni, debito-pubblico (strumenti, detentori, durata), ricchezza (composizione, distribuzione).
- **R5 · Importi che spariscono sul telefono.** Sotto i 520px `app.js:2173, 2204` lasciano la sola percentuale e il tooltip è spento (`:2184`): l'importo in euro delle voci non selezionate non è leggibile in nessun modo. Pagine: debito-pubblico, ricchezza.
- **R6 · Comandi sotto i 44px.** `.view-switch button` (`styles.css:594`, 28-34px), `.playground-controls label` (`:365`, ~39px), `.europe-method summary` (`:914`, ~21px), `.income-overview-tools a` (`:1016`, ~42px). Pagine: index, le-mie-tasse, pensioni, debito-pubblico, ricchezza, regioni, europa, pressione-fiscale, redditi, catalogo.
- **R7 · Select troncato a metà parola.** `styles.css:822` tiene `.playground-controls` a due colonne fisse sotto i 760px anche con un controllo solo: "Tutte le spese fina", "Mediana per famig", "In affitto a prezzo". Pagine: previsto-e-speso, ricchezza (3 scene).
- **R8 · Fasce di governo anonime.** `come-va.js:91` mostra il nome solo se la fascia è larga `nome.length * 6.6 + 14` px: a 390px nessun governo la supera e resta solo quello evidenziato. Pagine: lavoro, crescita, pressione-fiscale.
- **R9 · Legenda che cancella.** `europe.js:140` e `come-va.js:270`: l'intero chip è `data-remove-geo`, il tocco su "Italia" toglie l'Italia dal grafico e il recupero sta in un pannello chiuso sotto. Pagine: debito-pubblico, europa, crescita, pressione-fiscale.
- **R10 · Calcoli del portale non etichettati accanto al numero.** Ovunque i numeri in evidenza (variazioni per governo, quote, rapporti, attribuzioni) portano solo la fonte e la dicitura sta in `<details>` o nel piè di pagina, contro la convenzione applicata correttamente in `regioni.js:182` e `app.js:3635, 3694`. Pagine: tutte tranne catalogo.
- **R11 · Linee di struttura tratteggiate.** `markLine` senza `type` prende il default `dashed` di ECharts (`regioni.js:84, 123`, `come-va.js:84`), e nello stesso grafico il tratteggio significa già "aggregato" o "rottura di serie". Pagine: regioni, lavoro, crescita, pressione-fiscale.
- **R12 · Tabelle `.europe-table` illeggibili.** `styles.css:904-911`: `width:100%` più `overflow-wrap:anywhere` impediscono all'`overflow-x:auto` di entrare in funzione (numeri spezzati: "111," sopra "8"), e nessuna intestazione è `sticky` su tabelle da 26-106 righe. Pagine: europa, crescita, lavoro.
- **R13 · Palette storica non separabile.** `europe.js:17` e `come-va.js:241`: sette tinte, coppie sotto la soglia di separazione anche a vista normale (#875e18 contro #b64b3e, 10,9) e ciclo modulo che riassegna lo stesso colore dall'ottavo paese; il primo colore è `--italy-red`, dato all'UE-27 mentre l'Italia è verde. Pagine: debito-pubblico, europa, crescita, pressione-fiscale.

## Priorità

1. **ricchezza, la scheda si contraddice appena si apre.** Il campo è precaricato con 178.000 (`app.js:3325`, mediana arrotondata per difetto) mentre la soglia p50 pubblicata è 178.112: il titolo dice "Più ricca di circa il 50% delle famiglie" e due righe sotto "nel tuo gruppo (la metà meno ricca) una famiglia possiede in media 65.598 €", con il patrimonio senza casa dichiarato negativo. Correzione: usare `latest.medianWealth` non arrotondato e passare a `wealthGroupForPercentile` lo stesso percentile arrotondato del titolo (`app.js:3348`).
2. **index, lo stesso fatto con segno opposto a due schede di distanza.** La striscia KPI dice "186,9 mld € · -4,3% rispetto al 2024" (`app.js:806`, base `Math.abs`), la scheda "Un dato, tanti anni" dice "+8,5 mld € · +4,3%" (`app.js:1059`, base con segno). Correzione: togliere la percentuale dal saldo come già fa l'elenco mobile (`app.js:653`) e scrivere "il disavanzo si è ridotto di 8,5 mld €".
3. **index, il superlativo delle bolle è falso.** "Nel 2025 la voce che si è mossa di più è..." (`app.js:2428`) nomina la prima voce per punteggio attenzione (`:2397`), non per importo: in 9 anni su 19 le due classifiche divergono (2020: "Altre spese in c/capitale" +92,8 mld al posto di "Interventi" +111,0). Correzione: "la voce che spicca di più", oppure ordinare la frase su `Math.abs(delta)`.
4. **previsto-e-speso, la sottrazione a schermo non torna.** La scheda mostra Autorizzato 941,6 e Pagato 884,3 (competenza più residui, `app.js:2305`) ma sotto dice "Rimasto sulla carta 97,6 mld €", calcolato su 843,9 (`:2306`), numero che compare solo molto più in basso con un'altra etichetta. Correzione: portare in scheda "Pagato nell'anno 843,9" e spostare i 40,3 mld di arretrati nel sottotitolo.
5. **pensioni, una quota che supera il 100%.** La nota "Nel bilancio dello Stato se ne vede il 36,8%" (`app.js:2805`) mette al numeratore il bilancio 2025 fisso e al denominatore l'anno toccato sul grafico: sul 1990 diventa 106,4%. Correzione: agganciare il numeratore all'anno selezionato come già fa `app.js:2847`, e scrivere entrambi gli anni.
6. **ricchezza, la nota di confine smentisce la barra sopra di lei.** "Più di metà della ricchezza è nelle case" (`app.js:3498`) sta sotto una barra etichettata "5590,5 mld € · 46,0%"; la quota è sotto il 50% dal 2021. Correzione: calcolare la frase da `housingShare` (`:3481`) o dire il fatto vero (dal 55,7% del 2010 al 46,0% di oggi).
7. **ricchezza, la chiave di lettura del grafico è sbagliata nella stessa riga.** "Ogni fascia contiene lo stesso numero di famiglie: la metà meno ricca ne raggruppa cinquanta su cento, le altre dieci ciascuna" (`app.js:3536`). Chi si ferma alla prima parte confronta una barra da 50 famiglie con barre da 10. Correzione: aprire con la negazione e dire che la prima barra va confrontata con la somma delle altre cinque.
8. **pressione-fiscale, "stesso periodo" confronta periodi diversi.** L'Italia arriva al 2025, l'UE-27 al 2024 (`come-va.json`), ma la tessera si intitola "UE-27 · stesso periodo" e la frase di apertura dice "nello stesso periodo": il divario +1,4 contro -0,2 raddoppia per via dell'anno in più. Correzione: troncare all'ultimo anno comune, o stampare gli anni su ogni tessera.
9. **catalogo, i filtri principali non funzionano in inglese.** Le tessere dei temi passano l'etichetta tradotta (`app.js:546`) mentre le opzioni del menu conservano il nome italiano (`:531`): su `/en/catalogo` il tocco azzera il filtro e la griglia resta identica, senza alcun messaggio. Correzione: `data-theme` con il nome grezzo, traduzione solo nel testo visibile.
10. **regioni, un numero positivo che si legge negativo.** L'etichetta del punto attivo è posizionata sopra il punto senza alone e senza spazio a destra (`regioni.js:165, 171`): il "+" di "+52,5" finisce sotto la linea verde e resta visibile solo il trattino, quindi la regione con il residuo più alto d'Italia sembra in negativo. Correzione: `textBorderColor` di superficie, posizione scelta in base al punto precedente, `grid.right` più largo.

## index (`/`)

La home mette il fatto prima della spiegazione ed è l'unica pagina in cui l'elenco mobile del conto applica correttamente il divieto di percentuale sui saldi. Il costo è che gli stessi numeri, sul desktop, sono trattati con regole diverse, e che il secondo livello del Sankey (dove sta metà del contenuto) non è raggiungibile senza puntatore.

**Pagina**
- **critical**, striscia KPI e scheda "Un dato, tanti anni" (`app.js:806` e `:1059`, `state-account.json`): stesso fatto con segno opposto, "-4,3%" contro "+4,3%". Correzione: niente percentuale sui saldi, direzione a parole.
- **moderate**, i quattro menu della home (`styles.css:133, 140, 230, 367`): `outline: 0` senza sostituto, mentre Europa (`:896`), Redditi (`:1052`) e Regioni (`:1151`) rimettono l'anello. Correzione: `:focus-within { outline: 3px solid var(--green) }`.
- **moderate**, blocco fonti sotto "In breve" (`app.js:3834, 2080`): sei link in grassetto con i codici grezzi (`RND_SAL_CRU_ESERC_001`), e "apri la pubblicazione" porta a un endpoint CKAN che restituisce JSON. Correzione: un solo rimando richiudibile, codice in `<small>`, etichetta "apri la scheda del dataset (JSON)".
- **moderate**, mazzo "Le altre domande" e piè di pagina (`app.js:197-198` e `:212-213`): le stesse 11 domande, stesso testo, due volte di fila, insieme il 43% dell'altezza a 390px. Correzione: nella home ridurre il piè di pagina ai soli link di servizio, come già fa la guardia di `:227`.
- **minor**, tre pulsanti dell'hero (`index.html:64-66` contro `app.js:118, 120`): unici testi scritti a mano fuori da `NAV_LINKS`, quindi la stessa pagina ha due nomi. Correzione: costruirli dal registro.
- **minor**, riquadro "Rispetto alla legge" (`app.js:1058-1061`): stampa "+0,0 mld €" su uno scarto reale di 16,4 mln sotto la soglia di 50 mln. Correzione: parola al posto della cifra, importo esatto nella riga piccola.
- **minor**, tre istruzioni "Tocca" a 1280px (`index.html:83`, `app.js:1048, 2417`), con `.sankey-hint` nascosto proprio sotto i 760px (`styles.css:796`). Correzione: verbo unico e logica invertita.
- Ricorrenti presenti: R1, R6, R10.

**Grafico: Sankey del conto dello Stato**
- **critical**, larghezze del drill-down (`app.js:710-712`): `layoutFloor` sostituisce il valore vero quando è piccolo, l'etichetta no. Aprendo "Altre entrate" tutte e 7 le figlie stanno sotto il pavimento di 79,2 mld e la colonna sinistra somma 1.393 mld contro 941,6 a destra, mentre il testo promette "più una striscia è larga, più soldi passano di lì". Correzione: pavimento all'1% e dichiarazione in nota.
- **moderate**, apertura del dettaglio (`app.js:787`, `index.html:100`, `styles.css:948`): unico binding è il click ECharts, il contenitore è `role="img"` senza `tabindex`, e la lista di pulsanti equivalente è nascosta su desktop. Correzione: contenitore focalizzabile con Invio e frecce, o lista visibile anche a 1280px.
- **moderate**, intestazioni di colonna e suggerimento (`app.js:755`, `styles.css:137`): #829087 a 10px (8px su mobile) fa 3,31:1 e #77847c fa 3,87:1. Correzione: almeno 4,5:1 e minimo 11px.
- **moderate**, colori del drill-down (`app.js:569-570, 587, 748`): scala di una tinta assegnata per posizione, fino a #d2e4dd, cioè 1,50:1 pieno e 1,18:1 come flusso. Correzione: una tinta per categoria, nessun tono sotto 3:1.
- **moderate**, intestazioni e nodo centrale (`app.js:686, 755`): "DA DOVE ARRIVANO / DOVE VANNO" al presente e "Conto dello Stato 941,6 mld €", cioè lo stesso numero che la tessera chiama "Spese autorizzate", tre centimetri sotto un paragrafo che parla di 884,3 e 728,4 "davvero". Correzione: "Entrate previste" / "Spese autorizzate" e un'etichetta che dica che cosa è il totale.
- **minor**, barrette dell'elenco a 390px (`app.js:658, 686`): scala sul totale del conto dentro un gruppo intitolato "Entrate previste 754,6 mld €". Correzione: dichiarare il fondo scala.

**Grafico: elenco del conto (solo mobile)**
- **critical**, gruppo "Entrate previste" (`app.js:658` con `:686`): le barre sono misurate su 941,6 mld, non sui 754,6 del titolo sopra. Misurato: "Entrate tributarie" riempie il 69,0% della traccia invece dell'86,4%, e la traccia #edf0e8 su card #f1f5eb fa 1,04:1, quindi il fondo scala non è nemmeno visibile. Correzione: totale di gruppo, o denominatore dichiarato.
- **moderate**, elenco dopo "Vedi dettaglio" (`app.js:659, 690`): il denominatore resta il totale generale e non c'è larghezza minima, quindi voci da 2,3-6,8 mld diventano 1-2px. Correzione: scalare sul massimo della lista, come `mountCategoryBars`.
- **moderate**, barre "Altre entrate" #7eaa91 e "Spesa in conto capitale" #8bb8bd sulla traccia #edf0e8: 2,27:1 e 1,88:1, sotto 3:1, su un segno alto 6px. Correzione: tinta unica satura.
- **moderate**, riquadro "Da finanziare" (`app.js:645-646, 653`): la voce più importante è l'unica senza barra e senza il rosso che ha nel Sankey, incollata sotto "Spesa in conto capitale". Correzione: barra rossa in coda al gruppo entrate, così 754,6 + 186,9 si chiude a 941,6.
- **moderate**, testo attorno all'elenco (`styles.css:773, 952`, `index.html:116`): sopra manca la frase con i numeri (spenta sotto i 760px) e la sezione non ha titolo domanda; sotto, "In breve" parla di un diagramma che a 390px non è in pagina. Correzione: frase breve sopra l'elenco, testo di lettura dipendente dal formato.
- **minor**, ogni riga (`app.js:651, 654-661`): manca la quota percentuale che le barre cercano di comunicare, e per quattro rettangoli statici si inizializzano quattro istanze ECharts con `ResizeObserver`. Correzione: "652,0 mld € · 69% del totale" e un `div` a larghezza percentuale.

**Grafico: bolle "Quali movimenti meritano attenzione?"**
- **critical**, diametro (`app.js:2396, 2417, 2433`): la dimensione è `score * sqrt(share)` ma la nota sopra dice che misura solo lo scostamento e il testo di confine dice il contrario; la bolla più grande è etichettata "Vicino al solito". Correzione: una sola frase e il punteggio leggibile.
- **critical**, frase di lettura (`app.js:2397, 2420, 2428`): "la voce che si è mossa di più" è la prima per punteggio, non per euro; divergono in 9 anni su 19. Correzione: cambiare il superlativo o l'ordinamento.
- **moderate**, scala (`app.js:2407`): `95 + attention/max * 75`, lineare sul diametro e con pavimento: rapporto massimo fra aree fisso a 3,2 volte e area minima al 31% della massima, con tre bolle da -65 mln a -6,7 mld indistinguibili. Correzione: barre orizzontali ordinate per punteggio.
- **moderate**, testo dentro le bolle a 390px (`styles.css:406`, `app.js:1967`): 0,64rem (10,2px) e l'euro che va a capo da solo. Correzione: 0,8rem e spazio unificatore.
- **moderate**, etichette (`app.js:2394`): "Interventi", "Oneri comuni di parte corrente", "Altre spese in c/capitale" prese grezze, unico punto della home senza riscrittura tipo `BUDGET_CATEGORY_LABELS`. Correzione: mappa in italiano corrente più nome ufficiale nel riquadro.
- **moderate**, selezione di una bolla (`app.js:1418`, `index.html:125`): lo stage viene riscritto con `innerHTML` senza ripristinare il fuoco, dentro un `aria-live` che copre tutta la scheda. Correzione: aggiornare classi e `aria-pressed`, spostare `aria-live` sul solo riquadro di lettura.
- **moderate**, selezione delle voci (`app.js:2397, 2401, 2403`): taglio silenzioso alle prime sette e soglia `historyCount >= 3`, con il 2007 calcolato su tre osservazioni. Correzione: dichiarare entrambe le regole.
- **minor**, testo di confine (`app.js:2433`): "prova Rivalutato a oggi qui sopra" con l'interruttore 2.800px più in alto a 390px. Correzione: ripetere l'interruttore nella scheda.

**Grafico: "Un dato, tanti anni"**
- **critical**, riquadro di confronto (`app.js:1059`): `changePercent` senza guardia di segno. Verificato sui dati: risparmio pubblico 2012 stampa +4371,9%, saldo primario 2004 +2515,7% e 2020 -1446,8%, mentre il pannello di trascinamento dello stesso grafico rifiuta la percentuale (`:1493-1500`). Correzione: riusare `compareSummary`.
- **moderate**, primo riquadro (`app.js:1062, 1064`): intestazione "2025, RENDICONTO" con sotto "previsione definitiva". Correzione: intestazione "previsione definitiva", fonte nella riga piccola.
- **moderate**, area di disegno (`index.html:149`, `styles.css:37`, `app.js:1049`): la frase con i valori è `visually-hidden`, non c'è nessuna etichetta diretta né sul minimo del 2020 né sull'ultimo punto, e a 390px l'asse si ferma al 2023 mentre il punto selezionato è il 2025. Correzione: rendere visibile la frase e etichettare due punti.
- **moderate**, asse verticale (`app.js:1600-1609`): lo zero è una griglia come le altre e cade sul bordo alto, su una serie di saldi. Correzione: `markLine` a 0 con etichetta "0 = pareggio".
- **moderate**, contenitore (`index.html:148` contro `app.js:1751`): unico grafico temporale del sito senza la pillola che annuncia il trascinamento, benché il confronto sia attivo. Correzione: pillola in variante scura, già pronta a `styles.css:318`.
- **moderate**, `role="slider"` senza valori (R2).
- **minor**, terzo riquadro (`app.js:1060-1061, 1066`): "+0,0 mld €" con sotto "coincide con la legge di bilancio", su una soglia del portale da 50 mln non dichiarata.

**Grafico: andamento della voce selezionata**
- **moderate**, tastiera (`app.js:926-935` contro `:1708-1710`): non passando `onSelectYear`, il grafico perde `tabIndex`, frecce, Home/End ed Esc, mentre il trascinamento col puntatore resta attivo; `styles.css:271` dichiara il contrario.
- **moderate**, `aria-live` su tutto `#sankey-detail` (`index.html:103`, `app.js:814, 1041-1046`): passando il mouse sul grafico storico il pannello viene riletto per intero decine di volte. Correzione: `aria-live` sulla sola riga di riassunto.
- **moderate**, nota di confine (`app.js:984, 906, 856-867`): "importi definitivi autorizzati, non pagamenti" compare solo se esiste un ripartito, quindi manca su "Conto dello Stato", "Da finanziare" e su ogni foglia. Correzione: nota incondizionata.
- **minor**, tacche dell'asse (`app.js:57, 931`): sempre un decimale e mai il simbolo euro ("0,0 mld", "350,0 mld"). Correzione: interi più unità dichiarata una volta.
- **minor**, blocco `.detail-change` (`app.js:969`): occhiello "Serie disponibile dal 2003" con sotto "+296,3 mld € · +83,3%", cioè due cose diverse. Correzione: "Dal 2003 a oggi".

**Grafico: scomposizione della voce**
- **critical**, netting (`app.js:2449-2469`): la rettifica del portale azzera "Giochi e lotterie" (23,1 mld pubblicati) e il filtro `> EPS` la elimina, quindi il chip "raccordo" non compare mai e l'elenco mostra una riga sola. Correzione: mostrare la riga tolta come nota marcata "raccordo".
- **critical**, "Da finanziare" e "Conto dello Stato" (`app.js:836-841, 856-861, 980, 984`): senza `breakdown` il titolo diventa "Il confronto" e la nota di confine sparisce, proprio sulle due voci più equivocabili; le due barre disegnate (754,6 e 941,6) nascondono la differenza di cui parla il pannello. Correzione: nota incondizionata e barra unica con la parte scoperta in rosso.
- **moderate**, larghezza delle barre (`app.js:959, 982`): scala sul massimo della lista senza quota stampata, quindi IRPEF (67% del gruppo) e "Relazioni finanziarie" (29%) riempiono entrambe la riga. Correzione: aggiungere "importo · quota%" come `mountCategoryBars`.
- **moderate**, nota sotto l'elenco (`styles.css:171, 168`): #7d8981 su #f2f5ee a 10,4px, cioè 3,31:1, e chip "raccordo" a 8,8px. È il testo che separa la fonte dal calcolo.
- **moderate**, gruppi con una sola sotto-voce (`app.js:980-983`): 7 dei 22 drill-down 2025 disegnano una barra piena che ripete il titolo. Correzione: frase al posto dell'elenco.
- **minor**, riga "Altre N voci" (`app.js:877-881, 982`): stessa barra e stesso peso di una categoria vera, in coda anche quando è più grande delle righe sopra (20,2 mld dopo 6,3 mld). Correzione: tinta più chiara e chip "somma".

**Funziona:** nessuno sforamento a nessuna larghezza, elenco mobile del conto con la regola sui saldi applicata bene, e la sezione delle bolle apre con il fatto e poi lo ridimensiona invece di allarmare.

## previsto-e-speso (`/previsto-e-speso`)

La pagina spiega bene tre parole difficili (previsione definitiva, accertato, residui) e chiude con la frase che fa la sottrazione al posto del lettore. Il problema è che i numeri che confronta non sono coerenti fra la scheda in alto e il percorso sotto, e che la seconda metà del contenuto (le entrate) è nascosta dietro un menu chiamato "Ambito".

**Pagina**
- **critical**, scheda "Spese finali" e percorso (`app.js:2305-2306, 2316`): "Pagato 884,3" con "Rimasto sulla carta 97,6", che è calcolato su 843,9. Correzione: allineare etichetta e base.
- **moderate**, selettore VOCE a 390px: R7, con voci fino a 48 caratteri (`app.js:2260`).
- **moderate**, struttura della pagina (`previsto-e-speso.html:64-81`, `app.js:3161, 4303`): unica pagina esplorativa senza `.question-deck`, quindi la domanda sulle entrate esiste solo dentro il menu "Ambito" e `report.json` registra `scenes: []`. Correzione: due scene e due pulsanti.
- **moderate**, frase di apertura (`previsto-e-speso.html:70`): "va dalla previsione iniziale" è vera solo per la spesa; il percorso entrate parte dalla previsione definitiva. Correzione: testo neutro, differenza nel `lead` della scena.
- **moderate**, le due schede riassuntive (`app.js:2312-2313` contro `:2318-2324`): l'occhiello promette "tre numeri" ma le terne non sono parallele (Accertato al posto della previsione definitiva, che finisce in nota) e la scheda entrate mostra sei cifre. Correzione: stessa terna o spiegazione esplicita.
- **moderate**, primo caricamento (`previsto-e-speso.html:61, 77`, `app.js:4290-4295`): due contenitori vuoti, uno alto 390px, in attesa di quattro fetch fra cui `analyses.json` da 7,5 MB, senza testo di riserva. Correzione: placeholder statici.
- **moderate**, gerarchia dei titoli (`previsto-e-speso.html:56, 68, 74`, `styles.css:350, 570`): nessun `h1` e, a 1280px, titolo di pagina e sottosezione entrambi a 64px. Correzione: `h1` e scala ridotta.
- **moderate**, indicatori derivati (`app.js:2341-2342, 2360`): R10.
- **moderate**, a 390px le due schede si impilano (`styles.css:743, 790`) mentre il testo promette "qui li metti uno accanto all'altro" (`previsto-e-speso.html:58`). Correzione: "in fila", più una barretta proporzionale per tessera.
- **minor**, note di ripiego (`app.js:2086`): "passaggio successivo" sotto due tessere su quattro, dove il lettore si aspetta la spiegazione del numero.
- **minor**, chiusura di pagina (`previsto-e-speso.html:82` e `app.js:236`): due inviti consecutivi alla stessa pagina.
- Ricorrenti presenti: R1, R7, R10.

**Grafico: tessere "Spese finali 2025"**
- **critical**, la differenza mostrata (57,3) non è quella dichiarata (97,6). Correzione come sopra.
- **moderate**, "Pagato 884,3" contro "Pagato nell'anno 843,9" (`app.js:2314` e `:2353`) nella stessa pagina, senza una riga che colleghi i due numeri.
- **moderate**, `.execution-grid` (`styles.css:537-541`): tre riquadri identici per una sequenza previsione, autorizzazione, esecuzione; l'esploratore sotto marca invece il dato osservato in verde. Correzione: barra a base comune o delta firmati.
- **minor**, nessun link alla pubblicazione nella scheda (`app.js:2299-2327` non chiama `sourceMarkup`).
- **minor**, `aria-live="polite"` su un blocco riempito una volta sola (`previsto-e-speso.html:61`, `app.js:4304`).

**Grafico: tessere "Entrate finali 2025"**
- **critical**, la casella centrale è l'Accertato (dato osservato) mentre nella spesa è l'autorizzato (`app.js:2312-2313` contro `:2320-2321`): la sequenza 728,8 / 783,2 / 728,4 fa sembrare che lo Stato incassi quanto previsto, e il divario vero (26,2 mld sotto la previsione definitiva) non è scritto da nessuna parte.
- **moderate**, tre caselle identiche senza codifica visiva, mentre 300px più sotto la stessa pagina usa frecce e accento verde (`styles.css:538` contro `:388, 392`).
- **moderate**, "Accertato ma non riscosso: 54,7" contro 783,2 meno 728,4 uguale 54,8 (`app.js:2307`): arrotondamenti incoerenti sullo stesso schermo.
- **moderate**, manca il rapporto in parole che la scheda gemella ha (`app.js:2324` contro `:2316`).
- **minor**, "versato in Tesoreria" (`app.js:2322`) mai glossato, con 34,2 mld di differenza mai nominati.
- **minor**, a 390px la riga "Previsto a fine anno" finisce centinaia di pixel sotto la casella a cui si aggancia (`styles.css:790`).
- **minor**, nessun link alla fonte nel blocco (`previsto-e-speso.html:61-62`, `app.js:2326` usa `textContent`).

**Grafico: flusso spesa (previsto → pagato)**
- **critical**, tendina "Voce" troncata a 390px (R7).
- **moderate**, quattro caselle di uguale larghezza (`styles.css:386`, `app.js:2054`): 915,8 e +25,8 occupano lo stesso spazio e i 97,6 mld "rimasti sulla carta" non sono mai disegnati.
- **moderate**, un anno alla volta (`app.js:2329-2361`): la quota pagata va dall'81,6% (2020) al 90,2% (2024) e la serie 2011-2025 esiste nei dati ma non viene mai mostrata.
- **minor**, frecce in `--italy-red` (`styles.css:388`), colore che altrove significa valore negativo (`:247, 404, 1144`), sopra passaggi neutri o in aumento.
- **minor**, "passaggio successivo" sotto due caselle (`app.js:2086`).
- **minor**, `min-height: 430px` sullo stage (`styles.css:369`) per una fila di caselle alta 130px.

**Grafico: flusso entrate (previsto → versato)**
- **critical**, la prima freccia indica un aumento (`app.js:2367-2372`): 754,6 → 783,2, cioè +28,5 mld, in una grammatica che promette perdite a ogni passaggio, e in 14 anni su 15 l'accertato supera la previsione definitiva. Correzione: togliere la previsione dalla catena o nominare lo scarto.
- **moderate**, nessuna codifica di grandezza (`styles.css:386-387`).
- **moderate**, quattro didascalie di ripiego (`app.js:2086, 2368-2371`), con "dato osservato" solo sull'ultima quando anche accertato e riscosso lo sono.
- **moderate**, `.flow-step.accent` ingrandisce e inclina la casella con il valore più piccolo (`styles.css:392`, `app.js:2371`).
- **moderate**, frecce rosse come sopra.
- **moderate**, manca la frase aritmetica che il ramo spesa ha (`app.js:2374-2375` contro `:2355-2358`), e "rapporto contabile" (`:2373`) spiega gergo con gergo.
- **moderate**, menu "Entrata" troncato a 390px (R7), con voci fino a 43 caratteri.
- **moderate**, un anno alla volta: il 93,0% del 2025 è il massimo di 15 anni e non si vede.

**Grafico: tessere quota pagata**
- **moderate**, nessun confronto nel tempo (`app.js:2353`): 89,6% è il secondo valore più alto dal 2011 e la tessera non lo dice.
- **moderate**, la tessera "Arretrati pagati" è il ponte fra 843,9 e 884,3 ma non stampa mai la somma.
- **moderate**, quota pagata e rimasto sulla carta senza etichetta di calcolo (R10).
- **moderate**, nessuna delle tre tessere dichiara l'anno, a 660px dal selettore su mobile.
- **moderate**, gli stessi due numeri ripetuti quattro volte in poche righe (`app.js:2313, 2353, 2356`).
- **minor**, scarti di arrotondamento visibili (941,6 meno 843,9 fa 97,7, la tessera dice 97,6).
- **minor**, terza tessera disallineata di 8px per la nota su due righe (`styles.css:373`).

**Grafico: tessere quota riscossa**
- **critical**, 93,0% senza termine di paragone (`app.js:2373`), quando è il massimo della serie 2011-2025.
- **moderate**, ordine e nome diversi dal gemello ("Riscosso / accertato" in terza posizione contro "Quota pagata" in prima).
- **moderate**, manca la frase di lettura che la scheda spesa ha.
- **moderate**, "Riscosso" è una somma del portale (`sync-analyses.mjs:188-194`) presentata come colonna pubblicata.
- **moderate**, tessere senza anno né voce, con il select troncato sopra.

**Funziona:** ogni tessera glossa il proprio termine tecnico sul posto, il percorso passa a colonna con frecce verso il basso sotto i 760px, e la nota di confine avverte che spendere meno del previsto non è un risparmio.

## le-mie-tasse (`/le-mie-tasse`)

Lo scontrino è il pezzo più chiaro del sito: nomi riscritti in italiano corrente con il nome ufficiale sempre raggiungibile, e le due carte contributi rendono visibile il doppio prelievo. Cade sull'interazione: aprire una riga è l'unica azione della pagina e distrugge il contesto di chi non usa il dito.

**Pagina**
- **critical**, apertura di una riga (`app.js:4182-4186, 1283`): `renderTaxReceipt()` riscrive l'intero `innerHTML`, il pulsante premuto viene distrutto, il fuoco torna al `body` e il cambio di `aria-expanded` non viene mai annunciato. Correzione: aggiornare il solo `<li>`, o ripristinare il fuoco.
- **moderate**, campi reddito e IRPEF (`styles.css:480`): `outline: 0` senza regola di fuoco, mentre Redditi ha `:focus-within` (`styles.css:1050`).
- **moderate**, righe dello scontrino e pulsante del reddito medio (`styles.css:493, 475`): passo misurato di 41px e pulsante di 36px (R6).
- **moderate**, etichette dei campi e delle carte (`styles.css:478, 515`): 3,89:1 e 3,57:1 (R1).
- **moderate**, `aria-live` su tutto lo scontrino (`le-mie-tasse.html:73`, `app.js:4174-4180`): tredici voci rilette a ogni tasto digitato. Correzione: `aria-live` sul solo totale più debounce.
- **moderate**, "Lo scontrino qui sopra" (`app.js:1356, 1361`) con layout desktop a due colonne (`styles.css:465-473`): lo scontrino è a destra, non sopra. Correzione: rimando indipendente dalla posizione.
- **moderate**, contenitori vuoti senza `min-height` né testo di riserva (`le-mie-tasse.html:73-79`, `styles.css:484`) mentre si attendono 314 KB di `state-account.json`: la pagina si allunga di colpo.
- **moderate**, campo reddito svuotato (`app.js:1259` contro `:1321, 1353`): le altre due schede spariscono, lo scontrino resta con tredici righe da 0 € e le percentuali invariate.
- **moderate**, primo schermo a 390px: sei righe di note grigie fra i campi e il risultato, con "8859 €" tagliato esattamente sulla piega.
- **minor**, "Il tuo versamento dura 0,0 secondi" (`app.js:1320, 1331`, `:57`) per redditi fino a circa 5.200 €.
- **minor**, blocco fonte (`app.js:1346` contro `redditi.html:73`): qui un paragrafo grigio di dodici righe senza intestazione né link, là un blocco con fonte, data e CSV.
- Ricorrenti presenti: R1, R6.

**Grafico: scontrino a barre**
- **critical**, fondo scala al 100% (`app.js:1294`, `styles.css:491`) su un massimo del 16,4%: la voce più grande occupa 113px su 851 e le ultime quattro sono monconi da 7 a 12px, tutte schiacciate nel primo sesto. Correzione: scala sul massimo, come `mountCategoryBars`.
- **moderate**, barra #d8e6d4 su bianco a 1,30:1, alta 3px e incollata al separatore tratteggiato #d9ddd5 (1,06:1): il segno si legge come una cornice. Correzione: 6px, verde pieno su traccia dichiarata, separatore continuo.
- **moderate**, a riga aperta (`styles.css:490-491`, `app.js:1294-1309`) la barra scivola sotto il pannello di dettaglio, lontano dalla propria etichetta.
- **moderate**, "Tutte le altre voci (22)" vale 938 € (quarto importo) ma il testo la descrive come "le voci più piccole" e non nomina Ordine pubblico (1,59%), Giustizia (1,35%) e Istruzione universitaria (1,24%); il taglio a 12 voci separa 1,614% da 1,595% (`app.js:1269, 1301`).
- **moderate**, tessera "Dov'è la sanità?" (`app.js:1342`) rimanda a una riga che non esiste: la missione 020 è 25ª su 34 e finisce dentro "Tutte le altre voci".
- **moderate**, convenzione diversa dal resto del sito (`app.js:2165-2219` contro `styles.css:491, 494`): niente pista, niente scala sul massimo, niente colore per la riga aperta.
- **minor**, righe alte 40px o 54px a seconda che l'etichetta vada a capo (R6).

**Funziona:** i nomi riscritti restano tracciabili grazie a "Nel rendiconto: ...", e le carte contributi dicono a chiare lettere che quei soldi non vanno allo Stato.

## pensioni (`/pensioni`)

Le quattro domande sono ben separate, la previsione Eurostat è dichiarata tre volte con tre mezzi diversi, e ogni scena chiude con la propria fonte. I difetti stanno nei numeri di raccordo (il ponte fra bilancio dello Stato ed Eurostat) e in tre note che dicono cose che i dati non confermano.

**Pagina**
- **critical**, nota "Nel bilancio dello Stato se ne vede il 36,8%" (`app.js:2805`): numeratore fisso al 2025, denominatore all'anno toccato, quindi 106,4% sul 1990; nessun anno per il denominatore e nessuna etichetta di calcolo.
- **moderate**, mazzo domande a 390px (`styles.css:818`): 145px per scheda, la terza tagliata a "Chi le", la quarta invisibile, nessun segnale di scorrimento.
- **moderate**, `scrollIntoView({block:"nearest"})` (`app.js:1439`) senza `scroll-margin-top`: dopo il tocco l'intestazione appiccicata da 70px copre il mazzo e non si può più cambiare domanda senza risalire.
- **moderate**, contrasti delle etichette e del testo di confine (R1).
- **moderate**, interruttori "Come pubblicato" e "In euro" alti 34-38px (R6).
- **moderate**, contenitori vuoti senza `aria-busy` né testo di attesa (`pensioni.html`), a differenza di crescita, lavoro, pressione-fiscale e redditi.
- **moderate**, `role="tablist"` con `aria-controls` verso un `<article>` senza `role="tabpanel"` e senza frecce (`app.js:1404, 1428-1440`).
- **moderate**, conteggi all'unità ("16.856.954", `app.js:2741-2743`) su una grandezza che il testo stesso dichiara non riferita a persone.
- **minor**, pillola "↔ Tocca un anno" (`app.js:1751`, `styles.css:295`): stessa forma dell'interruttore vero che le sta sotto, glifo illeggibile, verbo "Tocca" anche a 1280px.
- **minor**, `touch-action: manipulation` di `.analysis-play-chart` (`styles.css:313`) vince su `pan-y` (`:294`) solo per il grafico della scheda in alto.
- **minor**, nessun `h1` nella pagina.
- Ricorrenti presenti: R1, R6, R10.

**Grafico: missione "Politiche previdenziali"**
- **critical**, la parola "stanziati" esiste solo in `#pension-summary`, che è `visually-hidden` (`pensioni.html:80`, `styles.css:37`, `app.js:1864`): a schermo restano "122,2 mld €" e "13,0% delle spese finali", accostati poco sotto ai 331,9 mld di spesa effettiva Eurostat.
- **moderate**, il 36,8% come sopra, con l'ulteriore effetto che passando a "Rivalutato a oggi" diventa 35,9% pur essendo presentato come fatto.
- **moderate**, vista predefinita "In euro" sotto un titolo che chiede il peso sul bilancio (`app.js:1991-1993`): in euro +78,7% dal 2008, in quota da 12,35% a 12,98%.
- **moderate**, riquadro "DAL 2008 +53,8 mld € +78,7%" senza nota sull'inflazione (`app.js:1841`), mentre il riquadro gemello della scena sotto la dichiara; in euro di oggi sono +30,1 mld.
- **moderate**, a 390px l'ultima tacca dell'asse è 2023 e il punto rosso del 2025 resta senza anno (`app.js:1597-1601`).
- **moderate**, asse in "150,0 mld" senza euro (`app.js:2022`) contro "350,0 mld €" nel grafico sotto.
- **minor**, R2.
- **minor**, unica scheda della pagina senza riga di fonte (`pensioni.html:71-82`).

**Grafico: spesa pensionistica ESSPROS**
- **critical**, la nota "il resto è superstiti e invalidità" (`app.js:2800`) è falsa: 69,3% + 14,9% + 3,8% lascia il 12,0% non spiegato (39,9 mld).
- **critical**, a 390px il pallino dell'anno selezionato non viene disegnato (scansione pixel: zero rosso nell'area del grafico), quindi il legame fra "2023 · 331,9 mld €" e la linea sparisce.
- **critical**, la quota "36,8%" come sopra.
- **moderate**, asse tagliato a 100 mld (`app.js:2791`) mentre il grafico gemello sopra parte da zero, nella stessa pagina.
- **moderate**, salto 1994-1995 non segnalato (`app.js:2776`, `flag: null` fisso): il totale scende e la quota vecchiaia crolla da 71,8% a 51,5% in un anno.
- **moderate**, "+217,1 mld € dal 1990" in euro correnti, con l'indice ISTAT che parte dal 2003 e nessuna avvertenza nella vista predefinita.
- **minor**, R2 e tacche con decimale inutile.

**Grafico: barre "Da dove arrivano i soldi"**
- **critical**, fondo scala della vaschetta (R4): "Contributi 48,3%" riempie l'88% della traccia, "Fiscalità generale 49,9%" il 91%.
- **moderate**, importi in euro invisibili a 390px (R5): restano tre percentuali e un solo importo, quello della voce selezionata.
- **moderate**, un anno alla volta (`app.js:2850`) mentre la notizia è il sorpasso: contributi dal 68,9% (1990) al 48,3%, fiscalità dal 28,9% al 49,9%, incrocio nel 2020.
- **minor**, `aria-label` "Da dove arrivano le entrate della protezione sociale" senza anno né valori (`app.js:2851`).
- **minor**, `borderRadius: 999` su entrambi i capi (`app.js:2197`): "Altro" diventa un cerchio a 1280px e una scheggia da 4px a 390px.
- Ricorrenti presenti: R3, R4, R5.

**Grafico: beneficiari**
- **critical**, il titolo chiede "Quante persone" ma il numero è la somma di tre conteggi per prestazione (`app.js:2732, 2871`): chi ha due pensioni conta due volte, e la correzione sta solo nella nota di confine a 0,7rem.
- **critical**, la caduta 2017-2019 (vecchiaia meno 750.157, invalidità più 166.484) è disegnata come una sola linea senza componenti né `flag`, quindi si legge come "600.000 pensionati in meno".
- **moderate**, asse adattivo su un conteggio (`app.js:2885`): un'escursione del 5,4% riempie tutto il riquadro, mentre la crescita 2006-2024 è del 2,8%.
- **moderate**, la frase di lettura promette la scomposizione per tipo e il confronto con "la popolazione in età pensionabile", ma il grafico ha una linea sola e il confronto è con chi compie 65 anni in quell'anno (765.585, un flusso contro uno stock).
- **moderate**, la riga fonte presenta come serie pubblicata una somma di tre serie Eurostat e linka solo la prima (`app.js:2896`).
- **moderate**, asse con numeri a nove cifre a 390px (`app.js:2741`).
- **minor**, l'interruttore di rivalutazione resta attivo e inerte, senza nota.
- **minor**, R2.

**Grafico: chi si avvicina alla pensione**
- **moderate**, asse da 500.000 (`app.js:2920`): un'escursione reale del 61% appare come 5,2 volte.
- **moderate**, fascia "Previsione" che parte dal 2025 mentre la linea tratteggiata è sul 2026 (`app.js:1567` contro `:2909`), quindi l'ultimo anno osservato finisce dentro la zona di previsione.
- **moderate**, 25 anni in 235px a 390px, circa 10px per anno (R contatto tattile).
- **moderate**, la frase di lettura chiama "età della pensione" quello che la nota di confine dichiara non essere un'età unica, e non segue il menu 65/66/67.
- **moderate**, finestra fissata a `lastObserved + 10` (`app.js:2906`): si ferma al 2035, tre anni dopo il picco del 2032, e il riquadro confronta solo primo e ultimo anno.
- **moderate**, unità mai dichiarata: asse "1.000.000" nudo, riquadri senza la parola "persone".

**Funziona:** la separazione fra dato osservato e previsione è dichiarata tre volte (fascia, riquadro, testo di confine), e ogni scena chiude con la stessa riga di fonte generata da un solo punto del codice.

## debito-pubblico (`/debito-pubblico`)

La pagina spiega bene la differenza fra interessi e stock e non prova mai a mettere una percentuale su un saldo. Il prezzo è che le quattro domande, dopo il primo tocco, diventano irraggiungibili sul telefono, e che quattro grafici a barre su quattro non sono usabili senza puntatore.

**Pagina**
- **critical**, `scrollIntoView({block:"start"})` (`app.js:1437`) senza `scroll-margin-top`: il mazzo finisce sotto l'intestazione appiccicata e non si vede più quale domanda è aperta.
- **critical**, mazzo a 390px (`styles.css:352, 818`): due schede e mezzo su quattro, nessun indizio di scorrimento.
- **moderate**, il debito in euro (3.095,9 mld) non compare mai in evidenza (`app.js:2978`): la scena apre su "Quota sul PIL" e il primo numero grande della pagina è 104,8 mld di interessi.
- **moderate**, l'H2 "Siamo davvero i più indebitati d'Europa?" riceve una risposta solo istruzionale, perché manca `data-europe-lead` (`debito-pubblico.html:108` contro `europa.html:60`, `europe.js:172`).
- **moderate**, comandi principali sotto i 44px (R6).
- **moderate**, la stessa grandezza si chiama "Quota sul PIL" nella scheda e "% del PIL" nel blocco Europa, con due componenti diversi e la fonte visibile in un caso e chiusa in `<details>` nell'altro.
- **moderate**, `role="tab"` senza `tabpanel`, controlli ricostruiti a ogni `updateAxisPointer` con perdita di fuoco, `aria-live` su tutta la scheda (`app.js:1404, 1413, 1699`).
- **moderate**, "-82,2 mld €" senza la parola che dice che è un conto in rosso, con la spiegazione 400px più in basso.
- **minor**, "il 11,1%" invece di "l'11,1%" (`app.js:1899`), mentre `europe.js:181-186` ha già la funzione per l'elisione.
- **minor**, a 1280px i due numeri da confrontare distano circa 690px (`styles.css:253`) e il testo di confine non ha `max-width`.
- **minor**, "Continua" a metà pagina, con la sezione Europa ancora sotto (`debito-pubblico.html:104-111`).
- **minor**, scheda vuota senza testo di attesa mentre il blocco Europa ne ha uno (`debito-pubblico.html:93-102` contro `:109`).
- Ricorrenti presenti: R1, R6, R10.

**Grafico: interessi sul debito**
- **moderate**, nessuna etichetta diretta e nessuna tessera di variazione (`app.js:1901-1919`): la salita 73,7 → 104,8 mld (+42%) va ricostruita punto per punto, mentre la scheda gemella nella stessa pagina ha "DAL 1995 +18,0 punti".
- **moderate**, nessuna riga di fonte nella scheda (`debito-pubblico.html:70-83`), su dati BDAP del solo Stato centrale mentre il resto della pagina parla di tutto il settore pubblico; l'11,1% è visibile senza etichetta di calcolo.
- **moderate**, 23 anni in circa 233px a 390px (10,6px per anno) con invito esplicito al tocco.
- **moderate**, la pillola del suggerimento ha l'aspetto di un pulsante e sta sopra il pulsante vero (`styles.css:295` contro `:593`).
- **minor**, asse con decimale sempre a zero e senza euro (`app.js:2022`).
- **minor**, `touch-action` sovrascritto (`styles.css:313`) e R2.

**Grafico: stock del debito**
- **critical**, asse da 100% (`app.js:3001`): il 2007 (103,5%) si appoggia alla base e la curva sembra un'impennata, mentre 800px più in basso la stessa serie Eurostat è disegnata da 0 a 250% e appare graduale.
- **moderate**, nessuna frase di lettura (`app.js:2937`): la quota scende di 17,3 punti dal 2020 mentre in euro il debito sale di 517,7 mld, e chi non cambia misura non lo scopre; la terza tessera ripete la nota di confine.
- **moderate**, 31 anni in circa 250px a 390px, con il trascinamento che parte al primo pixel di scarto e lascia aperto un pannello di confronto mai chiesto (`app.js:1674-1688`).
- **minor**, tacche "100,0%" invece di "100%" (`app.js:2996-3003` contro `europe.js:36-42`).
- **minor**, R2 e "punti" non glossato dove Europa scrive "punti percentuali".

**Grafico: debito per strumento**
- **critical**, R3: `role="img"`, tooltip spento, selezione solo via click, nessun pulsante equivalente.
- **moderate**, tutti gli importi sono moltiplicati per `inflationFactor` (`app.js:3025-3040`) ma la scena non chiama `pensionValueModeNote`, a differenza della scena gemella nella stessa pagina (`:3010`).
- **moderate**, importi spariti a 390px (R5).
- **moderate**, la barra selezionata prende `--italy-red`, lo stesso rosso che sulla home indica "Da finanziare", e la selezione predefinita accende i Titoli di Stato senza che nessuno abbia toccato nulla.
- **moderate**, il link "apri la serie" punta a una sola delle tre serie disegnate (`app.js:3059`, `debt.json`).
- **moderate**, un anno alla volta su una serie 2020-2025 in cui valuta e depositi passano da 8,9% a 5,5% e i prestiti da 7,7% a 10,3%.
- **minor**, "organizzato così da sempre" (`app.js:3058`) affermato su sei anni di dati.
- **minor**, R4.

**Grafico: chi possiede il debito**
- **critical**, R3, aggravato dal fatto che il riquadro copre solo la voce selezionata: cinque detentori su sei restano irraggiungibili.
- **moderate**, R4: "Investitori esteri 34,3%" riempie l'88,5% della traccia.
- **moderate**, la scena si apre con `items[0]` (sempre gli investitori esteri) colorato in rosso allarme, senza legenda che spieghi il colore (`app.js:3068, 3110, 2197`).
- **moderate**, nessun invito al tocco e bersaglio alto 24px in righe da 52px (`app.js:2162, 2187, 2211`).
- **moderate**, la scomposizione esiste solo dal 2020 e la scena non lo dice, mentre la scena gemella lo dichiara due volte (`app.js:3057-3058`).
- **moderate**, "Detenuto in Italia 65,7%" è una somma del portale presentata come dato di fonte (`app.js:3111, 3121`).
- **moderate**, righe riordinate per valore a ogni anno (`app.js:3108`): la Banca d'Italia salta di posizione e il movimento (famiglie dal 6,9% all'11,8%) diventa illeggibile.
- **minor**, "Banca d'  Italia" spezzato nell'etichetta d'asse, unico testo del sito senza `fontFamily` dichiarato.

**Grafico: durata all'emissione**
- **moderate**, R4: la traccia vale il 38,8% del totale, quindi "Fino a 1 anno 10,9%" riempie il 27,9%.
- **moderate**, un anno alla volta su una serie in cui il breve termine scende dal 14,2% al 10,9% e l'oltre 30 anni sale dal 17,4% al 20,4%.
- **moderate**, due tessere su tre mostrano lo stesso 10,9% all'apertura (`app.js:3132, 3144, 3153-3154`).
- **moderate**, R3 e R5.
- **minor**, testo di confine di 92 parole in blocco unico, con la prima frase che ripete l'occhiello.
- **minor**, bersaglio invisibile largo quanto la barra più lunga e alto 24px su righe da 52px.

**Grafico: classifica europea**
- **moderate**, gli stessi cinque paesi hanno due sistemi di colore nei due riquadri affiancati (`europe.js:155` contro `:17-21`).
- **moderate**, barre squadrate senza pista e con il verde che qui significa "selezionata", mentre nella scheda sopra lo stesso verde significa "non selezionata" (`app.js:2190-2197`).
- **moderate**, la voce "% della spesa" è sempre disabilitata per il debito e la spiegazione sta 250px più in basso, dopo il riquadro del risultato (`europe.js:56, 98`).
- **minor**, `aria-label` senza anno (`europe.js:165`).
- **minor**, "Vedi classifica completa" porta il grafico da 265px a 1189px senza spostare fuoco né scorrimento.
- Ricorrenti presenti: R13.

**Grafico: serie storica europea**
- **moderate**, palette non separabile e ciclo oltre le sette tinte (R13).
- **moderate**, l'UE-27 non è nel grafico storico e non è aggiungibile (`europe-model.js:2-3, 26`, `europe.js:127`), quindi il ramo tratteggiato per gli aggregati (`:162`) è codice morto e il riferimento su cui si regge la pagina sparisce.
- **moderate**, chip che cancellano la serie (R9).
- **moderate**, cambiare l'anno azzera i paesi scelti (`europe.js:228`) anche se la serie storica non dipende dall'anno (`europe-model.js:15-21`).
- **moderate**, in "Euro per abitante" i valori sono un calcolo del portale ma la dichiarazione non entra mai nel pannello (`europe.js:114, 134`).

**Funziona:** le note glossano il gergo dove compare, la classifica avverte che l'ordine non è una pagella, e "% della spesa" è disattivata per il debito con la ragione scritta.

## ricchezza (`/ricchezza`)

La pagina fa la cosa più coraggiosa del sito: dichiara che una classifica senza la casa non esiste e non la inventa. Poi però il calcolatore si apre in uno stato che si contraddice, e tre note di lettura su sette dicono cose che i dati mostrati smentiscono.

**Pagina**
- **critical**, valore precaricato 178.000 contro soglia p50 178.112 (`app.js:3325, 3305`), con titolo e riquadro in conflitto e il pulsante "Usa il patrimonio mediano" che al primo tocco non fa nulla.
- **moderate**, R7 su tre scene ("Mediana per famig", "Tutte le famiglie (", "In affitto a prezzo").
- **moderate**, mazzo di sette domande a 390px: due visibili e mezza, quattro invisibili, con etichette che sono nomi e non domande ("Le distanze", "Il primo gradino").
- **moderate**, tutti i contenitori vuoti nel sorgente e frase d'apertura senza cifre (`ricchezza.html:58, 72-105`), a differenza di crescita e redditi che hanno il testo di riserva con i numeri.
- **moderate**, la barra "Come pubblicato / Rivalutato a oggi" sta dopo la scheda scura (`ricchezza.html:80` contro `pensioni.html:61`) e il gestore non richiama `renderWealthPlacement` (`app.js:4113`): il blocco che il lettore stava guardando non cambia.
- **moderate**, "Dove ti collochi?" indica tre cose diverse nella stessa pagina (occhiello, gruppo di menu, titoletto delle altre domande, che rimanda altrove).
- **moderate**, pulsante "Come pubblicato" alto 28px e "Usa il patrimonio mediano" 37px (R6).
- **moderate**, `aria-live` su contenitori grandi riscritti a ogni tasto e a ogni passaggio sul grafico, più `role="tab"` senza `tabpanel` e senza frecce.
- **moderate**, nessun `h1` (7 pagine del sito ce l'hanno, 7 no).
- **moderate**, "Scrivi qui accanto" (`app.js:3331`) falso in colonna unica (`styles.css:339-341`).
- **minor**, "+6618 €" senza punto delle migliaia accanto a "+17.074 €" (`app.js:55`, manca `useGrouping`).
- Ricorrenti presenti: R1, R6, R7, R10.

**Grafico: quanto possiedono le famiglie**
- **moderate**, R7 sul selettore "Misura".
- **moderate**, `aria-label` che non nomina la misura e R2 (`app.js:1563, 3389, 3393`).
- **minor**, a 390px solo 6 punti su 16 hanno il simbolo, mentre il testo invita a toccare un anno.
- **minor**, "2,5 volte" è un rapporto calcolato dal portale non dichiarato, accanto a una tessera che invece dichiara la propria derivazione, con nota fissa ("molto più alta") che non cambia mai.
- **minor**, la prima tessera usa l'anno come etichetta mentre le altre due nominano la grandezza.

**Grafico: com'è fatta la ricchezza**
- **critical**, "Più di metà della ricchezza è nelle case" sopra una barra al 46,0% (`app.js:3498`), falso per ogni anno dal 2021.
- **moderate**, "quota delle attività della fascia, come pubblicata" (`app.js:3491`) su una divisione fatta dal portale (`:3481`).
- **moderate**, R4: la traccia finisce al massimo dell'asse, non al totale.
- **moderate**, R5: a 390px restano solo le percentuali e nessuna vista tabellare.
- **moderate**, R3.
- **minor**, pillole arrotondate anche sullo zero, "Azioni quotate" ridotta a un pallino, e riquadro di dettaglio verde mentre la barra selezionata è rossa (`styles.css:420-421`).
- **minor**, "Tutte le famiglie (t" troncato a 390px.

**Grafico: confronta le fasce**
- **critical**, `role="img"` su un blocco che contiene testo vero (`app.js:3442`): legenda, nomi delle sei fasce e sei percentuali spariscono per lo screen reader.
- **moderate**, solo il segmento "case" porta un numero (`app.js:3446-3447`): imprese 34,4% e finanza 35,3% nel decile più ricco non sono distinguibili né leggibili.
- **moderate**, il riquadro di confronto dice 46% mentre cinque barre su sei stanno fra 59,6% e 76,5%, perché il primo è una media pesata e le altre no, senza che nulla lo dica.
- **moderate**, unica scena della pagina senza `wealthValueModeNote`, quindi l'interruttore sembra rotto.
- **moderate**, il sottotitolo promette "quanto pesano i debiti" e la nota di confine dice "I debiti qui non compaiono".
- **moderate**, "Confronta le fasce" è una vista messa fra i soggetti nel menu "Chi guardiamo", e cambia in silenzio anche le categorie (da sette voci di fonte a tre gruppi del portale).
- **minor**, la serie con l'escursione più ampia (imprese, 4,5% → 34,4%) è quella al centro della barra, l'unica senza base comune.
- **minor**, pastiglia di legenda #b9dfe4 a 1,25:1 sullo sfondo, alta 8px.

**Grafico: come è divisa fra le famiglie**
- **critical**, "Ogni fascia contiene lo stesso numero di famiglie" seguito dalla frase che lo smentisce (`app.js:3536`).
- **moderate**, la stessa quota compare come 60,7% sulla barra (ricalcolata su una somma che fa 99,9) e 60,6% nella tessera (valore pubblicato).
- **moderate**, R4: il binario finisce al valore del decile più ricco, quindi la barra rossa sembra "tutto".
- **moderate**, la quota equa (50 per la prima fascia, 10 per le altre) è nominata nel testo e non disegnata.
- **moderate**, R3.
- **moderate**, cinque barre verdi e una rossa senza legenda né invito, con il rosso che su un grafico di disuguaglianza si legge come giudizio.
- **minor**, "Il 5% più ricco 50,3%" accanto a "10% più ricco 60,6%" senza dire che il primo è dentro il secondo.

**Grafico: quanto è lontana la cima**
- **moderate**, la scheda sostiene che Gini e distanza raccontano storie diverse e disegna solo la seconda (`app.js:3606-3634`), mentre nel 2015-2016 le due misure divergono davvero.
- **moderate**, asse con due unità nella stessa scala ("3,0 mln €" sopra "500.000 €"), perché manca `shortFormat`.
- **moderate**, "41,8 volte" è una divisione del portale mentre la nota dichiara come calcolo solo la sottrazione (`app.js:3619, 3635`).
- **moderate**, R2.
- **minor**, ogni punto è il quarto trimestre dell'anno (`wealth.json`) e non è mai detto.

**Grafico: e se le case valessero di più**
- **critical**, la barra codifica solo il guadagno in euro (`app.js:3679`), quindi cresce dalla metà meno ricca al 10% più ricco, cioè racconta il contrario della conclusione scritta nella nota di confine.
- **moderate**, cambiare il rincaro simulato non cambia il disegno: `pct` si semplifica fra numeratore e denominatore (`app.js:3669, 3674, 3679`), verificato con i dati 2025.
- **moderate**, le stesse sei fasce hanno una grammatica di barre diversa dalla scena 3 e l'etichetta ha la stessa forma "€ · %" con una % che significa un'altra cosa.
- **moderate**, il denominatore è il patrimonio netto: per la metà meno ricca la casa (66.177 €) vale più del netto (65.598 €), quindi il "+10,1%" misura anche l'indebitamento, e la nota lo attribuisce a una sola causa.
- **moderate**, `role="img"` su testo vero (`app.js:3675`).
- **minor**, unità, anno e modalità di valore solo nella riga più piccola della scheda, senza `wealthValueModeNote`.
- **minor**, barre a pillola da 8px, arrotondate anche sullo zero: la più corta è un ovale da 23px.

**Grafico: chi fatica a pagare la casa**
- **critical**, manca `share: true` (`app.js:3731-3740`): il confronto fra due anni stampa "-15,2%" (che sono punti) accanto a "-43,9%", entrambi col simbolo percentuale.
- **critical**, asse senza massimo fisso: cambiando gruppo la curva riempie sempre il riquadro, quindi 2,1% e 22,3% stanno alla stessa altezza e il divario di 10,6 volte, che è la tesi della scena, non si vede mai.
- **critical**, select "Chi guardiamo" troncato a "In affitto a prezzo" (R7), unica indicazione di che cosa sia la linea.
- **moderate**, "Il divario 10,6 volte" è sempre affittuari contro proprietari senza mutuo, qualunque gruppo sia selezionato (`app.js:3724-3726`).
- **moderate**, la nota dice "le curve in discesa" al plurale su una curva sola, e a gobba: sale al 34,6% nel 2011, scende al 19,4% nel 2024, risale al 22,3% nel 2025.
- **moderate**, nota di confine di 925 caratteri in blocco unico, quindici righe a 390px, con le due informazioni utili in decima e quattordicesima riga.
- **moderate**, "10,6 volte" non dichiarato come calcolo del portale, mentre il piè di pagina elenca gli altri tre.
- **minor**, tacche "35,0%" invece di "35%".

**Grafico: dove ti collochi**
- **critical**, lo stato di apertura si contraddice (vedi Priorità 1).
- **moderate**, la media di gruppo viene usata come se descrivesse la famiglia del lettore: con 130.000 € si legge "il patrimonio medio scende sotto zero" su una fascia larga da 0 a 178.112 €.
- **moderate**, "case e immobili ne valgono 66.177 € (73,6% delle attività)" dove il "ne" rimanda a 65.598 € e il 73,6% è calcolato su una terza grandezza (89.971 €) mai nominata; la nota attribuisce anche i calcoli alla fonte.
- **moderate**, delle sette soglie ufficiali il lettore ne vede due, solo nei casi limite: non c'è nessun righello, quindi la compressione in basso e l'allungo in alto (da 178 mila a 767 mila fra p50 e p90) restano invisibili.
- **moderate**, "Scrivi qui accanto" in colonna unica.
- **moderate**, `aria-live` sul blocco intero con render a ogni tasto (digitare 178000 produce sei letture complete).
- **moderate**, il titolo chiede "Quante famiglie sono più ricche della tua?" e il numero grande risponde alla domanda opposta; la risposta vera sta nella riga grigia sotto.

**Funziona:** il portale rifiuta di inventare una classifica senza la casa e lo dice, e quando la media senza immobili è negativa lo scrive a parole invece di stampare un numero senza spiegazione.

## regioni (`/regioni`)

Il residuo fiscale è etichettato come calcolo del portale dentro il numero, nell'intestazione della tabella e nella riga fonte: è il pezzo di disciplina meglio riuscito del sito. La resa però tradisce due volte il segno del dato, che su questa pagina è tutto.

**Pagina**
- **moderate**, la domanda 2 non ha il menu "Anno" (`regioni.js:148-150` contro `:108`): l'unico modo di cambiare anno è il click sul grafico, e in tutto il file non esiste un gestore di tastiera.
- **moderate**, terza scheda del mazzo tagliata a metà parola a 390px ("Quan / lo Sta / abitan", `styles.css:818`).
- **moderate**, apertura senza numeri (`regioni.html:58`): 48 parole di definizione, primo dato a circa 950px, mentre Europa riscrive l'apertura con i valori correnti.
- **moderate**, etichette dei menu a 8,96px e 3,89:1 (R1), contro i 46px e 1rem dei controlli europei nella stessa pagina.
- **moderate**, riepilogo "Come leggere questi numeri" alto circa 21px (R6), mentre il riepilogo gemello della stessa pagina ha 12px di padding.
- **moderate**, salto alla domanda 2 con `block: "start"` e nessun `scroll-margin-top` (`regioni.js:278`): il titolo con il nome della regione finisce sotto l'intestazione appiccicata.
- **moderate**, il rosso Italia significa tre cose nella stessa pagina: "riceve più di quanto versa" (domanda 1), "anno selezionato" (domanda 2, con il pallino rosso su +52,5) e "media Italia" (domanda 3).
- **moderate**, il cambio di perimetro fra CPT e BDAP è avvisato solo nel piè di scheda a 0,68rem, mentre la riga di aiuto sopra il grafico dice altro (`regioni.js:208, 230`).
- **minor**, `role="tablist"` senza `aria-controls` e senza `tabpanel` (`regioni.js:55-58` contro `app.js:1404`).
- **minor**, Europa proposta due volte di fila in fondo (`regioni.html:62` e schede automatiche).
- Ricorrenti presenti: R1, R6, R10, R11.

**Grafico: residuo per regione**
- **moderate**, 13 righe su 21 hanno barre larghe 1-3px a 390px, con l'invito "Tocca una regione" e nessun segnale che anche il nome sia toccabile (`regioni.js:120-122`).
- **moderate**, la Lombardia (+52,5) porta l'asse a +60 e lascia vuoto il 60% dell'area, mentre nulla dice che la classifica in euro è in gran parte una classifica per popolazione (la domanda 3 lo avvisa, la 1 no).
- **moderate**, tutte le etichette hanno `position: "right"` (`regioni.js:122`): i valori negativi sono incolonnati sullo zero, dal lato sbagliato della linea rispetto alla propria barra.
- **moderate**, linea dello zero tratteggiata (R11).
- **moderate**, "Regioni che versano più di quanto ricevono: 9 su 21" (`regioni.js:128`) su 19 regioni più due province autonome, con la precisazione dentro un `<details>` chiuso.

**Grafico: andamento del residuo**
- **critical**, "+52,5" letto come "-52,5" (vedi Priorità 10).
- **critical**, linea e area sempre verdi (`regioni.js:164`), anche per le 12 regioni su 21 con residuo negativo, una schermata dopo la legenda che dice "verde: versa più di quanto riceve, rosso: riceve più di quanto versa".
- **moderate**, euro correnti su 24 anni senza avviso: la Lombardia passa da 40,2 a 52,5 mld (+31%) ma in euro di oggi va da 60,6 a 53,8 (-11%).
- **moderate**, `role="img"` senza `tabindex` e con selezione solo via click.
- **moderate**, circa 12px per anno a 390px e nessun menu Anno alternativo.
- **moderate**, l'asse non etichetta mai l'ultimo anno (`regioni.js:174`): a 390px si ferma al 2018, a 1280px al 2021, e il pallino selezionato sta su uno spazio senza tacca.
- **minor**, asse e tooltip senza unità su due valori su tre.

**Grafico: entrate e spese**
- **critical**, le due etichette di fine linea si sovrappongono (`regioni.js:159-160`): per Piemonte, Bolzano, Marche e Umbria distano 7-12px su 240px di traccia e nessuno dei due numeri resta leggibile.
- **moderate**, i marcatori dell'anno selezionato non portano il valore (`regioni.js:156`) mentre gli unici numeri stampati sono quelli del 2023: scegliendo il 2005 il grafico mostra i numeri di un altro anno.
- **moderate**, `grid.right: 96` su circa 338px di card (28% della larghezza) per far posto a quelle etichette.
- **moderate**, "azzurro" scritto nel colore della serie #5d999f, 2,8-3,2:1 sullo sfondo (`regioni.js:152`).
- **moderate**, il click cambia anno su tutta la superficie, legenda compresa (`regioni.js:282-290`, nessun `containPixel`).
- **moderate**, nessun menu Anno e nessun accesso da tastiera.

**Grafico: spesa dello Stato per regione**
- **moderate**, asse arrotondato a 25.000 su un massimo di 20.394 e differenze reali comprese in circa 55px a 390px.
- **moderate**, la linea Italia tratteggiata attraversa le cifre di sette regioni a 1280px e due a 390px, cioè proprio quelle vicine alla media.
- **moderate**, la linea di riferimento è nel rosso che nella domanda 1 significa residuo negativo, e l'aiuto scrive "Italia" in verde grassetto sopra una linea rossa.
- **minor**, asse con "5000" senza punto accanto a "10.000" e, a 390px, tacche 0 / 5000 / 15.000.
- **minor**, il pulsante del mazzo dice "per abitante" e il titolo "in ogni regione", con tre misure selezionabili.
- **minor**, nomi non abbreviati qui e abbreviati nella domanda 1 (`regioni.js:217` contro `:118`).

**Funziona:** il residuo è dichiarato calcolo del portale dentro il numero, nella tabella e nella riga fonte, e la pagina spiega perché non mostra percentuali su una base che cambia segno.

## europa (`/europa`)

La pagina apre con la risposta e non con la promessa: a 390px titolo, frase con i numeri, controlli e riquadro verde stanno tutti nel primo schermo. Il resto della scheda però non segue le convenzioni del sito, e la sua unica legenda è anche il suo unico comando distruttivo.

**Pagina**
- **moderate**, i due select restano a due colonne a 390px (`styles.css:893`): 6 voci su 13 sono più larghe dello spazio disponibile e si troncano a menu chiuso.
- **moderate**, il riquadro della risposta resta a due colonne sotto i 760px (`styles.css:928, 945`), quindi l'etichetta va a capo accanto al numero.
- **moderate**, la nota che spiega l'opzione disabilitata sta dopo il riquadro del risultato invece che sotto il menu (`europe.js:55-56, 98`).
- **moderate**, il menu dell'anno è l'unico controllo globale senza etichetta visibile ed è annidato nell'intestazione della sola classifica, pur cambiando anche il numero grande e la frase d'apertura.
- **moderate**, chip che cancellano la serie (R9), con recupero dentro un pannello chiuso da 27 caselle.
- **moderate**, due riepiloghi su quattro senza padding, alti circa 25px (R6), fra cui "Fonti e metodo di calcolo".
- **moderate**, unica pagina di approfondimento senza `.next-chapter`: circa 150px di vuoto prima delle schede finali.
- **moderate**, nessun piè di scheda con la fonte sui due grafici, contro la convenzione di `sourceMarkup`.
- **moderate**, nessun mazzo di domande (`report.json`: `scenes: []`): dietro due menu con etichette burocratiche restano nascoste dodici voci di spesa.
- **moderate**, la frase d'apertura manda a cercare "scuola" in un menu che la chiama "Istruzione" (`europe.js:198` contro `:14`).
- **minor**, due schede affiancate con titoli di specie diversa, `h3` a 1,25rem e `summary` a 1rem in verde.
- **minor**, il titolo va su tre righe a 390px con "messi" da solo (`europa.html:56`, `styles.css:859, 889`).
- Ricorrenti presenti: R1 (parziale), R6, R9, R13.

**Grafico: classifica a barre**
- **moderate**, titolo "Classifica" senza indicatore, unità né fonte (`europe.js:130`): a 390px i due menu che li definiscono sono fuori schermo, e la caption con quei dati esiste solo nella tabella.
- **moderate**, la linea di riferimento UE-27 ha `z: 0` (`europe.js:157`) e nessuna etichetta.
- **moderate**, colori diversi per gli stessi paesi rispetto al grafico affiancato (R13).
- **moderate**, quando l'Italia non è nei primi cinque le righe restano equidistanti e nulla segnala i paesi saltati (`europe-model.js:39-43`); la condizione della nota confronta il rango invece dei paesi mostrati.
- **minor**, barre #889990 a 2,97:1 sullo sfondo scheda.
- **minor**, rango e nome in un'unica etichetta allineata a destra: i numeri di posizione non si incolonnano.

**Grafico: serie storica**
- **critical**, il pannello non dice mai che cosa misura né in che unità (`europe.js:68-69`): l'asse mostra solo "%", identico per "% del PIL" e "% della spesa", e in modalità per abitante non compare l'etichetta di calcolo.
- **moderate**, l'UE-27 non è nel grafico e non è aggiungibile, quindi lo scarto "+55,4 punti" annunciato sopra non è verificabile nel tempo.
- **moderate**, palette (R13).
- **moderate**, chip distruttivi (R9).
- **moderate**, le segnalazioni Eurostat non arrivano mai sulla linea (`europe.js:128, 162`): un punto stimato o dopo una rottura di serie è disegnato come uno definitivo.
- **moderate**, unico grafico a linee del blocco senza tastiera, senza Esc e senza trascinamento per confrontare due anni.
- **minor**, tre linee entro 17 punti nell'ultimo tratto, senza etichette dirette, e il tooltip scarta il pallino colorato.
- **minor**, "Gli stessi paesi della classifica" resta scritto anche dopo che il lettore ha cambiato la selezione.

**Grafico: tessera della risposta**
- **moderate**, a 390px il numero protagonista sta nella colonna più stretta a 27,2px mentre "2ª su 27" è a 24px e più in alto (`styles.css:928-931`).
- **moderate**, lo scarto calcolato dal portale è l'unico numero in grassetto della riga, più marcato del valore pubblicato dalla fonte (`europe.js:133`).
- **moderate**, la tessera ripete quasi parola per parola la frase che sta poche righe sopra, e a 1280px anche la barra Italia della classifica.
- **minor**, `aria-live` sul contenitore più `role="status"` sul paragrafo: doppio annuncio a ogni cambio.

**Grafico: tabella della classifica**
- **moderate**, "#" allineato a sinistra sopra numeri allineati a destra e "Paese" allineato a destra sopra nomi a sinistra (`styles.css:906-907`).
- **moderate**, intestazione non fissa su 27 righe (R12).
- **moderate**, il riferimento UE-27 non entra mai nella tabella (`europe-model.js:26`), cioè proprio nella vista aperta per fare i conti.
- **moderate**, caption con voce, misura e anno ma senza dichiarare che rango e valori per abitante sono calcoli del portale.
- **minor**, il pari merito è affidato a un "=" spiegato solo da `title`, inservibile al tocco.
- **minor**, niente `tabular-nums` e segnalazione scritta per esteso dentro la cella del valore, che sfalsa la colonna.
- **minor**, `.is-peer` è codice morto e la nota "Dati non disponibili" è stampata due volte.

**Grafico: tabella storica**
- **critical**, numeri spezzati a metà (R12): con otto paesi si rompono le intestazioni, con dieci i valori ("111," sopra "8", "2 0 2 5" su quattro righe).
- **moderate**, nessuna intestazione fissa su una tabella alta 1.724px.
- **moderate**, nessuna evidenza dell'Italia e nessun colore di serie nelle intestazioni, mentre la tabella gemella marca la riga italiana.
- **moderate**, la stessa segnalazione Eurostat scritta in tre modi (parola intera in cella, codice sulla barra, legenda solo per la classifica).
- **minor**, niente `tabular-nums` mentre il sito lo usa in `.income-table` e `.come-va-values`.
- **minor**, anni in ordine decrescente contro un grafico che va da sinistra a destra, senza dichiararlo.

**Funziona:** il primo schermo del telefono contiene già la risposta con i numeri, e il testo di riserva statico è una frase completa, non un segnaposto.

## lavoro (`/lavoro`)

Il testo di riserva contiene già i numeri veri e la nota di confine anticipa l'obiezione giusta (queste sono le serie Eurostat, non i dati mensili ISTAT). Il difetto centrale è che l'attribuzione di un risultato occupazionale a un governo è il numero più grande della pagina e l'unico senza cartellino.

**Pagina**
- **critical**, "+987 mila" e le altre due variazioni (`come-va.js:211`) presentate con la sola cornice temporale: l'attribuzione dei trimestri e la differenza sono calcoli del portale, dichiarati solo in un `<details>` chiuso e nel piè di pagina (R10).
- **critical**, etichette dei valori (3,47:1 a 9,4px), etichetta del menu (3,89:1 a 9,0px) e testo di confine (4,01:1 a 11,2px): senza di esse "+987 mila" è un numero senza soggetto (R1).
- **moderate**, i tre numeri sono tutti nello stesso verde (`styles.css:1175`) mentre la legenda venti pixel sotto assegna verde, rosso e blu alle stesse tre serie.
- **moderate**, il menu e il piè di pagina promettono "Chi ha creato più posti di lavoro?" (`app.js:121`) mentre la nota metodologica della stessa pagina dice che gli shock esterni non sono attribuiti al governo.
- **moderate**, `#come-va` è una riga di testo dove atterrerà una scheda alta circa 1.270px, senza altezza riservata (`lavoro.html:63`, nessuna regola in `styles.css`).
- **minor**, a 1280px i due comandi della scheda sono spinti agli angoli opposti da `space-between` (`styles.css:1167`).
- **minor**, pillola con la freccia bidirezionale che altrove annuncia il trascinamento, mentre qui l'interazione è un click singolo.
- Ricorrenti presenti: R1, R8, R10, R11, R12.

**Grafico: livelli (occupati, disoccupati, inattivi)**
- **critical**, a 390px una fascia su nove porta il nome (R8), su una pagina intitolata "Il lavoro, governo per governo".
- **moderate**, tre pannelli alti uguali con scale diverse (4, 3 e 5 milioni di ampiezza): il calo dei disoccupati (-804 mila) appare più ripido della crescita degli occupati (+987 mila).
- **moderate**, il tocco converte sempre con l'asse del primo pannello (`come-va.js:101-105`): nel pannello centrale i confini sono spostati di 4-5px, quindi si evidenzia il governo sbagliato; Letta è larga 12px, Conte I 18px.
- **moderate**, confini fra governi tratteggiati (R11), con lo stesso tratteggio che altrove segnala una rottura di serie.
- **moderate**, `boundaryGap ["4%","30%"]` su tutti e tre i pannelli (`come-va.js:98`) mentre le etichette compaiono solo nel primo: nel pannello inattivi oltre un terzo dell'altezza è vuoto.
- **moderate**, la serie inattivi non è destagionalizzata ma è disegnata identica alle altre due, quindi i denti di sega si leggono come politica.
- **moderate**, R10.
- **minor**, tre unità per la stessa quantità nella stessa scheda: "mila" nelle tessere, "mln" sull'asse, "Migliaia di persone" nella tabella.

**Grafico: variazioni dall'inizio di ogni governo**
- **critical**, R8, qui aggravato: in questa vista il nome del governo è l'unica identità della linea.
- **moderate**, la tabella "Leggi tutti i valori" continua a pubblicare i livelli assoluti (`come-va.js:219`), quindi i valori disegnati esistono solo nel tooltip.
- **moderate**, il tratto di Berlusconi IV riparte da un punto interno al suo mandato (serie dal 2009, governo dal 2008) senza alcun segno che lo distingua: `truncated` è calcolato e mai usato nel disegno.
- **moderate**, il contenitore mantiene la classe `tall` da 500px pensata per tre pannelli impilati (`come-va.js:141, 224-228`).
- **moderate**, verde e rosso come identità su un asse con lo zero al centro: la buona notizia (meno disoccupati) è rossa e va verso il basso.
- **moderate**, ogni numero disegnato è una differenza rispetto a un punto zero scelto dal portale, dichiarato solo in un `<details>` chiuso.
- **minor**, `aria-label` e nota non cambiano al cambio di vista, e la nota non è in una regione live.

**Grafico: tessere di variazione**
- **critical**, tre numeri assoluti con lo stesso peso su basi molto diverse: +987 mila vale +4,4%, -804 mila vale -39,1%, -324 mila vale -2,5%.
- **moderate**, "· governo Meloni" e "dal T3 2022 al T1 2026" ripetuti in tutte e tre le tessere, che a 390px occupano cinque righe per un numero solo.
- **moderate**, il blocco viene riscritto a ogni cambio di governo senza `aria-live` né `role="status"` (grep su `come-va.js`: nessuna occorrenza).

**Grafico: tabella dei valori**
- **moderate**, la caption dice "Migliaia di persone" mentre l'asse dice "mln": la cella "1250" si legge come milleduecentocinquanta.
- **moderate**, la tabella non segue la vista scelta (`come-va.js:219` non legge `view`).
- **moderate**, nessuna intestazione fissa su 69 righe (R12).
- **moderate**, la colonna "Governo" è un'attribuzione del portale presentata come le altre colonne, mentre `regioni.js` scrive "calcolo del portale" nell'intestazione.
- **minor**, le righe del governo evidenziato non sono marcate, pur essendo la tabella ricostruita a ogni cambio.
- **minor**, `overflow-wrap: anywhere` spezza "Disoccupati" a metà parola su 316px.

**Funziona:** il testo di riserva porta già i numeri veri, e la nota di confine avverte in anticipo che queste serie non coincidono con i dati mensili ISTAT dei giornali.

## crescita (`/crescita`)

L'apertura è fatta di fatti e l'italiano è curato dove è difficile (articoli e genere calcolati). Il grafico però è quasi tutto sotto la piega sul telefono, e l'unica interazione aggiorna testi che in quel momento sono fuori schermo.

**Pagina**
- **moderate**, il grafico comincia a circa 855px: nel primo schermo entrano nota, menu, due numeri, cinque chip e la pillola del suggerimento, ma nessun pixel di grafico.
- **moderate**, il tocco su una fascia riscrive la frase d'apertura (`come-va.js:289`), che sta circa 600px più in alto: chi guarda il grafico vede cambiare solo il colore di una striscia.
- **moderate**, i due numeri e la frase sono calcoli del portale non dichiarati accanto al numero (R10), con la stessa didascalia stampata due volte identica.
- **moderate**, contrasti delle etichette e del riquadro (R1).
- **moderate**, "PIL" compare quattro volte prima di essere glossato, e "PIL reale" (che sta sotto i due numeri grandi) non lo è mai (`come-va.js:318` contro `:321`).
- **minor**, la pillola del suggerimento ha bordo, sfondo e peso 800 su un `<p>` che non risponde al tocco, e ripete la frase d'apertura.
- **minor**, tre formulazioni per la stessa pagina (menu, `h1`, titolo della scheda).
- **minor**, i numeri del testo di riserva sono scritti a mano in `crescita.html:61` e nessun test li confronta con `come-va.json`.
- **minor**, a 1280px i due numeri da confrontare distano circa 580px (`styles.css:1174`).
- Ricorrenti presenti: R1, R8, R9, R10, R11, R12, R13.

**Grafico: PIL Italia contro Europa**
- **critical**, R8: a 390px si legge solo la fascia evidenziata, su una pagina che si intitola "governo per governo".
- **moderate**, la scheda non risponde mai sull'intero periodo: le uniche cifre grandi riguardano un mandato, mentre dal 2000 l'indice italiano fa +12,3% contro +44,2% dell'UE-27.
- **moderate**, il valore 100, che il testo chiede esplicitamente di usare come riferimento, è una griglia come le altre su un asse che parte da 70.
- **moderate**, palette (R13), con `--italy-red` assegnato all'UE-27 e riusato come colore del cursore del tooltip.
- **moderate**, chip distruttivi (R9) con tessere e frase agganciate a "IT" e "EU27_2020" fissi: togliendo l'Italia dal grafico la tessera "Italia" resta.
- **moderate**, R10.
- **moderate**, un solo tocco apre il tooltip e cambia il governo evidenziato (`come-va.js:100-105`), senza modo di leggere un anno senza cambiare stato.
- **minor**, confini fra governi tratteggiati (R11), con lo stesso tratteggio già usato per gli aggregati.

**Grafico: tabella dei valori del PIL**
- **critical**, numeri spezzati su più righe (R12): "111," sopra "8" già con i cinque paesi predefiniti.
- **moderate**, nessuna intestazione fissa su 106 righe (circa 8 schermate a 390px).
- **moderate**, la tabella ignora il governo selezionato (`come-va.js:290` non legge `highlight`), quindi le 14 righe di quel mandato vanno cercate a mano.
- **moderate**, decimali irregolari ("102" accanto a "102,2") e niente `tabular-nums` su colonne allineate a destra.
- **moderate**, cinque righe con un trattino nella colonna Governo (2000-2001) senza spiegazione, mentre la pagina gemella la fornisce (`come-va.js:334`).
- **moderate**, la caption non dichiara che la colonna Governo è un'attribuzione del portale.
- **minor**, `is-italy` applicata alle celle e non all'intestazione, quindi la colonna evidenziata comincia una riga sotto la sua etichetta.
- **minor**, "Leggi tutti i valori" senza conteggio, mentre dietro ci sono 106 righe.

**Funziona:** genere e articolo delle frasi generate sono calcolati e non incollati, e il testo di riserva è una frase completa con i numeri dello snapshot.

## pressione-fiscale (`/pressione-fiscale`)

Stessa componente di crescita e lavoro, stessi pregi e stessi limiti. Qui il difetto principale è che il confronto centrale della pagina mette insieme due periodi diversi dichiarandoli uguali.

**Pagina**
- **critical**, "UE-27 · stesso periodo" con Italia 2022-2025 e UE-27 2022-2024 (`come-va.js:328, 342, 349`): il divario +1,4 contro -0,2 raddoppia per via dell'anno in più.
- **critical**, i chip sono l'unica legenda e cancellano la serie (R9), mentre le due tessere restano agganciate a "IT" e "EU27_2020" fissi (`come-va.js:337-342`): tolta l'Italia dal grafico, "ITALIA da 41,7% a 43,1%" resta a schermo.
- **moderate**, R10 sul numero politicamente più esposto della pagina.
- **moderate**, "PIL" mai sciolto, benché sia il denominatore dell'intera misura (la pagina gemella lo glossa).
- **moderate**, la zona 1995-2001 non ha fasce e il tocco lì non fa nulla, senza alcun riscontro; la spiegazione è l'ultima frase della nota grigia, formulata al contrario.
- **moderate**, tre riepiloghi con tre stili diversi (1rem/400 con 10px di padding, 0,88rem/700 con 12px, 0,87rem/700 senza padding).
- **moderate**, micro-etichette e nota di confine sotto contrasto (R1).
- **minor**, `.europe-method summary` senza padding, circa 21px di bersaglio (R6), proprio sul link a fonte e metodo.
- **minor**, il link "English" del menu statico punta a `/en/regioni` mentre l'`hreflang` della stessa pagina punta a `/en/pressione-fiscale` (stesso errore in `crescita.html:49` e `lavoro.html:49`).
- Ricorrenti presenti: R1, R6, R8, R9, R10, R11, R13.

**Grafico: pressione fiscale, governo per governo**
- **moderate**, confini fra governi tratteggiati (R11), nello stesso grafico in cui il tratteggio distingue già l'UE-27 dai paesi.
- **moderate**, palette (R13).
- **moderate**, `--italy-red` addosso all'UE-27 e usato anche come cursore del tooltip, mentre `C.eu` (`come-va.js:8`), il grigio-verde pensato per gli aggregati, non è mai usato.
- **moderate**, il tocco cambia governo ovunque cada nell'area del grafico (`come-va.js:101-105`), non solo sulle fasce.
- **moderate**, R8: a 390px si legge solo "Meloni", a 1280px restano anonime cinque fasce su dodici.
- **minor**, sei etichette d'asse identiche a 390px e a 1280px, senza il primo (1995) né l'ultimo anno (2025).
- **minor**, il valore della tessera è una frase ("da 41,7% a 43,1%") con `tabular-nums`, che a 390px va a capo dentro il numero.

**Funziona:** la frase d'apertura porta i numeri e si riscrive con il governo scelto, e i bersagli del selettore paesi rispettano i 44px.

## redditi (`/redditi`)

La tabella incrocia reddito ed età senza inventare le celle che il MEF non pubblica: mostra un intervallo con l'asterisco e spiega perché. È la pagina in cui il metodo dichiarato e il calcolo coincidono meglio; i problemi sono di resa e di ordine sul telefono.

**Pagina**
- **moderate**, la barra "Mostra tutte le 34 classi MEF" è `sticky` al fondo con lo stesso fondo della card (`styles.css:1107`) e copre due righe intere della tabella, fra cui 20-35 mila euro, la fascia più numerosa d'Italia.
- **moderate**, "cedolare secca", "RAL" e "Certificazione Unica" non sono glossati mentre "quadro LM" lo è nella stessa frase (`redditi.html:59, 67`).
- **moderate**, a 390px il pulsante "Confronta →" precede il paragrafo che spiega quale reddito inserire (`redditi.html:55-59`): la spiegazione arriva dopo il gesto.
- **moderate**, dopo il primo confronto ogni tasto digitato ricostruisce la scheda del risultato dentro una regione `aria-live` (`redditi.js:160, 142-150`).
- **moderate**, se `income.json` non risponde restano per sempre i puntini "Caricamento dei dati MEF…", i controlli disabilitati con `cursor: wait` e le cifre di riserva a schermo; il `catch` di `app.js:4421-4424` resetta `aria-busy` solo per il catalogo.
- **minor**, "Il tuo confronto ↓" alto circa 42px, unico bersaglio della barra sotto i 44px che il resto della pagina rispetta (R6).

**Grafico: heatmap redditi per età**
- **moderate**, la scala satura (`redditi.js:83`, `min(95, quota*1,8)`): ogni quota sopra il 52,8% ha lo stesso verde, quindi 79,8% e 62,3% sono dipinti identici (pixel campionati: rgb(33,87,63) in entrambe).
- **moderate**, la barra `sticky` copre due righe anche qui.
- **moderate**, la colonna 0-14 anni conta 44.968 persone (0,10% dei contribuenti) ma ha la stessa larghezza delle altre e contiene la cella più scura, mentre a 390px `styles.css:1094` nasconde il totale che la ridimensionerebbe.
- **moderate**, niente anno, niente fonte e niente "calcolo del portale" attorno alla tabella (`redditi.html:44-49`): l'anno è solo nell'occhiello e in una caption nascosta, la fonte è a fondo pagina.
- **minor**, la legenda dice "Meno → più persone" mentre il colore misura la quota della colonna (la cella "80" vale circa 36 mila persone, la cella "34" ne vale 14,6 milioni).
- **minor**, l'invito dice "Tocca" e le celle non hanno alcuno stato al passaggio del mouse (nessun `:hover` in `styles.css`).

**Grafico: barra di posizionamento del reddito**
- **moderate**, sopra i circa 75.000 € il segmento si riduce ai 2px minimi e da circa 250.000 € il suo bordo esce dal contenitore, tagliato da `overflow: hidden` (`styles.css:1061-1062`, `redditi.js:146`): redditi molto diversi disegnano lo stesso rettangolino.
- **moderate**, lime #c9f06a su binario #f1f5ec: 1,18:1, e la riga scura del tratteggio 2,16:1, sotto la soglia di 3:1 per gli oggetti grafici.
- **moderate**, la posizione è un calcolo del portale ma la frase sopra la barra attribuisce tutto al MEF e non compare l'anno d'imposta (`redditi.js:145-148`).
- **moderate**, nessuna tacca al 50% e il confronto nazionale, già calcolato, resta un paragrafo separato invece di un secondo segno sulla stessa barra.
- **minor**, "La zona tratteggiata" non si legge come tratteggio sotto i circa 8px di larghezza.
- **minor**, la barra è `aria-hidden` ma il suo asse no: "0% dichiara meno" e "100% dichiara meno" restano due frammenti orfani.

**Funziona:** le celle non pubblicate diventano un intervallo dichiarato invece di un numero interpolato, e ogni cella è un pulsante con etichetta parlante completa.

## catalogo (`/catalogo`)

Il catalogo tiene il confine fonte/inferenza fin dentro la finestra di dettaglio e concorda i contatori nel numero. Ma è anche la pagina più lunga del sito (19.329px a 390px), la sua prima interazione non funziona in inglese, e la scheda principale mostra un conteggio di gruppo accanto alla descrizione di un solo membro.

**Pagina**
- **critical**, tessere dei temi inerti su `/en/catalogo` (`app.js:546` contro `:531, 3856`): il filtro si azzera e la griglia resta identica, senza messaggio.
- **critical**, tutti i comandi sotto i 44px (R6): interruttore Famiglie/Pubblicazioni circa 24-28px, "Azzera filtri" e "Capire questa famiglia" circa 20px, quest'ultimo unico punto toccabile della scheda benché l'hover sollevi tutta la card.
- **critical**, la scheda famiglia mostra "260 pubblicazioni" accanto a una descrizione che parla della sola Puglia (`catalog.json`, `RND_ENT_SIO_REGXX_001`); le due schede accanto citano Piemonte e Basilicata.
- **moderate**, sei delle prime schede sono identiche per badge, conteggio, descrizione, periodo e formato, e la scheda non mostra mai il tema, cioè il campo su cui agiscono i filtri.
- **moderate**, a 390px il campo di ricerca comincia a y≈867, sotto la piega: le tessere occupano 345px.
- **moderate**, pagina alta 19.329px, di cui 8.374 (43%) di atlante al centro, senza modo di saltarlo; le due sezioni che rispondono alle domande del lettore stanno oltre il 90%.
- **moderate**, la riga dice "207 famiglie" sopra una griglia che ne mostra 12 (`app.js:58, 3919-3921`): servono 17 tocchi per arrivare in fondo e nulla dice a che punto si è.
- **moderate**, "famiglia" indica l'unità di misura del catalogo e, quaranta schermate sotto, il nucleo familiare; lo stesso oggetto è chiamato anche "dataset" e "pubblicazione".
- **moderate**, l'introduzione promette tema e collegamento alla fonte in ogni scheda, ma entrambi vivono dentro la finestra che si apre (`catalogo.html:62` contro `app.js:3877-3897`).
- **moderate**, micro-etichette da 9,4 a 11px con contrasti da 3,00 a 3,85:1 (R1), fra cui "PERIODO CATALOGO" e le voci dell'atlante.
- **minor**, a 390px la tabella "Quali domande reggono i dati?" perde l'intestazione (`styles.css:872`) e restano pillole isolate ("Derivata", "Parziale"); le righe hanno `role="row"` senza `role="cell"`.
- **minor**, prima del caricamento i contatori mostrano tre puntini e, se il fetch fallisce, restano per sempre con un solo riquadro rosso in basso a destra che non dice cosa fare.

**Funziona:** contenuto e copertura sono marcati "inferenza" dentro la finestra di dettaglio, i contatori concordano nel numero e ogni scheda dell'atlante chiude con un limite concreto e i codici verificati.

## Conteggi

| Pagina | Totali | Confermati | Confutati | Non verificati |
|---|---|---|---|---|
| index | 58 | 47 | 11 | 0 |
| previsto-e-speso | 55 | 50 | 5 | 0 |
| le-mie-tasse | 19 | 18 | 1 | 0 |
| pensioni | 52 | 46 | 6 | 0 |
| debito-pubblico | 65 | 58 | 7 | 0 |
| ricchezza | 72 | 65 | 7 | 0 |
| regioni | 40 | 34 | 6 | 0 |
| europa | 48 | 43 | 5 | 0 |
| lavoro | 39 | 31 | 8 | 0 |
| crescita | 28 | 25 | 3 | 0 |
| pressione-fiscale | 20 | 17 | 3 | 0 |
| redditi | 25 | 18 | 7 | 0 |
| catalogo | 12 | 12 | 0 | 0 |
| **Totale** | **533** | **464** | **69** | **0** |

Per severità sui confermati: 44 critical, 322 moderate, 98 minor. Nessun rilievo è rimasto senza verifica avversaria.
