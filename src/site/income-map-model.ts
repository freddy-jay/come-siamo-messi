// La mappa dei redditi dichiarati di /redditi, terza domanda: «Dove si dichiarano i redditi più alti?».
// Regioni, poi i comuni della regione scelta, poi i CAP dei comuni che il MEF pubblica anche così (in
// elenco: i CAP non hanno confini ufficiali da disegnare). Foglia senza DOM: la usano la pagina
// (src/site/income-map.ts), scripts/build-leads.ts e test/income-map.test.ts.
//
// Due fonti, dette dove compaiono: i redditi sono del MEF Dipartimento delle Finanze, i confini dell'ISTAT.
// Il reddito medio è «Reddito complessivo - Ammontare in euro» diviso per «Reddito complessivo -
// Frequenza»: un calcolo del portale su due cifre pubblicate. I totali di una regione sono la somma dei
// suoi comuni, un altro calcolo del portale. Un comune o un CAP senza il dato resta senza colore e senza
// cifra: non è zero. È reddito dichiarato, per comune di residenza: non misura ricchezza né reddito reale.

import { numberFormat } from "./text.ts";
import type { IncomeMapFigures, IncomeMapMunicipality, IncomeMapRegion, IncomeMapRegionSnapshot, IncomeMapSnapshot, Translate } from "./types.ts";

// --- Le cifre ------------------------------------------------------------------------------------------

// Il reddito medio dichiarato: ammontare diviso contribuenti. null se la fonte non pubblica la cella.
export function meanOf(figures: IncomeMapFigures): number | null {
  const { taxpayers, amount } = figures;
  if (taxpayers === null || amount === null || !(taxpayers > 0)) return null;
  return amount / taxpayers;
}

export type MapBin = 0 | 1 | 2 | 3 | 4 | 5;

// Il gruppo di colore di una media: da 1 (il più basso) a 5, sulle quattro soglie dello snapshot. Una
// media pari a una soglia sta nel gruppo sopra. 0 è «dato non pubblicato».
export function binOf(breaks: IncomeMapSnapshot["breaks"], mean: number | null): MapBin {
  if (mean === null) return 0;
  if (mean < breaks[0]) return 1;
  if (mean < breaks[1]) return 2;
  if (mean < breaks[2]) return 3;
  if (mean < breaks[3]) return 4;
  return 5;
}

// Tutta l'Italia: la somma delle regioni, senza le dichiarazioni che il MEF pubblica senza comune.
export function nationalFigures(data: IncomeMapSnapshot): { readonly taxpayers: number; readonly amount: number } {
  return {
    taxpayers: data.regions.reduce((sum, region) => sum + region.taxpayers, 0),
    amount: data.regions.reduce((sum, region) => sum + region.amount, 0)
  };
}

// Le regioni dalla media più alta alla più bassa. «Prima» vuol dire media più alta, non migliore.
export function rankedRegions(data: IncomeMapSnapshot): readonly IncomeMapRegion[] {
  return [...data.regions].sort((a, b) => b.amount / b.taxpayers - a.amount / a.taxpayers);
}

interface Ranked<T> {
  readonly place: T;
  readonly mean: number;
}

// I luoghi con il dato, dalla media più alta alla più bassa; quelli senza restano fuori dall'ordine.
function ranked<T extends IncomeMapFigures>(places: readonly T[]): readonly Ranked<T>[] {
  return places
    .flatMap(place => {
      const mean = meanOf(place);
      return mean === null ? [] : [{ place, mean }];
    })
    .sort((a, b) => b.mean - a.mean);
}

// --- Le parole -----------------------------------------------------------------------------------------

interface Words {
  readonly count: (value: number) => string;
  // «30.202 euro», dentro una frase.
  readonly euros: (value: number) => string;
  // «30.202 €», la cifra di una risposta.
  readonly figure: (value: number) => string;
}

function words(t: Translate, locale: string): Words {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    count: value => integer.format(value),
    euros: value => t`${integer.format(value)}\u00a0euro`,
    figure: value => t`${integer.format(value)}\u00a0€`
  };
}

// La risposta scritta nell'HTML: la regione con la media più alta, la più bassa e tutta l'Italia.
export function incomeMapTexts(t: Translate, locale: string, data: IncomeMapSnapshot): Readonly<Record<string, string>> | null {
  const order = rankedRegions(data);
  const top = order[0];
  const low = order.at(-1);
  if (top === undefined || low === undefined) return null;
  const w = words(t, locale);
  const italy = nationalFigures(data);
  return {
    "inc-map-label": t`Reddito medio dichiarato, ${top.name}, anno d’imposta ${data.taxYear}`,
    "inc-map-value": w.figure(top.amount / top.taxpayers),
    "inc-map-note": t`È la regione con la media più alta. La più bassa: ${low.name}, ${w.euros(low.amount / low.taxpayers)}. Tutta l’Italia: ${w.euros(italy.amount / italy.taxpayers)}. Calcolo del portale: reddito complessivo dichiarato diviso per i contribuenti.`,
    "inc-map-title": mapTitle(t, data, null)
  };
}

// Il titolo sopra la mappa: l'Italia per regione, o la regione scelta per comune.
export function mapTitle(t: Translate, data: IncomeMapSnapshot, region: IncomeMapRegionSnapshot | null): string {
  return region === null
    ? t`Reddito medio dichiarato per regione, anno d’imposta ${data.taxYear}`
    : t`Reddito medio dichiarato per comune, ${region.name}, anno d’imposta ${data.taxYear}`;
}

// Le cinque voci della legenda, dal gruppo più basso al più alto, con le soglie in euro.
export function legendLabels(t: Translate, locale: string, data: IncomeMapSnapshot): readonly string[] {
  const w = words(t, locale);
  const [a, b, c, d] = data.breaks;
  return [
    t`meno di ${w.figure(a)}`,
    t`da ${w.count(a)} a ${w.figure(b)}`,
    t`da ${w.count(b)} a ${w.figure(c)}`,
    t`da ${w.count(c)} a ${w.figure(d)}`,
    t`${w.figure(d)} e oltre`
  ];
}

// Il nome di un luogo nel riquadro che compare passandoci sopra: nome e media, o che il dato manca.
export function placeTip(t: Translate, locale: string, name: string, figures: IncomeMapFigures): string {
  const mean = meanOf(figures);
  return mean === null ? t`${name}: dato non pubblicato` : t`${name}: ${words(t, locale).figure(mean)}`;
}

export interface MapSelectionText {
  readonly title: string;
  readonly lines: readonly string[];
}

function municipalityName(place: IncomeMapMunicipality): string {
  return `${place.name} (${place.province})`;
}

// Che cosa dire della regione scelta: la sua media, quanti contribuenti e comuni, i due estremi fra i
// comuni e quanti comuni non hanno il dato.
export function regionText(t: Translate, locale: string, region: IncomeMapRegion, file: IncomeMapRegionSnapshot): MapSelectionText {
  const w = words(t, locale);
  const order = ranked(file.municipalities);
  const top = order[0];
  const low = order.at(-1);
  const lines = [
    t`${w.count(region.taxpayers)} contribuenti in ${w.count(region.municipalities)} comuni: la media è la somma dei comuni, calcolo del portale.`
  ];
  if (top !== undefined && low !== undefined && top !== low)
    lines.push(
      t`Comune con la media più alta: ${municipalityName(top.place)}, ${w.euros(top.mean)}. Più bassa: ${municipalityName(low.place)}, ${w.euros(low.mean)}.`
    );
  if (region.unpublished > 0)
    lines.push(
      region.unpublished === 1
        ? t`Per 1 comune il MEF non pubblica il dato: sulla mappa resta senza colore.`
        : t`Per ${w.count(region.unpublished)} comuni il MEF non pubblica il dato: sulla mappa restano senza colore.`
    );
  lines.push(t`Scegli un comune dal menu, o toccalo sulla mappa.`);
  return { title: t`${region.name}: ${w.figure(region.amount / region.taxpayers)}`, lines };
}

// Che cosa dire del comune scelto: la sua media accanto a quella della regione e dell'Italia, e se il MEF
// lo pubblica anche per CAP.
export function municipalityText(
  t: Translate,
  locale: string,
  data: IncomeMapSnapshot,
  region: IncomeMapRegion,
  place: IncomeMapMunicipality
): MapSelectionText {
  const w = words(t, locale);
  const mean = meanOf(place);
  const italy = nationalFigures(data);
  const postcodes = place.postcodes ?? [];
  const lines: string[] = [];
  if (mean !== null && place.taxpayers !== null) lines.push(t`${w.count(place.taxpayers)} contribuenti con un reddito complessivo dichiarato.`);
  else lines.push(t`Il MEF non pubblica il reddito complessivo di questo comune: non è zero, è un dato che manca.`);
  lines.push(t`${region.name}: ${w.euros(region.amount / region.taxpayers)}. Tutta l’Italia: ${w.euros(italy.amount / italy.taxpayers)}.`);
  lines.push(
    postcodes.length > 0
      ? t`Il MEF pubblica questo comune anche per CAP: ${w.count(postcodes.length)} CAP, nella tabella qui sotto. Un CAP è una zona postale, non un quartiere.`
      : t`Per questo comune il MEF non pubblica i CAP.`
  );
  return { title: mean === null ? t`${municipalityName(place)}: dato non pubblicato` : t`${municipalityName(place)}: ${w.figure(mean)}`, lines };
}

// --- Le tabelle ----------------------------------------------------------------------------------------

export interface IncomeMapTable {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

function figureCells(t: Translate, w: Words, figures: IncomeMapFigures): readonly string[] {
  const mean = meanOf(figures);
  const missing = t`n.d.`;
  return [figures.taxpayers === null ? missing : w.count(figures.taxpayers), mean === null ? missing : w.count(mean)];
}

// I luoghi di una tabella: prima quelli con il dato, dalla media più alta, poi quelli senza, per nome.
function orderedRows<T extends IncomeMapFigures>(places: readonly T[], name: (place: T) => string): readonly T[] {
  const withData = ranked(places).map(item => item.place);
  const without = places.filter(place => meanOf(place) === null).sort((a, b) => name(a).localeCompare(name(b), "it"));
  return [...withData, ...without];
}

export function regionsTable(t: Translate, locale: string, data: IncomeMapSnapshot): IncomeMapTable {
  const w = words(t, locale);
  return {
    caption: t`Le 20 regioni, dalla media più alta, anno d’imposta ${data.taxYear}. Contribuenti e reddito sono la somma dei comuni: calcolo del portale su dati MEF.`,
    head: [t`Regione`, t`Contribuenti`, t`Reddito medio (€)`],
    rows: rankedRegions(data).map(region => [region.name, ...figureCells(t, w, region)])
  };
}

export function municipalitiesTable(t: Translate, locale: string, data: IncomeMapSnapshot, file: IncomeMapRegionSnapshot): IncomeMapTable {
  const w = words(t, locale);
  return {
    caption: t`I comuni, ${file.name}, dalla media più alta, anno d’imposta ${data.taxYear}. «n.d.»: il MEF non pubblica il dato.`,
    head: [t`Comune`, t`Contribuenti`, t`Reddito medio (€)`],
    rows: orderedRows(file.municipalities, place => place.name).map(place => [municipalityName(place), ...figureCells(t, w, place)])
  };
}

// null per un comune che il MEF non pubblica per CAP.
export function postcodesTable(t: Translate, locale: string, data: IncomeMapSnapshot, place: IncomeMapMunicipality): IncomeMapTable | null {
  const postcodes = place.postcodes ?? [];
  if (postcodes.length === 0) return null;
  const w = words(t, locale);
  return {
    caption: t`I CAP, ${place.name}, dalla media più alta, anno d’imposta ${data.taxYear}. «n.d.»: il MEF non pubblica il dato.`,
    head: [t`CAP`, t`Contribuenti`, t`Reddito medio (€)`],
    rows: orderedRows(postcodes, item => item.code).map(item => [item.code, ...figureCells(t, w, item)])
  };
}
