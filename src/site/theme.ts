import type { AccountDetailId } from "./types.ts";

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
//
// A tempo di esecuzione questo file non importa nulla, di proposito: come-va.ts lo carica con un
// import dinamico solo quando c'e' il DOM, perche' in Node lo stesso modulo serve solo per le
// funzioni pure sui governi. L'unico import e' un import type, che sparisce dal file emesso. Per
// la stessa ragione l'errore qui sotto resta un Error normale invece di una sottoclasse di
// PortalError: portarsi dietro src/site/errors.ts renderebbe theme.ts non piu' isolato.
const root = getComputedStyle(document.documentElement);

function read(name: string): string {
  const value = root.getPropertyValue(name).trim();
  if (!value) throw new Error(`theme.js: la variabile ${name} non è definita nel blocco :root di public/styles.css`);
  return value;
}

// I quattro paesi che hanno una tinta propria su tutte le pagine.
export type CountryCode = "DE" | "FR" | "ES" | "NL";

// Le quattro tinte dei paesi, nell'ordine in cui vengono distribuite: quattro posti, non un
// elenco di lunghezza qualsiasi, perche' chi le usa conta sui quattro posti.
export type CountryPalette = readonly [string, string, string, string];

// I quattro gradini di una corsia del sankey, dal piu' scuro al piu' chiaro.
export type SankeyRamp = readonly [string, string, string, string];

// Le corsie del sankey che hanno una scala di gradini per il drill-down. Si ricavano dall'insieme
// chiuso condiviso AccountDetailId: se domani nasce una corsia nuova, qui si accende un errore
// invece di restare una voce senza colore. "total" non e' un nodo del sankey; "financingGap" e'
// rosso bandiera e l'avanzo ha un colore ma nessun drill-down, quindi restano fuori.
export type SankeyRampKey = Exclude<AccountDetailId, "financingGap" | "total" | "surplus">;

// I nodi colorati del sankey: le quattro corsie piu' l'avanzo.
export type SankeyNodeKey = Exclude<AccountDetailId, "financingGap" | "total">;

// I colori del sankey del conto dello Stato.
export interface SankeyTheme {
  readonly node: Readonly<Record<SankeyNodeKey, string>>;
  readonly ramp: Readonly<Record<SankeyRampKey, SankeyRamp>>;
  readonly note: string;
}

// La tavolozza del sito, in sola lettura: chi la riceve legge un colore, non lo cambia.
export interface Theme {
  readonly card: string;
  readonly white: string;
  readonly ink: string;
  readonly muted: string;
  readonly green: string;
  readonly greenDark: string;
  readonly greenMid: string;
  readonly lime: string;
  readonly italyRed: string;
  readonly orange: string;
  readonly forecastLabel: string;
  readonly teal: string;
  readonly blue: string;
  readonly hairline: string;
  readonly axisText: string;
  readonly grid: string;
  readonly trackFill: string;
  readonly pointer: string;
  readonly zeroLine: string;
  readonly baseline: string;
  readonly bandBoundary: string;
  readonly greenArea: string;
  readonly greenFill: string;
  readonly redFill: string;
  readonly compareBand: string;
  readonly compareBandDark: string;
  readonly bandAlt: string;
  readonly bandSelected: string;
  readonly bandHalo: string;
  readonly forecastBand: string;
  readonly limeArea: string;
  readonly onDarkAxis: string;
  readonly onDarkAxisLine: string;
  readonly onDarkGrid: string;
  readonly onDarkLabel: string;
  readonly onDarkBorder: string;
  readonly italyBlue: string;
  readonly aggregateGrey: string;
  readonly barGrey: string;
  readonly countryPalette: CountryPalette;
  readonly countryColors: Readonly<Record<CountryCode, string>>;
  readonly employed: string;
  readonly unemployed: string;
  readonly inactive: string;
  readonly sankey: SankeyTheme;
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
const countryPalette: CountryPalette = Object.freeze([read("--country-1"), read("--country-2"), read("--country-3"), read("--country-4")] as const);

export const THEME: Theme = Object.freeze({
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
      taxRevenue: Object.freeze([read("--sankey-tax-1"), read("--sankey-tax-2"), read("--sankey-tax-3"), read("--sankey-tax-4")] as const),
      otherRevenue: Object.freeze([read("--sankey-other-1"), read("--sankey-other-2"), read("--sankey-other-3"), read("--sankey-other-4")] as const),
      currentSpending: Object.freeze([read("--sankey-current-1"), read("--sankey-current-2"), read("--sankey-current-3"), read("--sankey-current-4")] as const),
      capitalSpending: Object.freeze([read("--sankey-capital-1"), read("--sankey-capital-2"), read("--sankey-capital-3"), read("--sankey-capital-4")] as const)
    }),
    note: read("--sankey-note")
  })
});
