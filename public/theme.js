// I colori del sito, letti dal CSS. Questo e' l'unico file JavaScript in cui puo' comparire un
// valore di colore, e anche qui solo dentro un commento: i valori veri stanno nel blocco :root di
// public/styles.css, che e' la sola fonte. Cosi' pagine e grafici non possono piu' scivolare
// l'una dall'altra, e un colore si cambia in un posto solo.
//
// La lettura avviene una volta sola, al caricamento del modulo: le variabili non cambiano dopo
// (il sito non ha un tema scuro commutabile) e rileggerle a ogni ridisegno costerebbe un
// ricalcolo di stile per ogni movimento del mouse sopra un grafico.
//
// Se una variabile manca in :root, read() interrompe subito dicendo quale: meglio una pagina che
// non parte con il nome del difetto in console che un grafico con i colori vuoti.

const root = getComputedStyle(document.documentElement);
function read(name) {
  const value = root.getPropertyValue(name).trim();
  if (!value) throw new Error(`theme.js: la variabile ${name} non è definita nel blocco :root di public/styles.css`);
  return value;
}

// Le quattro tinte dei paesi: viola, mattone, ocra, verde smeraldo. Nessun blu e nessun azzurro,
// cosi' l'unica linea azzurra resta l'Italia; nessun rosso, che nel sito e' il rosso della
// bandiera e la linea del puntatore nei tooltip.
// Verificata con il validatore della skill dataviz, sui valori che allora stavano scritti qui:
//   node validate_palette.js "Blu Italia, le quattro tinte, il grigio degli aggregati"
//     --mode light --pairs all --surface "il fondo carta"
// Esito: CVD separation PASS (peggior coppia smeraldo/ocra, deltaE 9,4 in deuteranopia),
// Normal-vision floor PASS (peggior coppia grigio/smeraldo, deltaE 16,4), Contrast vs surface
// PASS. Il verdetto complessivo resta FAILED per il solo Chroma floor del grigio, che e' grigio
// per scelta: gli aggregati non sono paesi. Senza il grigio la stessa palette da' ALL CHECKS PASS.
// Cinque tinte non reggono: le uniche combinazioni valide mettevano insieme due rosa e un rosso,
// con margini appena sopra la soglia. Meglio quattro paesi per volta che colori confondibili.
const countryPalette = Object.freeze([read("--country-1"), read("--country-2"), read("--country-3"), read("--country-4")]);

export const THEME = Object.freeze({
  // Superfici e inchiostri.
  card: read("--card"),
  white: read("--white"),
  ink: read("--ink"),
  muted: read("--muted"),

  // Verde del sito e sue varianti.
  green: read("--green"),
  greenDark: read("--green-dark"),
  greenMid: read("--green-mid"),
  lime: read("--lime"),

  // Rossi, arancio, teal, azzurro chiaro.
  italyRed: read("--italy-red"),
  orange: read("--orange"),
  forecastLabel: read("--forecast-label"),
  teal: read("--teal"),
  blue: read("--blue"),

  // Assi, linee, griglie.
  hairline: read("--hairline"),
  axisText: read("--axis-text"),
  grid: read("--grid"),
  trackFill: read("--track-fill"),
  pointer: read("--pointer"),
  zeroLine: read("--zero-line"),
  baseline: read("--baseline"),
  bandBoundary: read("--band-boundary"),

  // Aloni e riempimenti trasparenti.
  greenArea: read("--green-area"),
  greenFill: read("--green-fill"),
  redFill: read("--red-fill"),
  compareBand: read("--compare-band"),
  compareBandDark: read("--compare-band-dark"),
  bandAlt: read("--band-alt"),
  bandSelected: read("--band-selected"),
  bandHalo: read("--band-halo"),
  forecastBand: read("--forecast-band"),
  limeArea: read("--lime-area"),

  // Sopra i pannelli verde scuro.
  onDarkAxis: read("--on-dark-axis"),
  onDarkAxisLine: read("--on-dark-axis-line"),
  onDarkGrid: read("--on-dark-grid"),
  onDarkLabel: read("--on-dark-label"),
  onDarkBorder: read("--on-dark-border"),

  // Confronti fra paesi.
  italyBlue: read("--italy-blue"),
  aggregateGrey: read("--aggregate-grey"),
  barGrey: read("--bar-grey"),
  countryPalette,
  // Il colore segue il paese su tutte le pagine: la Germania e' viola su /europa come su /crescita.
  countryColors: Object.freeze({ DE: countryPalette[0], FR: countryPalette[1], ES: countryPalette[2], NL: countryPalette[3] }),

  // Serie di /lavoro.
  employed: read("--employed"),
  unemployed: read("--unemployed"),
  inactive: read("--inactive"),

  // Sankey del conto dello Stato: il colore del nodo, i quattro gradini del drill-down e il
  // grigio del numero stampato sotto il nome.
  sankey: Object.freeze({
    node: Object.freeze({
      taxRevenue: read("--sankey-tax"),
      otherRevenue: read("--sankey-other"),
      currentSpending: read("--sankey-current"),
      capitalSpending: read("--sankey-capital"),
      surplus: read("--sankey-surplus")
    }),
    ramp: Object.freeze({
      taxRevenue: Object.freeze([read("--sankey-tax-1"), read("--sankey-tax-2"), read("--sankey-tax-3"), read("--sankey-tax-4")]),
      otherRevenue: Object.freeze([read("--sankey-other-1"), read("--sankey-other-2"), read("--sankey-other-3"), read("--sankey-other-4")]),
      currentSpending: Object.freeze([read("--sankey-current-1"), read("--sankey-current-2"), read("--sankey-current-3"), read("--sankey-current-4")]),
      capitalSpending: Object.freeze([read("--sankey-capital-1"), read("--sankey-capital-2"), read("--sankey-capital-3"), read("--sankey-capital-4")])
    }),
    note: read("--sankey-note")
  })
});
