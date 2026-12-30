import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { TransactionTaxRate, TransactionTaxSnapshot } from "../src/site/types.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";

// La «Tobin tax» (/tobin-tax): l'imposta sulle transazioni finanziarie, le aliquote di legge e gli incassi.
// Come inflation.json è una serie copiata a mano da documenti ufficiali: norme e bollettini in PDF, che non
// hanno una versione da leggere con un programma. Lo script non scarica niente: controlla i valori e scrive.
//
// Che cosa aggiornare, e quando:
// - RATES, quando una legge cambia le aliquote. Una riga «passed» diventa «law» dal 1° gennaio, con il testo in Gazzetta
//   Ufficiale (la norma aggiornata è su Normattiva, d.lgs. 174/2024, art. 42), con il suo riferimento;
// - MONTHLY, con le appendici statistiche del bollettino delle entrate tributarie (tabella 17, capitolo 1211);
// - YEARLY, con il bollettino di dicembre, che corregge anche i due anni prima.
const OUTPUT = fileURLToPath(new URL("../public/data/transaction-tax.json", import.meta.url));
const OFFICIAL_HOST = /^(www\.(finanze\.gov\.it|normattiva\.it|rgs\.mef\.gov\.it|senato\.it))$/;
// Il giorno in cui i valori qui sotto sono stati confrontati con i documenti.
const CHECKED_AT = "2026-12-30T00:00:00.000Z";

const BULLETINS = "https://www.finanze.gov.it/export/sites/finanze/.galleries/Documenti/entrate_tributarie_";
const bulletin = (year: number, month: string): string => `${BULLETINS}${String(year)}/Bollettino-entrate-appendici-statistiche_${month}_${String(year)}.pdf`;

const LAW_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-11-05;174~art42";
const BILL_URL =
  "https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/attivita_istituzionali/formazione_e_gestione_del_bilancio/bilancio_di_previsione/bilancio_finanziario/2027-2029/DLB/DLB-01-DELIBERATIVO-RELAZIONE-E-ARTICOLATO.pdf";

// Il testo approvato in via definitiva dal Senato il 29 dicembre 2026, uguale a quello della Camera.
const PASSED_URL = "https://www.senato.it/service/PDF/PDFServer/BGT/01536202.pdf";

const RATES = [
  {
    year: 2025,
    status: "law",
    onExchange: 0.1,
    offExchange: 0.2,
    reference: "D.lgs. 174/2024, art. 42, testo in vigore fino al 31 dicembre 2025",
    url: LAW_URL
  },
  { year: 2026, status: "law", onExchange: 0.2, offExchange: 0.4, reference: "D.lgs. 174/2024, art. 42, modificato dalla legge 199/2025", url: LAW_URL },
  {
    year: 2027,
    status: "passed",
    onExchange: 0.4,
    offExchange: 0.8,
    reference: "Legge di bilancio 2027, art. 1, comma 68, testo approvato dal Senato il 29 dicembre 2026",
    url: PASSED_URL
  }
] as const satisfies readonly TransactionTaxRate[];

// La relazione tecnica all'art. 15 del disegno di legge: previsione 2026 dell'imposta sulle azioni (codice
// tributo 4058) e maggior gettito annuo dal 2027, il 100% di quella previsione.
const FORECAST = { year: 2027, base: 1380, extra: 1380, url: BILL_URL } as const satisfies TransactionTaxSnapshot["forecast"];

// Per ogni anno il bollettino più recente che lo riporta: consuntivo fino al 2024, preconsuntivo per il 2025.
const YEARLY = [
  { year: 2015, millions: 480, url: bulletin(2017, "Dicembre") },
  { year: 2016, millions: 400, url: bulletin(2018, "Dicembre") },
  { year: 2017, millions: 432, url: bulletin(2019, "Dicembre") },
  { year: 2018, millions: 429, url: bulletin(2020, "Dicembre") },
  { year: 2019, millions: 354, url: bulletin(2021, "Dicembre") },
  { year: 2020, millions: 365, url: bulletin(2021, "Dicembre") },
  { year: 2021, millions: 413, url: bulletin(2023, "Dicembre") },
  { year: 2022, millions: 461, url: bulletin(2024, "Dicembre") },
  { year: 2023, millions: 367, url: bulletin(2025, "Dicembre") },
  { year: 2024, millions: 546, url: bulletin(2026, "Ottobre") },
  { year: 2025, millions: 710, url: bulletin(2026, "Ottobre") }
] as const satisfies TransactionTaxSnapshot["yearly"];

const MONTHLY = {
  year: 2026,
  url: bulletin(2026, "Ottobre"),
  millions: [51, 94, 108, 156, 132, 105, 168, 103, 91, 102],
  yearBefore: [50, 35, 52, 66, 66, 69, 79, 55, 58, 56]
} as const satisfies TransactionTaxSnapshot["monthly"];

function officialUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname)) throw new OfficialHostError(value, `Fonte non ufficiale: ${value}`);
  return value;
}

export function buildTransactionTax(): TransactionTaxSnapshot {
  const snapshot: TransactionTaxSnapshot = {
    source: {
      label: "MEF, Dipartimento delle Finanze · imposta sulle transazioni finanziarie",
      note: "Valori copiati a mano dalle norme e dai bollettini in PDF: non provengono da BDAP. Accertamenti di competenza (capitolo 1211), milioni di euro.",
      url: "https://www.finanze.gov.it/it/archivi/notizie/dettaglio-notizie/Entrate-tributarie-ottobre-2026-00002/",
      retrievedAt: CHECKED_AT,
      datasets: [
        { id: "revenue", code: "Bollettino delle entrate tributarie, appendici statistiche, tabella 17 (cap. 1211)", url: MONTHLY.url },
        { id: "law", code: "D.lgs. 174/2024, artt. 42-50", url: LAW_URL },
        { id: "passed", code: "Legge di bilancio 2027, art. 1, comma 68, testo approvato dal Senato", url: PASSED_URL },
        { id: "bill", code: "Disegno di legge di bilancio 2027, relazione tecnica all'art. 15", url: BILL_URL }
      ]
    },
    capitalisationThreshold: 500,
    rates: RATES,
    forecast: FORECAST,
    yearly: YEARLY,
    monthly: MONTHLY
  };
  validateTransactionTax(snapshot);
  return snapshot;
}

// Prima di scrivere: solo indirizzi ufficiali, anni di fila, in Borsa la metà dell'aliquota ordinaria, un'aliquota
// che non vale ancora solo in fondo, mesi confrontabili e, per l'anno prima, dentro il totale dell'anno.
export function validateTransactionTax({ source, rates, forecast, yearly, monthly }: TransactionTaxSnapshot): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(OUTPUT, message);
  };
  for (const url of [
    source.url,
    monthly.url,
    forecast.url,
    ...source.datasets.map(item => item.url),
    ...rates.map(item => item.url),
    ...yearly.map(item => item.url)
  ])
    officialUrl(url);
  for (const rows of [rates, yearly])
    if (rows.length < 2 || rows.some((row, index) => index > 0 && row.year !== (rows[index - 1]?.year ?? 0) + 1)) fail("Anni mancanti o fuori ordine");
  if (rates.some(rate => !(rate.onExchange > 0) || Math.abs(rate.onExchange * 2 - rate.offExchange) > 1e-9))
    fail("In Borsa l'aliquota è la metà di quella ordinaria");
  if (rates.some((rate, index) => rate.status === "passed" && index < rates.length - 1))
    fail("Dopo un'aliquota che non vale ancora non può esserci un'altra aliquota");
  if (rates.filter(rate => rate.status === "law").length < 2) fail("Servono l'aliquota in vigore e quella prima");
  if (!rates.some(rate => rate.year === forecast.year) || !(forecast.base > 0 && forecast.extra > 0)) fail("La stima del governo non ha la sua aliquota");
  const { millions, yearBefore } = monthly;
  // Tre mesi almeno: con meno il confronto dice quasi solo gennaio, che incassa gli acquisti dell'anno prima.
  if (millions.length < 3 || millions.length > 12 || millions.length !== yearBefore.length) fail("I mesi dei due anni non si confrontano");
  if ([...millions, ...yearBefore, ...yearly.map(item => item.millions)].some(value => !(value > 0))) fail("Incasso non positivo");
  const before = yearly.find(item => item.year === monthly.year - 1)?.millions ?? 0;
  if (yearBefore.reduce((sum, value) => sum + value, 0) > before) fail("I mesi superano il totale dell'anno");
}

export async function syncTransactionTax(output = OUTPUT): Promise<TransactionTaxSnapshot> {
  const snapshot = buildTransactionTax();
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Imposta sulle transazioni finanziarie: ${String(snapshot.monthly.millions.length)} mesi del ${String(snapshot.monthly.year)} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncTransactionTax().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
