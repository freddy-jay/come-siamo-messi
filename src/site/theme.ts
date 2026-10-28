import type { AccountDetailId } from "./types.ts";

// I colori del sito, letti dal CSS. Questo è l'unico file JavaScript in cui può comparire un
// valore di colore, e anche qui solo dentro un commento: i valori veri stanno nei blocchi :root e
// :root[data-theme="dark"] di public/styles.css, che sono la sola fonte. Così pagine e grafici non
// possono più scivolare l'una dall'altra, e un colore si cambia in un posto solo.
//
// Il sito ha due temi, e le variabili cambiano quando il lettore cambia tema: per questo i colori
// non si leggono più una volta sola in una costante, ma attraverso siteTheme(), che restituisce
// l'ultima fotografia scattata. La fotografia si riscatta con refreshTheme(), che
// src/site/app/theme-switch.ts chiama UNA volta a ogni cambio di tema, mai a ogni ridisegno:
// rileggere il blocco :root a ogni ridisegno costerebbe un ricalcolo di stile per ogni movimento
// del mouse sopra un grafico, e le schede si ridisegnano a ogni movimento.
//
// Perché una funzione e non una costante che si aggiorna da sola: un oggetto che cambia sotto i
// piedi di chi lo ha già in mano è esattamente il tipo di magia che questo repository non vuole.
// siteTheme() si vede dal punto in cui si usa; una costante THEME aggiornata di nascosto no.
//
// Se una variabile manca in :root, read() interrompe subito dicendo quale: meglio una pagina che
// non parte con il nome del difetto in console che un grafico con i colori vuoti.
//
// A tempo di esecuzione questo file non importa nulla, di proposito: come-va.ts lo carica con un
// import dinamico solo quando c'è il DOM, perché in Node lo stesso modulo serve solo per le
// funzioni pure sui governi. L'unico import è un import type, che sparisce dal file emesso. Per
// la stessa ragione l'errore qui sotto resta un Error normale invece di una sottoclasse di
// PortalError: portarsi dietro src/site/errors.ts renderebbe theme.ts non più isolato.

// I quattro paesi che hanno una tinta propria su tutte le pagine.
export type CountryCode = "DE" | "FR" | "ES" | "NL";

// Le quattro tinte dei paesi, nell'ordine in cui vengono distribuite: quattro posti, non un
// elenco di lunghezza qualsiasi, perché chi le usa conta sui quattro posti.
export type CountryPalette = readonly [string, string, string, string];

// I quattro gradini di una corsia del sankey, dal più scuro al più chiaro.
export type SankeyRamp = readonly [string, string, string, string];

// Le corsie del sankey che hanno una scala di gradini per il drill-down. Si ricavano dall'insieme
// chiuso condiviso AccountDetailId: se domani nasce una corsia nuova, qui si accende un errore
// invece di restare una voce senza colore. "total" non è un nodo del sankey; "financingGap" è
// rosso bandiera e l'avanzo ha un colore ma nessun drill-down, quindi restano fuori.
export type SankeyRampKey = Exclude<AccountDetailId, "financingGap" | "total" | "surplus">;

// I nodi colorati del sankey: le quattro corsie più l'avanzo.
export type SankeyNodeKey = Exclude<AccountDetailId, "financingGap" | "total">;

// I colori del sankey del conto dello Stato.
export interface SankeyTheme {
  readonly node: Readonly<Record<SankeyNodeKey, string>>;
  readonly ramp: Readonly<Record<SankeyRampKey, SankeyRamp>>;
  readonly note: string;
}

// I quattro margini del disegno dentro il riquadro di un grafico, in pixel.
export interface ChartInset {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

// La geometria dei grafici, letta dalle variabili --chart-* del blocco :root: spessori, punti,
// barre, raggio, margini e le soglie di larghezza del grafico. Tutto in pixel, tranne l'opacità
// dei flussi del sankey. La usa src/site/chart-theme.ts, non le pagine.
export interface ChartGeometry {
  readonly fontSize: number;
  readonly line: number;
  readonly lineFocus: number;
  readonly linePeer: number;
  readonly lineContext: number;
  readonly point: number;
  readonly pointSelected: number;
  readonly pointFocus: number;
  readonly pointPeer: number;
  // La UE-27 nel grafico a punti di /europa: fra l'Italia (pointSelected) e gli altri Stati.
  readonly pointAggregate: number;
  readonly ring: number;
  readonly bar: number;
  readonly barCompact: number;
  readonly row: number;
  readonly stack: number;
  readonly radius: number;
  readonly inset: ChartInset;
  readonly linkOpacity: number;
  readonly bandNames: number;
  readonly narrow: number;
  readonly stackNames: number;
  readonly compact: number;
  readonly wide: number;
  // Le etichette scritte sulla linea: la linea di base del primo valore sotto il suo punto, quella
  // del punto scelto sopra; e lo spazio minimo fra due etichette d'asse (e fra le tacche e il disegno).
  readonly labelBelow: number;
  readonly labelAbove: number;
  readonly labelGap: number;
  // Il grafico a punti per voce (/europa): la riga delle intestazioni, una riga per voce, la riga dei
  // numeri dell'asse, le due colonne dei valori, lo spazio fra loro e fra loro e il disegno.
  readonly dot: ChartDotGeometry;
}

export interface ChartDotGeometry {
  readonly head: number;
  readonly row: number;
  readonly foot: number;
  readonly column: number;
  readonly columnGap: number;
  readonly gap: number;
}

// Le cinque destinazioni di un euro di costo del lavoro su /viaggio-di-un-euro: contributi del
// datore, contributi del lavoratore, imposte sul reddito, IVA e accise, e quello che arriva nel
// carrello. Le stesse cinque tinte colorano le monete (nel CSS) e i grafici (qui).
export interface JourneyPalette {
  readonly employer: string;
  readonly employee: string;
  readonly incomeTax: string;
  readonly consumption: string;
  readonly goods: string;
}

// La tavolozza del sito, in sola lettura: chi la riceve legge un colore, non lo cambia.
export interface Theme {
  readonly paper: string;
  readonly card: string;
  readonly ink: string;
  readonly muted: string;
  readonly primary: string;
  readonly primaryHover: string;
  readonly surfaceDark: string;
  readonly onDark: string;
  readonly onDarkAccent: string;
  readonly negative: string;
  readonly selected: string;
  readonly onSelected: string;
  readonly selectedInverse: string;
  readonly sankeyGap: string;
  readonly forecast: string;
  readonly forecastLabel: string;
  readonly accent: string;
  readonly stack1: string;
  readonly stack2: string;
  readonly stack3: string;
  // Il testo che sta DENTRO un riempimento pieno, non sopra una superficie: nel tema chiaro è
  // bianco, nel tema scuro è scuro, perché lì i riempimenti sono azzurri chiari. Era scritto nei
  // moduli come "THEME.white se non è il terzo gradino, altrimenti THEME.ink": una decisione di
  // colore presa in TypeScript, che il tema scuro avrebbe reso sbagliata in silenzio.
  readonly onPrimary: string;
  readonly stackText: readonly [string, string, string];
  readonly selectedRing: string;
  readonly line: string;
  readonly axisLine: string;
  readonly axisText: string;
  readonly grid: string;
  readonly trackFill: string;
  readonly pointer: string;
  readonly zeroLine: string;
  readonly baseline: string;
  readonly bandBoundary: string;
  readonly primaryArea: string;
  readonly primaryFill: string;
  readonly negativeFill: string;
  readonly compareBand: string;
  readonly compareBandDark: string;
  readonly bandAlt: string;
  readonly bandSelected: string;
  readonly bandHalo: string;
  readonly forecastBand: string;
  readonly onDarkAccentArea: string;
  readonly onDarkAxis: string;
  readonly onDarkAxisLine: string;
  readonly onDarkGrid: string;
  readonly onDarkLabel: string;
  readonly italyBlue: string;
  // Il fondo della riga dell’Italia nelle classifiche fra paesi: lo stesso della riga nelle tabelle.
  readonly rowItaly: string;
  readonly aggregateGrey: string;
  readonly barGrey: string;
  // Gli altri Stati come contesto: linee sottili e punti chiari, sotto l'Italia e la UE-27.
  readonly contextMark: string;
  readonly countryPalette: CountryPalette;
  readonly countryColors: Readonly<Record<CountryCode, string>>;
  readonly employed: string;
  readonly unemployed: string;
  readonly inactive: string;
  readonly pointerInverse: string;
  readonly elevationMedium: string;
  readonly fontSans: string;
  readonly sankey: SankeyTheme;
  readonly chart: ChartGeometry;
  readonly journey: JourneyPalette;
}

// Le quattro tinte dei paesi: viola, mattone, ocra, verde smeraldo. Nessun blu e nessun azzurro,
// così l'unica linea azzurra resta l'Italia; nessun rosso, che nel sito è il rosso della
// bandiera e la linea del puntatore nei tooltip.
// Verificata con il validatore della skill dataviz, sui valori che allora stavano scritti qui:
//   node validate_palette.js "Blu Italia, le quattro tinte, il grigio degli aggregati"
//     --mode light --pairs all --surface "il fondo carta"
// Esito: CVD separation PASS (peggior coppia smeraldo/ocra, deltaE 9,4 in deuteranopia),
// Normal-vision floor PASS (peggior coppia grigio/smeraldo, deltaE 16,4), Contrast vs surface
// PASS. Il verdetto complessivo resta FAILED per il solo Chroma floor del grigio, che è grigio
// per scelta: gli aggregati non sono paesi. Senza il grigio la stessa palette dà ALL CHECKS PASS.
// Cinque tinte non reggono: le uniche combinazioni valide mettevano insieme due rosa e un rosso,
// con margini appena sopra la soglia. Meglio quattro paesi per volta che colori confondibili.

// Legge tutte le variabili dal blocco :root come lo vede il browser adesso, cioè con la deroga
// del tema scuro già applicata se data-theme vale "dark". getComputedStyle si richiama a ogni
// lettura invece di tenerlo in una costante di modulo: l'oggetto sarebbe anche vivo, ma fidarsi
// di quel dettaglio è meno chiaro che riscattarlo.
function readTheme(): Theme {
  const root = getComputedStyle(document.documentElement);

  function read(name: string): string {
    const value = root.getPropertyValue(name).trim();
    if (!value) throw new Error(`theme.js: la variabile ${name} non è definita nel blocco :root di public/styles.css`);
    return value;
  }

  // Una misura della geometria dei grafici: pixel ("2.5px") o un numero puro ("0.58"). Un clamp()
  // o una parola non sono un numero che ECharts possa usare, e lo si dice qui con il nome.
  function readNumber(name: string): number {
    const value = read(name);
    const digits = /^(-?\d+(?:\.\d+)?)(?:px)?$/.exec(value)?.[1];
    if (digits === undefined) throw new Error(`theme.js: la variabile ${name} vale "${value}", non un numero di pixel`);
    return Number(digits);
  }

  const countryPalette: CountryPalette = Object.freeze([read("--country-1"), read("--country-2"), read("--country-3"), read("--country-4")] as const);

  return Object.freeze({
    // Superfici e inchiostri.
    paper: read("--paper"),
    card: read("--card"),
    ink: read("--ink"),
    muted: read("--muted"),

    // Blu Italia, il primario del sito, e sue varianti.
    primary: read("--primary"),
    primaryHover: read("--primary-hover"),
    surfaceDark: read("--surface-dark"),
    onDark: read("--on-dark"),
    onDarkAccent: read("--on-dark-accent"),

    // Rosso del segno, tinte della selezione, blu della previsione, teal, blu delle pile.
    negative: read("--negative"),
    selected: read("--selected"),
    onSelected: read("--on-selected"),
    selectedInverse: read("--selected-inverse"),
    sankeyGap: read("--sankey-gap"),
    forecast: read("--forecast"),
    forecastLabel: read("--forecast-label"),
    accent: read("--accent"),
    stack1: read("--stack-1"),
    stack2: read("--stack-2"),
    stack3: read("--stack-3"),

    // Testo dentro un riempimento. I tre gradini stanno in un elenco di tre posti e non in tre
    // campi separati perché chi li usa cammina sui tasselli con un indice: stackText[index % 3].
    onPrimary: read("--on-primary"),
    stackText: Object.freeze([read("--stack-1-text"), read("--stack-2-text"), read("--stack-3-text")] as const),
    selectedRing: read("--selected-ring"),

    // Assi, linee, griglie.
    line: read("--line"),
    axisLine: read("--axis-line"),
    axisText: read("--axis-text"),
    grid: read("--grid"),
    trackFill: read("--track-fill"),
    pointer: read("--pointer"),
    zeroLine: read("--zero-line"),
    baseline: read("--baseline"),
    bandBoundary: read("--band-boundary"),

    // Aloni e riempimenti trasparenti.
    primaryArea: read("--primary-area"),
    primaryFill: read("--primary-fill"),
    negativeFill: read("--negative-fill"),
    compareBand: read("--compare-band"),
    compareBandDark: read("--compare-band-dark"),
    bandAlt: read("--band-alt"),
    bandSelected: read("--band-selected"),
    bandHalo: read("--band-halo"),
    forecastBand: read("--forecast-band"),
    onDarkAccentArea: read("--on-dark-accent-area"),

    // Sopra i pannelli scuri (--surface-dark, slate-20).
    pointerInverse: read("--pointer-inverse"),
    elevationMedium: read("--elevation-medium"),
    fontSans: read("--font-sans"),
    onDarkAxis: read("--on-dark-axis"),
    onDarkAxisLine: read("--on-dark-axis-line"),
    onDarkGrid: read("--on-dark-grid"),
    onDarkLabel: read("--on-dark-label"),

    // Confronti fra paesi.
    italyBlue: read("--italy-blue"),
    rowItaly: read("--row-italy"),
    aggregateGrey: read("--aggregate-grey"),
    barGrey: read("--bar-grey"),
    contextMark: read("--context-mark"),
    countryPalette,
    // Il colore segue il paese su tutte le pagine: la Germania è viola su /europa come su /crescita.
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
        currentSpending: Object.freeze([
          read("--sankey-current-1"),
          read("--sankey-current-2"),
          read("--sankey-current-3"),
          read("--sankey-current-4")
        ] as const),
        capitalSpending: Object.freeze([
          read("--sankey-capital-1"),
          read("--sankey-capital-2"),
          read("--sankey-capital-3"),
          read("--sankey-capital-4")
        ] as const)
      }),
      note: read("--sankey-note")
    }),

    // La geometria dei grafici. Il raggio è quello del sito (--radius, 4px): punte delle barre,
    // pastiglie delle etichette, tooltip.
    chart: Object.freeze({
      fontSize: readNumber("--chart-font-size"),
      line: readNumber("--chart-line"),
      lineFocus: readNumber("--chart-line-focus"),
      linePeer: readNumber("--chart-line-peer"),
      lineContext: readNumber("--chart-line-context"),
      point: readNumber("--chart-point"),
      pointSelected: readNumber("--chart-point-selected"),
      pointFocus: readNumber("--chart-point-focus"),
      pointPeer: readNumber("--chart-point-peer"),
      pointAggregate: readNumber("--chart-point-aggregate"),
      ring: readNumber("--chart-ring"),
      bar: readNumber("--chart-bar"),
      barCompact: readNumber("--chart-bar-compact"),
      row: readNumber("--chart-row"),
      stack: readNumber("--chart-stack"),
      radius: readNumber("--radius"),
      inset: Object.freeze({
        top: readNumber("--chart-grid-top"),
        right: readNumber("--chart-grid-right"),
        bottom: readNumber("--chart-grid-bottom"),
        left: readNumber("--chart-grid-left")
      }),
      linkOpacity: readNumber("--chart-link-opacity"),
      bandNames: readNumber("--chart-band-names"),
      narrow: readNumber("--chart-narrow"),
      stackNames: readNumber("--chart-stack-names"),
      compact: readNumber("--chart-compact"),
      wide: readNumber("--chart-wide"),
      labelBelow: readNumber("--chart-label-below"),
      labelAbove: readNumber("--chart-label-above"),
      labelGap: readNumber("--chart-label-gap"),
      dot: Object.freeze({
        head: readNumber("--chart-dot-head"),
        row: readNumber("--chart-dot-row"),
        foot: readNumber("--chart-dot-foot"),
        column: readNumber("--chart-dot-column"),
        columnGap: readNumber("--chart-dot-column-gap"),
        gap: readNumber("--chart-dot-gap")
      })
    }),
    // Il viaggio di un euro: le cinque destinazioni, nell'ordine del viaggio.
    journey: Object.freeze({
      employer: read("--journey-employer"),
      employee: read("--journey-employee"),
      incomeTax: read("--journey-income-tax"),
      consumption: read("--journey-consumption"),
      goods: read("--journey-goods")
    })
  });
}

let current: Theme = readTheme();

// La tavolozza del sito com'è adesso. Si chiama a ogni disegno, non si conserva in una costante
// di modulo: una costante presa all'import resterebbe ferma al tema di allora.
export function siteTheme(): Theme {
  return current;
}

// Rilegge il blocco :root dopo che data-theme è cambiato sull'elemento html. La chiama
// src/site/app/theme-switch.ts, prima di annunciare l'evento themechange a cui le pagine si
// ridisegnano.
export function refreshTheme(): void {
  current = readTheme();
}
