// Le viste in euro di /mappa-italia: ogni comune è un blocco alto quanto il reddito, o lo stipendio, medio
// che ci si dichiara. In blu i comuni sopra la media italiana. La forma è la stessa del rilievo degli
// abitanti (src/site/population-relief.ts), con un comune al posto di un quadrato.
//
// I numeri vengono da income-map.json; le medie sono divisioni del portale (scripts/sync-income-map.ts).
// Foglia senza DOM: la leggono scripts/build-map.ts, scripts/build-leads.ts e src/site/map-page.ts.

import { widthStyle } from "./answer-bars.ts";
import { assertNever, must } from "./errors.ts";
import { CITIES, type CityName, cityName } from "./map-model.ts";
import { OUTSIDE, type ReliefGrid } from "./population-relief.ts";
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

const euros = (locale: string, value: number): string => `${numberFormat(locale, { maximumFractionDigits: 0 }).format(value)}\u00a0€`;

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

const placeName = (comune: IncomeMapComune): string => `${comune[0].split("/")[0] ?? comune[0]} (${comune[1]})`;

// Il comune toccato, in parole.
export function touchedMoneyText(t: Translate, locale: string, data: IncomeMapSnapshot, measure: MoneyMeasure, owner: number): string {
  const comune = must(data.comuni[owner], "il comune toccato");
  const people = numberFormat(locale, { maximumFractionDigits: 0 }).format(measure === "income" ? comune[2] : comune[4]);
  const amount = euros(locale, valueOf(comune, measure));
  return measure === "income"
    ? t`${placeName(comune)}: ${amount} di reddito medio, su ${people} contribuenti.`
    : t`${placeName(comune)}: ${amount} di stipendio medio, su ${people} dipendenti.`;
}

// --- La terza domanda: le città ------------------------------------------------------------------------

// Le stesse 14 città della classifica degli abitanti, dal reddito medio più alto.
export function incomeCities(data: IncomeMapSnapshot): readonly { readonly name: CityName; readonly income: number }[] {
  return CITIES.map(({ name }) => {
    const comune = must(
      data.comuni.find(item => item[0].split("/")[0] === name),
      `il comune di ${name}`
    );
    return { name, income: comune[3] };
  }).sort((a, b) => b.income - a.income);
}

export function incomeCityTexts(t: Translate, locale: string, data: IncomeMapSnapshot): Readonly<Record<string, string>> {
  const top = must(incomeCities(data)[0], "la città con il reddito più alto");
  const first = data.comuni.reduce((best, comune) => (comune[3] > best[3] ? comune : best));
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    "map-income-label": t`Fra le 14 città il reddito medio dichiarato più alto è a ${cityName(t, top.name)}, nel ${String(data.taxYear)}:`,
    "map-income-value": euros(locale, top.income),
    "map-income-context": t`La media italiana è di ${euros(locale, data.italy.income)}.`,
    "map-income-first": t`Fra tutti i comuni il primo è ${placeName(first)}, con ${euros(locale, first[3])}: sono solo ${integer.format(first[2])} contribuenti, e in un comune piccolo pochi redditi alti spostano la media.`
  };
}

export function incomeRows(t: Translate, locale: string, data: IncomeMapSnapshot): string {
  const cities = incomeCities(data);
  const bars = must(rankBars(cities.map(city => city.income)), "le barre dei redditi");
  return cities
    .map((city, index) => {
      const bar = must(bars.rows[index], "la barra della città");
      return `<li class="rank-bar${index === 0 ? " is-answer" : ""}"><span class="rank-bar-name">${escapeHtml(cityName(t, city.name))}</span><span class="rank-bar-track" aria-hidden="true"><span style="width:${widthStyle(bar.offset)}"></span><span class="rank-bar-fill" style="width:${widthStyle(bar.width)}"></span></span><span class="rank-bar-value">${euros(locale, city.income)}</span></li>`;
    })
    .join("");
}
