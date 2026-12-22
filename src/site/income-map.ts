// Le viste in euro di /mappa-italia: ogni comune è un blocco alto quanto il reddito, o lo stipendio, medio
// che ci si dichiara. In blu i comuni sopra la media italiana. La forma è la stessa del rilievo degli
// abitanti (src/site/population-relief.ts), con un comune al posto di un quadrato.
//
// I numeri vengono da income-map.json; le medie sono divisioni del portale (scripts/sync-income-map.ts).
// Foglia senza DOM: la leggono scripts/build-map.ts, scripts/build-leads.ts e src/site/map-page.ts.

import { widthStyle } from "./answer-bars.ts";
import { assertNever, must } from "./errors.ts";
import { OUTSIDE, type ReliefGrid } from "./population-relief.ts";
import { regionOf } from "./province-regions.ts";
import { rankBars } from "./rank-bars.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { IncomeMapComune, IncomeMapSnapshot, Translate } from "./types.ts";

export const MONEY_MEASURES = ["income", "salary"] as const;
export type MoneyMeasure = (typeof MONEY_MEASURES)[number];

// L'altezza del comune più alto, in chilometri della carta: qui le colonne sono larghe e piene, e più alte
// nasconderebbero quello che hanno dietro.
const MONEY_PEAK = 150;
// La colonna di riferimento accanto al disegno, in euro.
export const KEY_EUROS = 25_000;

function valueOf(comune: IncomeMapComune, measure: MoneyMeasure): number {
  switch (measure) {
    case "income":
      return comune[3];
    case "salary":
      return comune[5];
    default:
      return assertNever(measure, "misura in euro della mappa");
  }
}

// Che cosa mostra la mappa: gli abitanti della prima vista, o una delle due misure in euro.
export const MAP_VIEWS = ["residents", ...MONEY_MEASURES] as const;
export type MapView = (typeof MAP_VIEWS)[number];

export function isMapView(value: string | null | undefined): value is MapView {
  return MAP_VIEWS.some(view => view === value);
}

export const euros = (locale: string, value: number): string => `${numberFormat(locale, { maximumFractionDigits: 0 }).format(value)}\u00a0€`;

// La griglia degli abitanti con gli euro al posto degli abitanti.
export function moneyGrid(base: ReliefGrid, data: IncomeMapSnapshot, measure: MoneyMeasure): ReliefGrid {
  if (data.width !== base.width || data.height !== base.height || data.origin.east !== base.east || data.origin.north !== base.north)
    throw new RangeError("i redditi e gli abitanti non stanno sulla stessa griglia");
  const cells = new Int32Array(base.cells.length).fill(OUTSIDE);
  const blocks = new Int32Array(base.cells.length).fill(OUTSIDE);
  const values = data.comuni.map(comune => valueOf(comune, measure));
  const highest = values.reduce((top, value) => Math.max(top, value), 0);
  const edges: number[] = [];
  data.rows.forEach((runs, line) => {
    let run = 0;
    let left = runs[1] ?? 0;
    for (let column = 0; column < base.width; column += 1) {
      const index = line * base.width + column;
      if ((base.cells[index] ?? OUTSIDE) < 0) continue;
      while (left === 0 && run + 2 < runs.length) {
        run += 2;
        left = runs[run + 1] ?? 0;
      }
      left -= 1;
      const owner = runs[run] ?? OUTSIDE;
      const value = values[owner];
      if (value === undefined) continue;
      cells[index] = value;
      blocks[index] = owner;
      if (base.shore[index] === 1 || value > highest * 0.6) edges.push(index);
    }
  });
  return { ...base, cells, blocks, highest, edges, peak: MONEY_PEAK };
}

// Da quanti euro in su un comune è in blu: sopra la media italiana, non alla pari.
export function moneyThreshold(data: IncomeMapSnapshot, measure: MoneyMeasure): number {
  return moneyAverage(data, measure) + 1;
}

function moneyAverage(data: IncomeMapSnapshot, measure: MoneyMeasure): number {
  return measure === "income" ? data.italy.income : data.italy.salary;
}

// Le frasi della prima scheda quando la mappa mostra gli euro: le stesse chiavi di mapTexts.
export function moneyTexts(t: Translate, locale: string, data: IncomeMapSnapshot, measure: MoneyMeasure): Readonly<Record<string, string>> {
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const average = moneyAverage(data, measure);
  const above = integer.format(data.comuni.filter(comune => valueOf(comune, measure) > average).length);
  const all = integer.format(data.comuni.length);
  const amount = euros(locale, average);
  const year = String(data.taxYear);
  const legend = t`In blu i comuni sopra la media italiana, in grigio gli altri.`;
  const key = t`Una colonna alta così: ${euros(locale, KEY_EUROS)}`;
  switch (measure) {
    case "income":
      return {
        "map-title": t`Dove sono più alti i redditi in Italia?`,
        "map-phone-value": amount,
        "map-phone-context": t`il reddito medio dichiarato in Italia nel ${year}. Lo superano i comuni in blu: ${above} su ${all}.`,
        "map-lead": t`In Italia il reddito medio dichiarato è di ${amount} lordi (${year}). Lo superano ${above} comuni su ${all}.`,
        "map-legend": legend,
        "map-key": key
      };
    case "salary":
      return {
        "map-title": t`Dove sono più alti gli stipendi in Italia?`,
        "map-phone-value": amount,
        "map-phone-context": t`lo stipendio medio lordo in Italia nel ${year}, anche part-time o per pochi mesi. Lo superano i comuni in blu: ${above} su ${all}.`,
        "map-lead": t`In Italia lo stipendio medio è di ${amount} lordi all’anno (${year}), contando anche chi lavora part-time o per pochi mesi. Lo superano ${above} comuni su ${all}.`,
        "map-legend": legend,
        "map-key": key
      };
    default:
      return assertNever(measure, "misura in euro della mappa");
  }
}

export const placeName = (comune: IncomeMapComune): string => `${comune[0].split("/")[0] ?? comune[0]} (${comune[1]})`;

// Il comune toccato, in parole.
export function touchedMoneyText(t: Translate, locale: string, data: IncomeMapSnapshot, measure: MoneyMeasure, owner: number): string {
  const comune = must(data.comuni[owner], "il comune toccato");
  const people = numberFormat(locale, { maximumFractionDigits: 0 }).format(measure === "income" ? comune[2] : comune[4]);
  const amount = euros(locale, valueOf(comune, measure));
  return measure === "income"
    ? t`${placeName(comune)}: ${amount} di reddito medio, su ${people} contribuenti.`
    : t`${placeName(comune)}: ${amount} di stipendio medio, su ${people} dipendenti.`;
}

// --- Le regioni e il proprio comune ----------------------------------------------------

export interface RegionIncome {
  readonly name: string;
  readonly income: number;
}

// Il reddito medio di ogni regione, dal più alto: i redditi dei comuni sommati e divisi per i contribuenti.
export function incomeRegions(data: IncomeMapSnapshot): readonly RegionIncome[] {
  const totals = new Map<string, { readonly taxpayers: number; readonly amount: number }>();
  for (const comune of data.comuni) {
    const name = must(regionOf(comune[1]), `la regione di ${comune[1]}`);
    const { taxpayers, amount } = totals.get(name) ?? { taxpayers: 0, amount: 0 };
    totals.set(name, { taxpayers: taxpayers + comune[2], amount: amount + comune[2] * comune[3] });
  }
  return [...totals].map(([name, { taxpayers, amount }]) => ({ name, income: amount / taxpayers })).sort((a, b) => b.income - a.income);
}

// Le venti regioni in ordine e, se c'è, il comune scelto al suo posto fra loro, sulla stessa scala.
export function incomeRegionRows(locale: string, data: IncomeMapSnapshot, picked: IncomeMapComune | null = null): string {
  const regions = incomeRegions(data);
  const highest = regions[0];
  const rows = [
    ...regions.map(region => ({ name: region.name, income: region.income, state: region === highest ? " is-answer" : "" })),
    ...(picked === null ? [] : [{ name: placeName(picked), income: picked[3], state: " is-picked" }])
  ].sort((a, b) => b.income - a.income);
  const bars = must(rankBars(rows.map(row => row.income)), "le barre delle regioni");
  return rows
    .map((row, index) => {
      const bar = must(bars.rows[index], "la barra della regione");
      return `<li class="rank-bar${row.state}"><span class="rank-bar-name">${escapeHtml(row.name)}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${euros(locale, row.income)}</span></li>`;
    })
    .join("");
}

const plain = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");

// I comuni che cominciano con quello che si scrive: prima chi si chiama proprio così, poi dal comune con
// più contribuenti, come la ricerca di /comuni parte da quello con più residenti.
const SUGGESTIONS = 5;

export function findComuni(data: IncomeMapSnapshot, typed: string): readonly { readonly name: string; readonly comune: IncomeMapComune }[] {
  const asked = plain(typed);
  if (asked === "") return [];
  return data.comuni
    .map(comune => ({ name: placeName(comune), comune }))
    .filter(item => plain(item.name).startsWith(asked))
    .sort((a, b) => Number(plain(b.comune[0]) === asked) - Number(plain(a.comune[0]) === asked) || b.comune[2] - a.comune[2])
    .slice(0, SUGGESTIONS);
}
