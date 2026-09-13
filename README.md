# Come siamo messi?

Un primo portale per capire che cosa si può davvero raccontare usando come unica fonte dati il catalogo pubblico BDAP del Ministero dell’Economia e delle Finanze.

La prima milestone realizza il prerequisito indicato in `program.md`: un catalogo completo, navigabile e riproducibile dei dataset. La pagina iniziale parte dal conto dello Stato: ogni flusso del Sankey è apribile su più livelli e mostra l’andamento storico della voce selezionata. Le pagine dedicate rispondono una domanda alla volta: “Le mie tasse” (lo scontrino fiscale personale, con IRPEF stimata e ripartita come le missioni di spesa del rendiconto), “Pensioni”, “Debito pubblico”, e il catalogo con l’atlante dei sistemi di dati, raggiungibile dal footer. Ogni scena interattiva mostra dettagli progressivi con i limiti della fonte sempre visibili.

I grafici usano Apache ECharts, vendorizzata come singolo file statico in `public/vendor/`; anche il Sankey della home è un grafico ECharts (`type: "sankey"`), non un componente scritto a mano. Il codice del sito è TypeScript in `src/site/`: `npm run build:site` lo compila con `tsc` in `public/**/*.js`. È l'unico passo di build, e l'output non è committato (`.gitignore` esclude `/public/*.js`, `/public/app/`, `/public/i18n/`). Tutte le viste si adattano alla larghezza del dispositivo, dal telefono al desktop.

## Avvio

Il punto d’ingresso `src/site/app.ts` lega subito menu e tema, anche mentre i dati
arrivano o falliscono. `loadPageModules` importa solo i renderer della pagina aperta
e crea soltanto i relativi playground. Il carosello viene caricato esclusivamente
in Home; la nota sull’inflazione vive in `app/inflation-note.ts`, senza dipendere
dalla Home o dalle Pensioni. Verifica del grafo effettivo e dei controlli durante
un caricamento interrotto: `node scripts/check-page-loading-browser.ts`.

Le mie tasse apre con la voce principale dello scontrino, calcolata dallo snapshot,
e un reddito dimostrativo dichiarato di 30.000 €. La mediana non viene inventata dai
valori del mockup. Cinque righe sono subito visibili; “Vedi lo scontrino completo”
conserva le altre voci, i nomi ufficiali e i dettagli. Stima e importo inserito a mano
restano distinti. I contributi seguono lo scontrino a tutta larghezza, con i tre
importi affiancati sul desktop. Verifica IT/EN, temi, larghezze e dati mancanti:
`node scripts/check-taxes-design-browser.ts`.

I link delle scene di Pensioni, Debito e Ricchezza conservano anno, misura e selezioni
specifiche della scheda. Anche il cambio IT/EN conserva la lettura corrente, inclusa
l'ultima scelta nel grafico non ancora condivisa. Verifica browser opzionale:
`node scripts/check-design-browser.ts`, con sito compilato in esecuzione;
`DESIGN_ORIGIN` imposta l'indirizzo (default http://127.0.0.1:4184),
`DESIGN_WIDTH` la larghezza e `DESIGN_THEME` il tema.

Pensioni, Debito e Ricchezza affiancano alla rivalutazione il valore nominale e il riferimento
a ISTAT NIC con anno base. Le schede statali Pensioni e Interessi hanno il proprio comando,
con stato condiviso nella pagina. Gli anni senza indice restano nominali e distinguibili;
il confronto non calcola differenze fra basi monetarie diverse. Regressione browser:
`node scripts/check-inflation-browser.ts`, con gli stessi parametri e `DESIGN_LANGUAGE=it|en`.

Le misure dello stock, del patrimonio e dei depositi si scelgono con tab accessibili,
senza perdere anno o focus. Le schede interattive dispongono risposta e fonte a sinistra
del grafico su desktop, con tela adattiva; su mobile mantengono la lettura in colonna.
Metodo e limiti sono espandibili. Il riordino delle 13 pagine è implementato;
verifiche e documento prima/dopo sono descritti nella [consegna del design](docs/design-before-after.md).

Le serie storiche condivise offrono anni recenti, Tutti gli anni e confronto Da/A;
le composizioni delle tre pagine usano lo stesso pannello anni. I confronti dei link
conservano gli anni effettivi anche al cambio lingua. Verifica browser facoltativa:
`node scripts/check-year-controls-browser.ts` con DESIGN_ORIGIN, DESIGN_WIDTH e DESIGN_THEME.

Pensioni apre con la spesa complessiva ESSPROS e l'andamento, seguiti dalle schede
di finanziamento della protezione sociale e beneficiari per prestazione. Missione
statale 025 e proiezioni demografiche sono dettagli espandibili. I vecchi link alle
scene e agli anchor aprono la sezione equivalente; il confronto mantiene la chiave URL
precedente anche se cambia il contenitore. `node scripts/check-pensions-order-browser.ts`
verifica ordine, indipendenza delle schede, cambio lingua e destinazioni precedenti.
Il cambio anno aggiorna solo la scheda interessata; tema e inflazione restano condivisi.
I comandi degli anni seguono il grafico, con l'anno recente selezionato sottolineato.

Debito apre con stock e andamento, poi raccoglie Forma, Detentori e Durata nella
stessa scheda. Cambiare lettura conserva l'anno disponibile senza modificare lo stock.
La Forma è una barra al 100% con tutte le componenti; detentori e durata mantengono
righe leggibili. Gli interessi hanno una sintesi BDAP e una miniatura, con storico e
saldo in un dettaglio espandibile. I link precedenti aprono le sezioni equivalenti.
Verifica browser: `node scripts/check-debt-order-browser.ts`, con gli stessi parametri.

Ricchezza apre con patrimonio mediano e andamento, con tab Mediana, Media e Totale.
Nella distribuzione per fasce, risposta, legenda e barre conservano la quota
pubblicata: il denominatore è il patrimonio nazionale, non la somma delle fasce
arrotondate. Le quote possono quindi sommare a 99,9% senza essere rinormalizzate.
Il calcolatore segue la risposta generale. Composizione, distribuzione e simulazione
sulle case sono sezioni distinte; distanza, costi della casa e depositi sono raccolti
in “Altre 3 domande”. I link precedenti aprono la sezione equivalente e conservano
anno, misura e confronto. Le domande chiuse non inizializzano i grafici; cambiare
un anno aggiorna soltanto la scheda interessata. La stima del calcolatore conserva
la nota metodologica anche senza medie per fascia. Distribuzioni e simulazioni
incomplete sono segnalate, senza ricalcolare quote sulle sole fasce disponibili.
Verifica: `node scripts/check-wealth-order-browser.ts`, con gli stessi parametri.

Serve Node.js 24 (`engines.node` in `package.json` dice `24.x`, la stessa versione usata dalla CI in `.github/workflows/check.yml`). Le dipendenze vanno installate una volta: sono strumenti di sviluppo (TypeScript, ESLint, Prettier, Playwright per i due controlli col browser facoltativi), il sito non ne carica nessuna nel browser.

```sh
npm ci
npm start
```

`npm start` esegue prima `npm run build:site` e poi avvia il server; il portale sarà disponibile su `http://127.0.0.1:4173`. Mentre si modifica `src/site/`, conviene tenere `npm run dev` (server con `--watch`) accanto a `npm run dev:site` (`tsc --watch`): `npm run dev` da solo non ricompila.

## Pubblicazione su Vercel

`npm run build` esegue `build:site` e poi genera `dist/` usando esclusivamente i file elencati in `site-assets.json`. Vercel installa prima le dipendenze (`installCommand: "npm ci --omit=dev"` in `vercel.json`) e pubblica soltanto `dist/`. Installa cioè le sole `dependencies`: per questo `typescript` sta lì e non fra le `devDependencies`, perché la build invoca `tsc`. In locale e in CI si usa `npm ci` senza filtri, perché lì serve tutto il necessario a `npm run check`. I JSON vengono compattati senza modificare i valori; gli snapshot leggibili in `public/data/` restano intatti. `npm run check` verifica anche che il pacchetto reale conservi tutti i contenuti.

Per aggiungere un asset pubblico, inserirlo sia in `site-assets.json` sia nelle eccezioni di `.vercelignore`. Quest’ultimo limita gli upload della CLI ai soli input della build; i deploy collegati a Git possono comunque clonare il repository. Screenshot, documenti, script e materiale marketing non fanno parte dell’output web. Logo, favicon e immagine di anteprima social sono inclusi esplicitamente.

Questa separazione riguarda il sito: non rende privati file già disponibili in un repository GitHub pubblico o in vecchi deployment. In locale `npm start` continua a servire `public/`; conservare materiale privato fuori da questa cartella.

Per ricreare lo snapshot del catalogo direttamente dalle API ufficiali:

```sh
npm run sync
```

Gli script BDAP (catalogo, conto dello Stato, analisi estese) interrogano esclusivamente `bdap-opendata.rgs.mef.gov.it`, normalizzano i metadati e scrivono `catalog.json`, `state-account.json` e `analyses.json`. Le analisi estese collegano rendiconto dettagliato, pagamenti mensili, opere pubbliche, SIOPE, sanità, pubblico impiego e accrediti UE. Gli altri script hanno ciascuno il proprio dominio ufficiale, dichiarato più avanti. I file vengono sostituiti solo dopo i controlli di schema, fonte e riconciliazione contabile.

`npm run sync` esegue in fila undici script e riscrive undici snapshot in `public/data/`: `catalog.json`, `state-account.json`, `analyses.json`, `inflation.json`, `households.json`, `pensions.json`, `debt.json`, `wealth.json`, `europe.json`, `income.json`, `come-va.json`. Restano fuori `territorial-accounts.json` e `state-spending-regions.json`, i due snapshot della pagina Regioni: gli script esistono (`scripts/sync-territorial-accounts.ts` e `scripts/sync-state-spending-regions.ts`) ma nessuno script di `package.json` li richiama, quindi oggi si lanciano a mano con `node scripts/sync-territorial-accounts.ts` e `node scripts/sync-state-spending-regions.ts`.

Per aggiornare soltanto il quadro del conto usando il catalogo già presente:

```sh
npm run sync:accounts
```

Per aggiornare soltanto le analisi estese usando il catalogo già presente:

```sh
npm run sync:analyses
```

Per rigenerare l'indice dei prezzi usato dal confronto "Rivalutato a oggi":

```sh
npm run sync:inflation
```

Per aggiornare gli indicatori su reddito, povertà e lavoro (fonte Eurostat):

```sh
npm run sync:households
```

Per aggiornare la ricchezza delle famiglie (fonte Banca d'Italia):

```sh
npm run sync:wealth
```

Per aggiornare il confronto fra Italia, tutti i 27 Stati UE e aggregati europei:

```sh
npm run sync:europe
```

La pagina `/europa` (anche `/en/europa`) apre con quattro confronti rapidi: debito, spesa pubblica, sanità e istruzione; altre nove voci sono nel dettaglio. Risposta italiana e posizione precedono le barre HTML con nomi completi. La sintesi conserva i cinque paesi della precedente selezione, Italia inclusa, aggiungendo Francia e Germania quando disponibili e mantenendo le posizioni reali. La classifica completa comprende tutti i paesi con dati; UE-27 è un riferimento distinto. Anni recenti e «Tutti gli anni», tab della misura e tabelle seguono la classifica sul telefono, nella colonna sinistra sul desktop. Lo storico è una sezione successiva, inizialmente con Italia, Francia, Germania e UE-27: paesi e linee spente restano selezionati al cambio di voce, anno, tema e lingua. L’URL conserva `voce`, `modo`, `anno`, `paesi`, `spenti`, `tutti` e `storia`; gli anchor individuano classifica e storico. Una misura senza dati lascia disponibili i controlli per cambiarla. Il solo storico usa ECharts, senza inizializzarlo se chiuso; cambiare anno nella classifica non lo ridisegna. Il controller conserva lo stato al cambio tema. Lo storico ha selezione dell’anno da tastiera, tocco e trascinamento, oltre al confronto Da/A con uscita esplicita. `annostorico` conserva l’anno dello storico, distinto da `anno` della classifica; `da` e `a` conservano il periodo.

La rivalutazione di Europa usa `euro=oggi`, condiviso dalle due schede in euro per abitante. Il rapporto ISTAT NIC fra anno base e anno osservato è uguale per tutti i paesi: è una base italiana comune, non l’inflazione nazionale di ciascun paese né una correzione delle differenze nel costo della vita. Nominale e rivalutato sono affiancati; quote invariate, anni senza indice espliciti e separati da quelli rivalutati. Il confronto su basi miste non calcola differenze; la tabella storica resta nominale. Le posizioni della classifica seguono i valori effettivamente mostrati e arrotondati, anche dopo la rivalutazione. Un indice mancante o indisponibile lascia consultabili gli importi nominali.

La fonte è esclusivamente **Eurostat, Commissione europea**: `gov_10dd_edpt1` per il debito lordo consolidato di Maastricht (`S13`, `GD`), `gov_10a_exp` per la spesa delle amministrazioni pubbliche (`S13`, `TE`, dieci divisioni COFOG e totale). `% PIL` (`PC_GDP`) e `% della spesa totale` (`PC_TOT`) sono percentuali ufficiali. Pensioni usa `spr_exp_pens` (`spdepb=TOTAL`, `spdepm=TOTAL`): regimi collettivi pubblici e privati ESSPROS, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Non equivale alle sole pensioni INPS. La quota sulla spesa pubblica totale non è proposta per debito, pensioni o spesa totale.

Gli euro per abitante sono un’elaborazione dichiarata: importo ufficiale `MIO_EUR × 1.000.000 / popolazione`. Spesa e pensioni usano la popolazione media dello stesso anno (`demo_gind`, `AVG`); lo stock del debito a fine anno usa la popolazione al 1° gennaio successivo (`demo_pjan`, `NR`, `TOTAL`, `T`). Numeratore e denominatore devono avere lo stesso territorio; nessun valore viene calcolato con popolazione assente o non positiva. Sono euro nominali, non corretti per potere d’acquisto; il debito pro capite non è un debito personale.

Lo snapshot conserva UE-27 e area euro a 21 paesi come aggregati ufficiali a composizione fissa, incluse le serie storiche, non medie aritmetiche nazionali. Le etichette della fonte sono verificate durante la sincronizzazione. La vista usa UE-27 come unico riferimento e un anno comune a Italia e UE-27; gli altri paesi senza dato in quell’anno sono dichiarati mancanti. Il confronto non mescola anni e dichiara se una selezione richiede un anno diverso. La classifica esclude gli aggregati, indica quanti Stati hanno dati e assegna pari merito sui valori visualizzati (un decimale per le percentuali, euro interi pro capite). Primo significa valore più alto, non migliore.

La spesa COFOG usa la contabilità nazionale di tutte le amministrazioni pubbliche: non è un confronto diretto con le missioni BDAP del bilancio dello Stato. I flag di fonte e le date di acquisizione/aggiornamento restano disponibili. Lo script accetta solo HTTPS sull’API ufficiale `ec.europa.eu`, controlla ogni redirect e sostituisce lo snapshot solo dopo validazione.

Per il controllo browser opzionale, avvia il sito sulla porta 4174 e usa `node scripts/check-europe-browser.ts`; Playwright arriva con `npm ci`, perché è una `devDependency` dichiarata. `EUROPE_ORIGIN` cambia l’indirizzo e `PLAYWRIGHT_MODULE` può indicare l’URL `file:///…/playwright/index.mjs` di un runtime installato altrove. Il deploy non lo installa: `npm ci --omit=dev` prende solo le `dependencies`.

La pagina **Redditi** (`/redditi`, anche `/en/redditi`) risponde con le quote sotto i 20.000 euro e sopra i 50.000, calcolate dallo snapshot. La tabella a calore mostra nove fasce riassuntive, con le 34 classi MEF originali su richiesta. Sotto 768 px mostra una distribuzione per volta: tutte le età inizialmente, poi la fascia scelta dal selettore dedicato. A larghezze maggiori mostra tutte le colonne. La scelta resta al resize ed è indipendente dal confronto personale successivo, che colloca il reddito dichiarato come intervallo. Non converte RAL o netto e non interpola percentili dentro le classi.

Il **Catalogo** apre con i conteggi dello snapshot e la ricerca. Temi e filtri sono raccolti in «Filtri»; famiglie e pubblicazioni conservano paginazione e conteggi. L’atlante è espandibile dopo i risultati e si apre anche tramite `#atlante`, compresi i successivi cambi di anchor. I due fogli di stile specifici sono registrati in `site-assets.json` e `.vercelignore`.

Fonte: **MEF, Dipartimento delle Finanze** (`www1.finanze.gov.it`), dichiarazioni 2025 relative all’anno d’imposta 2024, aggiornamento 23 aprile 2026; è una fonte distinta da BDAP e dichiarata come tale nella pagina. Lo snapshot `public/data/income.json` conserva i conteggi non pubblicati come `null`; gli intervalli usano il residuo rispetto ai totali ufficiali per età, senza ricostruire le celle mancanti. Ogni colonna usa come denominatore i contribuenti della rispettiva età. Lo script accetta solo HTTPS sul dominio ufficiale.

```sh
npm run sync:income
```

Per passare a un nuovo anno va aggiornato esplicitamente `scripts/sync-income.ts`, insieme ai riferimenti nelle pagine.

## Navigazione e pagine nuove

Le pagine vivono in un registro unico, `NAV_LINKS` in `src/site/app/nav.ts` (gruppo, etichetta, domanda, riga di presentazione). Il file da modificare è quello: `public/app/nav.js` e `public/app.js` sono output di `npm run build:site`, sono in `.gitignore` e la build successiva li riscrive.

Da `NAV_LINKS` nascono il menu a gruppi dell’header (pulsanti «Lo Stato» con I conti, Previsto e speso, Debito pubblico, Pensioni e Lavoro; «Dove ti collochi?» con Le mie tasse, Redditi e Ricchezza; «E rispetto agli altri?» con Regioni, Europa, Crescita e Pressione fiscale), la griglia «Le altre domande» in home e i controlli dei test. Su telefono il pannello mostra tutti i gruppi aperti. La lista completa dei file da toccare per una pagina nuova è in `AGENTS.md`; `npm test` segnala ogni dimenticanza, compresa la riga in `site-assets.json` senza cui la pagina risponde 404 su Vercel.

## Chiaro e scuro

Il sito ha due temi. Quello di partenza non si sceglie: segue il dispositivo, quindi chi apre il
sito con il telefono impostato al buio trova la pagina scura senza aver toccato niente, e la vede
tornare chiara da sola se il telefono fa così. Il bottone tondo accanto a IT/EN — la luna sulla
pagina chiara, il sole su quella scura — trasforma quel comportamento in una scelta, salvata nel
browser di chi legge. Non c’è un terzo bottone «Automatico»: quello è già lo stato di partenza.

La tavolozza scura non è quella chiara con le luminanze capovolte: ogni passo è scelto e misurato
sul fondo scuro, con i soli colori del design system `.italia`. Il metodo, le tre decisioni che
cambiano famiglia e i rapporti misurati stanno in `docs/design-system-italia.md`;
`node scripts/contrast.ts` è lo strumento con cui si misurano, e `test/contrast.test.ts` li tiene.

## Che cosa è fonte e che cosa è inferenza

Provengono dal MEF: titolo, descrizione, tema, tag, data di modifica, frequenza, risorse, licenza e valori del conto. Sono inferenze dichiarate del portale: tipo di contenuto, cadenza, anni estratti dal testo e raggruppamenti visivi del diagramma. Queste ultime servono per orientarsi e non modificano i dati originali, che restano raggiungibili da ogni scheda.

Il pulsante "Rivalutato a oggi" usa una terza categoria: una **fonte esterna dichiarata**. L'indice NIC dei prezzi al consumo pubblicato da ISTAT non proviene da BDAP; è una serie curata a mano in `scripts/sync-inflation.ts`, aggiornata quando ISTAT pubblica il dato definitivo dell'anno, e citata separatamente ovunque venga usata. Il valore nominale — quello davvero pubblicato dal MEF — resta sempre disponibile passando a "Come pubblicato".

La scheda "Come stanno famiglie, occupazione e redditi?" usa una quarta fonte esterna dichiarata: indicatori Eurostat su disuguaglianza, povertà, occupazione e disoccupazione, sincronizzati in `scripts/sync-households.ts` direttamente dall'API SDMX 2.1 di Eurostat. Sono dati che l'Italia trasmette tramite ISTAT, non pubblicazioni BDAP; i salari individuali restano fuori portata.

La pagina "Ricchezza delle famiglie" usa una quinta fonte esterna dichiarata: i Conti distributivi sulla ricchezza delle famiglie italiane (Distributional Wealth Accounts) della Banca d'Italia, statistiche sperimentali trimestrali sincronizzate in `scripts/sync-wealth.ts` dal file ufficiale pubblicato su bancaditalia.it. Le soglie dei decili sono della fonte; la posizione stimata di una famiglia fra due soglie è un'interpolazione del portale, dichiarata come tale.

La pagina "Regioni" usa una sesta fonte esterna dichiarata: i Conti Pubblici Territoriali (CPT) della Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione, sincronizzati in `scripts/sync-territorial-accounts.ts` dal catalogo open nazionale su `politichecoesione.governo.it` (licenza CC BY 3.0 IT, tavole `EN_PA_TS_CETOT` e `SP_PA_TS_CETOT`, settore PA consolidato, milioni di euro correnti, 2000–2023). Entrate e spese di ogni regione sono della fonte; il **residuo fiscale** (entrate meno spese) non è pubblicato dai CPT: lo calcola il portale, lo etichetta come calcolo e non ne mostra mai una percentuale, perché cambia segno da regione a regione. La stessa pagina affianca la Spesa Statale Regionalizzata di BDAP (`scripts/sync-state-spending-regions.ts`, snapshot separato `state-spending-regions.json`): è spesa del solo bilancio dello Stato, al netto degli interessi, e la pagina dice che i due perimetri non si sommano né si confrontano. Nessuno dei due script è collegato a uno script npm: `npm run sync` non li esegue, vanno lanciati a mano con `node`.

Regioni apre con il residuo del territorio selezionato, seguito dalla classifica e
dallo storico. Le due schede CPT condividono territorio e anno; la classifica sintetica
somma esplicitamente le voci nascoste, mentre “Tutti i 21 territori” le rende singole.
Le barre sono HTML; solo lo storico inizializza ECharts. Il dettaglio BDAP viene montato
quando aperto, conservando tutte le misure e la tabella ufficiale. Anno, territorio,
vista e anchor sopravvivono nei link. La rivalutazione NIC è condivisa dalle schede
in euro; ogni risposta conserva l'importo nominale e dichiara l'anno base. Lo storico
offre il confronto Da/A, anche trascinando, e la selezione da tastiera. Le quote sul PIL
non cambiano; gli anni senza indice restano nominali, tratteggiati e separati dalla
serie rivalutata. Il confronto su basi diverse non produce una differenza. Le tabelle
restano nominali e lo dichiarano. Il cambio tema conserva controlli e dettagli aperti.
Driver delle interazioni: `node scripts/check-regions-order-browser.ts` con server attivo,
variabili opzionali `DESIGN_ORIGIN`, `DESIGN_WIDTH`, `DESIGN_THEME`.
`node scripts/check-regions-controls-browser.ts` verifica anche NIC contro gli snapshot,
confronto, cambio lingua, drag, touch, tastiera e dati mancanti; accetta `DESIGN_LANG`.

## Verifica

```sh
npm run check
```

Esegue in ordine `build:site`, `typecheck` (`tsc -b --noEmit`), `lint` (ESLint), `format:check` (Prettier), `check:escapes` (nessun `any`, nessun `@ts-ignore`) e `npm test`. È lo stesso comando che gira in CI su ogni push e ogni pull request (`.github/workflows/check.yml`, Node 24). I test controllano la normalizzazione, il vincolo sui domini ufficiali e l’integrità dello snapshot locale.

## Direzione del prodotto

Il prodotto pubblica ora i principali collegamenti emersi dal catalogo: ciclo previsione–variazioni–rendiconto, composizione e riscossione delle entrate, confronti storici, pagamenti mensili, opere, territori, sanità, pubblico impiego e accrediti europei.

Disuguaglianza del reddito, rischio di povertà o esclusione sociale, occupazione e disoccupazione arrivano da Eurostat, dichiarata separatamente da BDAP; il patrimonio delle famiglie e la sua distribuzione arrivano dai conti distributivi della Banca d'Italia. Restano invece solo parzialmente osservabili i salari individuali, che richiederebbero dati INPS. Anche la “tagliabilità” di una spesa non è un fatto contenuto nei dati: il portale potrà descrivere rigidità, beneficiari e scenari, lasciando esplicito il giudizio normativo.

La lettura approfondita di famiglie, campi, collegamenti e limiti è documentata in [`docs/catalogo-dati.md`](docs/catalogo-dati.md).

Le analisi scelte, quelle da sviluppare e le domande che BDAP non può risolvere da sola sono riassunte in [`analyses.md`](analyses.md).

La Home apre il conto come registro a tutte le larghezze, con entrate previste e spese autorizzate sulla stessa scala e saldo da finanziare separato. Sei voci di spesa sono visibili subito, le altre in un’espansione. Il comando esplicito crea e apre il Sankey; ogni riga apre il dettaglio. Il carosello resta invariato. `conto_anno`, `dato` e `flusso` conservano la vista anche al cambio lingua: `anno` resta accettato per i vecchi link, ma appartiene alle altre schede della Home. Rivalutazione e valori nominali sono dichiarati insieme. Verifiche opzionali: `node scripts/check-home-mobile.ts` e `node scripts/check-home-design-browser.ts` con lo stesso runtime Playwright.

Il diagramma opzionale usa nomi in parole semplici, completi e su più righe; dettaglio e tooltip preservano quelli ufficiali. `sankey-layout.ts` misura lo spazio necessario alle etichette e assegna ai flussi piccoli una dimensione minima solo visiva, dichiarata nella pagina: gli importi rimangono quelli dello snapshot. Il calcolo avviene all'apertura del diagramma. `node scripts/check-sankey-labels-browser.ts` controlla ellissi, sovrapposizioni e testi oltre i bordi in IT/EN alle tre larghezze. I formattatori condivisi raggruppano anche le migliaia a quattro cifre, rispettando il locale.

### Lavoro, Crescita e Pressione fiscale: stato e confronti

`src/site/come-va.ts` monta un controller persistente con `render` e `dispose`.
Il cambio tema aggiorna i colori della stessa istanza ECharts, conservando selezioni
ed espansioni. `governo`, `vista`, `paesi` e `spenti` rendono condivisibile lo stato;
il cambio lingua conserva la query. I parametri invalidi vengono normalizzati.

Le sintesi Italia/UE-27 di PIL e pressione fiscale usano la stessa base e lo stesso
ultimo periodo osservato per entrambe le serie. Se non esiste, il confronto dichiara
che i dati sono insufficienti. Grafico e tabella conservano anche i dati successivi.
Per esempio, lo snapshot fiscale corrente confronta il 2022 con il 2024 per entrambi,
anche se la curva italiana contiene già il 2025. Non sono effetti causali del governo:
attribuzione dei periodi e differenze restano calcoli del portale.

Sul telefono i controlli seguono il grafico; sul desktop occupano la colonna accanto.
I governi sono leggibili anche fuori dalla tela. Tre pannelli Lavoro mantengono scale
diverse e una maggiore altezza dichiarata. I formatter numerici sono riutilizzati.
I driver `check-come-va-state-browser.ts` e `check-execution-layout-browser.ts`
verificano stato, target reali e controlli non coperti dal contenuto del grafico.
Le tre cifre di Lavoro sono in righe sotto 768 px per mantenere intera anche l'unità
inglese. I passi contabili usano cifre compatte su una riga e note sotto entrambe
le colonne desktop; la stessa regola si applica alle scene della pagina legacy
`/analisi`, preservata solo in italiano.

La riga sopra il grafico mostra il periodo indicato e i valori delle serie visibili,
con dati mancanti espliciti. Il cursore dei trimestri supporta touch e tastiera;
la serie fiscale annuale riusa gli anni recenti e “Tutti gli anni”. `periodo` conserva
questa lettura senza cambiare il governo del confronto. La vista Lavoro in variazioni
riporta la propria base e la natura di calcolo. Nessuna nuova istanza ECharts per
leggere un punto. `check-economic-period-browser.ts` verifica valori contro snapshot,
lingua, reload, tastiera e nomi degli assi inglesi; `check-navigation-browser.ts`
verifica pagine, ancore e la prima proposta “Continua”.
