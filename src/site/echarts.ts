// L'unica descrizione della libreria dei grafici. Apache ECharts è vendorizzata come file
// statico (public/vendor/echarts.min.js), arriva su window con un <script> classico e non
// porta tipi con sé: qui si dichiara quello che il sito usa davvero, così una chiamata
// sbagliata si vede a compilazione invece che a schermo.
//
// Prima ogni pagina si scriveva la propria copia (app/charts.ts, come-va.ts, europe.ts,
// regioni.ts, app/home.ts): sette nomi esistevano due volte con membri diversi, e un campo
// aggiunto a una copia lasciava le altre verdi con l'opzione ignorata dalla libreria a
// schermo. Da qui in poi la descrizione è una sola.
//
// Questo modulo è una foglia senza dipendenze, e deve restare tale: non importa nulla e
// tocca window e document solo dentro il corpo delle sue funzioni. Serve perché come-va.ts viene
// caricato anche in Node (test/come-va.test.ts prende da lì le funzioni pure sui governi) e
// non può tirarsi dietro theme.ts, che senza DOM non si carica.
//
// Dove passa il confine con i tipi delle pagine: qui stanno le forme della libreria, tutte
// con i campi opzionali (l'unione di quello che le sei copie usavano). Una pagina tiene un
// tipo suo quando rilegge un campo che qui è opzionale (il nome di una fascia in come-va.ts),
// quando lo modifica (l'etichetta della fascia, che cambia a ogni ridisegno) o quando ci
// appende un dato del portale (_meta sui nodi del sankey in app/home.ts). Quei tipi restano
// accanto al grafico che li usa e arrivano qui per compatibilità di forma.

declare global {
  interface Window {
    echarts?: unknown;
  }
}

// ---------------------------------------------------------------------------
// Gli stili minuti
// ---------------------------------------------------------------------------

export interface EChartsTextStyle {
  readonly color?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly fontFamily?: string | undefined;
  readonly align?: string | undefined;
}

export interface EChartsLineStyle {
  readonly color?: string | undefined;
  readonly width?: number | undefined;
  readonly type?: string | undefined;
  readonly opacity?: number | undefined;
  // Le estremità e i giunti della linea: tondi sulle linee piene (chart-theme.ts, chartLine).
  readonly cap?: string | undefined;
  readonly join?: string | undefined;
}

export interface EChartsItemStyle {
  readonly color?: string | undefined;
  readonly borderColor?: string | undefined;
  readonly borderWidth?: number | undefined;
  readonly borderRadius?: number | readonly number[] | undefined;
}

// Un blocco a larghezza fissa dentro un'etichetta scritta a pezzi ({value|…} nel formatter).
export interface EChartsRichStyle {
  readonly width?: number | undefined;
  readonly align?: string | undefined;
  readonly color?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly fontFamily?: string | undefined;
  readonly overflow?: string | undefined;
  readonly lineHeight?: number | undefined;
  readonly textBorderColor?: string | undefined;
  readonly textBorderWidth?: number | undefined;
  // Un blocco senza testo, pieno di un colore: il pallino dell'Italia accanto al suo nome
  // nella classifica di /europa.
  readonly height?: number | undefined;
  readonly backgroundColor?: string | undefined;
  readonly borderRadius?: number | undefined;
}

// Il parametro dei formatter è dichiarato never perché ogni grafico ne riceve uno diverso
// (un punto della serie, un tassello, l'elenco delle serie su un anno): la forma giusta si
// scrive dove il formatter viene scritto, e never accetta qualunque annotazione più stretta.
// Attenzione: una funzione senza annotazione riceve never in silenzio, quindi il parametro
// va sempre dichiarato per esteso.
export interface EChartsLabel {
  readonly show?: boolean | undefined;
  readonly position?: string | undefined;
  readonly align?: string | undefined;
  readonly distance?: number | undefined;
  readonly color?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly fontFamily?: string | undefined;
  readonly lineHeight?: number | undefined;
  readonly width?: number | undefined;
  readonly overflow?: string | undefined;
  readonly backgroundColor?: string | undefined;
  readonly padding?: readonly number[] | undefined;
  readonly borderRadius?: number | undefined;
  readonly textBorderColor?: string | undefined;
  readonly textBorderWidth?: number | undefined;
  readonly formatter?: string | ((params: never) => string) | undefined;
  readonly rich?: Readonly<Record<string, EChartsRichStyle>> | undefined;
}

// Il parametro che ECharts passa al formatter di un'etichetta di serie.
export interface EChartsLabelParams {
  readonly dataIndex: number;
}

// ---------------------------------------------------------------------------
// Assi, griglia, riquadri
// ---------------------------------------------------------------------------

export interface EChartsAxisLabel {
  readonly show?: boolean | undefined;
  readonly color?: string | undefined;
  // Gli assi portano numeri in Titillium 400, a cifre tabellari: incolonnano anni e importi e la
  // virgola resta stretta (chart-theme.ts, axisTicks).
  readonly fontFamily?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly width?: number | undefined;
  readonly overflow?: string | undefined;
  readonly hideOverlap?: boolean | undefined;
  // La distanza fra l'etichetta e il disegno, e il primo e l'ultimo anno allineati ai bordi della tela
  // invece che centrati sul loro punto (chart-theme.ts, yearAxisLabel).
  readonly margin?: number | undefined;
  readonly alignMinLabel?: string | undefined;
  readonly alignMaxLabel?: string | undefined;
  readonly showMinLabel?: boolean | undefined;
  // Le tacche scritte su un asse dei valori che fa da asse del tempo (le date di /lavoro): solo questi
  // valori, invece di quelli che ECharts sceglierebbe.
  readonly customValues?: readonly number[] | undefined;
  // false toglie l'etichetta sul massimo quando il massimo non cade su una tacca ("… 90 120 130").
  readonly showMaxLabel?: boolean | undefined;
  readonly rich?: Readonly<Record<string, EChartsRichStyle>> | undefined;
  // 0 vuol dire "scrivi tutte le etichette": senza, ECharts ne salta alcune quando le crede strette.
  readonly interval?: number | ((index: number) => boolean) | undefined;
  readonly formatter?: string | ((value: never, index: never) => string) | undefined;
}

// Una voce dell'asse delle categorie scritta per esteso invece che come semplice stringa.
export interface EChartsAxisDataItem {
  readonly value: string;
}

export interface EChartsAxis {
  readonly type?: string | undefined;
  readonly show?: boolean | undefined;
  readonly position?: string | undefined;
  readonly gridIndex?: number | undefined;
  readonly data?: readonly (string | number | EChartsAxisDataItem)[] | undefined;
  readonly boundaryGap?: boolean | readonly string[] | undefined;
  readonly inverse?: boolean | undefined;
  readonly triggerEvent?: boolean | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly scale?: boolean | undefined;
  readonly splitNumber?: number | undefined;
  // Il passo fra due righe della griglia, deciso da chart-theme.ts (valueScale).
  readonly interval?: number | undefined;
  readonly name?: string | undefined;
  readonly nameLocation?: string | undefined;
  readonly nameGap?: number | undefined;
  readonly nameTextStyle?: EChartsTextStyle | undefined;
  readonly axisLine?: { readonly show?: boolean | undefined; readonly lineStyle?: EChartsLineStyle | undefined } | undefined;
  readonly axisTick?: { readonly show: boolean } | undefined;
  readonly axisLabel?: EChartsAxisLabel | undefined;
  readonly splitLine?:
    { readonly show?: boolean | undefined; readonly showMaxLine?: boolean | undefined; readonly lineStyle?: EChartsLineStyle | undefined } | undefined;
}

export interface EChartsGrid {
  readonly left?: number | string | undefined;
  readonly right?: number | string | undefined;
  readonly top?: number | string | undefined;
  readonly bottom?: number | string | undefined;
  readonly height?: string | undefined;
  readonly containLabel?: boolean | undefined;
}

export interface EChartsTooltip {
  readonly show?: boolean | undefined;
  readonly trigger?: string | undefined;
  readonly triggerOn?: string | undefined;
  readonly confine?: boolean | undefined;
  readonly axisPointer?: { readonly type: string; readonly lineStyle: EChartsLineStyle } | undefined;
  readonly backgroundColor?: string | undefined;
  // Il tooltip del sito è uno solo e chiaro, quindi ha bisogno di un bordo, di un raggio e di
  // un'ombra: su fondo scheda senza contorno si confonderebbe con la pagina. L'ombra passa da
  // extraCssText perché ECharts non ha un'opzione per il box-shadow del riquadro.
  readonly borderColor?: string | undefined;
  readonly borderWidth?: number | undefined;
  readonly borderRadius?: number | undefined;
  readonly padding?: readonly number[] | undefined;
  readonly extraCssText?: string | undefined;
  readonly textStyle?: EChartsTextStyle | undefined;
  readonly formatter?: ((params: never) => string) | undefined;
}

export interface EChartsLegend {
  readonly show?: boolean | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly icon?: string | undefined;
  readonly itemWidth?: number | undefined;
  readonly itemHeight?: number | undefined;
  readonly textStyle?: EChartsTextStyle | undefined;
  readonly data?: readonly string[] | undefined;
}

export interface EChartsTitle {
  readonly text: string;
  readonly left?: number | string | undefined;
  readonly top?: number | string | undefined;
  readonly textStyle?: EChartsTextStyle | undefined;
}

// Un testo libero disegnato sopra il grafico, fuori dagli assi: il nome di un governo scritto
// in verticale sopra la sua fascia, le intestazioni delle due colonne del diagramma di flusso.
export interface EChartsGraphicStyle {
  readonly text: string;
  readonly fill?: string | undefined;
  readonly font?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly fontWeight?: number | undefined;
  readonly fontFamily?: string | undefined;
  readonly align?: string | undefined;
  readonly verticalAlign?: string | undefined;
  readonly stroke?: string | undefined;
  readonly lineWidth?: number | undefined;
}

export interface EChartsGraphicText {
  readonly type: string;
  // Con l'id un secondo setOption aggiunge l'elemento invece di sostituire quello allo stesso
  // indice: le etichette di fine linea di come-va convivono così con i nomi dei governi.
  readonly id?: string | undefined;
  readonly style: EChartsGraphicStyle;
  readonly silent?: boolean | undefined;
  readonly z?: number | undefined;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly top?: number | undefined;
  readonly left?: number | string | undefined;
  readonly right?: number | undefined;
  readonly rotation?: number | undefined;
}

// Un pallino in pixel del riquadro: la chiave delle colonne del grafico a punti di /europa
// («● Italia», «● UE-27»), nell'intestazione fuori dal disegno.
export interface EChartsGraphicCircle {
  readonly type: "circle";
  readonly id?: string | undefined;
  readonly silent?: boolean | undefined;
  readonly z?: number | undefined;
  readonly shape: { readonly cx: number; readonly cy: number; readonly r: number };
  readonly style: { readonly fill: string };
}

// Una fascia disegnata sotto le serie, in pixel del riquadro: la riga dell'Italia nella
// classifica di /europa, che deve prendere anche la colonna dei nomi, fuori dalla griglia.
export interface EChartsGraphicRect {
  readonly type: "rect";
  readonly silent?: boolean | undefined;
  readonly z?: number | undefined;
  readonly shape: { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly r?: number | undefined };
  readonly style: { readonly fill: string };
}

// ---------------------------------------------------------------------------
// Serie, punti e segni
// ---------------------------------------------------------------------------

// Un punto disegnato. value è null dove la fonte non pubblica: il grafico lascia il buco
// invece di unire due punti lontani con una retta.
export interface EChartsDataPoint {
  readonly value?: number | null | undefined;
  readonly flag?: string | undefined;
  readonly symbolSize?: number | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

// Un estremo di una linea di riferimento: verticale su un valore dell'asse orizzontale
// (il confine fra due governi), oppure orizzontale (lo zero, l'indice 2015 = 100).
export interface EChartsMarkLineItem {
  readonly xAxis?: number | null | undefined;
  readonly yAxis?: number | undefined;
  readonly lineStyle?: EChartsLineStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

// Un tratto fra due punti del grafico (il filo della nota su un salto, chart-theme.ts): lo stile sta sul
// primo estremo.
export interface EChartsMarkLineEnd {
  readonly coord: readonly [number, number];
  readonly lineStyle?: EChartsLineStyle | undefined;
}

export type EChartsMarkLineSegment = readonly [EChartsMarkLineEnd, EChartsMarkLineEnd];

export interface EChartsMarkLine<Datum = EChartsMarkLineItem> {
  readonly silent?: boolean | undefined;
  readonly symbol?: string | undefined;
  readonly z?: number | undefined;
  readonly label?: EChartsLabel | undefined;
  readonly lineStyle?: EChartsLineStyle | undefined;
  readonly data: readonly Datum[];
}

export interface EChartsMarkAreaBound {
  readonly name?: string | undefined;
  readonly xAxis?: number | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

export interface EChartsMarkArea {
  readonly silent?: boolean | undefined;
  readonly label?: EChartsLabel | undefined;
  readonly data: readonly (readonly [EChartsMarkAreaBound, EChartsMarkAreaBound])[];
}

export interface EChartsMarkPointItem {
  readonly coord: readonly [number, number];
  readonly symbol?: string | undefined;
  readonly symbolSize?: number | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

export interface EChartsMarkPoint {
  readonly data: readonly EChartsMarkPointItem[];
}

// Il flusso fra due nodi del diagramma sankey.
export interface EChartsSankeyLink {
  readonly source: string;
  readonly target: string;
  readonly value: number;
  readonly lineStyle?: { readonly color: string; readonly opacity: number } | undefined;
}

// Un punto di un grafico a dispersione su due assi di valori (il grafico a punti della spesa per
// funzione di /europa): la coppia [x, y] con il suo stile, quando il punto ne ha uno suo (vuoto se
// segnalato dalla fonte) o porta un'etichetta.
export interface EChartsScatterPoint {
  readonly value: readonly [number, number];
  readonly name?: string | undefined;
  readonly symbolSize?: number | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly label?: EChartsLabel | undefined;
}

// Un punto della serie può essere il valore nudo, il punto scritto per esteso o la coppia
// [istante, valore] delle serie sull'asse dei tempi.
export type EChartsSeriesDatum = EChartsDataPoint | EChartsScatterPoint | number | null | readonly (number | null | undefined)[];

export interface EChartsSeries {
  // L'id serve a ritrovare una serie per aggiornarla senza ridisegnare tutto il grafico.
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly type?: string | undefined;
  readonly stack?: string | undefined;
  readonly xAxisIndex?: number | undefined;
  readonly yAxisIndex?: number | undefined;
  readonly symbol?: string | undefined;
  readonly symbolSize?: number | undefined;
  readonly showSymbol?: boolean | undefined;
  readonly connectNulls?: boolean | undefined;
  readonly barWidth?: number | undefined;
  readonly barMaxWidth?: number | undefined;
  readonly barGap?: string | undefined;
  readonly barCategoryGap?: string | undefined;
  readonly z?: number | undefined;
  readonly cursor?: string | undefined;
  readonly silent?: boolean | undefined;
  readonly showBackground?: boolean | undefined;
  readonly backgroundStyle?: EChartsItemStyle | undefined;
  readonly emphasis?: { readonly disabled?: boolean | undefined; readonly focus?: string | undefined } | undefined;
  readonly itemStyle?: EChartsItemStyle | undefined;
  readonly lineStyle?: EChartsLineStyle | undefined;
  readonly areaStyle?: { readonly color: string; readonly origin?: number | undefined } | undefined;
  readonly label?: EChartsLabel | undefined;
  // Il nome scritto in fondo alla linea (le linee dei paesi, D22; le tre linee grigie del grafico
  // storico di /viaggio-di-un-euro) e come ECharts sposta le etichette che si sovrappongono: in
  // verticale, una sopra l'altra.
  readonly endLabel?: EChartsLabel | undefined;
  readonly labelLayout?: { readonly moveOverlap?: "shiftX" | "shiftY" | undefined; readonly hideOverlap?: boolean | undefined } | undefined;
  // Una serie può portare anche tratti fra due punti (il filo della nota su un salto).
  readonly markLine?: EChartsMarkLine<EChartsMarkLineItem | EChartsMarkLineSegment> | undefined;
  readonly markArea?: EChartsMarkArea | undefined;
  readonly markPoint?: EChartsMarkPoint | undefined;
  readonly data?: readonly EChartsSeriesDatum[] | undefined;
  // Solo per il diagramma sankey: i nodi stanno in data, i flussi qui.
  readonly links?: readonly EChartsSankeyLink[] | undefined;
  readonly left?: number | undefined;
  readonly right?: number | undefined;
  readonly top?: number | undefined;
  readonly bottom?: number | undefined;
  readonly nodeWidth?: number | undefined;
  readonly nodeGap?: number | undefined;
  readonly nodeAlign?: string | undefined;
  readonly layoutIterations?: number | undefined;
  readonly draggable?: boolean | undefined;
}

export interface EChartsOption {
  readonly animation?: boolean | undefined;
  readonly animationDuration?: number | undefined;
  readonly color?: readonly string[] | undefined;
  readonly title?: readonly EChartsTitle[] | undefined;
  readonly legend?: EChartsLegend | undefined;
  readonly grid?: EChartsGrid | readonly EChartsGrid[] | undefined;
  readonly tooltip?: EChartsTooltip | undefined;
  readonly axisPointer?: { readonly link: readonly { readonly xAxisIndex: string }[] } | undefined;
  readonly xAxis?: EChartsAxis | readonly EChartsAxis[] | undefined;
  readonly yAxis?: EChartsAxis | readonly EChartsAxis[] | undefined;
  readonly series?: readonly EChartsSeries[] | undefined;
  readonly graphic?: readonly (EChartsGraphicText | EChartsGraphicRect | EChartsGraphicCircle)[] | undefined;
}

// ---------------------------------------------------------------------------
// Quello che il grafico restituisce a chi lo interroga
// ---------------------------------------------------------------------------

// getOption() ridà la configurazione già fusa: serve solo ai controlli nel browser, che
// leggono il primo punto della prima serie.
export interface EChartsReadOption {
  readonly series: readonly { readonly data: readonly unknown[] }[];
}

// Il parametro che ECharts passa a chi ascolta il click. data è il dato appeso al tassello
// toccato: ogni pagina dichiara la propria forma quando crea il grafico (init<Datum>), e
// senza dichiararla non c'è nessun dato da leggere.
// I primi quattro campi sono dichiarati sempre presenti perché li leggono solo i grafici a
// serie (barre e tasselli), dove ci sono davvero. Su un click che non nasce da una serie (un
// testo libero, una linea di riferimento) ECharts ne manda meno: chi legge quei click legge
// data, non gli indici.
export interface EChartsClickParams<Datum = never> {
  readonly componentType: string;
  readonly seriesIndex: number;
  readonly dataIndex: number;
  readonly value: unknown;
  readonly data?: Datum | undefined;
}

// Il movimento del puntatore sull'asse: axesInfo dice su quale punto si è fermato.
export interface EChartsAxisPointerEvent {
  readonly axesInfo?: readonly { readonly value: number }[] | undefined;
}

// Il tooltip a "item" (un tassello): una serie sola.
export interface EChartsItemTooltipParams {
  readonly seriesIndex: number;
}

// Il tooltip ad "axis" su un asse di categorie: un elemento per serie, tutti sulla stessa
// categoria (l'anno). Sull'asse dei tempi axisValue è invece un istante in millisecondi, e
// quel formatter dichiara la propria forma dove viene scritto.
export interface EChartsAxisTooltipParams {
  readonly dataIndex: number;
  readonly axisValue: string;
}

// Lo strato di disegno sotto il grafico: raccoglie i click anche fuori dai tasselli, dove
// con barre da pochi pixel il bersaglio esatto non è centrabile col dito.
export interface EChartsZRenderMouseEvent {
  readonly offsetX: number;
  readonly offsetY: number;
  // L'evento del browser da cui nasce il click: un touchend per un tocco, un click per il mouse.
  readonly event?: Event;
}

export interface EChartsZRender {
  on(eventName: "click", handler: (event: EChartsZRenderMouseEvent) => void): void;
}

// I tre modi di indicare a ECharts rispetto a che cosa convertire un pixel.
export interface EChartsSeriesFinder {
  readonly seriesIndex: number;
}

export interface EChartsAxisFinder {
  readonly xAxisIndex: number;
}

export interface EChartsGridFinder {
  readonly gridIndex: number;
}

// La conversione rispetto all'asse dei valori: dove cade in verticale un numero della serie.
export interface EChartsYAxisFinder {
  readonly yAxisIndex: number;
}

// setOption fonde la nuova configurazione con quella già disegnata; notMerge la sostituisce.
export interface EChartsUpdateOptions {
  readonly notMerge: boolean;
}

export interface EChartsInstance<Datum = never> {
  setOption(option: EChartsOption, updates?: boolean | EChartsUpdateOptions): void;
  getOption(): EChartsReadOption;
  on(eventName: "click", handler: (params: EChartsClickParams<Datum>) => void): void;
  on(eventName: "updateAxisPointer", handler: (event: EChartsAxisPointerEvent) => void): void;
  getZr(): EChartsZRender;
  dispatchAction(payload: Readonly<Record<string, unknown>>): void;
  containPixel(finder: EChartsGridFinder, point: readonly [number, number]): boolean;
  convertToPixel(finder: EChartsAxisFinder | EChartsYAxisFinder, value: number): number;
  // Su una griglia cartesiana la conversione ridà sempre la coppia [x, y], o null se il punto
  // cade fuori; rispetto a un asse solo ridà la coordinata su quell'asse.
  convertFromPixel(finder: EChartsSeriesFinder, point: readonly [number, number]): readonly [number, number] | null;
  convertFromPixel(finder: EChartsAxisFinder, value: number): number;
  getWidth(): number;
  getHeight(): number;
  clear(): void;
  resize(): void;
  dispose(): void;
}

export interface EChartsInitOptions {
  readonly renderer: string;
}

export interface EChartsLike {
  init<Datum = never>(container: HTMLElement, theme: null, options: EChartsInitOptions): EChartsInstance<Datum>;
  getInstanceByDom<Datum = never>(container: Element): EChartsInstance<Datum> | undefined;
}

function isEChartsLike(value: unknown): value is EChartsLike {
  if (typeof value !== "object" || value === null) return false;
  if (!("init" in value) || !("getInstanceByDom" in value)) return false;
  return typeof value.init === "function" && typeof value.getInstanceByDom === "function";
}

// La libreria è un file statico caricato con un <script> classico: se non è arrivata (rete
// lenta, blocco del browser, o semplicemente non ancora) i grafici non si disegnano e il resto
// della pagina resta leggibile. Per questo qui si restituisce null invece di fermare tutto: chi
// chiama aspetta echartsReady() oppure scrive il proprio "grafico non disponibile" e va avanti.
export function echartsLibrary(): EChartsLike | null {
  const library: unknown = window.echarts;
  return isEChartsLike(library) ? library : null;
}

// La versione della libreria vendorizzata, ripetuta nell'indirizzo: /vendor/* parte con una cache
// di un anno (vercel.json, immutable), quindi un file nuovo deve avere un indirizzo nuovo. Il
// ?v= delle pagine non c'entra: cambia a ogni modifica del sito, la libreria quasi mai.
// test/perf-budget.test.ts controlla che il numero sia quello scritto dentro echarts.min.js.
export const ECHARTS_VERSION = "6.1.0";
export const ECHARTS_SRC = `/vendor/echarts.min.js?echarts=${ECHARTS_VERSION}`;

// ECharts pesa 370 KB compressi, più di tutto il resto della pagina. Prima arrivava con un
// <script defer> nella testata e app.js partiva solo dopo averla eseguita: sul telefono la
// richiesta dei dati aspettava la libreria anche sulle pagine che al caricamento non disegnano
// nessun grafico. Ora la pagina non la esegue: il primo grafico che si monta chiama questa
// funzione, che aggiunge lo <script> una volta sola e risolve quando la libreria è pronta (null
// se il file non arriva). Le pagine con un grafico all'apertura la precaricano nella testata, a
// priorità bassa (scripts/build-preloads.ts): lo <script> aggiunto qui ha lo stesso indirizzo e
// nessun crossorigin, quindi riusa il file già in arrivo invece di scaricarlo di nuovo. Il "già chiesto" sta nel DOM, sull'attributo data-echarts dello script,
// non in una variabile di modulo: due chiamate ritrovano lo stesso elemento.
export function echartsReady(): Promise<EChartsLike | null> {
  const ready = echartsLibrary();
  if (ready) return Promise.resolve(ready);
  const found = document.querySelector("script[data-echarts]");
  const script = found instanceof HTMLScriptElement ? found : document.createElement("script");
  const state = script.dataset["echarts"];
  if (state === "failed" || state === "loaded") return Promise.resolve(echartsLibrary());
  const settled = new Promise<EChartsLike | null>(resolve => {
    script.addEventListener(
      "load",
      () => {
        script.dataset["echarts"] = "loaded";
        resolve(echartsLibrary());
      },
      { once: true }
    );
    script.addEventListener(
      "error",
      () => {
        script.dataset["echarts"] = "failed";
        resolve(null);
      },
      { once: true }
    );
  });
  if (!found) {
    script.dataset["echarts"] = "loading";
    script.src = ECHARTS_SRC;
    document.head.append(script);
  }
  return settled;
}

// La libreria è stata chiesta e non è arrivata: chi scrive «grafico non disponibile» al posto del
// disegno lo fa solo allora, non mentre il file sta ancora arrivando.
export function echartsFailed(): boolean {
  const script = document.querySelector("script[data-echarts]");
  return script instanceof HTMLScriptElement && script.dataset["echarts"] === "failed";
}

// Il ripiego dei grafici montati prima che la libreria arrivi: la stessa chiamata si rifà appena
// echartsReady() risolve, se il contenitore è ancora nella pagina (un ridisegno della scheda può
// averlo sostituito nel frattempo, e il grafico vale per il nodo nuovo). Più chiamate in attesa
// si rifanno nell'ordine in cui sono arrivate, quindi vince l'ultimo stato chiesto.
export function drawWhenEchartsArrives(container: Element, draw: () => void): void {
  void echartsReady().then(library => {
    if (library && container.isConnected) draw();
  });
}
