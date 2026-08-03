# Come siamo messi?

Un primo portale per capire che cosa si può davvero raccontare usando come unica fonte dati il catalogo pubblico BDAP del Ministero dell’Economia e delle Finanze.

La prima milestone realizza il prerequisito indicato in `program.md`: un catalogo completo, navigabile e riproducibile dei dataset. La pagina iniziale aggiunge ora un primo quadro del conto dello Stato: un flusso semplice tra entrate, importo da finanziare e spese. Ogni flusso è apribile su due livelli, aggiorna il Sankey e mostra l’andamento storico della voce selezionata; più sotto si può confrontare la Legge di bilancio con il rendiconto.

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

La sincronizzazione interroga esclusivamente `bdap-opendata.rgs.mef.gov.it`, normalizza i metadati, ricrea `public/data/catalog.json` e poi genera `public/data/state-account.json` da sei serie ufficiali: saldi di rendiconto, saldi della Legge di bilancio, due livelli di dettaglio delle entrate e due delle spese. I file vengono sostituiti solo dopo i controlli di schema, fonte e riconciliazione contabile.

Per aggiornare soltanto il quadro del conto usando il catalogo già presente:

```sh
npm run sync:accounts
```

## Che cosa è fonte e che cosa è inferenza

Provengono dal MEF: titolo, descrizione, tema, tag, data di modifica, frequenza, risorse, licenza e valori del conto. Sono inferenze dichiarate del portale: tipo di contenuto, cadenza, anni estratti dal testo e raggruppamenti visivi del diagramma. Queste ultime servono per orientarsi e non modificano i dati originali, che restano raggiungibili da ogni scheda.

## Verifica

```sh
npm run check
```

I test controllano la normalizzazione, il vincolo sui domini ufficiali e l’integrità dello snapshot locale.

## Direzione del prodotto

Il catalogo suggerisce cinque primi collegamenti: ciclo previsione–variazioni–rendiconto; confronti storici omogenei della spesa; ponte territoriale tra enti, cassa, debito e opere; composizione del pubblico impiego; capacità di trasformare stanziamenti in investimenti realizzati.

Il vincolo della fonte rende invece solo parzialmente osservabili bilanci familiari, patrimonio privato e distribuzione di tutti gli stipendi. Anche la “tagliabilità” di una spesa non è un fatto contenuto nei dati: il portale potrà descrivere rigidità, beneficiari e scenari, lasciando esplicito il giudizio normativo.

La lettura approfondita di famiglie, campi, collegamenti e limiti è documentata in [`docs/catalogo-dati.md`](docs/catalogo-dati.md).
