// europe.json come viaggia e come si legge: per ogni paese il primo anno e i valori in fila, le note
// di qualità solo dove ci sono (EuropeWireSnapshot, in types.ts). Puro e senza DOM: lo usano
// scripts/sync-europe.ts per scrivere il file, la pagina (europe.ts) e scripts/build-leads.ts per
// leggerlo. Sta fuori da europe-model.ts perché quello è anche sul percorso critico delle pagine
// "Come va l'Italia?", che europe.json non lo leggono.
import type { EuropeMetric, EuropeObservation, EuropeSnapshot, EuropeUnit, EuropeWireSeries, EuropeWireSnapshot, EuropeYearSeries } from "./types.ts";

// Le grandezze e le unità, tutte: le chiavi sono il tipo intero, quindi se un giorno EuropeMetric o
// EuropeUnit cresce questo file smette di compilare finché non la nomina (una voce dimenticata
// sparirebbe dal file scritto).
const METRIC_KEYS: Readonly<Record<EuropeMetric, true>> = {
  debt: true,
  pensions: true,
  populationAverage: true,
  populationJanuary: true,
  TOTAL: true,
  GF01: true,
  GF02: true,
  GF03: true,
  GF04: true,
  GF05: true,
  GF06: true,
  GF07: true,
  GF08: true,
  GF09: true,
  GF10: true,
  GF0107: true
};
const UNIT_KEYS: Readonly<Record<EuropeUnit, true>> = { PC_GDP: true, PC_TOT: true, MIO_EUR: true, NR: true };
const isMetric = (key: string): key is EuropeMetric => Object.hasOwn(METRIC_KEYS, key);
const isUnit = (key: string): key is EuropeUnit => Object.hasOwn(UNIT_KEYS, key);

function encodeYears(years: EuropeYearSeries): EuropeWireSeries | null {
  const keys = Object.keys(years)
    .map(Number)
    .sort((a, b) => a - b);
  const from = keys[0];
  const to = keys.at(-1);
  if (from === undefined || to === undefined) return null;
  const values: (number | null)[] = [];
  const flags: Record<string, string> = {};
  for (let year = from; year <= to; year++) {
    const cell = years[String(year)];
    values.push(cell?.value ?? null);
    if (cell?.flag) flags[String(year)] = cell.flag;
  }
  return Object.keys(flags).length ? { from, values, flags } : { from, values };
}

// Un anno senza valore né nota dentro la serie torna come cella mancante ({value: null, flag: ""}),
// che è quello che il modello legge anche per un anno assente: il primo e l'ultimo anno restano gli
// estremi della serie, gli unici che historyYears guarda.
function decodeYears(series: EuropeWireSeries): EuropeYearSeries {
  const years: Record<string, EuropeObservation> = {};
  series.values.forEach((value, index) => {
    const year = String(series.from + index);
    years[year] = { value, flag: series.flags?.[year] ?? "" };
  });
  return years;
}

type SeriesTree<Leaf> = Readonly<Partial<Record<EuropeMetric, Readonly<Partial<Record<EuropeUnit, Readonly<Record<string, Leaf>>>>>>>>;

function mapSeries<From, To>(
  series: SeriesTree<From>,
  convert: (value: From) => To | null
): Partial<Record<EuropeMetric, Partial<Record<EuropeUnit, Record<string, To>>>>> {
  const out: Partial<Record<EuropeMetric, Partial<Record<EuropeUnit, Record<string, To>>>>> = {};
  for (const metric of Object.keys(series).filter(isMetric)) {
    const units = series[metric];
    if (!units) continue;
    const outUnits: Partial<Record<EuropeUnit, Record<string, To>>> = {};
    for (const unit of Object.keys(units).filter(isUnit)) {
      const geos = units[unit];
      if (!geos) continue;
      const outGeos: Record<string, To> = {};
      for (const [geo, value] of Object.entries(geos)) {
        const converted = convert(value);
        if (converted !== null) outGeos[geo] = converted;
      }
      outUnits[unit] = outGeos;
    }
    out[metric] = outUnits;
  }
  return out;
}

export function encodeEuropeSnapshot(snapshot: EuropeSnapshot): EuropeWireSnapshot {
  return { source: snapshot.source, geographies: snapshot.geographies, series: mapSeries(snapshot.series, encodeYears) };
}

export function decodeEuropeSnapshot(wire: EuropeWireSnapshot): EuropeSnapshot {
  return { source: wire.source, geographies: wire.geographies, series: mapSeries(wire.series, decodeYears) };
}
