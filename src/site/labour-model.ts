// /lavoro sul modello A2 (CLAUDE.md, «Il modello A2»): «Quante persone lavorano in Italia?» risposto con
// il tasso di occupazione dell'Italia e dell'UE-27 nello stesso trimestre, poi tre domande che si
// seguono (consegna in docs/design/developer-handoff, «Lavoro»): la storia dal 2009, donne e uomini
// confrontati ognuno con il proprio dato UE-27, e chi non lavora su 100 persone. Frasi, cifre e
// larghezze delle barre escono da qui: le scrive nell'HTML scripts/build-leads.ts, le riscrive il
// browser all'arrivo dei dati (src/site/labour-page.ts) e test/leads.test.ts controlla che dicano
// quello che dice lo snapshot. Foglia senza DOM.
//
// Una fonte sola, come-va.json, blocco labour: Eurostat lfsi_emp_q, tassi trimestrali destagionalizzati
// per le persone da 15 a 64 anni, in percentuale della popolazione della stessa età (PC_POP).
// Occupati = EMP_LFS; forze di lavoro = ACT. Sulla stessa base, su 100 persone: disoccupate =
// ACT − EMP_LFS, inattive = 100 − ACT (calcoli del portale, detti nella pagina). Non è il tasso di
// disoccupazione, che si calcola sulle sole forze di lavoro. Le differenze fra due tassi sono in punti
// percentuali, mai in percentuale.

import { widthStyle, barWidths, waterfallRows } from "./answer-bars.ts";
import { comeVaWords, quarterName, quarterPeriod, type ComeVaWords, type Period } from "./come-va-model.ts";
import type { SearchHead } from "./leads.ts";
import type { ComeVaLabour, ComeVaRateSeries, ComeVaSnapshot, LabourGeo, LabourSex, Translate } from "./types.ts";

export const ITALY: LabourGeo = "IT";
export const EU: LabourGeo = "EU27_2020";

export type LabourIndicator = "employment" | "activity";

// Le serie che la pagina confronta nello stesso trimestre: occupati per sesso in Italia e nell'UE-27, e
// le forze di lavoro di tutti e due (la composizione su 100 persone, con l'UE-27 nella tabella).
const USED: readonly (readonly [LabourIndicator, LabourGeo, LabourSex])[] = [
  ["employment", ITALY, "T"],
  ["employment", EU, "T"],
  ["employment", ITALY, "F"],
  ["employment", EU, "F"],
  ["employment", ITALY, "M"],
  ["employment", EU, "M"],
  ["activity", ITALY, "T"],
  ["activity", EU, "T"]
];

export function rateSeries(labour: ComeVaLabour, indicator: LabourIndicator, geo: LabourGeo, sex: LabourSex): ComeVaRateSeries {
  return labour[indicator][geo][sex];
}

// Un tasso è pubblicato con un decimale: le differenze si arrotondano allo stesso decimale, così
// 67,1 − 63,2 fa 3,9 e non 3,8999999.
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

// Le posizioni dei trimestri che Eurostat segnala come rottura di serie (il flag contiene «b»): lì la
// linea si interrompe, il valore resta.
export function breakIndices(labour: ComeVaLabour, series: ComeVaRateSeries): readonly number[] {
  return Object.entries(series.flags ?? {})
    .filter(([, flag]) => flag.includes("b"))
    .map(([quarter]) => labour.quarters.indexOf(quarter))
    .filter(index => index >= 0)
    .sort((a, b) => a - b);
}

// L'ultimo trimestre in cui tutte le serie usate dalla pagina hanno un dato (-1 se nessuno): le quattro
// domande parlano dello stesso trimestre, anche se una serie arriva più avanti.
export function latestCommon(labour: ComeVaLabour): number {
  for (let index = labour.quarters.length - 1; index >= 0; index -= 1)
    if (USED.every(([indicator, geo, sex]) => rateSeries(labour, indicator, geo, sex).values[index] != null)) return index;
  return -1;
}

// Il primo trimestre in cui l'Italia e l'UE-27 (totale) hanno tutti e due il tasso di occupazione.
export function firstCommon(labour: ComeVaLabour): number {
  const italy = rateSeries(labour, "employment", ITALY, "T").values;
  const eu = rateSeries(labour, "employment", EU, "T").values;
  return labour.quarters.findIndex((_, index) => italy[index] != null && eu[index] != null);
}

function valueAt(labour: ComeVaLabour, indicator: LabourIndicator, geo: LabourGeo, sex: LabourSex, index: number): number | null {
  return rateSeries(labour, indicator, geo, sex).values[index] ?? null;
}

// --- I numeri delle quattro domande --------------------------------------------------------------
export interface LabourFigures {
  readonly last: number;
  readonly first: number;
  // Domanda 1: tasso di occupazione, totale, nell'ultimo trimestre comune.
  readonly italy: number;
  readonly eu: number;
  // Domanda 2: lo stesso tasso italiano nel primo trimestre comune, e la distanza UE-27 meno Italia
  // nel primo e nell'ultimo.
  readonly italyFirst: number;
  readonly euFirst: number;
  // Domanda 3: donne e uomini, Italia e UE-27.
  readonly womenItaly: number;
  readonly womenEu: number;
  readonly menItaly: number;
  readonly menEu: number;
  // Domanda 4: su 100 persone da 15 a 64 anni, Italia e UE-27.
  readonly composition: Readonly<Record<LabourGeo, Composition>>;
}

// Le tre quote su 100 persone della stessa età: occupate, disoccupate, inattive.
export interface Composition {
  readonly employed: number;
  readonly looking: number;
  readonly inactive: number;
}

export function composition(employed: number, active: number): Composition {
  return { employed, looking: round1(active - employed), inactive: round1(100 - active) };
}

export function labourFigures(snapshot: ComeVaSnapshot): LabourFigures | null {
  const labour = snapshot.labour;
  const last = latestCommon(labour);
  const first = firstCommon(labour);
  if (last < 0 || first < 0 || first >= last) return null;
  const at = (indicator: LabourIndicator, geo: LabourGeo, sex: LabourSex, index: number = last): number | null => valueAt(labour, indicator, geo, sex, index);
  const italy = at("employment", ITALY, "T");
  const eu = at("employment", EU, "T");
  const italyFirst = at("employment", ITALY, "T", first);
  const euFirst = at("employment", EU, "T", first);
  const womenItaly = at("employment", ITALY, "F");
  const womenEu = at("employment", EU, "F");
  const menItaly = at("employment", ITALY, "M");
  const menEu = at("employment", EU, "M");
  const activeItaly = at("activity", ITALY, "T");
  const activeEu = at("activity", EU, "T");
  if (
    italy === null ||
    eu === null ||
    italyFirst === null ||
    euFirst === null ||
    womenItaly === null ||
    womenEu === null ||
    menItaly === null ||
    menEu === null ||
    activeItaly === null ||
    activeEu === null
  )
    return null;
  return {
    last,
    first,
    italy,
    eu,
    italyFirst,
    euFirst,
    womenItaly,
    womenEu,
    menItaly,
    menEu,
    composition: { IT: composition(italy, activeItaly), EU27_2020: composition(eu, activeEu) }
  };
}

// --- Le parole ------------------------------------------------------------------------------------
function period(snapshot: ComeVaSnapshot, index: number): Period | null {
  const key = snapshot.labour.quarters[index];
  return key === undefined ? null : quarterPeriod(key);
}

// «8,0 punti» con il segno solo quando serve: le distanze qui hanno già la direzione nelle parole.
function points(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.one.format(Math.abs(value))}\u00a0punti`;
}

function signedPoints(t: Translate, words: ComeVaWords, value: number): string {
  return t`${words.sign(value)}${words.one.format(Math.abs(value))}\u00a0punti`;
}

// La distanza UE-27 meno Italia: il segno solo quando è negativa (l'Italia sopra), come nel grafico.
function gapPoints(t: Translate, words: ComeVaWords, value: number): string {
  return value < 0 ? signedPoints(t, words, value) : points(t, words, value);
}

// Dove sta l'Italia rispetto all'UE-27, per un gruppo: «sotto l’UE-27 di», «sopra l’UE-27 di», o
// «alla pari con l’UE-27». La distanza in punti la scrive chi chiama.
function relation(t: Translate, italy: number, eu: number): string {
  const gap = round1(italy - eu);
  return gap < 0 ? t`Italia sotto l’UE-27 di` : gap > 0 ? t`Italia sopra l’UE-27 di` : t`Italia alla pari con l’UE-27:`;
}

// La frase d'apertura: il tasso di occupazione dell'Italia e dell'UE-27 nello stesso trimestre.
export function labourLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const figures = labourFigures(snapshot);
  const last = figures && period(snapshot, figures.last);
  if (figures === null || last === null) return null;
  const words = comeVaWords(t, locale);
  return t`Nel ${quarterName(t, last)} in Italia lavorava ${words.thePercent(figures.italy)} delle persone fra 15 e 64 anni; nell’UE-27 ${words.thePercent(figures.eu)}.`;
}

// Il risultato di ricerca della pagina (SearchHead in leads.ts): il tasso dell'Italia e dell'UE-27 nel
// titolo, perché si cerca «tasso di occupazione Italia» e «quante persone lavorano in Italia».
export function labourHead(t: Translate, locale: string, snapshot: ComeVaSnapshot): SearchHead | null {
  const figures = labourFigures(snapshot);
  const lead = labourLead(t, locale, snapshot);
  const first = figures && period(snapshot, figures.first);
  if (figures === null || lead === null || first === null) return null;
  const words = comeVaWords(t, locale);
  return {
    title: t`Quante persone lavorano in Italia? Tasso di occupazione ${words.percent(figures.italy)}, UE-27 ${words.percent(figures.eu)} · Come siamo messi?`,
    description: `${lead} ${t`Com’è cambiato dal ${quarterName(t, first)}, la distanza per donne e uomini e chi non lavora su 100 persone. Dati Eurostat.`}`
  };
}

// Tutte le scritte della pagina, per nome di data-lead: le scrive nell'HTML scripts/build-leads.ts e le
// riscrive il browser all'arrivo dei dati (src/site/labour-page.ts), con la stessa funzione.
export function labourTexts(t: Translate, locale: string, snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = labourFigures(snapshot);
  const lead = labourLead(t, locale, snapshot);
  const last = figures && period(snapshot, figures.last);
  const first = figures && period(snapshot, figures.first);
  if (figures === null || lead === null || last === null || first === null) return null;
  const words = comeVaWords(t, locale);
  const lastLabel = words.periodLabel(last);
  const firstLabel = words.periodLabel(first);
  const gap = round1(figures.eu - figures.italy);
  const change = round1(figures.italy - figures.italyFirst);
  const gapFirst = round1(figures.euFirst - figures.italyFirst);
  const italyMix = figures.composition.IT;
  const notWorking = round1(italyMix.looking + italyMix.inactive);
  const breaks = breakIndices(snapshot.labour, rateSeries(snapshot.labour, "employment", ITALY, "T"));
  const breakPeriods = breaks.map(index => period(snapshot, index)).filter((item): item is Period => item !== null);
  const breakLabel = breakPeriods.map(item => words.periodLabel(item)).join(", ");
  const levelNote =
    gap > 0
      ? t`Nell’UE-27 ${words.thePercent(figures.eu)}: ${words.one.format(Math.abs(gap))}\u00a0punti percentuali in più.`
      : gap < 0
        ? t`Nell’UE-27 ${words.thePercent(figures.eu)}: ${words.one.format(Math.abs(gap))}\u00a0punti percentuali in meno.`
        : t`Nell’UE-27 la stessa quota, ${words.percent(figures.eu)}.`;
  const historyMove =
    change === 0
      ? t`Dal ${firstLabel} al ${lastLabel} il tasso italiano è rimasto fermo ${words.toPercent(figures.italy)}.`
      : t`Dal ${firstLabel} al ${lastLabel} il tasso italiano è passato ${words.fromPercent(figures.italyFirst)} ${words.toPercent(figures.italy)}.`;
  return {
    "labour-lead": lead,
    "labour-rate-scale-high": "100%",
    "labour-groups-scale-high": t`100 persone`,
    "labour-level-label": t`Persone fra 15 e 64 anni che lavorano in Italia, ${lastLabel}`,
    "labour-level-value": words.percent(figures.italy),
    "labour-level-note": levelNote,
    "labour-level-it-value": words.percent(figures.italy),
    "labour-level-eu-value": words.percent(figures.eu),
    "labour-history-label": t`Tasso di occupazione in Italia, dal ${firstLabel} al ${lastLabel}`,
    "labour-history-value": change === 0 ? t`invariato` : signedPoints(t, words, change),
    "labour-history-note": `${historyMove} ${t`UE-27 meno Italia: ${gapPoints(t, words, gapFirst)} nel ${firstLabel}, ${gapPoints(t, words, gap)} nel ${lastLabel}.`}`,
    "labour-history-caption": breakLabel
      ? t`Tassi Eurostat corretti per gli effetti stagionali. Variazioni e differenze in punti percentuali: calcoli del portale. Nel ${breakLabel} la serie italiana ha una rottura segnalata da Eurostat: la linea si interrompe lì e il valore resta.`
      : t`Tassi Eurostat corretti per gli effetti stagionali. Variazioni e differenze in punti percentuali: calcoli del portale.`,
    "labour-sex-label": t`Donne, ${lastLabel}: ${relation(t, figures.womenItaly, figures.womenEu)}`,
    "labour-sex-value": points(t, words, round1(figures.womenItaly - figures.womenEu)),
    "labour-sex-note": t`Uomini: ${relation(t, figures.menItaly, figures.menEu)} ${points(t, words, round1(figures.menItaly - figures.menEu))}. Ognuno è confrontato con il dato UE-27 dello stesso sesso.`,
    "labour-sex-women-it-value": words.percent(figures.womenItaly),
    "labour-sex-women-eu-value": words.percent(figures.womenEu),
    "labour-sex-men-it-value": words.percent(figures.menItaly),
    "labour-sex-men-eu-value": words.percent(figures.menEu),
    "labour-groups-total-name": t`Tutte le persone fra 15 e 64 anni`,
    "labour-groups-total-value": "100",
    "labour-groups-label": t`Su 100 persone fra 15 e 64 anni in Italia, ${lastLabel}, non lavorano`,
    "labour-groups-value": words.one.format(notWorking),
    "labour-groups-note": t`${words.one.format(italyMix.looking)} sono disoccupate e ${words.one.format(italyMix.inactive)} sono fuori dalle forze di lavoro (inattive); le altre ${words.one.format(italyMix.employed)} lavorano.`,
    "labour-groups-employed-value": words.one.format(italyMix.employed),
    "labour-groups-looking-value": words.one.format(italyMix.looking),
    "labour-groups-inactive-value": words.one.format(italyMix.inactive)
  };
}

// Le larghezze di tutte le barre della pagina, per nome di data-lead-width (vedi labourTexts). Tutte su
// 100: sono quote di persone, e la riga intera è la popolazione da 15 a 64 anni.
export function labourWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = labourFigures(snapshot);
  if (figures === null) return null;
  const italyMix = figures.composition.IT;
  const names = [
    "labour-level-it",
    "labour-level-eu",
    "labour-sex-women-it",
    "labour-sex-women-eu",
    "labour-sex-men-it",
    "labour-sex-men-eu",
    "labour-groups-employed",
    "labour-groups-looking",
    "labour-groups-inactive"
  ] as const;
  const widths = barWidths(
    [figures.italy, figures.eu, figures.womenItaly, figures.womenEu, figures.menItaly, figures.menEu, italyMix.employed, italyMix.looking, italyMix.inactive],
    100
  );
  const result = Object.fromEntries(names.map((name, index) => [name, widthStyle(widths[index] ?? 0)]));
  const groups = waterfallRows(100, [italyMix.employed, italyMix.looking, italyMix.inactive], 100);
  result["labour-groups-total"] = "100%";
  for (const [index, key] of ["employed", "looking", "inactive"].entries()) {
    result[`labour-groups-${key}`] = widthStyle(groups[index + 1]?.width ?? 0);
    result[`labour-groups-${key}-gap`] = widthStyle(groups[index + 1]?.offset ?? 0);
  }
  return result;
}

// --- Le serie dei grafici --------------------------------------------------------------------------
// Una linea di un pannello: i valori allineati ai trimestri, null dove manca il dato, e le rotture di
// serie (la linea si interrompe prima di quel trimestre, il punto resta).
export interface LabourLine {
  readonly id: string;
  readonly values: readonly (number | null)[];
  readonly breaks: readonly number[];
}

export interface LabourPanels {
  readonly quarters: readonly string[];
  readonly total: { readonly italy: LabourLine; readonly eu: LabourLine };
  readonly gap: LabourLine;
  readonly women: { readonly italy: LabourLine; readonly eu: LabourLine };
  readonly men: { readonly italy: LabourLine; readonly eu: LabourLine };
}

function line(labour: ComeVaLabour, geo: LabourGeo, sex: LabourSex): LabourLine {
  const series = rateSeries(labour, "employment", geo, sex);
  return { id: `${geo}-${sex}`, values: series.values, breaks: breakIndices(labour, series) };
}

export function labourPanels(snapshot: ComeVaSnapshot): LabourPanels {
  const labour = snapshot.labour;
  const italy = line(labour, ITALY, "T");
  const eu = line(labour, EU, "T");
  // La distanza UE-27 meno Italia, trimestre per trimestre: calcolo del portale. Si interrompe dove si
  // interrompe una delle due serie.
  const gap: LabourLine = {
    id: "gap",
    values: labour.quarters.map((_, index) => {
      const a = eu.values[index];
      const b = italy.values[index];
      return a == null || b == null ? null : round1(a - b);
    }),
    breaks: [...new Set([...italy.breaks, ...eu.breaks])].sort((a, b) => a - b)
  };
  return {
    quarters: labour.quarters,
    total: { italy, eu },
    gap,
    women: { italy: line(labour, ITALY, "F"), eu: line(labour, EU, "F") },
    men: { italy: line(labour, ITALY, "M"), eu: line(labour, EU, "M") }
  };
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export interface LabourTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface LabourTables {
  readonly history: LabourTable;
  readonly sex: LabourTable;
  readonly groups: LabourTable;
}

// Le tre tabelle, con gli stessi numeri dei grafici e delle barre: tutti i trimestri dal più recente
// (un valore segnalato da Eurostat porta il suo flag accanto), e la composizione su 100 persone
// dell'Italia e dell'UE-27 nello stesso trimestre.
export function labourTables(t: Translate, locale: string, snapshot: ComeVaSnapshot): LabourTables | null {
  const figures = labourFigures(snapshot);
  const last = figures && period(snapshot, figures.last);
  if (figures === null || last === null) return null;
  const words = comeVaWords(t, locale);
  const labour = snapshot.labour;
  const cell = (geo: LabourGeo, sex: LabourSex, index: number): string => {
    const series = rateSeries(labour, "employment", geo, sex);
    const value = series.values[index];
    if (value == null) return t`n.d.`;
    const flag = series.flags?.[labour.quarters[index] ?? ""];
    return flag ? `${words.one.format(value)} (${flag})` : words.one.format(value);
  };
  const panels = labourPanels(snapshot);
  const quarters = labour.quarters.map((key, index) => ({ key, index })).reverse();
  const label = (key: string): string => words.periodLabel(quarterPeriod(key));
  const flagNote = t`(b): rottura di serie segnalata da Eurostat.`;
  const mix = figures.composition;
  return {
    history: {
      caption: t`Tasso di occupazione fra 15 e 64 anni, in % della popolazione della stessa età (Eurostat); la distanza, UE-27 meno Italia in punti, è un calcolo del portale. Dal trimestre più recente. ${flagNote}`,
      head: [t`Trimestre`, t`Italia`, t`UE-27`, t`Distanza`],
      rows: quarters.map(({ key, index }) => {
        const gap = panels.gap.values[index];
        return [label(key), cell(ITALY, "T", index), cell(EU, "T", index), gap == null ? t`n.d.` : words.one.format(gap)];
      })
    },
    sex: {
      caption: t`Tasso di occupazione di donne e uomini fra 15 e 64 anni, in % della popolazione della stessa età e dello stesso sesso (Eurostat). Dal trimestre più recente. ${flagNote}`,
      head: [t`Trimestre`, t`Donne, Italia`, t`Donne, UE-27`, t`Uomini, Italia`, t`Uomini, UE-27`],
      rows: quarters.map(({ key, index }) => [label(key), cell(ITALY, "F", index), cell(EU, "F", index), cell(ITALY, "M", index), cell(EU, "M", index)])
    },
    groups: {
      caption: t`Su 100 persone fra 15 e 64 anni, ${words.periodLabel(last)}. Occupate: tasso di occupazione Eurostat; disoccupate e inattive: calcoli del portale sui tassi Eurostat.`,
      head: [t`Gruppo`, t`Italia`, t`UE-27`],
      rows: [
        [t`Occupate`, words.one.format(mix.IT.employed), words.one.format(mix.EU27_2020.employed)],
        [t`Disoccupate`, words.one.format(mix.IT.looking), words.one.format(mix.EU27_2020.looking)],
        [t`Inattive`, words.one.format(mix.IT.inactive), words.one.format(mix.EU27_2020.inactive)],
        [t`Totale`, words.one.format(100), words.one.format(100)]
      ]
    }
  };
}
