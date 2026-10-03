// I testi della classifica di /europa, puri: i nomi delle voci e delle unità, il formato dei valori,
// la scelta di partenza e la didascalia sotto le barre. Li usano la pagina (europe.ts), la scheda della
// spesa (europe-spending-model.ts) e scripts/build-leads.ts, che scrive la didascalia nell'HTML: stessa
// funzione, stessi byte, la pagina non salta quando i dati arrivano (D33). La frase d'apertura della
// pagina è la risposta della prima scheda e sta in europe-spending-model.ts (spendingLead). Sta fuori
// da europe-model.ts perché quello è anche sul percorso critico delle tre pagine "Come va l'Italia?".
import { availableYears } from "./europe-model.ts";
import type { EuropeChartMetric, EuropeDisplayUnit, EuropeSeriesHolder } from "./europe-model.ts";
import { numberFormat } from "./text.ts";
import type { Translate } from "./types.ts";

const isFiniteNumber = (value: number | null): value is number => Number.isFinite(value);

export function europeMetricNames(t: Translate): Record<EuropeChartMetric, string> {
  return {
    pensions: t`Pensioni`,
    debt: t`Debito pubblico`,
    TOTAL: t`Spesa pubblica totale`,
    GF01: t`Servizi pubblici generali`,
    GF02: t`Difesa`,
    GF03: t`Ordine pubblico e sicurezza`,
    GF04: t`Affari economici`,
    GF05: t`Protezione dell’ambiente`,
    GF06: t`Abitazioni e servizi collettivi`,
    GF07: t`Sanità`,
    GF08: t`Cultura, ricreazione e religione`,
    GF09: t`Istruzione`,
    GF10: t`Protezione sociale`
  };
}

// Il valore con la sua unità: euro interi per abitante, quote con un decimale. I formattatori si
// costruiscono una volta: uno per cifra voleva dire oltre duecento Intl.NumberFormat a disegno.
export function europeValueFormatter(t: Translate, locale: string): (value: number | null, unit: EuropeDisplayUnit) => string {
  const whole = numberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
    tenths = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (value, unit) =>
    isFiniteNumber(value) ? (unit === "perCapita" ? whole : tenths).format(value) + (unit === "perCapita" ? "\u00a0€" : "%") : t`Non disponibile`;
}

// Il nome di un paese nella lingua della pagina (la Grecia è EL per Eurostat, GR per Intl).
export function countryName(locale: string, geo: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}

export interface EuropeLeadChoice {
  readonly metric: EuropeChartMetric;
  readonly unit: EuropeDisplayUnit;
  readonly year: number;
  readonly aggregate: string;
}

// La scelta di partenza della pagina: debito in % del PIL, ultimo anno comune a Italia e UE-27.
export function defaultEuropeChoice(snapshot: EuropeSeriesHolder): EuropeLeadChoice | null {
  const year = availableYears(snapshot, "debt", "gdp", ["IT", "EU27_2020"]).at(-1);
  return year === undefined ? null : { metric: "debt", unit: "gdp", year, aggregate: "EU27_2020" };
}

// Il nome dell'unità sotto la cifra e nelle tabelle.
export function europeUnitNames(t: Translate): Record<EuropeDisplayUnit, string> {
  return { gdp: t`% del PIL`, spending: t`% della spesa pubblica totale`, perCapita: t`Euro per abitante` };
}

// La riga sotto la classifica (D38): che cosa è messo in fila e in che ordine (la linea tratteggiata
// porta scritto «UE-27») e, per gli euro per abitante, che il conto è del portale. La scrivono europe.ts a ogni
// scelta e scripts/build-leads.ts nell'HTML per la prima resa.
export function europeRankingCaption(t: Translate, choice: EuropeLeadChoice): string {
  return [
    t`${europeMetricNames(t)[choice.metric]}, ${europeUnitNames(t)[choice.unit]}, ${choice.year}: dal valore più alto al più basso, non dal migliore al peggiore.`,
    choice.unit === "perCapita" ? t`Per abitante: calcolo del portale.` : ""
  ]
    .filter(Boolean)
    .join(" ");
}
