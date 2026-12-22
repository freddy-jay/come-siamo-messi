import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TAX_ITEM_KEYS, type TaxItemKey, type TaxItemPair, type TaxItemsSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "./errors.ts";
import { isoUpdated, readSdmxCsv, type SdmxObservation } from "./sync-come-va.ts";
import { fetchOfficialText, officialEurostatUrl } from "./sync-inequality.ts";

// Di che cosa sono fatti tasse e contributi, Italia e UE-27 (/pressione-fiscale): il totale e le sue quattro
// voci più riconoscibili, tutte da Eurostat gov_10a_taxag, amministrazioni pubbliche (S13), in % del PIL,
// annuale. «Tutto il resto» non si scarica: è il totale meno le quattro voci, calcolo del portale
// (src/site/tax-items-model.ts). Il controllo sull'host è quello di sync-inequality.ts.
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";
const OUTPUT = fileURLToPath(new URL("../public/data/tax-items.json", import.meta.url));
const CODE = "gov_10a_taxag";
const EU27 = "EU27_2020";

// Chiavi SDMX freq.unit.sector.na_item.geo, verificate sull'API il 22 dicembre 2026.
export const TAX_ITEM_DATASETS: Readonly<Record<TaxItemKey, { readonly item: string; readonly label: string }>> = {
  total: { item: "D2_D5_D91_D61_M_D995", label: "Imposte e contributi sociali, totale, % del PIL" },
  contributions: { item: "D61", label: "Contributi sociali netti, % del PIL" },
  personal: { item: "D51A_C1", label: "Imposte sui redditi delle persone, plusvalenze comprese, % del PIL" },
  vat: { item: "D211", label: "IVA, % del PIL" },
  corporate: { item: "D51B_C2", label: "Imposte sui redditi o profitti delle società, plusvalenze comprese, % del PIL" }
};

export function taxItemUrl(key: TaxItemKey): string {
  const url = officialEurostatUrl(`${API}${CODE}/A.PC_GDP.S13.${TAX_ITEM_DATASETS[key].item}.IT+${EU27}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("startPeriod", "1995");
  return url.href;
}

function pair(rows: readonly SdmxObservation[]): TaxItemPair {
  const points = (geo: string): TaxItemPair["italy"] =>
    rows
      .filter(row => row.geo === geo && /^\d{4}$/.test(row.period))
      .map(row => ({ year: Number(row.period), value: row.value, flag: row.flag.trim() }))
      .sort((a, b) => a.year - b.year);
  return { italy: points("IT"), eu27: points(EU27) };
}

export function buildTaxItems(csv: Readonly<Record<TaxItemKey, string>>, retrievedAt: string): TaxItemsSnapshot {
  const read = (key: TaxItemKey): TaxItemPair => pair(readSdmxCsv(csv[key]).rows);
  const snapshot: TaxItemsSnapshot = {
    source: {
      label: "Eurostat · tasse e contributi per voce",
      note: "Serie esterna dichiarata: non proviene da BDAP. Percentuali del PIL, amministrazioni pubbliche (S13).",
      url: `https://ec.europa.eu/eurostat/databrowser/view/${CODE}/default/table`,
      retrievedAt,
      datasets: TAX_ITEM_KEYS.map(key => {
        const [first] = readSdmxCsv(csv[key]).rows;
        if (first === undefined) throw new SnapshotShapeError(OUTPUT, `Nessuna osservazione per ${key}`);
        return { id: key, code: CODE, label: TAX_ITEM_DATASETS[key].label, apiUrl: taxItemUrl(key), updated: isoUpdated(first.updated) };
      })
    },
    items: { total: read("total"), contributions: read("contributions"), personal: read("personal"), vat: read("vat"), corporate: read("corporate") }
  };
  validateTaxItems(snapshot);
  return snapshot;
}

// Prima di scrivere: valori positivi e sotto 100, anni di fila, e in ogni anno le quattro voci insieme non
// superano il totale dello stesso paese (se succede una voce ha cambiato perimetro). L'ultimo anno del totale
// ha tutte le voci: la pagina confronta quello.
export function validateTaxItems({ items }: TaxItemsSnapshot): void {
  for (const geo of ["italy", "eu27"] as const) {
    for (const key of TAX_ITEM_KEYS) {
      const points = items[key][geo];
      if (points.length < 2 || points.some(point => !(point.value > 0 && point.value < 100)))
        throw new SnapshotShapeError(OUTPUT, `Voce ${key} (${geo}) corta o fuori scala`);
      if (points.some((point, index) => index > 0 && point.year !== (points[index - 1]?.year ?? 0) + 1))
        throw new SnapshotShapeError(OUTPUT, `Manca un anno in mezzo alla voce ${key} (${geo})`);
    }
    const last = items.total[geo].at(-1);
    for (const total of items.total[geo]) {
      const parts = TAX_ITEM_KEYS.filter(key => key !== "total").map(key => items[key][geo].find(point => point.year === total.year)?.value);
      const known = parts.filter(value => value !== undefined);
      if (total === last && known.length < parts.length) throw new SnapshotShapeError(OUTPUT, `Il ${String(total.year)} (${geo}) non ha tutte le voci`);
      if (known.reduce((sum, value) => sum + value, 0) > total.value)
        throw new SnapshotShapeError(OUTPUT, `Le voci superano il totale: ${geo} ${String(total.year)}`);
    }
  }
}

export async function syncTaxItems(fetchImpl: typeof fetch = fetch, output = OUTPUT): Promise<TaxItemsSnapshot> {
  const read = (key: TaxItemKey): Promise<string> => fetchOfficialText(taxItemUrl(key), fetchImpl);
  const [total, contributions, personal, vat, corporate] = await Promise.all([
    read("total"),
    read("contributions"),
    read("personal"),
    read("vat"),
    read("corporate")
  ]);
  const snapshot = buildTaxItems({ total, contributions, personal, vat, corporate }, new Date().toISOString());
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Tasse e contributi per voce: fino al ${String(snapshot.items.total.italy.at(-1)?.year ?? "")} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncTaxItems().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
