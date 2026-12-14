// Il tema dei grafici: l'unico posto in cui si decide come appare un grafico del sito. Testi,
// tooltip, assi, griglia, linee, punti, barre, linee di riferimento e fasce nascono qui, dalla
// tavolozza di theme.ts e dalla geometria del blocco :root di styles.css (--chart-*). Le pagine
// descrivono i dati e scelgono un ruolo ("la linea dell'Italia", "il punto scelto"), mai un numero
// o un colore.
//
// Prima ogni modulo si scriveva i suoi valori e le pagine erano scivolate l'una dall'altra: la
// classifica di /europa, il sankey della home e le barre delle regioni scrivevano nel carattere di
// ripiego del browser, a 12,5, 13 e 15px; il tooltip di /europa restava bianco nel tema scuro;
// /regioni animava le barre e disegnava la legenda dentro la tela; le linee andavano da 2 a 3px e i
// punti da 4 a 12. test/chart-theme.test.ts tiene la regola: fuori da qui nessun modulo scrive più
// una dimensione di carattere, un peso, uno spessore, una misura di punto o un raggio.
//
// Il modulo è puro: riceve la tavolozza come argomento e a tempo di esecuzione importa solo
// errors.ts. Serve perché un modulo che arriva anche in Node lo può importare staticamente, mentre
// theme.ts, che legge il DOM, lì non si carica.

import { assertNever, must } from "./errors.ts";
import type { Theme } from "./theme.ts";
import type {
  EChartsAxis,
  EChartsGrid,
  EChartsItemStyle,
  EChartsLabel,
  EChartsLineStyle,
  EChartsMarkLine,
  EChartsMarkLineItem,
  EChartsMarkLineSegment,
  EChartsMarkPointItem,
  EChartsTooltip
} from "./echarts.ts";

// I pesi dentro i grafici. Titillium ha 400, 600 e 700; Roboto Mono solo 400 e 500: un peso
// diverso il browser lo simulerebbe ingrossando le lettere (era successo con l'800 dei nomi dei
// governi su /lavoro). Le colonne di valori sono in Titillium, quindi 600.
const WEIGHT = { name: 600, strong: 700, number: 400, column: 600 } as const;

// Il filo del fondo intorno a un testo che sta sopra le linee: il nome di un governo sopra la sua
// fascia, il numero accanto al punto scelto. Senza, una linea passa dentro le cifre.
const HALO = 3;

// La linea di riferimento: un tratteggio da 2px sopra un alone del fondo da 6px, così il grigio
// resta leggibile anche dove passa sopra una barra scura.
const REFERENCE = { halo: 6, line: 2, z: 6 } as const;

// Un'interruzione di serie: tratteggio sottile e smorzato nel colore della previsione, perché dice
// "qui la serie cambia", non è un dato.
const SERIES_BREAK = { width: 1.5, opacity: 0.6 } as const;

// Le linee di struttura (lo zero, il confine fra due governi) sono il tratto più sottile.
const STRUCTURE_WIDTH = 1;

// Il filo fra un tassello e l'altro della barra a tasselli.
const TILE_SEAM = 1;

// Lo spazio fra il punto di una nota sul grafico e il suo testo.
const NOTE_GAP = 6;

// Oltre questo numero di punti, su un grafico più stretto di --chart-band-names, i punti dei paesi
// scendono di un pixel: altrimenti a 390px si toccano.
const DENSE_POINTS = 25;

// ---------------------------------------------------------------------------
// Il testo
// ---------------------------------------------------------------------------

// Un testo dentro il grafico: sempre a --chart-font-size (12px). Va bene per le etichette, per le
// tacche degli assi, per i pezzi di un'etichetta scritta a blocchi (rich) e per i titoli.
export interface ChartFont {
  readonly color: string;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: number;
}

// I nomi (paesi, regioni, voci, fasce, titoli dei pannelli) in Titillium: 600, e 700 per il
// soggetto, cioè l'Italia, la voce scelta, l'etichetta che il grafico vuole far leggere per prima.
export function chartName(theme: Theme, strong = false, color: string = theme.ink): ChartFont {
  return { color, fontFamily: theme.fontSans, fontSize: theme.chart.fontSize, fontWeight: strong ? WEIGHT.strong : WEIGHT.name };
}

// I numeri, tutti in Titillium: 400 sulle tacche degli assi, 600 nelle colonne di valori accanto
// alle barre e nella cifra sotto un nome. Le cifre di Titillium hanno già tutte la stessa larghezza
// (6,72px a 12px, cifre tabellari), quindi una colonna resta allineata e la virgola resta stretta.
// Le tacche erano in Roboto Mono, dove la virgola prende una casella intera come una cifra: «22,5»
// si leggeva «22 , 5», e «400 mld» prendeva 58px di margine a 390px (ottobre 2026, «Grafici più
// puliti»).
export function chartNumber(theme: Theme, column = false, color: string = column ? theme.ink : theme.axisText): ChartFont {
  return { color, fontFamily: theme.fontSans, fontSize: theme.chart.fontSize, fontWeight: column ? WEIGHT.column : WEIGHT.number };
}

// Lo stesso testo scritto come il `font` di una tela o di un testo libero di ECharts: serve dove la
// libreria vuole la scorciatoia (i nomi dei governi ruotati) e per misurare quanto è largo un nome.
export function canvasFont(theme: Theme, strong = false): string {
  return `${strong ? WEIGHT.strong : WEIGHT.name} ${theme.chart.fontSize}px ${theme.fontSans}`;
}

// Il carattere delle tacche degli assi (axisTicks) nella stessa scorciatoia: serve a misurare
// quanto è larga l'etichetta più lunga di un asse quando il margine non lo calcola ECharts.
export function canvasTickFont(theme: Theme): string {
  return `${WEIGHT.number} ${theme.chart.fontSize}px ${theme.fontSans}`;
}

// Quanto è larga una tacca scritta in Titillium, senza tela: le cifre sono tabellari (0,56 em),
// virgola, punto e spazio stretti. Serve dove la larghezza va decisa prima che ECharts disegni (il
// posto dell'unità sopra la tacca più alta, la distanza fra due anni sull'asse) e anche in Node,
// dove una tela non c'è.
const DIGIT_EM = 0.56;
const NARROW_EM = 0.25;

export function tickTextWidth(theme: Theme, text: string): number {
  let em = 0;
  for (const char of text) em += /[.,\s]/.test(char) ? NARROW_EM : DIGIT_EM;
  return em * theme.chart.fontSize;
}

// La pastiglia sotto un'etichetta che sta sopra le barre (il valore di una barra, il nome di una
// linea di riferimento): fondo della scheda, raggio del sito.
export interface LabelChip {
  readonly backgroundColor: string;
  readonly padding: readonly number[];
  readonly borderRadius: number;
}

export function labelChip(theme: Theme): LabelChip {
  return { backgroundColor: theme.card, padding: [1, 4], borderRadius: theme.chart.radius };
}

// Il filo intorno a un testo che sta sopra una linea: del colore del fondo su cui sta il testo.
export interface TextHalo {
  readonly textBorderColor: string;
  readonly textBorderWidth: number;
}

export function textHalo(theme: Theme, color: string = theme.card): TextHalo {
  return { textBorderColor: color, textBorderWidth: HALO };
}

// Un testo libero di ECharts (graphic) nel carattere di un testo del grafico: graphic chiama il
// colore riempimento. Serve alle scritte fuori dal disegno (le colonne dei valori di /europa).
export interface GraphicFont {
  readonly fill: string;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: number;
}

export function graphicFont(font: ChartFont): GraphicFont {
  return { fill: font.color, fontFamily: font.fontFamily, fontSize: font.fontSize, fontWeight: font.fontWeight };
}

// Lo stesso filo per un testo libero di ECharts (graphic), che lo chiama tratto.
export interface GraphicHalo {
  readonly stroke: string;
  readonly lineWidth: number;
}

export function graphicHalo(color: string): GraphicHalo {
  return { stroke: color, lineWidth: HALO };
}

// ---------------------------------------------------------------------------
// Assi, griglia, tooltip
// ---------------------------------------------------------------------------

// Le tacche degli assi: numeri e anni, in Titillium 400 nel grigio degli assi. Sui pannelli scuri
// il grigio chiaro dei pannelli.
export function axisTicks(theme: Theme, dark = false): ChartFont {
  return chartNumber(theme, false, dark ? theme.onDarkAxis : theme.axisText);
}

// Un tratto con il solo colore: la linea di un asse, le linee della griglia. show dice se si
// disegna: la linea dell'asse no, mai (la riga della griglia sullo zero fa già da base).
export interface ChartStroke {
  readonly show: boolean;
  readonly lineStyle: EChartsLineStyle;
}

// La linea collega le tacche alla scala: i numeri non restano sospesi sotto il grafico.
export function axisLine(theme: Theme, dark = false): ChartStroke {
  return { show: true, lineStyle: { color: dark ? theme.onDarkAxisLine : theme.axisLine } };
}

// Le righe della griglia: 1px nel colore --grid, chiaro. Il loro numero lo decide valueScale (3 o 4).
export interface GridStroke extends ChartStroke {
  readonly showMaxLine: boolean;
}

export function gridLines(theme: Theme, dark = false, maxLine = true): GridStroke {
  return { show: true, showMaxLine: maxLine, lineStyle: { color: dark ? theme.onDarkGrid : theme.grid } };
}

// ---------------------------------------------------------------------------
// La scala dell'asse dei valori, l'unità in cima, gli anni
// ---------------------------------------------------------------------------

// La scala di un asse dei valori: dove comincia, dove finisce, ogni quanto una riga della griglia.
export interface AxisScale {
  readonly min: number;
  readonly max: number;
  readonly interval: number;
  // La tacca più alta scritta: sopra di lei sta l'unità.
  readonly top: number;
  // Vero quando il massimo cade su una tacca (l'asse dei punti di /europa, da 0 a 30): allora la
  // riga e il numero del massimo si disegnano.
  readonly maxIsTick: boolean;
}

// Fino a dove sale l'asse sopra il dato più alto di una serie: il 6% dell'escursione, così l'ultimo
// punto e la sua etichetta non toccano il bordo. "tick" è l'altra regola, per gli assi che finiscono
// su una tacca (il grafico a punti di /europa).
export type ScaleTop = "headroom" | "tick";
const HEADROOM = 0.06;

// La riga dell'unità sopra la tacca più alta (l'interlinea dell'etichetta a tre righe), e quanto
// vicino alla linea di base dell'unità una linea del grafico la copre: mezza riga di testo e mezzo
// tratto.
const UNIT_LINE = 14;
const UNIT_CLEAR = 9;

// Lo spazio sotto la linea di base del testo a 12px (la discesa di Titillium con la sua interlinea):
// serve a trasformare «la linea di base sta 12px sopra il centro del punto» nella distanza fra il
// punto e il riquadro dell'etichetta, che è quella che ECharts chiede (e dove cade il centro di un'etichetta).
const TEXT_DESCENT = 3;
const TEXT_ASCENT = 11;

// I passi tondi: 1, 2, 2,5 e 5 per una potenza di dieci.
const ROUND_STEPS = [1, 2, 2.5, 5] as const;

// Le righe della griglia, con lo zero: 3 o 4.
const GRID_LINES = { least: 3, most: 4 } as const;

// La scala di un asse: il passo è il numero tondo più vicino a un terzo dell'escursione, fra quelli
// che danno 3 o 4 righe (lo zero compreso). Con zeroBased l'asse parte da zero (gli importi, le
// quote); altrimenti dal multiplo del passo sotto il valore più basso (i tassi, gli indici). Prima
// ECharts sceglieva da sé e sulle schede del telefono le righe erano cinque o sei, con l'unità
// ripetuta su ognuna. clear è un valore che la tacca più alta deve superare: quello della linea dove
// passa sotto l'unità (seriesScale), così l'unità non si scrive sopra la linea.
export function valueScale(low: number, high: number, zeroBased = true, top: ScaleTop = "headroom", clear?: number): AxisScale {
  const lo = zeroBased ? Math.min(0, low) : low;
  const hi = zeroBased ? Math.max(0, high) : high;
  const span = hi - lo || Math.abs(hi) || 1;
  const padded = { lo: zeroBased && lo >= 0 ? lo : lo - (zeroBased ? 0 : HEADROOM * span), hi: hi + HEADROOM * span };
  const target = (top === "tick" ? hi - lo || span : padded.hi - padded.lo) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const candidates = [magnitude / 10, magnitude, magnitude * 10].flatMap(power => ROUND_STEPS.map(step => step * power));
  const scaleFor = (interval: number): AxisScale => {
    const min = zeroBased && lo >= 0 ? 0 : Math.floor((top === "tick" ? lo : padded.lo) / interval) * interval;
    const natural = top === "tick" ? Math.ceil(hi / interval) * interval : padded.hi;
    const rawMax = clear !== undefined && Math.floor(natural / interval + 1e-9) * interval < clear ? Math.ceil(clear / interval) * interval : natural;
    const topTick = Math.floor(rawMax / interval + 1e-9) * interval;
    const maxIsTick = top === "tick" || Math.abs(rawMax - topTick) < interval * 1e-6;
    return { min, max: rawMax, interval, top: topTick, maxIsTick };
  };
  const lines = (scale: AxisScale): number => Math.round((scale.top - scale.min) / scale.interval) + 1;
  const fitting = candidates.map(scaleFor).filter(scale => lines(scale) >= GRID_LINES.least && lines(scale) <= GRID_LINES.most);
  const pool = fitting.length ? fitting : candidates.map(scaleFor);
  return pool.reduce((best, scale) => (Math.abs(scale.interval - target) < Math.abs(best.interval - target) ? scale : best));
}

// La scala di una serie nel tempo, con l'unità che non finisce sopra la linea: se nei primi punti
// (quelli che stanno sotto l'unità, a sinistra) la linea passa all'altezza della riga dell'unità, la
// tacca più alta sale sopra quei punti. Sull'indice di Gini (da 32 a 35, asse fino a 37) «indice»
// cadeva proprio sulla linea; con l'asse a 0, 20, 40 resta sopra. series sono i valori della linea in
// ordine (null dove manca l'anno), extra gli altri valori disegnati (la serie di contesto); plot è
// il riquadro del disegno stimato in pixel.
export interface PlotSize {
  readonly width: number;
  readonly height: number;
}

export function seriesScale(
  theme: Theme,
  series: readonly (number | null)[],
  extra: readonly number[],
  zeroBased: boolean,
  axis: ValueAxisFormat,
  plot: PlotSize,
  firstLabel = true
): AxisScale {
  const values = [...series.filter((value): value is number => value !== null && Number.isFinite(value)), ...extra];
  if (!values.length) return valueScale(0, 1, zeroBased);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const scale = valueScale(low, high, zeroBased);
  if (!axis.unit || plot.height <= 0) return scale;
  const left = Math.max(tickTextWidth(theme, axis.tick(scale.min)), tickTextWidth(theme, axis.tick(scale.top))) + theme.chart.labelGap;
  const unitEnd = tickTextWidth(theme, axis.unit) + HALO;
  const y = (value: number): number => ((scale.max - value) / (scale.max - scale.min || 1)) * plot.height;
  const unitY = y(scale.top) - UNIT_LINE;
  const last = Math.max(1, series.length - 1);
  const under = series.filter(
    (value, index): value is number =>
      value !== null && Number.isFinite(value) && left + (index / last) * plot.width < unitEnd && Math.abs(y(value) - unitY) < UNIT_CLEAR
  );
  // Il primo valore scritto sotto il suo punto (firstValueLabel) comincia dove comincia la linea, cioè
  // sotto l'unità quando l'unità è più larga delle tacche: anche lui non deve finirci sopra.
  const firstIndex = series.findIndex(value => value !== null && Number.isFinite(value));
  const first = series[firstIndex];
  const labelCenter = first == null ? null : y(first) + theme.chart.labelBelow - TEXT_ASCENT / 2;
  if (firstLabel && first != null && labelCenter !== null && left + (firstIndex / last) * plot.width < unitEnd && Math.abs(labelCenter - unitY) < UNIT_LINE)
    under.push(first);
  return under.length ? valueScale(low, high, zeroBased, "headroom", Math.max(...under)) : scale;
}

// Dove sta l'unità scritta in cima all'asse, in pixel del disegno (zero al bordo sinistro e in alto
// del disegno, negativo a sinistra, nella colonna delle tacche): serve a chi scrive un'etichetta vicino
// (il punto scelto sul primo anno) per non coprirla. null se l'asse non ha unità.
export interface UnitBox {
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export function unitBox(theme: Theme, scale: AxisScale, axis: ValueAxisFormat, plot: PlotSize): UnitBox | null {
  if (!axis.unit) return null;
  const left = Math.max(tickTextWidth(theme, axis.tick(scale.min)), tickTextWidth(theme, axis.tick(scale.top))) + theme.chart.labelGap;
  const center = ((scale.max - scale.top) / (scale.max - scale.min || 1)) * plot.height - UNIT_LINE;
  return { right: tickTextWidth(theme, axis.unit) + HALO - left, top: center - UNIT_LINE / 2, bottom: center + UNIT_LINE / 2 };
}

// L'unità scritta una volta sola, in cima all'asse dei valori («mld €», «% del PIL»): sopra la tacca
// più alta, allineata a sinistra con il suo numero, sulla riga di testo prima di lei. La tacca più
// alta diventa un'etichetta di tre righe (unità, numero, una riga vuota) così il numero resta
// centrato sulla sua riga della griglia come gli altri; la riga dell'unità è larga quanto il numero,
// quindi non allarga il margine (con «% del PIL» su ogni tacca il margine era di 58px a 390px).
// Le altre tacche sono numeri nudi. L'unità sporge verso il disegno: dove la linea passa lì sopra
// (un indice che parte alto) la stacca il filo del fondo, come ogni testo sopra una linea.
export interface UnitAxisLabel {
  readonly formatter: (value: number) => string;
  readonly rich: Readonly<Record<string, ChartFont & Partial<TextHalo> & { readonly lineHeight: number; readonly width?: number; readonly align?: string }>>;
}

export function unitAxisLabel(theme: Theme, scale: AxisScale, unit: string, tick: (value: number) => string, dark = false): UnitAxisLabel {
  const font = axisTicks(theme, dark);
  const near = (value: number): boolean => Math.abs(value - scale.top) < scale.interval * 1e-6;
  return {
    formatter: (value: number): string => (unit && near(value) ? `{unit|${unit}}\n{tick|${tick(value)}}\n{tick|}` : tick(value)),
    rich: {
      unit: {
        ...font,
        ...textHalo(theme, dark ? theme.surfaceDark : theme.card),
        lineHeight: UNIT_LINE,
        width: Math.max(tickTextWidth(theme, tick(scale.min)), tickTextWidth(theme, tick(scale.top))),
        align: "left"
      },
      tick: { ...font, lineHeight: UNIT_LINE }
    }
  };
}

// Come un grafico scrive i suoi numeri: l'unità in cima all'asse, le tacche (numeri nudi, interi
// quando lo sono: «0 100 200 300») e la cifra scritta sulla linea (nuda, col suo decimale: «350,4»).
export interface ValueAxisFormat {
  readonly unit: string;
  readonly tick: (value: number) => string;
  readonly value: (value: number) => string;
}

// L'asse dei valori di una serie nel tempo, intero: scala, numeri nudi con l'unità in cima, 3 o 4
// righe chiare, linea d’asse e tacche. Chi lo usa passa solo la scala, l’unità e come
// scrivere un numero.
export interface ValueAxisOptions {
  readonly unit: string;
  readonly tick: (value: number) => string;
  readonly dark?: boolean;
}

export function valueAxis(theme: Theme, scale: AxisScale, { unit, tick, dark = false }: ValueAxisOptions): EChartsAxis {
  const label = unitAxisLabel(theme, scale, unit, tick, dark);
  return {
    type: "value",
    min: scale.min,
    max: scale.max,
    interval: scale.interval,
    axisLine: axisLine(theme, dark),
    axisTick: { show: true },
    axisLabel: { ...axisTicks(theme, dark), margin: theme.chart.labelGap, showMaxLabel: scale.maxIsTick, formatter: label.formatter, rich: label.rich },
    splitLine: gridLines(theme, dark, scale.maxIsTick)
  };
}

// Gli anni sotto una serie nel tempo: il primo, i decenni tondi, l'ultimo (sul computer, da
// --chart-wide in su, anche i mezzi decenni). Un anno tondo cede il posto se resterebbe a meno di
// --chart-label-gap (8px) da un'etichetta vicina: sul telefono il 2020 lascia il posto al 2024. Il
// primo anno è allineato a sinistra, l'ultimo a destra, gli altri centrati sul loro punto.
// positions sono le frazioni dell'asse (0 il primo punto, 1 l'ultimo) degli anni candidati, in
// ordine; width è la larghezza del disegno in pixel. Torna gli indici di positions da scrivere.
export interface YearCandidate {
  readonly year: number;
  readonly at: number;
}

// I nomi in fondo alle linee («Pagato», «Autorizzato») e lo spazio che prendono a destra della tela:
// circa 7px per carattere a 12px più lo stacco dalla linea. Su una tela più stretta di --chart-narrow
// non ci stanno: a 390px «Autorizzato» prendeva 91px dei 260 della tela e il disegno restava largo
// metà. Lì i nomi vanno nella legenda HTML sopra il grafico (inKey) e lo spazio a destra è zero.
export interface EndNames {
  readonly inKey: boolean;
  readonly room: number;
}

export function endNames(theme: Theme, names: readonly string[], width: number): EndNames {
  if (!names.length) return { inKey: false, room: 0 };
  if (width < theme.chart.narrow) return { inKey: true, room: 0 };
  return { inKey: false, room: Math.max(...names.map(name => name.length)) * 7 + 14 };
}

export function yearLabels(theme: Theme, candidates: readonly YearCandidate[], width: number): ReadonlySet<number> {
  const shown = new Set<number>();
  const count = candidates.length;
  if (count === 0) return shown;
  const step = width >= theme.chart.wide ? 5 : 10;
  const gap = theme.chart.labelGap;
  const box = (index: number): readonly [number, number] => {
    const candidate = must(candidates[index], "anno candidato");
    const x = candidate.at * width;
    const w = tickTextWidth(theme, String(candidate.year));
    if (index === 0) return [x, x + w];
    if (index === count - 1) return [x - w, x];
    return [x - w / 2, x + w / 2];
  };
  shown.add(0);
  if (count === 1) return shown;
  // Una tela non ancora disposta (larghezza zero): il primo e l'ultimo anno, finché non si misura.
  if (width <= 0) return shown.add(count - 1);
  const last = box(count - 1);
  let previous = box(0);
  // Un anno tondo per decennio: per i dati trimestrali il primo trimestre di quell'anno.
  let lastRound: number | null = null;
  for (let index = 1; index < count - 1; index += 1) {
    const year = must(candidates[index], "anno candidato").year;
    if (year % step !== 0 || year === lastRound || year === candidates[0]?.year || year === candidates[count - 1]?.year) continue;
    lastRound = year;
    const [start, end] = box(index);
    if (start - previous[1] < gap || last[0] - end < gap) continue;
    shown.add(index);
    previous = [start, end];
  }
  if (last[0] - box(0)[1] >= gap || count === 2) shown.add(count - 1);
  return shown;
}

// L'etichetta degli anni: le tacche, con il primo anno allineato a sinistra e l'ultimo a destra,
// così stanno dentro la tela senza rubare margine al disegno.
export interface YearAxisLabel extends ChartFont {
  readonly margin: number;
  readonly alignMinLabel: string;
  readonly alignMaxLabel: string;
  readonly showMinLabel: boolean;
  readonly showMaxLabel: boolean;
}

export function yearAxisLabel(theme: Theme, dark = false): YearAxisLabel {
  return { ...axisTicks(theme, dark), margin: theme.chart.labelGap, alignMinLabel: "left", alignMaxLabel: "right", showMinLabel: true, showMaxLabel: true };
}

// ---------------------------------------------------------------------------
// Il primo valore e il punto scelto, scritti sulla linea
// ---------------------------------------------------------------------------

export type LabelAlign = "left" | "right" | "center";

// Il primo valore della serie, scritto sotto il suo punto (la linea di base a --chart-label-below,
// 18px, dal centro): Titillium 600 nel grigio degli assi, sul filo del fondo. Il punto non si
// disegna: la cifra basta. above la porta sopra il punto (a --chart-label-above), quando sotto non
// c'è posto prima degli anni.
export function firstValueLabel(theme: Theme, text: string, dark = false, align: LabelAlign = "left", above = false): EChartsLabel {
  return {
    show: true,
    position: above ? "top" : "bottom",
    distance: above ? theme.chart.labelAbove - TEXT_DESCENT : theme.chart.labelBelow - TEXT_ASCENT,
    align,
    ...chartName(theme, false, dark ? theme.onDarkAxis : theme.axisText),
    ...textHalo(theme, dark ? theme.surfaceDark : theme.card),
    formatter: () => text
  };
}

// L'etichetta del punto scelto («2024 · 350,4»): Titillium 700 in inchiostro, la linea di base a
// --chart-label-above (12px) sopra il centro del punto; sotto il punto quando sopra c'è il nome di
// una fascia (gli anni di previsione). Vicino ai bordi si allinea verso l'interno.
export function pickedLabel(theme: Theme, text: string, align: LabelAlign, below = false, dark = false): EChartsLabel {
  return {
    show: true,
    position: below ? "bottom" : "top",
    distance: below ? theme.chart.labelBelow - TEXT_ASCENT : theme.chart.labelAbove - theme.chart.pointSelected / 2 - TEXT_DESCENT,
    align,
    ...chartName(theme, true, dark ? theme.onDark : theme.ink),
    ...textHalo(theme, dark ? theme.surfaceDark : theme.card),
    formatter: () => text
  };
}

// Da che parte allineare un'etichetta sopra un punto: verso il centro vicino ai bordi.
export function labelAlign(position: number): LabelAlign {
  return position > 0.66 ? "right" : position < 0.34 ? "left" : "center";
}

// I margini del disegno dentro il riquadro, con le etichette degli assi comprese. Una pagina
// cambia un margine solo quando deve far posto a qualcosa (i nomi dei governi in alto, la colonna
// delle posizioni a sinistra), e lo dice passando quel margine.
export function chartGrid(theme: Theme, override: EChartsGrid = {}): EChartsGrid {
  const { inset } = theme.chart;
  return { left: inset.left, right: inset.right, top: inset.top, bottom: inset.bottom, containLabel: true, ...override };
}

export type TooltipTrigger = "axis" | "item";

// Il tooltip del sito, uno solo: fondo della scheda, filo grigio, raggio del sito, ombra media,
// Titillium 12px. "axis" per le serie nel tempo, con il cursore verticale grigio (chiaro sui
// pannelli scuri); "item" per barre, tasselli e nodi. Chi lo usa aggiunge solo il formatter.
export function chartTooltip(theme: Theme, trigger: TooltipTrigger, dark = false): EChartsTooltip {
  return {
    trigger,
    triggerOn: "mousemove|click",
    confine: true,
    axisPointer: trigger === "axis" ? { type: "line", lineStyle: { color: dark ? theme.pointerInverse : theme.pointer, width: 1 } } : undefined,
    backgroundColor: theme.card,
    borderColor: theme.axisLine,
    borderWidth: 1,
    borderRadius: theme.chart.radius,
    padding: [8, 12],
    extraCssText: `box-shadow: ${theme.elevationMedium};`,
    textStyle: { color: theme.ink, fontSize: theme.chart.fontSize, fontFamily: theme.fontSans }
  };
}

// ---------------------------------------------------------------------------
// Linee e punti
// ---------------------------------------------------------------------------

// Tre spessori. "series": la serie del grafico, o più misure alla pari (occupati, disoccupati,
// inattivi). "focus": l'Italia fra altri paesi, la più spessa. "peer": gli altri paesi, gli
// aggregati, i governi non scelti. "context": tutti gli altri Stati sotto l'Italia, sottili e chiari
// (le serie storiche di /europa): fanno da sfondo, non si leggono una per una.
export type LineRole = "series" | "focus" | "peer" | "context";

export function lineWidth(theme: Theme, role: LineRole): number {
  switch (role) {
    case "series":
      return theme.chart.line;
    case "focus":
      return theme.chart.lineFocus;
    case "peer":
      return theme.chart.linePeer;
    case "context":
      return theme.chart.lineContext;
    default:
      return assertNever(role, "spessore di una linea");
  }
}

// Il tratto dice che cosa è la linea: pieno per i dati e la struttura, tratteggiato per un
// aggregato o un riferimento, punteggiato per l'area euro.
export type LineDash = "solid" | "dashed" | "dotted";

// Le linee piene hanno giunti e fine tondi (la tavola «Grafici più puliti»: la linea finisce morbida
// sull'ultimo punto, e i gomiti dei trimestri non fanno spigoli); tratteggi e puntini restano dritti,
// o i trattini si gonfierebbero in pillole.
export function chartLine(theme: Theme, color: string, role: LineRole = "series", dash: LineDash = "solid"): EChartsLineStyle {
  const line = { color, width: lineWidth(theme, role), type: dash };
  return dash === "solid" ? { ...line, cap: "round", join: "round" } : line;
}

// Quattro misure di punto: il punto di una serie, il punto scelto (o quello da guardare, come
// l'ultimo anno di una scheda), i punti dell'Italia e quelli degli altri paesi. Sui grafici densi
// i punti dei paesi scendono di un pixel. "quiet" è un punto qualunque della linea nella scheda
// leggera (D38): non si disegna, si disegnano solo il punto scelto e quelli che dicono qualcosa
// (previsione, interruzione).
export type PointRole = "series" | "selected" | "focus" | "peer" | "quiet";

export function pointSize(theme: Theme, role: PointRole, dense = false): number {
  const shrink = dense ? 1 : 0;
  switch (role) {
    case "series":
      return theme.chart.point;
    case "selected":
      return theme.chart.pointSelected;
    case "focus":
      return theme.chart.pointFocus - shrink;
    case "peer":
      return theme.chart.pointPeer - shrink;
    case "quiet":
      return 0;
    default:
      return assertNever(role, "misura di un punto");
  }
}

// Un grafico è denso quando ha più di 25 punti per serie e meno di --chart-band-names di larghezza.
export function denseSeries(theme: Theme, points: number, width: number): boolean {
  return points > DENSE_POINTS && width > 0 && width < theme.chart.bandNames;
}

// Il punto scelto: pieno nel colore della selezione, con un filo del fondo che lo stacca dalla
// linea. Sui pannelli scuri è chiaro, con un filo del pannello.
export function selectedPoint(theme: Theme, dark = false): EChartsItemStyle {
  return dark
    ? { color: theme.selectedInverse, borderColor: theme.surfaceDark, borderWidth: theme.chart.ring }
    : { color: theme.selected, borderColor: theme.selectedRing, borderWidth: theme.chart.ring };
}

// Il punto da guardare di una serie colorata (le entrate, le spese): del colore della sua linea,
// con lo stesso filo del fondo del punto scelto.
export function markedPoint(theme: Theme, color: string): EChartsItemStyle {
  return { color, borderColor: theme.card, borderWidth: theme.chart.ring };
}

// La nota su un salto della serie (src/site/chart-notes.ts, una per grafico): il punto pieno del
// colore della sua linea (mai vuoto: il vuoto vuol dire «segnalato dalla fonte») e il testo nel
// carattere dei nomi, in inchiostro, con l'alone del fondo. Due collocazioni:
// - "side": accanto al punto, a sinistra o a destra, dove la linea lascia spazio (i grafici di
//   /lavoro e /crescita, con il salto in fondo all'asse);
// - "below": sotto il punto, in fondo a un filo grigio che scende nell'area fino al valore at (i grafici
//   con l'asse da zero, dove sopra il punto sta l'etichetta dell'anno scelto); align allinea il testo
//   al filo verso il centro del grafico, così non esce dalla tela.
export type NoteSide = "left" | "right";
export type NoteAlign = "left" | "right" | "center";
export type NotePlacement = { readonly kind: "side"; readonly side: NoteSide } | { readonly kind: "below"; readonly at: number; readonly align: NoteAlign };

export interface NoteMarks {
  readonly points: readonly EChartsMarkPointItem[];
  readonly leader: EChartsMarkLineSegment | null;
}

export function noteMarks(theme: Theme, coord: readonly [number, number], color: string, text: string, placement: NotePlacement, dark = false): NoteMarks {
  // Sui pannelli scuri il testo è chiaro e l'alone è del pannello: con l'inchiostro e l'alone della
  // scheda chiara la nota sembrava barrata.
  const label = {
    show: true,
    ...chartName(theme, false, dark ? theme.onDark : theme.ink),
    ...textHalo(theme, dark ? theme.surfaceDark : theme.card),
    formatter: () => text
  };
  const point = { coord, symbol: "circle", symbolSize: theme.chart.pointFocus, itemStyle: { color } };
  switch (placement.kind) {
    case "side":
      return {
        points: [
          {
            ...point,
            label: { ...label, position: placement.side, distance: NOTE_GAP }
          }
        ],
        leader: null
      };
    case "below": {
      const end: readonly [number, number] = [coord[0], placement.at];
      return {
        points: [point, { coord: end, symbol: "circle", symbolSize: 0, label: { ...label, position: "bottom", distance: NOTE_GAP, align: placement.align } }],
        leader: [{ coord, lineStyle: structureLine(theme.axisLine) }, { coord: end }]
      };
    }
    default:
      return assertNever(placement, "collocazione della nota");
  }
}

// Da che parte del punto scrivere la nota: a sinistra nella metà destra del grafico, a destra nell'altra.
export function noteSide(position: number): NoteSide {
  return position > 0.5 ? "left" : "right";
}

// Come allineare il testo sotto il filo: verso il centro, come l'etichetta del punto scelto.
export function noteAlign(position: number): NoteAlign {
  return position > 0.66 ? "right" : position < 0.34 ? "left" : "center";
}

// Il punto segnalato dalla fonte (provvisorio, stimato, interruzione di serie): vuoto, col filo
// del colore della sua linea, e un pixel più grande dei punti della sua serie, o il vuoto non si
// vede. size è la misura dei punti della serie.
export interface FlaggedPoint {
  readonly symbolSize: number;
  readonly itemStyle: EChartsItemStyle;
}

export function flaggedPoint(theme: Theme, color: string, size: number): FlaggedPoint {
  return { symbolSize: size + 1, itemStyle: { color: theme.card, borderColor: color, borderWidth: theme.chart.ring } };
}

// Un'interruzione di serie (un cambio di definizione nella fonte): una linea verticale tratteggiata.
export function seriesBreak(theme: Theme): EChartsLineStyle {
  return { color: theme.forecast, type: "dashed", width: SERIES_BREAK.width, opacity: SERIES_BREAK.opacity };
}

// ---------------------------------------------------------------------------
// Barre
// ---------------------------------------------------------------------------

// Lo spessore di una barra: --chart-bar, e --chart-bar-compact sui grafici più stretti di
// --chart-narrow. La soglia è quella stretta, non --chart-compact: la classifica di /europa a
// 1280px sta in mezza pagina (548px) e con 600 avrebbe avuto barre più sottili sul computer che sul
// tablet. Un grafico non ancora disposto (larghezza 0) prende la misura piena.
export function barThickness(theme: Theme, chartWidth: number): number {
  return chartWidth > 0 && chartWidth < theme.chart.narrow ? theme.chart.barCompact : theme.chart.bar;
}

// I quattro angoli nell'ordine di ECharts: in alto a sinistra, in alto a destra, in basso a
// destra, in basso a sinistra.
export type Corners = readonly [number, number, number, number];

export type BarDirection = "horizontal" | "vertical";

// Una barra parte dritta dallo zero e ha la punta tonda: la base squadrata dice dove comincia la
// misura, la punta dove finisce. Il raggio segue il segno: una barra negativa ha la punta dall'altra
// parte. Prima le barre delle categorie erano pillole tonde anche sullo zero.
export function barRadius(theme: Theme, value: number, direction: BarDirection = "horizontal"): Corners {
  const r = theme.chart.radius;
  if (direction === "horizontal") return value < 0 ? [r, 0, 0, r] : [0, r, r, 0];
  return value < 0 ? [0, 0, r, r] : [r, r, 0, 0];
}

// La barra a tasselli è una barra sola: sono tondi soltanto gli angoli esterni del primo e
// dell'ultimo tassello, con il raggio del sito (prima 18px).
export function tileRadius(theme: Theme, index: number, count: number): number | Corners {
  const r = theme.chart.radius;
  if (count <= 1) return r;
  if (index === 0) return [r, 0, 0, r];
  if (index === count - 1) return [0, r, r, 0];
  return 0;
}

// Il filo che separa un tassello dal vicino: il fondo della scheda, in tutti e due i temi. Era il
// bordo dei pannelli scuri, e il tassello scelto aveva un contorno bianco: il bianco è il fondo
// della scheda solo nel tema chiaro. Il tassello scelto ora si riempie del colore di ogni scelta
// fra i dati (tileFill), come la barra scelta delle barre per voce e la bolla scelta.
export interface TileBorder {
  readonly borderColor: string;
  readonly borderWidth: number;
}

export function tileSeam(theme: Theme): TileBorder {
  return { borderColor: theme.card, borderWidth: TILE_SEAM };
}

// Il riempimento e la scritta di un tassello: il suo gradino della scala, o --selected con
// --on-selected se è quello scelto. Un contorno di --selected a 3px sul gradino più scuro faceva
// 1,69:1 nel tema chiaro e 1,27:1 in quello scuro: il tassello scelto non si distingueva.
export interface TileFill {
  readonly color: string;
  readonly text: string;
}

export function tileFill(theme: Theme, step: TileFill, selected: boolean): TileFill {
  return selected ? { color: theme.selected, text: theme.onSelected } : step;
}

// ---------------------------------------------------------------------------
// Linee di riferimento e di struttura
// ---------------------------------------------------------------------------

export type ValueAxis = "x" | "y";

// Un estremo di linea sull'asse dei valori: x per le barre orizzontali, y per le serie.
function onAxis(axis: ValueAxis, value: number, lineStyle: EChartsLineStyle, label?: EChartsLabel): EChartsMarkLineItem {
  return axis === "x" ? { xAxis: value, lineStyle, label } : { yAxis: value, lineStyle, label };
}

// Una linea di struttura (lo zero, il confine fra due governi): piena e sottile. Mai tratteggiata,
// perché nel sito il tratteggio vuol dire "non è un dato come gli altri".
export function structureLine(color: string): EChartsLineStyle {
  return { color, width: STRUCTURE_WIDTH, type: "solid" };
}

// Lo zero, sull'asse dei valori.
export function zeroLineItem(theme: Theme, axis: ValueAxis): EChartsMarkLineItem {
  return onAxis(axis, 0, structureLine(theme.zeroLine));
}

export function zeroLine(theme: Theme, axis: ValueAxis): EChartsMarkLine {
  return { silent: true, symbol: "none", label: { show: false }, data: [zeroLineItem(theme, axis)] };
}

// Il riferimento (l’UE-27 in classifica, il valore Italia fra le regioni): grigio perché è un
// aggregato e non un paese, tratteggiato perché non è un dato come gli altri, sopra le barre su un
// alone del fondo, con il nome su una pastiglia. position è dove sta il nome sulla linea.
export function referenceLine(theme: Theme, axis: ValueAxis, value: number, name: string, position: string): EChartsMarkLine {
  return {
    z: REFERENCE.z,
    silent: true,
    symbol: "none",
    label: { show: false },
    data: [
      onAxis(axis, value, { color: theme.card, type: "solid", width: REFERENCE.halo }),
      onAxis(
        axis,
        value,
        { color: theme.aggregateGrey, type: "dashed", width: REFERENCE.line },
        { show: true, position, formatter: name, ...chartName(theme, true), ...labelChip(theme) }
      )
    ]
  };
}

// Il nome scritto dentro una fascia (un governo, "Previsione"): Titillium 12px, 700 per quella
// scelta. halo è il colore del filo che lo stacca dalle linee; senza, il nome sta sul fondo.
export function bandLabel(theme: Theme, strong: boolean, color: string, halo?: string): EChartsLabel {
  return { ...chartName(theme, strong, color), ...(halo === undefined ? {} : textHalo(theme, halo)) };
}

// Il tempo resta nominato anche quando le cifre delle date sono molto rade sul telefono.
export function timeAxisName(theme: Theme, name: string, dark = false): EChartsAxis {
  return {
    name,
    nameLocation: "middle",
    nameGap: theme.chart.fontSize + 2 * theme.chart.labelGap,
    nameTextStyle: chartName(theme, false, dark ? theme.onDarkLabel : theme.muted)
  };
}

export function timeChartGrid(theme: Theme, override: EChartsGrid = {}): EChartsGrid {
  return chartGrid(theme, { bottom: theme.chart.inset.bottom + theme.chart.fontSize + 2 * theme.chart.labelGap, ...override });
}
