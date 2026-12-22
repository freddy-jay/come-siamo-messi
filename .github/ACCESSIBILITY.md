# Accessibilità / Accessibility

**Italiano.** «Come siamo messi?» vuole spiegare i conti pubblici a chiunque, quindi anche a
chi usa un lettore di schermo, la tastiera, uno schermo piccolo o il testo ingrandito.

## Che cosa facciamo

- Pagine in HTML semantico, un solo titolo principale, lingua dichiarata (`lang`), link «Vai al
  contenuto».
- La risposta di ogni pagina è una frase scritta nell’HTML, leggibile senza JavaScript e senza
  guardare il grafico.
- Sotto i grafici, in «Dettagli, metodo e fonte», ci sono i numeri in tabella o da scaricare
  (CSV o JSON) e la nota di metodo.
- Il contrasto delle coppie di colori del sito è controllato da un test con le soglie WCAG
  2.1 AA (4,5:1 per il testo, 3:1 per la grafica), in tema chiaro e scuro
  (`test/contrast.test.ts`).
- Comandi raggiungibili da tastiera con un anello di focus visibile; aree da toccare di almeno
  44 px.
- Con «riduci movimento» attivo nel sistema (`prefers-reduced-motion`) non si muove nulla.
- Pagine progettate a partire da 390 px di larghezza, senza scorrimento laterale.

## Limiti noti

- Alcuni grafici sono disegnati su canvas (Apache ECharts): un lettore di schermo legge il
  riassunto e la tabella, non i singoli punti del grafico.
- Non è stata fatta una verifica formale di conformità né una dichiarazione di accessibilità
  secondo le linee guida AgID: il sito non è di una pubblica amministrazione.

## Segnalare una barriera

Apri una [issue](https://github.com/freddy-jay/come-siamo-messi/issues/new/choose) con il
modello «Qualcosa non funziona»: indica la pagina, il dispositivo e la tecnologia assistiva
che usi. Le barriere di accessibilità hanno la precedenza sulle altre segnalazioni.

---

**English.** The site aims to be readable by anyone, including people using screen readers,
keyboards, small screens or enlarged text. Each page's answer is a sentence in the HTML;
the figures behind the charts are in a table or a download under «Dettagli, metodo e fonte»;
the site's colour pairs are tested against WCAG 2.1 AA thresholds in both themes; controls work from the keyboard with a visible focus ring and
44 px targets; nothing moves under `prefers-reduced-motion`. Known limits: canvas charts
expose their summary and table, not individual points, and no formal conformance audit has
been done. Report a barrier with the «Qualcosa non funziona» issue template; accessibility
barriers take priority.
