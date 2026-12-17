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

import type { CardTable } from "./card-table.ts";
import { widthStyle } from "./answer-bars.ts";
import { comeVaWords, quarterMonths, quarterName, quarterPeriod, type Period } from "./come-va-model.ts";
import type { SearchHead } from "./leads.ts";
import { apportion, gridOffset, gridWidths } from "./people-rows.ts";
import { numberFormat } from "./text.ts";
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

// Gli occupati italiani pubblicati da Eurostat nel trimestre della pagina, in migliaia di persone; null se
// il conteggio di quel trimestre manca (la frase torna allora al solo tasso).
export function employedCount(snapshot: ComeVaSnapshot, index: number): number | null {
  return snapshot.labour.employedItaly.values[index] ?? null;
}

// Le migliaia di persone dette in milioni con un decimale: 23.418 → «23,4 milioni».
function millionsOfPeople(t: Translate, locale: string, thousands: number): string {
  return t`${numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(thousands / 1000)}\u00a0milioni`;
}

// La frase d'apertura: quante persone lavorano (il conteggio pubblicato) e il tasso di occupazione
// dell'Italia e dell'UE-27 nello stesso trimestre. Si cerca «quante persone lavorano in Italia»: la
// risposta è un numero di persone, il tasso viene dopo.
export function labourLead(t: Translate, locale: string, snapshot: ComeVaSnapshot): string | null {
  const figures = labourFigures(snapshot);
  const last = figures && period(snapshot, figures.last);
  if (figures === null || last === null) return null;
  const words = comeVaWords(t, locale);
  const count = employedCount(snapshot, figures.last);
  if (count !== null)
    return t`Nel trimestre ${quarterMonths(t, last)} in Italia lavoravano ${millionsOfPeople(t, locale, count)} di persone fra 15 e 64 anni, ${words.thePercent(figures.italy)} di quell’età. Nell’Unione europea (UE) ${words.thePercent(figures.eu)}.`;
  return t`Nel trimestre ${quarterMonths(t, last)} in Italia lavorava ${words.thePercent(figures.italy)} delle persone fra 15 e 64 anni. Nell’Unione europea (UE) ${words.thePercent(figures.eu)}.`;
}

// Nei dettagli della prima domanda: da dove viene il conteggio e chi non contiene.
function employedNote(t: Translate, locale: string, snapshot: ComeVaSnapshot, index: number): string {
  const count = employedCount(snapshot, index);
  const quarter = period(snapshot, index);
  if (count === null || quarter === null) return t`Il numero degli occupati di questo trimestre non è ancora pubblicato da Eurostat.`;
  return t`Gli occupati sono il conteggio pubblicato dalla stessa indagine (lfsi_emp_q, migliaia di persone, THS_PER): ${numberFormat(locale).format(count)}\u00a0migliaia fra 15 e 64 anni nel trimestre ${quarterMonths(t, quarter)}, corretti per gli effetti stagionali. Chi lavora dopo i 64 anni non è contato.`;
}

// Dove sta l'UE-27 rispetto all'Italia in tutti i trimestri che hanno tutti e due i tassi, dal primo
// comune all'ultimo: sempre sopra, sempre sotto, o né l'uno né l'altro (e allora la pagina non lo dice).
export function euSide(snapshot: ComeVaSnapshot, figures: LabourFigures): "above" | "below" | "mixed" {
  const italy = rateSeries(snapshot.labour, "employment", ITALY, "T").values;
  const eu = rateSeries(snapshot.labour, "employment", EU, "T").values;
  let above = 0;
  let below = 0;
  let other = 0;
  for (let index = figures.first; index <= figures.last; index += 1) {
    const a = eu[index];
    const b = italy[index];
    if (a == null || b == null) continue;
    if (a > b) above += 1;
    else if (a < b) below += 1;
    else other += 1;
  }
  return other === 0 && below === 0 && above > 0 ? "above" : other === 0 && above === 0 && below > 0 ? "below" : "mixed";
}

// --- Domanda 4: le stesse 100 persone, divise in tre gruppi ------------------------------------------
// Una griglia sola di 100 figure (src/site/people-rows.ts, .crowd-grid): chi lavora in grigio, chi cerca
// lavoro in azzurro, chi non lavora e non cerca (la risposta) in primario. Le figure sono le persone su
// 100 arrotondate con i resti più grandi, così sono sempre 100; le cifre esatte stanno nella chiave.
// Fino al 14 dicembre 2026 erano tre gruppi separati di figure, e prima tre fasce di un riquadro.
export type LabourGroup = "employed" | "inactive" | "looking";
// L'ordine dei gruppi nella griglia di 100, da sinistra: chi lavora, chi cerca lavoro (insieme sono le
// forze di lavoro), chi non lavora e non cerca. Chi non lavora sta tutto a destra, sotto una parentesi.
export const GROUP_ORDER: readonly LabourGroup[] = ["employed", "looking", "inactive"];

// Le figure di ogni gruppo nella griglia, nell'ordine di GROUP_ORDER: 100 in tutto (people-rows.ts).
export function groupFigures(mix: Composition): readonly number[] | null {
  return apportion(GROUP_ORDER.map(group => mix[group]));
}

// Una barra con il suo riferimento (.ref-bars): la barra dell'Italia, la linea dell'UE sulla stessa
// scala e la parentesi fra le due. «span» è il più lontano dei due valori, dove finisce la parentesi; la
// parentesi è larga la distanza, in % di quel tratto, così sta tutta dentro e finisce sulla linea o
// sulla barra.
export interface RefBar {
  readonly fill: string;
  readonly reference: string;
  readonly span: string;
  readonly gap: string;
}

export function refBar(answer: number, reference: number): RefBar | null {
  if (!(answer >= 0) || !(reference >= 0) || answer > 100 || reference > 100) return null;
  const far = Math.max(answer, reference);
  const gap = far > 0 ? Math.round((Math.abs(answer - reference) / far) * 1000) / 10 : 0;
  return { fill: widthStyle(answer), reference: widthStyle(reference), span: widthStyle(far), gap: widthStyle(gap) };
}

// Il risultato di ricerca della pagina (SearchHead in leads.ts): il tasso dell'Italia e dell'UE-27 nel
// titolo, perché si cerca «tasso di occupazione Italia» e «quante persone lavorano in Italia».
export function labourHead(t: Translate, locale: string, snapshot: ComeVaSnapshot): SearchHead | null {
  const figures = labourFigures(snapshot);
  const lead = labourLead(t, locale, snapshot);
  const first = figures && period(snapshot, figures.first);
  if (figures === null || lead === null || first === null) return null;
  const words = comeVaWords(t, locale);
  const count = employedCount(snapshot, figures.last);
  return {
    title:
      count === null
        ? t`Quante persone lavorano in Italia? Tasso di occupazione ${words.percent(figures.italy)}, UE-27 ${words.percent(figures.eu)} · Come siamo messi?`
        : t`Quante persone lavorano in Italia? ${millionsOfPeople(t, locale, count)} fra 15 e 64 anni, tasso di occupazione ${words.percent(figures.italy)} · Come siamo messi?`,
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
  const quarter = quarterMonths(t, last);
  const italyMix = figures.composition.IT;
  const notWorking = round1(italyMix.looking + italyMix.inactive);
  const breaks = breakIndices(snapshot.labour, rateSeries(snapshot.labour, "employment", ITALY, "T"));
  const breakPeriods = breaks.map(index => period(snapshot, index)).filter((item): item is Period => item !== null);
  const breakLabel = breakPeriods.map(item => words.periodLabel(item)).join(", ");
  const side = euSide(snapshot, figures);
  // La distanza fra l'Italia e l'UE-27 scritta sotto il tratto fra i due punti: la direzione la dicono
  // le parole, non un segno. «Punti» (percentuali) non si scrive, perché chi legge non lo conosce: «su 100»
  // dice la stessa unità con le parole della scala.
  const gap = (italy: number, eu: number): string => {
    const value = round1(italy - eu);
    const distance = words.one.format(Math.abs(value));
    return value === 0 ? t`come l’UE` : value < 0 ? t`${distance} in meno dell’UE` : t`${distance} in più dell’UE`;
  };
  const womenGap = Math.abs(round1(figures.womenItaly - figures.womenEu));
  const menGap = Math.abs(round1(figures.menItaly - figures.menEu));
  return {
    "labour-lead": lead,
    "labour-count-note": employedNote(t, locale, snapshot, figures.last),
    "labour-rate-scale-mid": "50",
    "labour-rate-scale-high": "100%",
    "labour-level-it-value": words.percent(figures.italy),
    "labour-level-eu-value": t`UE ${words.percent(figures.eu)}`,
    "labour-level-gap-value": gap(figures.italy, figures.eu),
    "labour-history-label": t`Italia, persone fra 15 e 64 anni che lavorano: dal ${first.year} al ${last.year}`,
    "labour-history-value": t`Da ${words.one.format(figures.italyFirst)} a ${words.percent(figures.italy)}`,
    "labour-history-note": side === "above" ? t`L’UE è sopra l’Italia in ogni trimestre.` : side === "below" ? t`L’Italia è sopra l’UE in ogni trimestre.` : "",
    "labour-history-break": breakLabel
      ? t`Nel ${breakLabel} Eurostat segnala un’interruzione di serie (b) per l’Italia: i valori prima e dopo non sono del tutto confrontabili.`
      : "",
    "labour-sex-label": t`Italia, ${quarter}: donne e uomini fra 15 e 64 anni che lavorano`,
    "labour-sex-value": t`${words.one.format(figures.womenItaly)} e ${words.percent(figures.menItaly)}`,
    "labour-sex-note":
      womenGap > menGap
        ? t`Le donne sono più lontane dall’UE degli uomini.`
        : womenGap < menGap
          ? t`Gli uomini sono più lontani dall’UE delle donne.`
          : t`Donne e uomini sono alla stessa distanza dall’UE.`,
    "labour-sex-women-it-value": words.percent(figures.womenItaly),
    "labour-sex-women-eu-value": t`UE ${words.percent(figures.womenEu)}`,
    "labour-sex-women-gap-value": gap(figures.womenItaly, figures.womenEu),
    "labour-sex-men-it-value": words.percent(figures.menItaly),
    "labour-sex-men-eu-value": t`UE ${words.percent(figures.menEu)}`,
    "labour-sex-men-gap-value": gap(figures.menItaly, figures.menEu),
    // Revisione dell'anteprima, 14 dicembre 2026: la cifra grande è chi non lavora, tutti; poi le due parti.
    "labour-groups-label": t`Italia, ${quarter}: su 100 persone fra 15 e 64 anni, non lavorano`,
    "labour-groups-value": words.one.format(notWorking),
    "labour-groups-note": t`Di queste, ${words.one.format(italyMix.looking)} sono disoccupate e ${words.one.format(italyMix.inactive)} inattive.`,
    "labour-groups-out-value": words.one.format(notWorking),
    "labour-groups-employed-value": words.one.format(italyMix.employed),
    "labour-groups-inactive-value": words.one.format(italyMix.inactive),
    "labour-groups-looking-value": words.one.format(italyMix.looking),
    "labour-groups-rate-note": t`Il tasso di disoccupazione ufficiale è un altro numero: divide le ${words.one.format(italyMix.looking)} persone che cercano lavoro per chi lavora o lo cerca (${words.one.format(round1(italyMix.employed + italyMix.looking))}), non per tutte le 100.`
  };
}

export function labourWidths(snapshot: ComeVaSnapshot): Readonly<Record<string, string>> | null {
  const figures = labourFigures(snapshot);
  if (figures === null) return null;
  const bars: Record<string, string> = {};
  const pairs: readonly (readonly [string, number, number])[] = [
    ["labour-level", figures.italy, figures.eu],
    ["labour-sex-women", figures.womenItaly, figures.womenEu],
    ["labour-sex-men", figures.menItaly, figures.menEu]
  ];
  for (const [name, answer, reference] of pairs) {
    const bar = refBar(answer, reference);
    if (bar === null) return null;
    bars[`${name}-it`] = bar.fill;
    bars[`${name}-eu`] = bar.reference;
    bars[`${name}-span`] = bar.span;
    bars[`${name}-gap`] = bar.gap;
  }
  const counts = groupFigures(figures.composition.IT);
  const grid = counts === null ? null : gridWidths("labour-grid", counts);
  if (counts === null || grid === null) return null;
  // La parentesi di chi non lavora parte dove finiscono le figure di chi lavora.
  return { ...bars, ...grid, "labour-grid-out-start": gridOffset(counts[0] ?? 0) };
}

export interface LabourLine {
  readonly id: string;
  readonly values: readonly (number | null)[];
  readonly breaks: readonly number[];
}

export interface LabourPanels {
  readonly quarters: readonly string[];
  readonly total: { readonly italy: LabourLine; readonly eu: LabourLine };
  readonly gap: LabourLine;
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
    gap
  };
}

// --- Le tabelle dei dettagli ----------------------------------------------------------------------
export type LabourTable = CardTable;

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
