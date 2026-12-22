<div align="center">

# Come siamo messi?

**I conti pubblici italiani, una domanda alla volta.**<br>
Solo dati ufficiali. Un disegno per ogni risposta. Nessuna opinione.

[**comesiamomessi.it**](https://www.comesiamomessi.it) · [English](#in-english) · [Metodo e fonti](docs/metodo.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.png">
  <img alt="La home di comesiamomessi.it: «Nel 2025 lo Stato ha autorizzato 941,6 mld € di spese e prevede 754,6 mld € di entrate: 186,9 mld € restano da finanziare», con due barre su una scala da 0 a 100 euro." src="docs/readme/hero-light.png">
</picture>

## Che cos’è

Un sito che risponde alle domande che chiunque si fa sui soldi pubblici, con i numeri delle fonti ufficiali e un grafico che si legge senza essere economisti. Ogni pagina è **una domanda**; la prima frase è **la risposta**, con il numero vero; sotto, il disegno; poi, per chi vuole, la tabella, il metodo e il file originale.

<table>
  <tr>
    <td width="33%" valign="top"><a href="https://www.comesiamomessi.it/debito-pubblico#chi-lo-detiene"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/debito-dark.png"><img alt="Chi detiene il debito: sei file di monete, una moneta per ogni euro su 100 di debito." src="docs/readme/debito-light.png"></picture></a></td>
    <td width="33%" valign="top"><a href="https://www.comesiamomessi.it/ricchezza#concentrazione"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ricchezza-dark.png"><img alt="Quanto patrimonio ha il 10% più ricco: tre pile di monete sopra 50, 40 e 10 case." src="docs/readme/ricchezza-light.png"></picture></a></td>
    <td width="33%" valign="top"><a href="https://www.comesiamomessi.it/viaggio-di-un-euro#uscite"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/viaggio-dark.png"><img alt="Dove vanno 55 euro di ogni 100 spesi da un’azienda per un dipendente: contributi e imposte in quattro pile." src="docs/readme/viaggio-light.png"></picture></a></td>
  </tr>
  <tr>
    <td align="center"><b>Chi possiede il debito?</b></td>
    <td align="center"><b>Quanto ha il 10% più ricco?</b></td>
    <td align="center"><b>Dove va lo stipendio?</b></td>
  </tr>
</table>

## Le domande

| Lo Stato | Dove ti collochi? | E rispetto agli altri? |
| --- | --- | --- |
| [Le entrate bastano per le spese?](https://www.comesiamomessi.it/#conti) | [Quanto pesa l’IRPEF sui redditi dichiarati?](https://www.comesiamomessi.it/le-mie-tasse) | [In quali territori le entrate pubbliche superano le spese?](https://www.comesiamomessi.it/regioni) |
| [Quanto è stato pagato dell’autorizzato?](https://www.comesiamomessi.it/previsto-e-speso) | [Quanto resta nel carrello da 100 euro di costo del lavoro?](https://www.comesiamomessi.it/viaggio-di-un-euro) | [La spesa pubblica italiana è più alta che negli altri paesi UE?](https://www.comesiamomessi.it/europa) |
| [Quanto debito abbiamo e chi lo possiede?](https://www.comesiamomessi.it/debito-pubblico) | [Come si distribuiscono i redditi dichiarati?](https://www.comesiamomessi.it/redditi) | [Cresciamo quanto gli altri?](https://www.comesiamomessi.it/crescita) |
| [Quanto pesano le pensioni?](https://www.comesiamomessi.it/pensioni) | [Quanto possiede una famiglia italiana?](https://www.comesiamomessi.it/ricchezza) | [Quanto pesano tasse e contributi sul PIL?](https://www.comesiamomessi.it/pressione-fiscale) |
| [Quante persone lavorano in Italia?](https://www.comesiamomessi.it/lavoro) | [Quanti soldi hanno in banca le famiglie italiane?](https://www.comesiamomessi.it/risparmi) | |
| | [Quanto distano i redditi alti da quelli bassi?](https://www.comesiamomessi.it/disuguaglianza) | |

## Tre regole

1. **Fonte e calcolo restano separati.** Ogni numero viene da una fonte ufficiale dichiarata; quote, rapporti e stime del sito sono etichettati come tali, sul posto.
2. **Mai dire più dei dati.** «Spese autorizzate», non «ha speso»; intervalli, non interpolazioni; un dato mancante non è uno zero; nessuna causa che la fonte non pubblica.
3. **Il disegno deve farsi capire.** I disegni si mettono alla prova con lettori che non li hanno mai visti, e si rifanno quando non si capiscono. Dal telefono, in chiaro e in scuro, in italiano e in inglese.

## Da dove vengono i numeri

```mermaid
flowchart LR
  subgraph SRC["Fonti ufficiali"]
    MEF["MEF · BDAP<br>bilancio dello Stato"]
    FIN["MEF · Finanze<br>redditi e IRPEF"]
    EST["Eurostat"]
    BDI["Banca d’Italia"]
    IST["ISTAT"]
    CPT["Conti Pubblici<br>Territoriali"]
    WOB["Commissione UE<br>prezzi carburanti"]
  end
  SYNC["scripts/sync-*.ts<br>dominio ufficiale controllato,<br>schema e quadrature validati"]
  DATA[("public/data/*.json<br>snapshot scritti<br>in modo atomico")]
  LEADS["build-leads<br>la risposta scritta<br>nell’HTML"]
  SITE["Pagine statiche<br>+ TypeScript, senza framework"]
  WEB(("comesiamomessi.it"))
  MEF & FIN & EST & BDI & IST & CPT & WOB --> SYNC --> DATA --> LEADS --> SITE --> WEB
```

Uno script per fonte scarica solo dal dominio ufficiale, controlla forma e totali e sostituisce lo snapshot solo se tutto torna. Il sito legge gli snapshot, non le API. Il metodo pagina per pagina, con i limiti di ogni dato, è in [`docs/metodo.md`](docs/metodo.md).

## Provarlo in locale

Serve Node.js 24.

```sh
npm ci
npm start          # http://127.0.0.1:4173
npm run check      # build, tipi, lint, formato e test: lo stesso controllo della CI
npm run sync       # riscarica tutti i dati dalle fonti ufficiali
```

HTML statico, TypeScript stretto compilato da `tsc` (l’unico passo di build), Apache ECharts in un solo file. Il sito non importa pacchetti npm. Principi, mappa del codice e regole di lavoro sono in [`CLAUDE.md`](CLAUDE.md).

## Contribuire

Segnalazioni e pull request sono benvenute. Il progetto è curato da una sola persona: ogni proposta viene letta, con i suoi tempi, e non tutte saranno accolte. Per una pagina o un’analisi nuova conviene aprire prima una issue e leggere i principi in [`CLAUDE.md`](CLAUDE.md) e [`docs/analyses.md`](docs/analyses.md). Come segnalare un dato o proporre una modifica: [`CONTRIBUTING.md`](.github/CONTRIBUTING.md). Una falla di sicurezza si segnala in privato: [`SECURITY.md`](.github/SECURITY.md). Valgono il [codice di condotta](.github/CODE_OF_CONDUCT.md) e la [nota sull’accessibilità](.github/ACCESSIBILITY.md).

## Licenza

Codice [MIT](LICENSE). Testi e grafici [CC BY 4.0](LICENSE-CONTENT.md): riusali citando «Come siamo messi?» con un link al sito. I dati restano soggetti alle condizioni delle fonti ufficiali; librerie e caratteri inclusi alle loro licenze.

---

## In English

**Italy’s public accounts, one question at a time.** [comesiamomessi.it](https://www.comesiamomessi.it/en) answers the questions anyone asks about public money (Is revenue enough to cover spending? Who holds the debt? How much does the richest 10% own?) with official data only: MEF, ISTAT, Eurostat, Banca d’Italia and the other sources above. Each page opens with the answer in one sentence and one drawing, tried out on first-time readers and redrawn when they missed the point; tables, method and the original files sit one click below. Everything the site computes is labelled as the site’s own calculation, next to the number.

Run it with Node 24: `npm ci && npm start`. Code under MIT, text and charts under CC BY 4.0. The project docs are in Italian, the site in Italian and English.
