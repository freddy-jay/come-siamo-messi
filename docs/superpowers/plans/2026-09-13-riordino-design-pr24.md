# Riordino del design dalla PR #24 e confronto prima/dopo

Data: 13 settembre 2026. Stato: implementazione e documento verificati; merge dell'utente in attesa. Consegna in `docs/design-before-after.md`, storico in `2026-09-13-design-progress.md`.

**Obiettivo:** completare i componenti della PR #24, riordinare le pagine secondo il handoff e produrre come ultimo passo un documento verificabile con prima/dopo di ogni pagina alle tre risoluzioni.

**Architettura:** mantenere HTML statico, TypeScript stretto, ECharts e token esistenti. Comportamenti condivisi in `src/site/app/charts.ts`, stato in `AppContext`, composizione nei moduli delle singole pagine. Evitare un framework nuovo o una riscrittura generale.

**Riferimenti:** `AGENTS.md`, `CLAUDE.md`, `docs/design-system-italia.md`; specifica della PR `docs/superpowers/specs/2026-09-10-anatomia-schede-design.md`; pacchetto originale `C:/Users/feder/Downloads/App evaluation and update checklist.zip`; revisione locale `output/pr24-design-review/review.md`.

La specifica della PR è nel commit `5341dd758a156c870005c0d1366e86b3c03fcf5c`, ma non nel checkout corrente di `main`. Non cercarla soltanto nel ramo corrente e non usare per errore `main` come versione della PR. Una copia per la revisione è in `output/pr24-design-review/source/`.

## Perimetro e vincoli

Il percorso completo copre le 13 pagine con versione italiana e inglese: Home, Pensioni, Debito pubblico, Ricchezza, Le mie tasse, Redditi, Regioni, Europa, Lavoro, Crescita, Pressione fiscale, Previsto e speso, Catalogo. `/analisi` è una quattordicesima pagina legacy: verificarne la resa, senza decidere implicitamente di eliminarla o trasformarla in una nuova pagina pubblica bilingue.

Le prime pagine da completare sono le tre della PR #24. I passaggi sulle altre pagine costituiscono l'estensione al resto del handoff; non sono difetti introdotti tutti dalla PR.

- Commit e push autorizzati dall'utente sul branch PR #24, con Conventional Commits. Merge all'utente; nessuna autorizzazione a pubblicazioni manuali o cancellazioni. L'utente ha successivamente autorizzato subagenti del modello più leggero per compiti meccanici circoscritti, verificati dal coordinatore. Dopo il merge mantenere lo stesso branch, incorporando il primario aggiornato senza perdere lavoro.
- Conservare gli interventi successivi già presenti nel ramo scelto; verificare lo stato remoto quando comincia l'esecuzione.
- Modificare codice in `src/site/`, mai nei JavaScript emessi sotto `public/`.
- Nessun numero copiato dai mockup: dati e unità vengono dagli snapshot; conservare la distinzione fonte/calcolo del portale.
- Italiano sorgente in `t`, traduzioni in `src/site/i18n/en.ts`, HTML IT/EN aggiornati insieme.
- Preferire il passaggio autonomo più piccolo verificabile. Non moltiplicare PR o introdurre procedure di approvazione per dettagli reversibili già coperti dall'incarico.
- I bug hanno test di regressione significativi; le modifiche di composizione si verificano nel browser, non con test sul testo dei selettori CSS.
- `npm run check` alla fine di ogni blocco integrato; build prima della verifica visiva; incremento coerente di `?v=`.

## 1. Congelare il prima e la matrice di confronto

File di evidenza: `output/design-before-after/baseline.json`, `output/design-before-after/before/`.

- [ ] Individuare il commit della PR da usare come riferimento: il commit già verificato è `5341dd7`; registrare esplicitamente eventuali cambiamenti di base.
- [ ] Preparare un checkout isolato per l'implementazione, preservando i file non tracciati del workspace. Non cambiare ramo sotto un altro agente o una sessione attiva.
- [ ] Compilare e avviare la versione prima; salvare commit, data, versione browser, hash degli snapshot, viewport e stato di ciascuna cattura.
- [ ] Catturare ogni pagina a **390×844, 820×1180 e 1280×900**, nei temi chiaro/scuro e nelle lingue IT/EN disponibili. Dimensioni identiche nel dopo.
- [ ] Salvare sia il primo schermo sia la pagina completa. Registrare gli stati aggiuntivi: anno storico, misura alternativa, euro di oggi, confronto, voce lunga, pannello anni aperto e dati mancanti quando previsti.
- [ ] Usare dati e input identici nel prima/dopo. I valori dimostrativi di input non rappresentano dati personali dell'utente.

Accettazione: ogni immagine è associata a route, stato, lingua, tema e risoluzione. Un prima mancante si dichiara mancante; non si sostituisce con un mockup del designer.

## 2. Rendere coerente la specifica operativa

File: specifica della PR e `docs/design-system-italia.md` solo per documentare deroghe effettive.

- [ ] Separare i ruoli: domanda e risposta una volta per pagina; nelle schede secondarie titolo breve, grafico, legenda, nota e fonte.
- [ ] Definire l'ordine mobile e desktop prima di spostare il DOM. Conservare l'ordine di lettura e di tastiera anche quando cambia la griglia.
- [ ] Registrare il comportamento delle tab: sotto il grafico quando cambiano lettura; sopra quando scelgono serie diverse. Sul desktop, quelle di lettura stanno nella colonna di risposta.
- [ ] Conservare `role="group"` e `aria-pressed` per opzioni che modificano lo stesso grafico; usare un tablist solo con veri pannelli associati.
- [ ] Risolvere esplicitamente la divergenza sulle altezze: 240/300/360 px restano le basi del handoff, mentre l'adattamento desktop è una modifica richiesta dal feedback successivo dell'utente. Non dichiararlo identico alla vecchia specifica.

Accettazione: ogni modifica successiva ha un ruolo e una collocazione definiti; le scelte già risolte non vengono riaperte per una cerimonia.

## 3. Correggere lo stato condivisibile delle schede

File: `src/site/app/playground.ts`, `src/site/context.ts`, `src/site/types.ts`, moduli `pensions.ts`, `debt.ts`, `wealth.ts`; aggiungere `test/chart-state.test.ts` per il contratto di serializzazione.

- [ ] Definire una mappatura esplicita per scena tra stato interno e parametri: `focus/year → anno`, `unit/measure → modo`, selezione categoria → `voce`. Non affidarsi a tre nomi interni che le scene non condividono.
- [ ] Mantenere funzionanti i link `?scene=` esistenti quando il mazzo diventa una serie di sezioni: devono aprire o raggiungere la sezione equivalente.
- [ ] Ripristinare anche inflazione e confronto; rimuovere i parametri incompatibili cambiando vista; valori non validi ricadono in uno stato valido senza crash.
- [ ] Scrivere i test: Debito euro/2020 mantiene entrambi; anno storico di Pensioni e Ricchezza resta selezionato; parametro invalido non rompe la pagina; passaggio a un'altra scena non eredita una voce incompatibile.
- [ ] Nel browser verificare copia/apertura del link e cambio IT/EN, oltre alla serializzazione pura. Non aggiornare la cronologia a ogni movimento del puntatore.

Accettazione: chi apre il link vede gli stessi dati e controlli della persona che lo ha copiato.

## 4. Completare la rivalutazione per inflazione

File: `src/site/app/charts.ts`, `playground.ts`, `inflation.ts`, `pensions.ts`, `debt.ts`, `wealth.ts`, `src/site/app.ts`, HTML delle tre pagine e gemelle EN; test nei moduli dati interessati.

- [ ] Dare un interruttore a ogni scheda in euro, incluse pensioni statali e interessi, mantenendo uno stato per pagina.
- [ ] Rendere interattiva l'intera riga; mostrare prima del tocco che la scelta vale per tutte le schede in euro della pagina.
- [ ] Con interruttore acceso affiancare cifra rivalutata, valore pubblicato e indice ISTAT NIC, indicando l'anno base effettivo. Non chiamare semplicemente “oggi” un anno diverso senza specificarlo.
- [ ] Quote, conteggi e indici restano invariati con una spiegazione pertinente alla misura; il calcolatore della ricchezza mantiene il proprio contratto ai valori dell'ultima pubblicazione.
- [ ] Mantenere visibili gli anni privi dell'indice come pubblicati: tratteggio sulle barre, interruzione della serie rivalutata sulle linee e indicazione esplicita del segmento nominale. Non unire silenziosamente valori nominali e reali in una sola serie continua.
- [ ] Verificare un anno storico, l'anno base e il limite prima del 2003; testare che il fattore non si applichi due volte e che le quote non cambino.

Accettazione: nessuna cifra elaborata viene presentata come valore ufficiale; il comando degli interessi è disponibile senza intervenire su un'altra scheda.

## 5. Completare i comandi dei grafici

File: `src/site/app/charts.ts`, `playground.ts`, `context.ts`, `types.ts`, `public/styles.css`, moduli delle pagine; test di stato e controlli.

- [ ] Sostituire i menu Misura inclusi nel handoff con `createModeTabs`; mantenere i select quando il numero o la natura delle opzioni lo richiede. Non comprimere quattro scelte in tre perdendo una misura.
- [ ] Introdurre insieme chip degli anni recenti e “Tutti gli anni”: foglio sul telefono, popover sul desktop, focus gestito e chiusura con Esc. Niente chip senza accesso alla serie completa.
- [ ] Introdurre un comando Confronta visibile anche su touch, controlli Da/A e uscita esplicita. Il trascinamento resta una scorciatoia, non l'unico accesso.
- [ ] Conservare l'anno al cambio misura se disponibile; altrimenti dichiarare perché cambia. Aggiornare insieme risposta, grafico, legenda e URL.
- [ ] Portare a 44 px il controllo effettivo, compresi i select rimasti. Verificare tastiera, focus e accessibilità delle opzioni selezionate.
- [ ] Allineare la riga anno/valore sopra il grafico; per dati mancanti scrivere il dato mancante, senza interpolarlo.

Accettazione: tutte le operazioni funzionano con mouse, tastiera e touch, senza dipendere dall'hover.

## 6. Sistemare geometria, tipografia e legende condivise

File: `public/styles.css`, `src/site/app/charts.ts`, `playground.ts`, `theme.ts`, HTML dei contenitori; verifiche `test/type-scale.test.ts`, `test/theme.test.ts`, `test/contrast.test.ts`.

- [ ] Usare classi semantiche per titolo pagina, titolo scheda e risposta, indipendenti dal fatto che il nodo sia h2 o h3. H1 32/48 px secondo il breakpoint del handoff, risposta 40 px, titolo secondario 16 px dove previsto.
- [ ] Tenere cifra e unità leggibili insieme, eliminando le sottocolonne che le spezzano. Non risolvere il problema riducendo indiscriminatamente i caratteri.
- [ ] Sul desktop usare la composizione 34/66 con spazio fra colonne; nella sinistra mettere risposta, controlli compatti, cifre secondarie a righe e piede. Nella destra titolo breve, anno/valore e grafico.
- [ ] Prima compattare il contenuto, poi lasciare crescere la tela principale nello spazio utile della colonna destra. Usare un'altezza minima definita e ridimensionamento ECharts sul contenitore; evitare cicli di crescita fra misura del canvas e altezza della card.
- [ ] Non allungare una barra di composizione o una sparkline fino all'altezza di una card principale. Barre categoriali e classifiche seguono il numero di righe; le sparkline restano compatte.
- [ ] Sul telefono la tela usa tutta la larghezza interna, con base di 240 px; sul tablet 300 px. Legenda, note e controlli sono fuori dalla tela e non ne consumano la larghezza.
- [ ] Trasformare i contorni numerici in righe; legende con indicatore, nome che può andare a capo, valore e quota allineati. Le serie distinguibili non possono dipendere soltanto dal colore.
- [ ] Verificare espansione di note e pannelli, cambio lingua e resize: nessun grafico deformato, vuoto artificiale equivalente a un altro grafico o contenuto tagliato.

Accettazione: risposta e grafico formano un blocco proporzionato; non si ottiene l'equilibrio stirando il grafico fino ai 925 px della vecchia card.

## 7. Riordinare Pensioni

File: `public/pensioni.html`, `public/en/pensioni.html`, `src/site/app/pensions.ts`, `app.ts`, eventuali elementi in `context.ts`.

- [ ] Aprire con “Quanto costano le pensioni e chi le paga?”, risposta ESSPROS dell'ultimo anno disponibile, anno e grafico della spesa totale.
- [ ] Mettere subito dopo finanziamento e beneficiari; rendere le altre domande sezioni raggiungibili, senza obbligare a scegliere nel mazzo per trovare la risposta principale.
- [ ] Spostare la missione statale 025 nel dettaglio, conservandone autonomia e fonte BDAP. Non chiamare costo totale lo stanziamento della missione.
- [ ] Nel finanziamento scrivere che la fonte riguarda la protezione sociale complessiva: non ricopiare percentuali del mockup come se fossero quote delle sole pensioni.
- [ ] Mantenere beneficiari per prestazione distinti dalle persone uniche; conservare le proiezioni di chi si avvicina all'età pensionabile in una sezione secondaria.

Accettazione: il costo complessivo si legge nel primo schermo senza interagire; nessun contenuto necessario viene eliminato per ottenere una pagina più corta.

## 8. Riordinare Debito pubblico

File: HTML IT/EN di Debito, `src/site/app/debt.ts`, agganci in `app.ts` e `context.ts`.

- [ ] Aprire con domanda, stock del debito, anno, misura e grafico storico.
- [ ] Riunire Forma / Chi lo possiede / Durata in una scheda di composizione con le tre scelte sopra la visualizzazione.
- [ ] Usare barra al 100% solo con categorie disgiunte, esaustive e quote riconciliate; altrimenti mantenere barre a righe. Per quattro o più categorie distinguere le voci con etichette e pattern supportati, non riciclando tre colori indistinguibili.
- [ ] Spostare gli interessi nella scheda secondaria scura con sintesi, sparkline e accesso alla serie completa e al confronto.
- [ ] Rendere il confronto UE un collegamento chiaro a Europa con misura debito; preservare i vecchi anchor verso il confronto con un rimando utile.

Accettazione: il totale del debito è il protagonista; costo annuale degli interessi e composizione sono distinti e raggiungibili.

## 9. Riordinare Ricchezza

File: HTML IT/EN di Ricchezza, `src/site/app/wealth.ts`, agganci in `app.ts` e `context.ts`.

- [ ] Aprire con domanda e patrimonio mediano, spiegando “metà delle famiglie possiede meno”, poi tab Mediana / Media / Totale e andamento.
- [ ] Disporre quattro domande principali come sezioni leggibili e raccogliere le altre tre sotto un'espansione esplicita, secondo i mockup. Mantenere tutte le sette destinazioni equivalenti dei vecchi link.
- [ ] Collocare il calcolatore dopo la risposta generale, preservando calcolo, soglie, intervalli e nota di stima del portale.
- [ ] Separare composizione, concentrazione e simulazione sulle case; distinguere sempre dati pubblicati e scenario ipotetico.

Accettazione: il calcolatore resta utile, ma non interrompe la comprensione della ricchezza delle famiglie; la colonna sinistra non crea di nuovo il vuoto osservato nella PR.

## 10. Applicare il riordino alle altre pagine con dati

Ogni riga è un sottopasso con HTML IT/EN, traduzioni, test pertinenti e verifica delle tre larghezze. Completare una pagina prima di passare alla successiva.

| Pagina | Intervento | Modulo principale |
| --- | --- | --- |
| Regioni | Risposta prima, righe territoriali toccabili, aggregati separati e nominati come somme; legenda esterna e dettagli conservati. | `src/site/regioni.ts` |
| Europa | Domanda nell'h1; scelta di ciò che si confronta prima della risposta che ne dipende; classifica e storico in sezioni distinte, paesi nominati in legenda. | `src/site/europe.ts` |
| Lavoro | Risposta iniziale, tre pannelli leggibili, governo scelto nominato fuori dalla tela su mobile; nessuna attribuzione causale non dimostrata. | `src/site/come-va.ts` |
| Crescita | Risposta e confronto con riferimento dichiarato; legenda delle serie; denominazioni dei governi fuori dalla tela su mobile. | `src/site/come-va.ts` |
| Pressione fiscale | Risposta in rapporto al PIL, confronti a parità di periodo, anni mancanti espliciti; nessuna confusione fra quota e importo delle tasse. | `src/site/come-va.ts` |
| Previsto e speso | Risposta prima e quattro passi dal preventivo al pagato in colonna sul telefono, con scarti e nomi contabili corretti. Non forzare un grafico ECharts. | `src/site/app/execution.ts` |

- [ ] Collegare gli stessi controlli dove il dato li supporta, senza tab decorative o confronti su basi non omogenee.
- [ ] Verificare i modelli con `test/europe.test.ts`, `test/come-va.test.ts`, `test/state-spending-regions.test.ts`, `test/state-account.test.ts` oltre ai controlli globali.

## 11. Riordinare Home, Le mie tasse, Redditi e Catalogo

- [x] **Home:** carosello conservato; registro con entrate/uscite e sei voci principali, dettagli, dati mancanti espliciti e Sankey su richiesta. Verifiche mirate in `check-home-design-browser.ts`; la verifica esaustiva finale resta nel passo dedicato.
- [x] **Le mie tasse:** esempio iniziale con mediana soltanto se ricavabile dalla fonte disponibile, altrimenti dichiarare il valore dimostrativo; scontrino come risposta, input modificabile, nota di stima sempre presente. File: HTML IT/EN, `src/site/app/tax-receipt.ts`. Implementazione e 12 combinazioni verificate: registro di avanzamento, blocco caricamento/Le mie tasse.
- [ ] **Redditi:** risposta personale con intervallo; sotto 768 px una fascia d'età per volta, da 768 px tabella; dettaglio delle 34 classi ufficiali disponibile. File: HTML IT/EN, `src/site/redditi.ts`, stili tracciati in `public/styles.css`; non sovrascrivere `public/redditi.css` non tracciato.
- [ ] **Catalogo:** ricerca subito raggiungibile, lista iniziale limitata, “Mostra altre” con conteggio corretto, atlante espandibile, parte distintiva prima del nome ufficiale senza sostituirlo. File: HTML IT/EN, `src/site/app/catalog.ts`.

Accettazione: primo schermo utile senza compilare un modulo; contenuti completi raggiungibili; input e modelli numerici preesistenti restano corretti.

## 12. Allineare navigazione, fonti e percorsi

File: `src/site/app/nav.ts`, header/footer statici IT/EN, `public/sitemap.xml`, `public/llms.txt`, `site-assets.json`, `.vercelignore` se cambiano gli asset.

- [ ] Ricavare domande correlate e destinazioni dal registro; preservare la prima destinazione Continua, con tre righe riconoscibili e bersagli ampi.
- [ ] Conservare i gruppi richiusi e il selettore di lingua già presenti; verificare menu e ricerca prevista dal handoff senza reintrodurre varianti superate.
- [ ] Mantenere raggiungibili anchor, link condivisi e sezioni spostate. Allineare i testi direzionali “sopra”, “sotto”, “prima”.
- [ ] Verificare `/analisi` come pagina legacy nel report. Non eliminarla né pubblicarne una nuova versione per chiudere una checklist: registrare l'eventuale decisione di prodotto separata.
- [ ] Lasciare fuori la barra fissa in basso e il cambio di gruppo di Lavoro, finché non esiste una decisione esplicita; non sono necessari per risolvere i problemi della PR.

Accettazione: nessun percorso rotto, menu coerente con il registro, ogni asset nuovo incluso nella distribuzione.

## 13. Verificare tutto e correggere le regressioni

- [ ] Eseguire `npm run check`, `npm run build` e `node scripts/i18n-keys.ts --missing`; riportare qualsiasi controllo non eseguito o fallito.
- [ ] Ripetere la matrice visiva completa: 390/820/1280, IT/EN disponibili, chiaro/scuro. Verificare anche `/analisi`, visto l'uso di stili condivisi.
- [ ] Controllare primo schermo, tutti i contenuti inferiori, grafici, legende, note, stati interattivi e tastiera. Leggere a occhio etichette e numeri nei canvas, che i test DOM non coprono.
- [ ] Riprovare anno storico, misura alternativa, inflazione, confronto, tema, lingua, apertura del link e dati mancanti per ogni pagina a cui si applicano.
- [ ] Misurare overflow di pagina e contenitori, altezza dei controlli, dimensioni del canvas dopo resize, fonti leggibili e unità integre. Testare anche zoom e focus dei pannelli.
- [ ] Aggiornare `README.md`, `analyses.md` e specifica con comportamento effettivo, scelte motivate e limiti. Non dichiarare verifiche esaustive se è stato fatto solo un campionamento.

Accettazione: nessun problema bloccante aperto; controlli ripetibili e risultati registrati. Correzioni successive alle catture richiedono nuove immagini delle combinazioni interessate.

## 14. Produrre il documento finale prima/dopo

Output: `output/design-before-after/report.html`, `report.pdf`, `manifest.json`, directory `before/` e `after/` con immagini originali. Il documento HTML permette l'ispezione in piena risoluzione; il PDF è la copia da condividere. Questo è l'ultimo passo, dopo implementazione e verifiche.

- [ ] Catturare il dopo usando la matrice e gli snapshot congelati al passo 1; registrare il commit finale e le eventuali differenze di dati inevitabili.
- [ ] Organizzare una sezione per pagina e, al suo interno, confronti a **390, 820 e 1280 px**, separati per tema e lingua. Ogni confronto riporta pagina, dimensioni, stato e versione.
- [ ] Mostrare primo schermo prima/dopo affiancato e poi dettagli allineati per sezione: risposta, card principale, controlli, legenda, sezioni secondarie. Rendere disponibili anche le pagine complete.
- [ ] Non ridurre una pagina lunga a una striscia illeggibile nel PDF: dividerla in pannelli consecutivi con indicazione della porzione e stessa scala di confronto.
- [ ] Aggiungere per ogni pagina poche note concrete: problema iniziale, intervento, evidenza nel dopo; distinguere difetti corretti, riordino e deroghe al mockup.
- [ ] Includere gli stati aggiuntivi che provano la correzione di Condividi, inflazione, confronto e comandi dell'anno, senza fingere un “prima” per controlli che non esistevano.
- [ ] Tenere il mockup originale in una colonna o sezione separata, etichettata “riferimento”; non chiamarlo “dopo”.
- [ ] Inserire una matrice di copertura e il risultato dei controlli; segnalare esplicitamente che `/analisi` non ha versione inglese.
- [ ] Verificare il documento renderizzato: immagini leggibili, link funzionanti, nessun ritaglio accidentale, didascalie corrette, nessun confronto mancante.

Copertura minima dello stato iniziale: **156 coppie** per 13 pagine × 3 larghezze × 2 temi × 2 lingue; **6 coppie** per `/analisi` solo IT. Totale **162 confronti prima/dopo**. Primo schermo, pagina completa e stati aggiuntivi producono più immagini: il manifest deve distinguerli, senza gonfiare il conteggio delle coppie base.

Accettazione finale: il documento consente di verificare ogni pagina alle tre risoluzioni, senza dover riaprire la conversazione o fidarsi di una dichiarazione di completamento.

## Attività adiacenti non necessarie al confronto di design

Il handoff segnala anche `sync:regions` e `useGrouping`. Verificare il loro stato quando si esegue il piano; il raggruppamento dei numeri rientra nella leggibilità, mentre nuovi sync e cambi di dataset vanno tenuti separati dalle immagini di confronto a dati congelati. Non inserire nuova telemetria, raccolta di input personali, pubblicazione di pagine o rimozioni per estendere implicitamente questo lavoro.
