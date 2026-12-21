# Anteprime social

[Otto anteprime a 500 px](contact-sheet.jpg) · [PNG originali](shots/) · [Modello HTML](card.html)

La domanda si legge sul fondo blu scuro. La risposta sta su una fascia bianca, con la cifra in Blu Italia e l’unità accanto. Su una bacheca chiara si distingue la domanda, su una scura la fascia della risposta. L’immagine resta identica nei due casi.

Il formato è **1200 × 630 px**. In alto ci sono il tricolore da 12 px, il [marchio](../../../public/logo.png) da 62 px, il dominio e il periodo del dato. La fascia della risposta inizia a 370 px. I margini laterali sono di 76 px. Tutto il testo dista almeno 60 px dai bordi. Gli ultimi 80 px in basso a destra restano liberi per il dominio che X può sovrapporre.

## Varianti

- **`figure`** mette in evidenza la risposta. Quando il dato è una quota su 100, il pieno della barra mostra la quota e il tratteggio il resto. Per il debito, che è un importo, manca una base di confronto e la barra non compare. Per il patrimonio la media resta in inchiostro e la mediana, la cifra di apertura della pagina, è in blu.
- **`brand`** affianca il marchio da 218 px al nome del sito sul fondo scuro. Seguono la seconda parte del titolo della home e il dominio. È anche l’anteprima che si apre senza parametri.
- **`text`** conserva la domanda e usa la fascia bianca per una breve spiegazione tratta dal titolo. Senza spiegazione la domanda occupa l’intera scheda.

## Caratteri e colori

Titillium Web nei pesi 600 e 700 viene da [public/fonts](../../../public/fonts/). Il modello carica i [token Italia](../../../public/vendor/tokens-italia.css) e i [ruoli del sito](../../../public/styles.css) con percorsi relativi. Si può aprire direttamente dal disco.

| Elemento | Dimensione e peso | Colori |
| --- | --- | --- |
| Domanda | 90 px, 700. Per `text` 110 px, per `brand` 126 px | `--on-dark` su `--surface-dark` |
| Dominio e periodo | 38 px, 700 e 34 px, 600 | `--on-dark` e `--on-dark-soft` |
| Cifra | 150 px, 128 px con barra, 100 px con due valori. Peso 700 | `--primary` (`--it-color-blue-40`) su `--card` |
| Unità e confronto | 64 px, 600. Nel confronto valori da 100 px ed etichette da 42 px | `--ink` e `--ink-secondary` |
| Spiegazione | 64 px, 700 per `text` e 56 px, 600 per `brand` | `--primary` e `--on-dark-accent` |
| Barra | 1048 × 22 px | `--primary`, tratteggio con `--line` e `--paper` |
| Tricolore | Tre parti uguali | `--flag-green`, `--flag-white`, `--flag-red` |

Il browser bilancia le righe della domanda. Dopo il caricamento dei caratteri, se la domanda supera i 220 px di altezza, la misura scende una sola volta a 68 px. Tutte le domande attuali in italiano e inglese entrano in tre righe al massimo. La cifra resta intera. Se la risposta è troppo larga o l’unità troppo alta, la cifra passa a 100 px e l’unità a 48 px. Il modello non tronca il testo e non arrotonda le cifre.

## Come riprodurre le schede

Passare a [card.html](card.html) i cinque parametri con `URLSearchParams`. Per `q` usare la domanda di [NAV_LINKS](../../../src/site/app/nav.ts), tradotta con [EN](../../../src/site/i18n/en.ts) per l’inglese. La home e il vocabolario usano il proprio `h1`. La voce `/#conti` riguarda una sezione interna della home.

```js
const query = new URLSearchParams({
  q: "Quanto pesano le pensioni?",
  figure: "15,85 €",
  unit: "ogni 100 € di PIL\nItalia · 2024",
  lang: "it",
  variant: "figure"
});
```

Il testo arriva già nella lingua e nel formato numerico della pagina. Nella tabella `↵` indica un ritorno a capo (`\n`, codificato come `%0A`). Per `figure` l’ultima riga di `unit`, se separata, va in alto a destra. Per due valori, anteporre a ciascuno la propria etichetta su una riga. Il confronto in `unit` si legge a sinistra, la risposta in `figure` a destra.

| Pagina | Variante | `figure` | `unit` |
| --- | --- | --- | --- |
| [/](shots/home.png) | brand | | I conti dell’Italia spiegati con i dati ufficiali |
| [/vocabolario](shots/vocabolario.png) | text | | Le parole dei conti pubblici in due righe |
| [/pensioni](shots/pensioni.png) | figure | 15,85 € | ogni 100 € di PIL↵Italia · 2024 |
| [/en/pensioni](shots/en-pensioni.png) | figure | €15.85 | per €100 of GDP↵Italy · 2024 |
| [/lavoro](shots/lavoro.png) | figure | 63,2% | tra i 15 e i 64 anni↵Tasso di occupazione · aprile-giugno 2026 |
| [/previsto-e-speso](shots/previsto-e-speso.png) | figure | 89,6 € | ogni 100 € autorizzati↵Spese dello Stato · Pagati entro fine 2025 |
| [/debito-pubblico](shots/debito-pubblico.png) | figure | 3.097,1 | mld €↵Italia a fine 2025 |
| [/ricchezza](shots/ricchezza.png) | figure | Mediana↵178.262 € | Media↵450.767 €↵Patrimonio netto stimato · 1° trimestre 2026 |

La barra usa il valore mostrato, da 0 a 100. Si attiva con una percentuale in `figure` oppure con un importo in euro seguito da `ogni 100 €` o `per €100` in `unit`. Riservare il formato percentuale alle quote. Per una variazione percentuale tenere il simbolo in `unit`, così la scheda non suggerisce una parte del totale.

Aprire l’URL in Chromium con Playwright a 1200 × 630, `deviceScaleFactor: 1`. Attendere `document.fonts.ready` e la decodifica del logo prima di acquisire la finestra. Il [foglio di confronto](contact-sheet.jpg) usa i PNG ridotti a 500 px di larghezza ciascuno.

## Verifiche

Gli otto PNG pesano da 38.164 a 62.872 byte ciascuno. Con i parametri della tabella, Chromium ha riprodotto tutti e otto i file identici byte per byte. A 300 px di larghezza, un quarto dell’originale, restano leggibili la domanda, la cifra e l’unità.

Sette agenti hanno visto soltanto le quattro schede con barra a 390 px, senza il testo del progetto. Tutti e sette hanno riconosciuto la quota corretta in ciascuna scheda. Per il lavoro e i pagamenti la seconda lettura, con nuovi agenti, ha verificato le etichette «Tasso di occupazione» e «Spese dello Stato».

## Questioni aperte

- Su `/lavoro` la domanda «Quante persone» ha fatto pensare a un numero di persone anche nella seconda lettura. La scheda mantiene la domanda del sito e specifica che la risposta è il tasso di occupazione.
- Su `/debito-pubblico` la domanda chiede anche chi detiene il debito. La scheda dà l’importo richiesto dal brief. La ripartizione è nella pagina.
