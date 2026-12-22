# Contribuire / Contributing

**Italiano.** Segnalazioni e pull request sono benvenute. Il progetto è curato da una sola
persona nel tempo libero: ogni proposta viene letta, con i suoi tempi, e non tutte saranno
accolte.

## Segnalare un problema

Apri una [issue](https://github.com/freddy-jay/come-siamo-messi/issues/new/choose) e scegli il
modello:

- **Un numero non torna**: indica la pagina, il numero, la fonte ufficiale e il valore che ti
  aspetti. È la segnalazione più utile.
- **Qualcosa non funziona**: pagina, telefono o computer, tema chiaro o scuro, lingua, e uno
  screenshot se puoi.
- **Una domanda nuova**: la domanda che una persona si farebbe e la fonte ufficiale che la
  risponde.

Una falla di sicurezza non va in una issue pubblica: vedi [`SECURITY.md`](SECURITY.md).

## Proporre una modifica

1. Per una pagina o un’analisi nuova apri prima una issue: guarda
   [`docs/analyses.md`](../docs/analyses.md) e [`docs/questions.md`](../docs/questions.md),
   forse c’è già.
2. Leggi i principi in [`CLAUDE.md`](../CLAUDE.md): una domanda per pagina, la risposta per
   prima, solo fonti ufficiali dichiarate, mai dire più di quanto dicono i dati, italiano
   semplice con la versione inglese.
3. Serve Node.js 24. `npm ci`, poi `npm start` (http://127.0.0.1:4173).
4. Prima di aprire la pull request: `npm run check` verde, la pagina aperta a 390, 820 e
   1280 px, in chiaro e in scuro, in italiano e in inglese.
5. Compila la lista del [modello di pull request](pull_request_template.md). Una pull request
   piccola, su un solo argomento, si legge prima.

Contribuendo accetti che il codice sia pubblicato con licenza [MIT](../LICENSE) e testi e
grafici con [CC BY 4.0](../LICENSE-CONTENT.md). Vale il [codice di condotta](CODE_OF_CONDUCT.md).

---

**English.** Issues and pull requests are welcome; one person maintains the project in their
spare time, so not every proposal will be accepted. Pick an
[issue template](https://github.com/freddy-jay/come-siamo-messi/issues/new/choose): a wrong
number (page, figure, official source, expected value), something broken, or a new question.
Report vulnerabilities privately ([`SECURITY.md`](SECURITY.md)). For a new page, open an issue
first and read the principles in [`CLAUDE.md`](../CLAUDE.md). Run `npm run check` and look at
the page at 390, 820 and 1280 px, light and dark, Italian and English, before opening a pull
request. The project docs are in Italian; issues and pull requests in English are fine.
