import { must } from "../errors.ts";
import type { CivicEvidenceSnapshot, CivicMetric, CivicSeries } from "../types.ts";
import type { CourseCopy, LearningSource, LearningUnit } from "./types.ts";

export function civicSeries(snapshot: CivicEvidenceSnapshot, id: CivicMetric): CivicSeries {
  return must(
    snapshot.series.find(series => series.id === id),
    "civic series: " + id
  );
}

export function civicObservation(series: CivicSeries, geo: string, year: number): { readonly value: number | null; readonly flag: string } {
  return series.observations.find(row => row.geo === geo && row.year === year) ?? { value: null, flag: "" };
}

/** Descending common years; never combine each country's independently latest value. */
export function civicCommonYears(series: CivicSeries, geos: readonly string[]): readonly number[] {
  return [...new Set(series.observations.map(row => row.year))]
    .filter(year => geos.every(geo => civicObservation(series, geo, year).value !== null))
    .sort((a, b) => b - a);
}

export function civicCountry(geo: string, { t, locale }: CourseCopy): string {
  return geo === "EU27_2020" ? t`Unione europea (27 paesi)` : (new Intl.DisplayNames(locale, { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo);
}

export function civicMetricCopy(id: CivicMetric, { t }: CourseCopy): { readonly label: string; readonly note: string; readonly unit: LearningUnit } {
  switch (id) {
    case "employment":
      return {
        label: t`Persone occupate, 20–64 anni`,
        unit: "percent",
        note: t`Eurostat, lfsi_emp_a. Occupati in percentuale della popolazione di 20–64 anni, entrambi i sessi, media annuale. Non misura ore, retribuzione o stabilità del lavoro.`
      };
    case "unmetCare":
      return {
        label: t`Bisogni di cure non soddisfatti`,
        unit: "percent",
        note: t`Eurostat, hlth_silc_08. Persone di almeno 16 anni in famiglie private che riferiscono cure mediche non ricevute nei 12 mesi precedenti per costo, distanza o liste di attesa. Percentuale di tutta la popolazione di almeno 16 anni, non dei soli pazienti che avevano bisogno di cure. Sono risposte a un’indagine, non tempi di attesa amministrativi.`
      };
    case "waitingCare":
      return {
        label: t`Cure non ricevute per liste di attesa`,
        unit: "percent",
        note: t`Eurostat, hlth_silc_08, motivo principale WLIST. Stessa base: tutta la popolazione di almeno 16 anni in famiglie private. Non è la quota di prenotazioni in ritardo, né un’attesa media in giorni.`
      };
    case "costCare":
      return {
        label: t`Cure non ricevute perché troppo costose`,
        unit: "percent",
        note: t`Eurostat, hlth_silc_08, motivo principale TXP. Percentuale di tutta la popolazione di almeno 16 anni in famiglie private. Non misura quante persone abbiano pagato una visita privata.`
      };
    case "treatableMortality":
      return {
        label: t`Mortalità trattabile prima dei 75 anni`,
        unit: "mortality",
        note: t`Eurostat, hlth_cd_apr, TRT. Decessi per cause considerate trattabili con assistenza tempestiva ed efficace, prima dei 75 anni, per 100.000 abitanti. Tasso standardizzato per età: corregge le diverse strutture anagrafiche. Un valore inferiore è favorevole su questo indicatore; non riassume l’intero sistema sanitario né attribuisce ogni morte a un disservizio.`
      };
    case "interest":
      return {
        label: t`Interessi annui delle amministrazioni pubbliche`,
        unit: "billion",
        note: t`Eurostat, gov_10a_main, S13, D41PAY. Interessi delle intere amministrazioni pubbliche secondo i conti nazionali, non solo del bilancio dello Stato. Milioni di euro convertiti in miliardi dal portale; competenza economica, non un conto di cassa.`
      };
    case "deficit":
      return {
        label: t`Accreditamento / indebitamento netto`,
        unit: "billion",
        note: t`Eurostat, gov_10a_main, S13, B9. Saldo annuale delle amministrazioni pubbliche: negativo per l’indebitamento netto. Milioni di euro convertiti in miliardi. La variazione del debito può differire per aggiustamenti stock-flussi.`
      };
  }
}

export function civicSource(snapshot: CivicEvidenceSnapshot, id: CivicMetric, copy: CourseCopy): LearningSource {
  const series = civicSeries(snapshot, id);
  return {
    label: "Eurostat · " + series.code,
    url: series.apiUrl,
    snapshot: "/data/civic-evidence.json",
    retrievedAt: snapshot.source.retrievedAt,
    note: civicMetricCopy(id, copy).note
  };
}

export function civicDisplayValue(series: CivicSeries, value: number | null): number | null {
  return value === null ? null : series.unit === "MIO_EUR" ? value / 1000 : value;
}
