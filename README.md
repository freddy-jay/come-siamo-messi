# Come siamo messi?

Un primo portale per capire che cosa si può davvero raccontare usando come unica fonte dati il catalogo pubblico BDAP del Ministero dell’Economia e delle Finanze.

La prima milestone realizza il prerequisito indicato in `program.md`: un catalogo completo, navigabile e riproducibile dei dataset. La pagina iniziale parte dal conto dello Stato, in quattro domande che si seguono (vedi sotto, «modello A2»). Le pagine dedicate rispondono una domanda alla volta: “Le mie tasse” (quanto pesa l’IRPEF dichiarata sui redditi, nelle fasce e nella classe di un reddito, dati MEF Finanze), “Pensioni”, “Debito pubblico”, e il catalogo con l’atlante dei sistemi di dati, raggiungibile dal footer. Ogni scena interattiva mostra dettagli progressivi con i limiti della fonte sempre visibili.

I grafici usano Apache ECharts, vendorizzata come singolo file statico in `public/vendor/`. Il codice del sito è TypeScript in `src/site/`: `npm run build:site` lo compila con `tsc` in `public/**/*.js`. È l'unico passo di build, e l'output non è committato (`.gitignore` esclude `/public/*.js`, `/public/app/`, `/public/i18n/`). Tutte le viste si adattano alla larghezza del dispositivo, dal telefono al desktop.

## Avvio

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

`npm run sync` esegue in fila quattordici script e riscrive quattordici snapshot in `public/data/`: `catalog.json`, `state-account.json`, `analyses.json`, `inflation.json`, `households.json`, `pensions.json`, `debt.json`, `wealth.json`, `europe.json`, `income.json`, `come-va.json`, `euro-journey.json` e, per la pagina Regioni, `territorial-accounts.json` e `state-spending-regions.json` (gli ultimi due si lanciano anche da soli con `npm run sync:regions`). Si ferma al primo script che fallisce, e `test/sync-chain.test.ts` controlla che ogni `scripts/sync-*.ts` sia raggiungibile da `npm run sync`.

Gli scaricamenti da BDAP passano tutti da `scripts/bdap-fetch.ts`. BDAP a volte risponde `200 OK` con un JSON d'errore al posto del CSV (`{"error": {"message": "Cannot convert data to csv", "__type": "Dataset Error"}, "success": false}`), e a volte lascia una richiesta appesa fino al `502` del suo proxy dopo 200 secondi. Il download li tratta entrambi come guasti da ritentare, con attese di 2, 4, 8 e 16 secondi, e se BDAP non si riprende si ferma con l'indirizzo e l'inizio della risposta ricevuta, non con un «Colonna mancante» scritto da un parser che ha letto un errore come se fosse un CSV. Al primo errore gli altri download in corso si fermano subito, richieste e attese fra i tentativi comprese, e lo script esce con codice 1. Le altre fonti (Eurostat, Banca d'Italia, MEF Finanze, CPT) hanno ciascuna il proprio scaricamento e non mostrano questo guasto.

Per sapere quando è stato letto ogni snapshot e fino a che periodo arriva, `node scripts/snapshot-report.ts` stampa una tabella; con `--since HEAD` (o un altro riferimento git) elenca solo gli snapshot con valori diversi da quel commit, senza contare le date di acquisizione, che cambiano a ogni giro. È lo strumento per scrivere il messaggio di un commit di dati.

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

Per aggiornare la pagina Regioni (Conti Pubblici Territoriali e Spesa Statale Regionalizzata; il secondo script legge il catalogo già presente):

```sh
npm run sync:regions
```

Per aggiornare il confronto fra Italia, tutti i 27 Stati UE e aggregati europei:

```sh
npm run sync:europe
```

La pagina `/europa` (anche `/en/europa`), sul modello A2 dal 29 ottobre 2026, chiede «La spesa pubblica italiana è più alta che negli altri paesi UE?» e risponde con la spesa delle amministrazioni pubbliche (`gov_10a_exp`, `S13`, `TE`) in % del PIL, Italia e UE-27, sull’ultimo anno che hanno tutti i 27 paesi e l’UE-27. Poi tre domande: il livello (otto righe su una scala da zero: il paese più alto e il più basso, Francia, Germania e Spagna, l’Italia e i paesi più vicini in classifica, con l’UE-27 al suo posto; la selezione è dichiarata e i 27 sono nella tabella), la storia dal 2000 (gli anni sopra l’UE-27 contati solo dove ci sono tutti e due i dati; l’UE-27 comincia nel 2010) e le voci COFOG in cui si concentra la differenza (Italia meno UE-27 in punti di PIL, le otto più grandi in valore assoluto su una scala con lo zero al centro, tutte e dieci in tabella). Differenze, conteggi e selezione sono calcoli del portale; nessuna causa. La pagina Debito include il confronto per il debito con classifica, misure e serie storica (`src/site/europe.ts`).

La fonte è esclusivamente **Eurostat, Commissione europea**: `gov_10dd_edpt1` per il debito lordo consolidato di Maastricht (`S13`, `GD`), `gov_10a_exp` per la spesa delle amministrazioni pubbliche (`S13`, `TE`, dieci divisioni COFOG e totale). `% PIL` (`PC_GDP`) e `% della spesa totale` (`PC_TOT`) sono percentuali ufficiali. Pensioni usa `spr_exp_pens` (`spdepb=TOTAL`, `spdepm=TOTAL`): regimi collettivi pubblici e privati ESSPROS, inclusi vecchiaia, invalidità, superstiti e pensionamento anticipato. Non equivale alle sole pensioni INPS. La quota sulla spesa pubblica totale non è proposta per debito, pensioni o spesa totale.

Gli euro per abitante sono un’elaborazione dichiarata: importo ufficiale `MIO_EUR × 1.000.000 / popolazione`. Spesa e pensioni usano la popolazione media dello stesso anno (`demo_gind`, `AVG`); lo stock del debito a fine anno usa la popolazione al 1° gennaio successivo (`demo_pjan`, `NR`, `TOTAL`, `T`). Numeratore e denominatore devono avere lo stesso territorio; nessun valore viene calcolato con popolazione assente o non positiva. Sono euro nominali, non corretti per potere d’acquisto; il debito pro capite non è un debito personale.

Lo snapshot conserva UE-27 e area euro a 21 paesi come aggregati ufficiali a composizione fissa, incluse le serie storiche, non medie aritmetiche nazionali. Le etichette della fonte sono verificate durante la sincronizzazione. La vista usa UE-27 come unico riferimento e un anno comune a Italia e UE-27; gli altri paesi senza dato in quell’anno sono dichiarati mancanti. Il confronto non mescola anni e dichiara se una selezione richiede un anno diverso. La classifica esclude gli aggregati, indica quanti Stati hanno dati e assegna pari merito sui valori visualizzati (un decimale per le percentuali, euro interi pro capite). Primo significa valore più alto, non migliore.

La spesa COFOG usa la contabilità nazionale di tutte le amministrazioni pubbliche: non è un confronto diretto con le missioni BDAP del bilancio dello Stato, e la pagina lo dice in un riquadro visibile senza aprire i dettagli. I flag di fonte e le date di acquisizione/aggiornamento restano disponibili. Lo script accetta solo HTTPS sull’API ufficiale `ec.europa.eu`, controlla ogni redirect e sostituisce lo snapshot solo dopo validazione.

Per il controllo browser opzionale, avvia il sito sulla porta 4174 e usa `node scripts/check-europe-browser.ts`; Playwright arriva con `npm ci`, perché è una `devDependency` dichiarata. `EUROPE_ORIGIN` cambia l’indirizzo e `PLAYWRIGHT_MODULE` può indicare l’URL `file:///…/playwright/index.mjs` di un runtime installato altrove. Il deploy non lo installa: `npm ci --omit=dev` prende solo le `dependencies`.

La pagina **Redditi** (`/redditi`, anche `/en/redditi`) è sul modello A2 dal 29 ottobre 2026 e dal 14 dicembre 2026 segue «Il dato parla da sé» (una forma per domanda, una frase sola): risponde a «Come si distribuiscono i redditi dichiarati?» con quanti contribuenti su 100 hanno dichiarato fino a 20.000 euro di reddito complessivo (47,1 nell’anno d’imposta 2024), poi tre domande. La prima divide 100 contribuenti in cinque fasce che non si sovrappongono (fino a 20.000; oltre 20.000 fino a 35.000; oltre 35.000 fino a 50.000; oltre 50.000 fino a 100.000; oltre 100.000 euro), disegnate come fasce in proporzione: ognuna è alta quanto i suoi conteggi pubblicati sul totale ufficiale, e nel disegno i nomi sono abbreviati («20.000–35.000 €»). La seconda dice come cambia il reddito con l’età: per ogni età, su 100 contribuenti, quanti hanno dichiarato più di 20.000 euro, come quadratini che si contano (un calcolo del portale sui conteggi pubblicati; le classi MEF che possono contenere P10, quartili, mediana e P90, e la media solo dove gli importi sono completi, stanno nella tabella dei dettagli). La terza dice in quale classe ufficiale rientra un reddito scritto dal lettore: la ricerca restituisce la classe con i suoi limiti, i contribuenti della classe e quanto hanno dichiarato in media dove si può calcolare; non stima una posizione dentro la classe né un percentile, e il reddito scritto non lascia la pagina.

Fonte: **MEF, Dipartimento delle Finanze** (`www1.finanze.gov.it`), dichiarazioni 2025 relative all’anno d’imposta 2024, aggiornamento 23 aprile 2026; è una fonte distinta da BDAP e dichiarata come tale nella pagina. Lo snapshot `public/data/income.json` conserva per ogni cella il numero dei contribuenti e l’ammontare ufficiale del reddito complessivo («Reddito complessivo - Ammontare in euro», in euro: a differenza del CSV dell’IRPEF non va moltiplicato per mille), tutti e due `null` dove il MEF non li pubblica. Sono contribuenti, non tutti i residenti; il reddito complessivo comprende la cedolare secca ed esclude il quadro LM (regimi forfetario e di vantaggio). Gli intervalli usano il residuo rispetto ai totali ufficiali per età, assegnato una volta sola all’insieme delle celle nascoste, senza ricostruire le singole celle. Le classi dei quantili sono la prima e l’ultima classe in cui il quantile può cadere, non importi interpolati; la classe più alta è aperta e il portale non le inventa un massimo. La media per età (ammontare / contribuenti) si calcola solo dove conteggi e ammontari del gruppo sono tutti pubblicati: oggi 25–44 anni (21.101,97 €) e 45–64 anni (29.192,40 €); per 0–14, 15–24 e oltre 64 la pagina dice che non è disponibile. Lo script accetta solo HTTPS sul dominio ufficiale e controlla ogni ammontare contro i limiti della sua classe.

```sh
npm run sync:income
```

Per passare a un nuovo anno va aggiornato esplicitamente `scripts/sync-income.ts`, insieme ai riferimenti nelle pagine.

La pagina **Le mie tasse** (`/le-mie-tasse`, anche `/en/le-mie-tasse`) è sul modello A2 dal 29 ottobre 2026 e dal 14 dicembre 2026 segue «Il dato parla da sé» (una forma per domanda, una frase sola, nessun richiamo sotto un disegno; cinque giri di sette letture alla cieca, il quinto 7 su 7). Risponde a «Quanto pesa l’IRPEF sui redditi dichiarati?» con l’IRPEF osservata nelle dichiarazioni, non con una stima: «Nel 2024, su 100 euro di reddito dichiarato, 18,7 sono di imposta sul reddito (IRPEF)», cioè l’imposta netta della riga ufficiale TOTALE divisa per il reddito complessivo al netto della cedolare secca (197,4 miliardi su 1.052,9, scritti nei dettagli), disegnata come 100 quadratini con quelli dell’IRPEF pieni. Poi tre domande: «Cambia con il reddito?» (lo stesso rapporto fra totali nelle cinque fasce di /redditi, cinque riquadri di 100 quadratini dai redditi più alti ai più bassi: da 34,2 euro oltre 100.000 a 6,7 fino a 20.000), «Da chi viene l’IRPEF?» (due riquadri di 100 quadratini: su 100 persone che hanno dichiarato un reddito, 7,7 hanno dichiarato oltre 50.000 euro; su 100 euro di IRPEF netta, 44,8 vengono da loro; quote sui totali ufficiali MEF, calcolo del portale che riunisce le due fasce più alte senza dividere nessuna classe) e «E chi ha un reddito come il tuo?» (un campo facoltativo: l’IRPEF netta media nella classe ufficiale che comprende il reddito scritto, mai l’imposta del lettore; nulla viene inviato né salvato). I quadratini pieni sono arrotondati all’unità; totali, metodo, classi MEF e limiti stanno nei dettagli di ogni scheda. Lo scontrino che divideva una stima a scaglioni fra le missioni dello Stato non c’è più; gli scaglioni di `src/site/irpef.ts` restano per l’esempio del vocabolario.

Fonte: **MEF, Dipartimento delle Finanze**, statistiche sulle dichiarazioni 2025, «Calcolo dell’IRPEF» per classi di reddito complessivo (CSV ufficiale), aggiornamento 23 aprile 2026. Lo snapshot `public/data/irpef.json` conserva per le 34 classi e per la riga ufficiale TOTALE: contribuenti, reddito complessivo, reddito complessivo al netto della cedolare secca, imposta netta e le loro frequenze. **Gli ammontari sono in migliaia di euro**, come nel CSV (a differenza del CSV dei redditi per età): lo script richiede la riga «Ammontare in migliaia di euro» e controlla il reddito di ogni classe contro i suoi limiti. Metodo e limiti: i rapporti usano il reddito complessivo al netto della cedolare secca (gli affitti con cedolare secca pagano un’imposta a parte) e la riga TOTALE, non la somma delle classi arrotondate, che per l’imposta netta differisce di 3 migliaia di euro e non viene corretta; le quote sono sui totali ufficiali; la media di classe è l’imposta netta della classe divisa per tutti i suoi contribuenti, anche quelli senza imposta. Le classi sono statistiche, non gli scaglioni di legge; l’imposta netta è quella dichiarata, non quella incassata; i redditi del quadro LM non ci sono. Sono calcoli del portale e la pagina lo dice dove li mostra.

```sh
npm run sync:irpef
```

La pagina **Disuguaglianza** (`/disuguaglianza`, anche `/en/disuguaglianza`) è sul modello A2 dal 29 ottobre 2026 e dal 14 dicembre 2026 segue «Il dato parla da sé» (una forma per domanda, una frase sola): risponde a «Quanto distano i redditi alti da quelli bassi?» con il rapporto S80/S20 dell’Italia e dell’UE-27 nella stessa indagine, detto come euro al 20% più ricco per ogni euro al 20% più povero e disegnato come quadrati che si contano (la posizione dell’Italia fra i 27 Stati UE è nei dettagli); poi tre domande: «Questa distanza si sta riducendo?» (una linea, il rapporto dal 2004, Italia e UE; le medie stimate del quinto più povero e del più ricco restano nella tabella dei dettagli), «Come si dividono 100 euro di reddito?» (le quote dei cinque quinti come fasce in proporzione) e «Quanti sono a rischio di povertà?» (100 quadratini per l’Italia e per l’UE, con la soglia in euro per una persona sola; quella per due adulti con due figli è nei dettagli). Frasi, cifre, larghezze e altezze sono scritte nell’HTML da `scripts/build-leads.ts` (`src/site/inequality-model.ts`); i grafici e le tabelle li disegna `src/site/inequality-page.ts`.

Fonte: **Eurostat**, indagine EU-SILC sul reddito e le condizioni di vita (per l’Italia la conduce ISTAT): `ilc_di11` (rapporto S80/S20, Italia, UE-27 e i 27 Stati), `ilc_di01` (quota del reddito di ogni quinto, Italia), `ilc_di03` (reddito disponibile equivalente medio in euro, Italia), `ilc_li02` (tasso di rischio di povertà, soglia al 60% della mediana, Italia e UE-27) e `ilc_li01` (la soglia in euro per tipo di famiglia, Italia). Lo script `scripts/sync-inequality.ts` accetta solo l’API SDMX 2.1 di `ec.europa.eu` (lo stesso controllo dell’host di `scripts/sync-europe.ts`), tiene solo gli anni EU-SILC (dal 2004), valida lo snapshot (quote dei quinti che sommano 100, QU5/QU1 vicino al rapporto pubblicato, soglia della famiglia sopra quella della persona sola, UE-27 presente, 27 Stati ognuno con almeno un anno) e lo scrive in modo atomico in `public/data/inequality.json`.

Metodo: S80/S20 è il rapporto fra il reddito complessivo del 20% delle persone con i redditi più alti e quello del 20% con i redditi più bassi, non il reddito di chi sta all’80° o al 20° percentile. Le posizioni fra i 27 Stati sono un calcolo del portale (a pari valore la stessa posizione; prima vuol dire rapporto più alto, non peggiore). La media di un quinto è una stima del portale: reddito medio nazionale × 5 × quota del quinto ÷ 100, in euro correnti non rivalutati, su quote arrotondate a un decimale. Limiti: l’anno è quello dell’indagine e, secondo la scheda di metadati EU-SILC di Eurostat (`ilc_sieusilc`, punto 5), i redditi si riferiscono all’anno solare precedente: le schede dicono l’anno dei redditi, i dettagli e le tabelle anche quello dell’indagine; il rischio di povertà è relativo (misura un reddito basso rispetto agli altri residenti, non un tenore di vita basso) e la soglia cambia con la famiglia; le serie italiane partono dal 2004, primo anno EU-SILC (Eurostat pubblica anche l’indagine ECHP 1995-2001, che il portale non unisce). L’indice di Gini del reddito è uscito dalla pagina con il modello A2; quello del patrimonio, della Banca d’Italia, sta su `/ricchezza`.

```sh
npm run sync:inequality
```

La pagina **Il viaggio di un euro** (`/viaggio-di-un-euro`, anche `/en/viaggio-di-un-euro`) segue dal 29 ottobre 2026 il modello A2 e dal 14 dicembre 2026 «Il dato parla da sé» (un disegno per domanda, nessuna riga di barre), e risponde a «Quanto resta nel carrello da 100 euro di costo del lavoro?»: nel caso Eurostat di una persona single senza figli con lo stipendio medio (codice `P1_NCH_AW100`, nel 2025 40.056 euro lordi l’anno e 52.905,96 euro di costo del lavoro), di 100 euro spesi dall’azienda circa 45 restano nel carrello. È un caso modellato, non lo stipendio mediano né la busta paga di una persona, e la pagina lo dice. Quattro domande: 100 quadratini, uno per euro, pieni quelli che restano nel carrello; «Dove vanno gli altri 55 euro?», un riquadro a fasce con le quattro uscite (contributi versati dall’azienda 24, imposta sul reddito 16, tasse dentro i prezzi 8, contributi versati dal dipendente 7; ogni uscita arrotondata a euro interi per conto suo dai valori non arrotondati, il carrello è il residuo dichiarato, e la tabella dei dettagli ha accanto gli euro l’anno e le quote con un decimale); «E con uno stipendio più basso o più alto?», i tre single Eurostat al 67, 100 e 167% del salario medio, ognuno con i suoi 100 quadratini (52, 45 e 39 euro nel carrello, media e non mediana); «Quante tasse ci sono dentro i prezzi?», IVA e accise dentro 100 euro spesi in negozio, in media su tutti gli acquisti (15,1 euro, stima del portale) e in quattro acquisti di esempio (benzina, vestiti e telefono, bar e ristorante, pane e latte: aliquote di legge e Bollettino petrolifero, non abitudini osservate). Il carrello non è denaro ricevuto: è il valore dei beni comprati spendendo tutto il netto, tolte IVA e accise che stanno nei prezzi.

Fonti: **Eurostat** (`earn_nt_net` per costo del lavoro, lordo, contributi, imposte, assegni e netto; `earn_nt_taxwedge` solo come verifica; `gov_10a_taxag` e `nama_10_gdp` per IVA, accise e consumi delle famiglie; `irt_lt_mcby_a` per il rendimento del BTP decennale), il **Bollettino petrolifero settimanale della Commissione europea** (DG Energia, `energy.ec.europa.eu`: prezzi della benzina con e senza tasse, dal 2005) e l’indice **ISTAT** già usato dal portale. Le aliquote di legge (IVA ordinaria, ridotta e minima, tasse sui redditi finanziari, bollo) sono curate a mano in `scripts/sync-euro-journey.ts`, ciascuna con la norma che la fissa (articolo e comma) e il link al testo ufficiale: Normattiva, nella versione in vigore al 31 dicembre 2025, o EUR-Lex per la direttiva europea sull’IVA, che dice che l’IVA si calcola anche sull’accisa. Una norma su un altro sito ferma la validazione. Lo script accetta solo HTTPS su `ec.europa.eu` (percorso SDMX 2.1) e su `energy.ec.europa.eu` scritto per intero, ricava l’indirizzo del file del Bollettino dalla pagina ufficiale, verifica che il cuneo fiscale ricalcolato coincida con quello pubblicato da Eurostat e scrive lo snapshot solo dopo la validazione.

```sh
npm run sync:euro-journey
```

## Navigazione e pagine nuove

Le pagine vivono in un registro unico, `NAV_LINKS` in `src/site/app/nav.ts` (gruppo, etichetta, domanda, riga di presentazione). Il file da modificare è quello: `public/app/nav.js` e `public/app.js` sono output di `npm run build:site`, sono in `.gitignore` e la build successiva li riscrive.

Da `NAV_LINKS` nascono il menu a gruppi dell’header (pulsanti «Lo Stato» con I conti, Previsto e speso, Debito pubblico, Pensioni e Lavoro; «Dove ti collochi?» con Le mie tasse, Il viaggio di un euro, Redditi, Ricchezza e Disuguaglianza; «E rispetto agli altri?» con Regioni, Europa, Crescita e Pressione fiscale), l’elenco di tutte le pagine nel piè di pagina, le altre domande dello stesso gruppo in fondo a ogni pagina e i controlli dei test. Su telefono il pannello mostra tutti i gruppi aperti. La lista completa dei file da toccare per una pagina nuova è in `AGENTS.md`; `npm test` segnala ogni dimenticanza, compresa la riga in `site-assets.json` senza cui la pagina risponde 404 su Vercel.

Il vocabolario (`/vocabolario`) non sta nel registro: come il catalogo, ci si arriva dal piede di ogni pagina, e in più dalle glosse in linea, che portano alla parola con `glossaryLink()` di `src/site/glossary.ts` (l’elenco delle ancore). Le definizioni vivono in `src/site/vocabolario.ts`, una voce per ancora, con la fonte ufficiale di cui seguono l’uso; `test/vocabulary.test.ts` controlla che ogni parola abbia definizione, fonte e pagine, e che ogni collegamento al vocabolario, nei moduli e nelle pagine statiche, porti a una parola che esiste. Dal 14 dicembre 2026 l’apertura segue «Il dato parla da sé»: la parola «accertato» in tre domande, e la seconda è un esempio vero, quanti euro sono stati riscossi ogni 100 accertati nell’ultimo rendiconto (93,0 nel 2025, su 100 quadratini), con le stesse somme di `/previsto-e-speso` (entrate finali, titoli I, II e III) e il rapporto dichiarato come calcolo del portale nei dettagli.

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

### Composizione delle pensioni

`pensions.json` conserva il totale e le sette categorie di spesa Eurostat `spr_exp_pens`: `OLD`, `AOLD`, `PART`, `DIS`, `SRV`, `ERRC`, `ERLM`, con `spdepm=TOTAL` e unità `MIO_NAC` convertita da milioni a euro. Sono componenti additive della spesa, mentre i beneficiari delle diverse pensioni possono sovrapporsi ([metodo Eurostat, pagina 11](https://ec.europa.eu/eurostat/statistics-explained/SEPDF/cache/36405.pdf)). Nel 2024 i sei importi pubblicati sommano a 350.367 milioni di euro, pari al totale. `PART` è zero pubblicato fino al 2020, ma non disponibile dal 2021: resta `null`, mai ricostruito come zero. Le sei componenti 2024 hanno il flag `p` (provvisorio); il totale non lo ha. La pagina scrive il totale sopra un riquadro di tasselli in proporzione (mappa ad aree): la categoria più grande è la risposta, con la sua parte del totale calcolata dal portale, le altre hanno un tassello ciascuna fino a cinque e quelle che restano sono sommate in «Altre voci»; una categoria non pubblicata non ha tassello, e la tabella dei dettagli le riporta tutte e sette con note e codici. Somma degli importi disponibili e differenza dal totale sono calcoli del portale. Anche le entrate della protezione sociale hanno totale e componenti su righe distinte: il loro perimetro resta più ampio delle sole pensioni.

## Che cosa è fonte e che cosa è inferenza

Provengono dal MEF: titolo, descrizione, tema, tag, data di modifica, frequenza, risorse, licenza e valori del conto. Sono inferenze dichiarate del portale: tipo di contenuto, cadenza, anni estratti dal testo e raggruppamenti visivi del diagramma. Queste ultime servono per orientarsi e non modificano i dati originali, che restano raggiungibili da ogni scheda.

Il pulsante "Rivalutato a oggi" usa una terza categoria: una **fonte esterna dichiarata**. L'indice NIC dei prezzi al consumo pubblicato da ISTAT non proviene da BDAP; è una serie curata a mano in `scripts/sync-inflation.ts`, aggiornata quando ISTAT pubblica il dato definitivo dell'anno, e citata separatamente ovunque venga usata. Il valore nominale — quello davvero pubblicato dal MEF — resta sempre disponibile passando a "Come pubblicato".

La scheda "Come stanno famiglie, occupazione e redditi?" usa una quarta fonte esterna dichiarata: indicatori Eurostat su disuguaglianza, povertà, occupazione e disoccupazione, sincronizzati in `scripts/sync-households.ts` direttamente dall'API SDMX 2.1 di Eurostat. Sono dati che l'Italia trasmette tramite ISTAT, non pubblicazioni BDAP; i salari individuali restano fuori portata.

La pagina "Pensioni" (modello A2 dal 29 ottobre 2026: «Quanto pesano le pensioni?») usa la stessa fonte, Eurostat, per spesa, entrate e beneficiari (ESSPROS). La spesa in % del PIL (`spr_exp_pens`, `PC_GDP`, tutte le prestazioni e tutti i regimi) è la stessa misura per l'Italia e per l'UE-27, confrontate sullo stesso anno; sulla pagina è detta in euro ogni 100 euro prodotti dal paese («15,85 euro ogni 100 euro»: la stessa cifra pubblicata in percentuale, non un calcolo), l'UE-27 è scritta «UE», le categorie di spesa portano il nome di chi riceve la pensione e una nota «provvisorio» di Eurostat è resa con «può ancora cambiare»; percentuale del PIL, UE-27, nomi e codici ufficiali e note di Eurostat restano nei dettagli di ogni scheda. Vecchiaia, superstiti e invalidità non esauriscono il totale: la loro somma e il resto (circa 39 miliardi nel 2024) sono calcoli del portale, e il resto non riceve un nome. I beneficiari per 100 occupati di Italia, Francia, Germania e Spagna sono un calcolo del portale (beneficiari `spr_pns_ben` al 31 dicembre, anche residenti all'estero, diviso occupati `lfsi_emp_a` da 15 a 64 anni in migliaia × 1.000, × 100), sull'ultimo anno comune ai quattro paesi, con le note di Eurostat dette nella pagina; non è un rapporto di finanziamento e l'aggregato UE non è usato come riferimento, perché può contare due volte chi riceve pensioni da due paesi. Spesa ed entrate in euro sono nell'unità `MIO_NAC`, con gli anni della lira convertiti in euro al cambio fisso per tutti gli anni (metadati ESSPROS `spr_esms`), perché `MIO_EUR` porta gli anni prima dell'euro in ECU al cambio di ogni anno. Sono inoltre conservate nello snapshot due serie storiche sincronizzate in `scripts/sync-pensions.ts`: `lfsi_emp_a`, gli occupati da 15 a 64 anni in media d'anno (indagine sulle forze di lavoro, la serie annuale gemella di `lfsi_emp_q` usata da `/lavoro`), e il totale di `spr_pns_ben`, le persone che al 31 dicembre ricevono almeno una pensione, contate una volta sola. Gli anni in cui una delle due serie manca restano mancanti, senza stime né proiezioni.

La pagina "Ricchezza delle famiglie" usa una quinta fonte esterna dichiarata: i Conti distributivi sulla ricchezza delle famiglie italiane (Distributional Wealth Accounts) della Banca d'Italia, statistiche sperimentali trimestrali sincronizzate in `scripts/sync-wealth.ts` dal file ufficiale pubblicato su bancaditalia.it. Mediana, media, quote del 10% più ricco e della metà meno ricca e soglie p20…p90 sono della fonte; il 40% in mezzo (100 meno le due quote pubblicate), il rapporto fra media e mediana e le differenze fra due anni sono calcoli del portale, dichiarati come tali. La ricerca «E la tua famiglia, dove si colloca?» dice fra quali soglie pubblicate cade un patrimonio, senza stimare un percentile fra l'una e l'altra. Dal 14 dicembre 2026 la pagina segue «Il dato parla da sé» (una forma per domanda, una frase sola, dopo sei giri di sette letture alla cieca, gli ultimi due 7 su 7): la mediana su una fila di 100 famiglie in dieci quadratini, colorata la metà con meno patrimonio; la mediana dal 2010 su una sola linea da zero, con l'anno che si sceglie; i 100 euro di patrimonio di tutte le famiglie divisi in tre fasce alte quanto la loro parte; la fila delle 100 famiglie che accende l'intervallo del patrimonio scritto. La media e il suo rapporto con la mediana, le sette soglie e «statistiche sperimentali» stanno nei dettagli; l'apertura dice «Sono stime della Banca d’Italia: possono essere riviste.».

La pagina "Regioni" usa una sesta fonte esterna dichiarata: i Conti Pubblici Territoriali (CPT) della Presidenza del Consiglio dei Ministri, Dipartimento per le politiche di coesione, sincronizzati in `scripts/sync-territorial-accounts.ts` dal catalogo open nazionale su `politichecoesione.governo.it` (licenza CC BY 3.0 IT, tavole `EN_PA_TS_CETOT` e `SP_PA_TS_CETOT` per i totali e la riga «Interessi e altri oneri finanziari» di `SP_PA_CE`, settore PA consolidato, milioni di euro correnti, 2000–2023), con gli abitanti al 1° gennaio di Eurostat (`demo_r_d2jan`, regioni NUTS 2, dove Trento e Bolzano sono separate come nei CPT; controllo del dominio `ec.europa.eu`; nel 2000 mancano Emilia-Romagna e Marche con i confini di oggi). Entrate, spese e interessi di ogni territorio sono della fonte; il **residuo per abitante**, [entrate − (spese − interessi)] × 1.000.000 ÷ abitanti dello stesso anno, arrotondato all'euro dopo la divisione, non è pubblicato dai CPT: lo calcola il portale, lo etichetta come calcolo, lo mostra in euro correnti solo negli anni con gli abitanti (nessuna interpolazione) e non ne mostra mai una percentuale, perché cambia segno. Non misura quanto pagano e ricevono i residenti, i trasferimenti fra regioni o la qualità dei servizi: la riga sotto la risposta dice «Non è quanto pagano e ricevono i residenti.», il resto è nei dettagli della prima domanda. Dal 14 dicembre 2026 la pagina segue «Il dato parla da sé» (una forma per domanda, una frase sola): dice «entrate» e «spese» e tiene la parola «residuo» nei dettagli; i 21 territori sono una fila di quadratini in ordine, colorati dove le entrate superano le spese, con i due capi nominati; entrate e spese per abitante del territorio scelto sono due file di quadratini sulla stessa misura (un quadratino vale la misura comune divisa per venti, oggi 2.000 euro); la storia è una linea. Nomi e valori di tutti i territori sono nella tabella dei dettagli e nel CSV. La Spesa Statale Regionalizzata di BDAP (`scripts/sync-state-spending-regions.ts`, snapshot separato `state-spending-regions.json`, spesa del solo bilancio dello Stato) resta sincronizzata ma non è più sulla pagina: ha un perimetro diverso e non si confronta con il residuo. I due script partono insieme con `npm run sync:regions`, che `npm run sync` esegue per ultimo.

La pagina «Il viaggio di un euro» usa una settima fonte esterna dichiarata, il Bollettino petrolifero settimanale della Commissione europea, accanto a nuove serie Eurostat. Sono della fonte gli importi del modello fiscale (costo del lavoro, lordo, contributi del lavoratore, imposte sul reddito, assegni familiari, netto), il gettito di IVA e accise, i consumi delle famiglie, il rendimento del BTP e i prezzi della benzina con e senza tasse. Sono calcoli del portale, etichettati nella pagina: i contributi del datore (costo del lavoro meno lordo), la quota di IVA e accise sulla spesa media (gettito diviso consumi: un po’ per eccesso, perché una parte la pagano imprese ed enti pubblici, un po’ per difetto, perché altre imposte sui consumi restano fuori), la scomposizione del litro in accisa e IVA sull’accisa, il waterfall su 100 euro (ogni uscita arrotondata all’euro per conto suo, il carrello come residuo, così ogni passaggio torna con le cifre stampate) e i cinque panieri. Il rendimento del BTP e le aliquote sui titoli restano nello snapshot, ma dal modello A2 nessuna pagina li mostra. Dal 2024 Eurostat pubblica stime del Centro comune di ricerca (EUROMOD) invece che dell’OCSE e segnala l’interruzione di serie: la pagina la segna sul grafico e non confronta anni dei due modelli.

Il vocabolario (`/vocabolario`) non aggiunge fonti di dati: i suoi esempi usano gli snapshot già elencati qui sopra (ISTAT, Banca d’Italia, rendiconto BDAP) e gli scaglioni IRPEF di `src/site/irpef.ts`, e ogni calcolo è etichettato accanto al numero; l’esempio dell’apertura (riscosso ogni 100 euro accertati) usa `execution.json`, lo snapshot BDAP di `/previsto-e-speso`, ed è scritto nell’HTML da `npm run build:leads`. Cita invece, per le sole definizioni, il glossario della Ragioneria Generale dello Stato, la legge 196/2009 su Normattiva, la scheda dell’Agenzia delle Entrate sulle aliquote IRPEF, il glossario Eurostat e le pagine ISTAT, Banca d’Italia e CPT: le definizioni sono testo del portale che segue l’uso di quelle fonti, e la pagina lo dichiara.

Dal completamento del modello A2, «In un grafico» non è più una pagina autonoma: `/in-un-grafico` rimanda a `/catalogo`, e `/en/in-un-grafico` a `/en/catalogo`. La storia del PIL e il confronto fra paesi sono in Crescita. Il confronto fra interessi e istruzione resta nei dettagli del Debito pubblico usando esclusivamente autorizzazioni definitive del bilancio dello Stato nello stesso anno: interessi e altri oneri finanziari, e somma delle missioni 022 «Istruzione scolastica» e 023 «Istruzione universitaria». La somma è un calcolo del portale; non si confrontano gli interessi Eurostat di tutta la PA con l’istruzione del solo Stato.

Il Catalogo risponde a «Da dove vengono i numeri?» con una mappa fra fonti ufficiali, misure, pagine e file. `src/site/sources-model.ts` legge i metadati degli snapshot; `scripts/build-sources.ts` scrive gli stessi riferimenti nell’HTML italiano e inglese. Distingue fonti, perimetri, aggiornamenti della fonte e letture del portale. Il catalogo BDAP completo resta un dettaglio facoltativo con ricerca per famiglie e pubblicazioni: non viene scaricato per leggere la mappa iniziale.

La pagina «Lavoro» (`/lavoro`, anche `/en/lavoro`) risponde a «Quante persone lavorano in Italia?» con i tassi trimestrali di Eurostat (`lfsi_emp_q`, destagionalizzati, persone da 15 a 64 anni, in percentuale della popolazione della stessa età, unità `PC_POP`) per l'Italia e l'UE-27, totale, donne e uomini: il tasso di occupazione (`EMP_LFS`) e quello di attività (`ACT`, chi lavora più chi cerca lavoro). Sono tassi pubblicati, non ricavati dai conteggi in migliaia. Sono calcoli del portale, detti nella pagina: le differenze fra due tassi (in punti percentuali, mai in percentuale), la distanza UE-27 meno Italia trimestre per trimestre e la composizione su 100 persone (in cerca di lavoro = attività meno occupazione, inattive = 100 meno attività). La quota in cerca di lavoro non è il tasso di disoccupazione, che si calcola sulle sole forze di lavoro: la pagina lo dice accanto alle barre. Limiti: il T1 2018 italiano è segnalato da Eurostat come rottura di serie (flag `b`), e i grafici interrompono la linea in quel trimestre senza togliere il valore; tutti i confronti usano l'ultimo trimestre in cui ci sono tutte le serie della pagina.

La pagina «Pressione fiscale» (`/pressione-fiscale`, anche `/en/pressione-fiscale`) risponde a «Quanto pesano tasse e contributi sul PIL?» con Eurostat `gov_10a_taxag`, settore S13 (amministrazioni pubbliche), in percentuale del PIL (`PC_GDP`): la pressione fiscale (voci `D2_D5_D91_D61_M_D995`, imposte e contributi sociali) per i 27 Stati UE e l'UE-27, e le imposte sui redditi o profitti delle società (voce `D51B_C2`, plusvalenze comprese) per Italia, Germania, Francia, Spagna e UE-27, con i flag della fonte (p = provvisorio). Ogni confronto si fa sull'ultimo anno che hanno tutti i paesi confrontati: oggi il 2024 per la pressione fiscale, il 2025 per le imposte societarie. Sono calcoli del portale, detti nella pagina: le differenze in punti, il conteggio degli anni in cui l'Italia era sotto l'UE-27 (solo sugli anni con tutti e due i dati) e i periodi dei governi (l'ultimo dato annuale non successivo all'anno dell'insediamento e a quello della fine; la cronologia è della Presidenza del Consiglio). Limiti: la pressione fiscale è un rapporto aggregato, non l'aliquota di una persona; `D51B_C2` è una voce sola, non tutti i prelievi sulle imprese né l'aliquota di una società; un periodo di governo descrive una variazione osservata, non un effetto.

## Verifica

```sh
npm run check
```

Esegue in ordine `build:site`, `typecheck` (`tsc -b --noEmit`), `lint` (ESLint), `format:check` (Prettier), `check:escapes` (nessun `any`, nessun `@ts-ignore`) e `npm test`. È lo stesso comando che gira in CI su ogni pull request e su ogni push a `main` (`.github/workflows/check.yml`, Node 24). I test controllano la normalizzazione, il vincolo sui domini ufficiali e l’integrità dello snapshot locale.

`npm run e2e:smoke` esegue tre controlli rapidi durante lo sviluppo; non sostituisce la suite intera prima della PR. `npm run e2e` apre il sito in Chromium con Playwright (la prima volta serve `npx playwright install chromium`) e ne clicca i comandi, controllandoli contro [`docs/comportamento-atteso.md`](docs/comportamento-atteso.md): ogni test porta il codice di un controllo di quel documento (`SITO-05`, `PEN-12`…), le schermate dei fallimenti e le osservazioni finiscono in `verifica/e2e/`, separati per file di test. Due file girano al massimo in parallelo, con contesti del browser isolati. Le stesse visite coprono insieme scorrimento, console, grafici ed etichette, conservando tutte le combinazioni di lingua, tema e larghezza. Le asserzioni sono tutte bloccanti, anche nei controlli con osservazioni per il proprietario. Non fa parte di `npm run check` e si esegue sul proprio computer, prima di aprire o aggiornare una pull request. In CI (`.github/workflows/e2e.yml`) non parte da sola: gira su richiesta, una volta, subito prima del merge di una pull request che tocca pagine, grafici o moduli condivisi, con l'etichetta `e2e` sulla pull request oppure a mano da «Run workflow». Il repository è privato e i minuti di GitHub Actions sono contati: la baseline CI storica precedente alla revisione del 29 ottobre era circa 47 minuti fatturati: va rimisurata, non è una stima della suite attuale.

Misura locale del 30 ottobre 2026, Node 24.22.2, Chromium e due worker: la suite completa passa 1.385 controlli in 14 minuti e 36 secondi di test, build esclusa, senza errori, controlli saltati o TODO. Il controllo rapido passa tre casi in 6,6 secondi di test. Sono misure sul Mac della revisione; i minuti fatturati in CI vanno misurati separatamente.

## Direzione del prodotto

Il prodotto pubblica ora i principali collegamenti emersi dal catalogo: ciclo previsione–variazioni–rendiconto, composizione e riscossione delle entrate, confronti storici, pagamenti mensili, opere, territori, sanità, pubblico impiego e accrediti europei.

Disuguaglianza del reddito, rischio di povertà o esclusione sociale, occupazione e disoccupazione arrivano da Eurostat, dichiarata separatamente da BDAP; il patrimonio delle famiglie e la sua distribuzione arrivano dai conti distributivi della Banca d'Italia. Restano invece solo parzialmente osservabili i salari individuali, che richiederebbero dati INPS. Anche la “tagliabilità” di una spesa non è un fatto contenuto nei dati: il portale potrà descrivere rigidità, beneficiari e scenari, lasciando esplicito il giudizio normativo.

La lettura approfondita di famiglie, campi, collegamenti e limiti è documentata in [`docs/catalogo-dati.md`](docs/catalogo-dati.md).

Le analisi scelte, quelle da sviluppare e le domande che BDAP non può risolvere da sola sono riassunte in [`analyses.md`](analyses.md).

La home (modello A2, 28 ottobre 2026; dal 14 dicembre 2026 su «Il dato parla da sé», un disegno per domanda e nessuna riga di barre) risponde a «Come siamo messi?» con il conto dello Stato in una frase, poi quattro domande: le entrate bastano per le spese (100 quadratini, pieni gli euro di entrate previste ogni 100 di spese autorizzate, arrotondati all’unità: calcolo del portale), dove vanno le spese (un riquadro a fasce: la missione più grande, le tre che seguono e tutte le altre sommate), da dove arrivano le entrate (un riquadro a fasce: IRPEF, IVA, le altre imposte sommate e le entrate che non sono imposte), è sempre stato così (la linea di quanto restava da finanziare dal 2003). Sono previsioni definitive del rendiconto: spese autorizzate ed entrate previste, non pagamenti, e la pagina dice che non è il deficit di cui parlano i giornali. Nei riquadri la cifra di una somma è quello che resta del totale scritto tolte le altre cifre scritte, così le fasce sommano al totale; le altezze restano sui valori pieni. Le missioni e le imposte hanno un nome riscritto dal portale; il nome ufficiale è nella tabella dei dettagli, con le otto missioni e le cinque imposte più grandi, il resto e il totale ufficiale.


Il dettaglio del rendiconto mantiene distinta una cella CP assente dallo zero pubblicato. Se manca
un importo di secondo livello, lo snapshot omette quel gruppo di dettaglio e ne registra la ragione
in `deepDetailsUnavailable` (`missing-source-values`); i saldi e i totali del primo livello restano
quelli della fonte. Non si usa la colonna CS per riempire CP e non si aggiunge un raccordo alla lacuna.
Il catalogo dichiara questa limitazione. Le somme per missione escludono gli anni incompleti;
le singole imposte di un gruppo completo restano disponibili.

I dettagli di Crescita e il dettaglio per tipo d’imposta di Previsto e speso offrono anche CSV
preparati dal portale, con tutte le righe e gli importi non arrotondati. I collegamenti ai file
ufficiali restano distinti da queste esportazioni.

Su Previsto e speso le quote sono dette in euro ogni 100: «pagati entro l’anno ogni 100 euro
autorizzati» è il pagato in conto competenza diviso per l’autorizzazione definitiva delle spese
finali, «riscossi ogni 100 euro previsti» è il riscosso (versato più riscosso e non ancora versato)
diviso per la previsione definitiva, per le entrate dei titoli I, II e III e per ciascuna delle due
tipologie di imposta con il riscosso più alto. Sono calcoli del portale sui valori pieni del
rendiconto BDAP, dichiarati nei dettagli di ogni scheda; i quadratini pieni li arrotondano
all’unità. Il non pagato entro l’anno, per categoria economica, è l’autorizzazione definitiva meno
il pagato in conto competenza: non è un risparmio, perché una spesa può essere pagata l’anno dopo,
rinviata o non fatta, e la pagina lo dice accanto alla risposta.

La composizione del debito per strumenti, detentori e durata originaria (`gov_10dd_ggd`) si
riconcilia con il totale ufficiale della stessa pubblicazione (`GD`, `S1_S2`, `S13`, `TOTAL`,
`MIO_EUR`), conservato in `debt.json` come `compositionTotals`. Lo stock in apertura e la
serie del debito/PIL restano quelli aggiornati di `gov_10dd_edpt1`: Eurostat pubblica le due
serie separatamente e una revisione può arrivare in date diverse. Il sync non modifica le
componenti per farle coincidere con lo stock EDP e rifiuta composizioni incoerenti con il loro
totale, salvo gli arrotondamenti della fonte. Quando i due totali differiscono, le didascalie
ne riportano entrambi. Le quote restano calcoli del portale sulle somme delle componenti.

Il confronto storico su `/ricchezza` affianca agli euro correnti una serie in euro dell’ultimo anno completo coperto dall’indice NIC ISTAT (`inflation.json`): dal 14 dicembre 2026 non come seconda linea sul grafico, che i lettori alla cieca non capivano, ma come colonna della tabella nei dettagli della scheda, con la sua frase. Calcolo del portale: patrimonio × indice dell’anno base ÷ indice dell’anno osservato. L’indice è una media annua e misura prezzi al consumo, non prezzi delle attività patrimoniali. Non si rivaluta il trimestre incompleto né si prolunga l’indice: al 30 ottobre 2026 la serie corretta arriva al 2025, quella nominale al primo trimestre 2026. Su `/disuguaglianza` il rischio di povertà è confrontato fra Italia e UE prima degli esempi di soglia; le serie storiche sono un approfondimento facoltativo.
