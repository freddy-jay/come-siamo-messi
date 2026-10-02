// La frase d'apertura di /europa, pura: la usano la pagina (europe.ts, che la riscrive a ogni scelta)
// e scripts/build-leads.ts, che la scrive nell'HTML con la scelta di partenza. Stessa funzione, stessi
// byte: la pagina non salta quando i dati arrivano (D33). Sta fuori da europe-model.ts perché quello
// è anche sul percorso critico delle tre pagine "Come va l'Italia?", che la frase non la usano.
import { availableYears, observation, ranking } from "./europe-model.ts";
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

// La risposta (in grassetto nella pagina) e il contesto che la segue. null se manca il valore
// dell'Italia: la frase non si scrive senza il suo numero.
export function europeLead(
  t: Translate,
  locale: string,
  snapshot: EuropeSeriesHolder,
  choice: EuropeLeadChoice
): { readonly answer: string; readonly context: string } | null {
  const italyValue = observation(snapshot, choice.metric, choice.unit, "IT", choice.year).value;
  if (!isFiniteNumber(italyValue)) return null;
  const ranks = ranking(snapshot, choice.metric, choice.unit, choice.year);
  const italyRank = ranks.rows.find(row => row.geo === "IT");
  const aggregate = observation(snapshot, choice.metric, choice.unit, choice.aggregate, choice.year);
  const format = europeValueFormatter(t, locale);
  const metricNames = europeMetricNames(t);
  const label = (geo: string): string => countryName(locale, geo);
  const name = metricNames[choice.metric];
  const subject =
    choice.metric === "debt"
      ? t`il debito pubblico italiano`
      : choice.metric === "pensions"
        ? t`la spesa per le pensioni in Italia`
        : choice.metric === "TOTAL"
          ? t`la spesa pubblica italiana`
          : t`la spesa pubblica italiana in ${name.toLocaleLowerCase(locale)}`;
  // L'articolo davanti a un numero segue la pronuncia: "lo 0,9%", "l'8%", "l'11%", "l'81,7%", "il 137,1%".
  // In inglese la traduzione lascia cadere il segnaposto dell'articolo.
  const article = (value: number): string => {
    if (!locale.startsWith("it")) return "";
    const n = Math.floor(Math.abs(value));
    if (n === 0) return "lo ";
    const vowel =
      n === 1 ||
      n === 8 ||
      n === 11 ||
      (n >= 80 && n <= 89) ||
      (n >= 800 && n <= 899) ||
      (n >= 8000 && n <= 8999) ||
      (n >= 11000 && n <= 11999) ||
      (n >= 80000 && n <= 89999);
    return vowel ? "l’" : "il ";
  };
  const measure =
    choice.unit === "gdp"
      ? t`vale ${article(italyValue)}${format(italyValue, choice.unit)} del prodotto interno lordo (PIL)`
      : choice.unit === "spending"
        ? t`assorbe ${article(italyValue)}${format(italyValue, choice.unit)} della spesa pubblica`
        : t`vale ${format(italyValue, choice.unit)} per abitante`;
  const count = ranks.rows.length;
  const top = ranks.rows[0];
  const first = top && top.geo !== "IT" ? label(top.geo) : "";
  const position = !italyRank
    ? ""
    : italyRank.rank === 1
      ? t`il valore più alto tra i ${count} Stati UE con dati`
      : italyRank.rank === 2
        ? t`il secondo valore più alto tra i ${count} Stati UE (il più alto: ${first})`
        : t`${italyRank.rank}ª su ${count} Stati UE, dal valore più alto al più basso`;
  const tied = italyRank?.tied ? ` (${t`a pari merito`})` : "";
  // "scuola" mandava a vuoto: nel menu la voce si chiama "Istruzione" e chi la cercava alla S
  // non la trovava. Le quattro parole citate sono ora i nomi esatti di quattro voci del menu.
  // La risposta in grassetto, come su /pensioni: il resto della frase (il riferimento UE-27 e
  // l’invito ai comandi) resta nel colore della frase d’apertura. PIL si scioglie la prima volta.
  return {
    answer: t`Nel ${choice.year} ${subject} ${measure}: ${position}${tied}.`,
    context: `${t`UE-27 nel complesso: ${format(aggregate.value, choice.unit)}.`} ${t`Cambia voce e misura qui sotto: sanità, istruzione, difesa, pensioni.`}`
  };
}

// Il nome dell'unità sotto la cifra e nelle tabelle.
export function europeUnitNames(t: Translate): Record<EuropeDisplayUnit, string> {
  return { gdp: t`% del PIL`, spending: t`% della spesa pubblica totale`, perCapita: t`Euro per abitante` };
}

// Il riquadro della risposta di /europa (D33): la riga con voce e anno, la cifra dell'Italia con la
// sua unità, la posizione in classifica e la nota sull'unità. Lo scrive europe.ts a ogni scelta e
// scripts/build-leads.ts nell'HTML per la prima resa (debito in % del PIL, l'ultimo anno comune).
// La cifra è il solo testo: la sigla di una segnalazione Eurostat la aggiunge europe.ts.
export interface EuropeAnswer {
  readonly heading: string;
  readonly value: string;
  readonly unit: string;
  readonly rank: string;
  readonly rankNote: string;
  readonly note: string;
}

export function europeAnswer(t: Translate, locale: string, snapshot: EuropeSeriesHolder, choice: EuropeLeadChoice): EuropeAnswer {
  const rows = ranking(snapshot, choice.metric, choice.unit, choice.year).rows;
  const italy = rows.find(row => row.geo === "IT");
  const unitHelp =
    choice.unit === "gdp"
      ? t`Quanto pesa sull’economia del Paese. Fonte: Eurostat.`
      : choice.unit === "spending"
        ? t`Su 100 euro di spesa pubblica, quanti vanno a questa voce. Fonte: Eurostat.`
        : t`Euro nominali per abitante, senza correzione per il costo della vita. Fonte: Eurostat; calcolo del portale.`;
  return {
    heading: `${t`Italia`} · ${europeMetricNames(t)[choice.metric]} · ${choice.year}`,
    value: europeValueFormatter(t, locale)(observation(snapshot, choice.metric, choice.unit, "IT", choice.year).value, choice.unit),
    unit: europeUnitNames(t)[choice.unit],
    rank: italy ? t`${italy.rank}ª su ${rows.length}` : t`Non disponibile`,
    rankNote: `${t`tra gli Stati UE con dati, dal valore più alto al più basso`}${italy?.tied ? ` · ${t`a pari merito`}` : ""}`,
    note: `${unitHelp}${choice.metric === "pensions" ? ` ${t`Pensioni: regimi collettivi pubblici e privati (ESSPROS).`}` : ""}`
  };
}
