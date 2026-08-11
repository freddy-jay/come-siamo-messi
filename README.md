# Come siamo messi?

Un primo portale per capire che cosa si può davvero raccontare usando come unica fonte dati il catalogo pubblico BDAP del Ministero dell’Economia e delle Finanze.

La prima milestone realizza il prerequisito indicato in `program.md`: un catalogo completo, navigabile e riproducibile dei dataset. La pagina iniziale parte dal conto dello Stato: ogni flusso del Sankey è apribile su più livelli e mostra l’andamento storico della voce selezionata. Le pagine dedicate rispondono una domanda alla volta: “Le mie tasse” (lo scontrino fiscale personale, con IRPEF stimata e ripartita come le missioni di spesa del rendiconto), “Pensioni”, “Debito pubblico”, e il catalogo con l’atlante dei sistemi di dati, raggiungibile dal footer. Ogni scena interattiva mostra dettagli progressivi con i limiti della fonte sempre visibili.

I grafici usano Apache ECharts, vendorizzato come singolo file statico in `public/vendor/` — niente npm, niente build; il Sankey resta un componente proprio. Tutte le viste si adattano alla larghezza del dispositivo, dal telefono al desktop.

## Avvio

Serve Node.js 20 o successivo; non ci sono dipendenze da installare.

```sh
npm start
```

Il portale sarà disponibile su `http://127.0.0.1:4173`.

Per ricreare lo snapshot del catalogo direttamente dalle API ufficiali:

```sh
npm run sync
```

La sincronizzazione interroga esclusivamente `bdap-opendata.rgs.mef.gov.it`, normalizza i metadati e genera tre snapshot: catalogo, conto dello Stato e analisi estese. Queste ultime collegano rendiconto dettagliato, pagamenti mensili, opere pubbliche, SIOPE, sanità, pubblico impiego e accrediti UE. I file vengono sostituiti solo dopo i controlli di schema, fonte e riconciliazione contabile.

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

## Che cosa è fonte e che cosa è inferenza

Provengono dal MEF: titolo, descrizione, tema, tag, data di modifica, frequenza, risorse, licenza e valori del conto. Sono inferenze dichiarate del portale: tipo di contenuto, cadenza, anni estratti dal testo e raggruppamenti visivi del diagramma. Queste ultime servono per orientarsi e non modificano i dati originali, che restano raggiungibili da ogni scheda.

Il pulsante "Rivalutato a oggi" usa una terza categoria: una **fonte esterna dichiarata**. L'indice NIC dei prezzi al consumo pubblicato da ISTAT non proviene da BDAP; è una serie curata a mano in `scripts/sync-inflation.mjs`, aggiornata quando ISTAT pubblica il dato definitivo dell'anno, e citata separatamente ovunque venga usata. Il valore nominale — quello davvero pubblicato dal MEF — resta sempre disponibile passando a "Come pubblicato".

La scheda "Come stanno famiglie, occupazione e redditi?" usa una quarta fonte esterna dichiarata: indicatori Eurostat su disuguaglianza, povertà, occupazione e disoccupazione, sincronizzati in `scripts/sync-households.mjs` direttamente dall'API SDMX 2.1 di Eurostat. Sono dati che l'Italia trasmette tramite ISTAT, non pubblicazioni BDAP; i salari individuali restano fuori portata.

La pagina "Ricchezza delle famiglie" usa una quinta fonte esterna dichiarata: i Conti distributivi sulla ricchezza delle famiglie italiane (Distributional Wealth Accounts) della Banca d'Italia, statistiche sperimentali trimestrali sincronizzate in `scripts/sync-wealth.mjs` dal file ufficiale pubblicato su bancaditalia.it. Le soglie dei decili sono della fonte; la posizione stimata di una famiglia fra due soglie è un'interpolazione del portale, dichiarata come tale.

## Verifica

```sh
npm run check
```

I test controllano la normalizzazione, il vincolo sui domini ufficiali e l’integrità dello snapshot locale.

## Direzione del prodotto

Il prodotto pubblica ora i principali collegamenti emersi dal catalogo: ciclo previsione–variazioni–rendiconto, composizione e riscossione delle entrate, confronti storici, pagamenti mensili, opere, territori, sanità, pubblico impiego e accrediti europei.

Disuguaglianza del reddito, rischio di povertà o esclusione sociale, occupazione e disoccupazione arrivano da Eurostat, dichiarata separatamente da BDAP; il patrimonio delle famiglie e la sua distribuzione arrivano dai conti distributivi della Banca d'Italia. Restano invece solo parzialmente osservabili i salari individuali, che richiederebbero dati INPS. Anche la “tagliabilità” di una spesa non è un fatto contenuto nei dati: il portale potrà descrivere rigidità, beneficiari e scenari, lasciando esplicito il giudizio normativo.

La lettura approfondita di famiglie, campi, collegamenti e limiti è documentata in [`docs/catalogo-dati.md`](docs/catalogo-dati.md).

Le analisi scelte, quelle da sviluppare e le domande che BDAP non può risolvere da sola sono riassunte in [`analyses.md`](analyses.md).
