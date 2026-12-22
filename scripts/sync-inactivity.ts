import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { INACTIVITY_REASONS, type InactivityQuarter, type InactivityReason, type InactivitySnapshot } from "../src/site/types.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError, SourceUnavailableError } from "./errors.ts";
import { isoUpdated, officialEurostatUrl, readSdmxCsv } from "./sync-come-va.ts";

// Perché le persone inattive non lavorano (/lavoro, ultima domanda): i motivi dichiarati all'ISTAT
// (indagine sulle forze di lavoro, persone da 15 a 64 anni, migliaia, dati trimestrali grezzi) e il tasso
// di disoccupazione destagionalizzato di Eurostat (une_rt_q, 15-74 anni).
const OUTPUT = fileURLToPath(new URL("../public/data/inactivity.json", import.meta.url));
const ISTAT_HOST = "esploradati.istat.it";
const ISTAT_FLOW = "152_928_DF_DCCV_INATTIV1_5";
const FIRST_QUARTER = "2021-Q1";
// Le dimensioni, verificate sull'API il 22 dicembre 2026: frequenza, territorio, dato, sesso (1 uomini,
// 2 donne, 9 totale), età, titolo di studio, cittadinanza, condizione, motivo (tutti), condizione dichiarata.
export const REASONS_URL = `https://${ISTAT_HOST}/SDMXWS/rest/data/IT1,${ISTAT_FLOW},1.0/Q.IT.INAC.1+2+9.Y15-64.99.TOTAL.IN..99?startPeriod=${FIRST_QUARTER}`;
export const RATE_URL = `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/une_rt_q/Q.SA.Y15-74.PC_ACT.T.IT?format=SDMX-CSV&startPeriod=${FIRST_QUARTER}`;
const ATTEMPTS = 3;
const RETRY_MS = 4_000;
const TIMEOUT_MS = 120_000;

// I nomi dell'ISTAT stanno in CL_MOTIVOPS1 (SEEK: «aspetta esiti passate azioni di ricerca»).
const ISTAT_CODES: Readonly<Record<InactivityReason, string>> = {
  study: "TRAIN",
  family: "FAM_RESP",
  retired: "RET",
  waiting: "SEEK",
  discouraged: "AVAIL",
  other: "OTH_REAS"
};

export function officialIstatUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== ISTAT_HOST || url.port || url.username || url.password || !url.pathname.startsWith("/SDMXWS/rest/"))
    throw new OfficialHostError(url.href, `URL ISTAT non ufficiale: ${url.origin}${url.pathname}`);
  return url;
}

export interface SyncInactivityOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
  readonly retryMs?: number;
}

// Il fetch di Node manda «accept-language: *», e l'API dell'ISTAT risponde 500: la lingua si dice.
// Un reindirizzamento non si segue: porterebbe fuori dal controllo dell'host. L'API dell'ISTAT a volte
// resta muta o risponde 5xx: si riprova, poi si dice quale indirizzo non ha risposto.
async function download(url: URL, accept: string, fetchImpl: typeof fetch, retryMs: number): Promise<string> {
  let reason = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (attempt > 1) await new Promise(done => setTimeout(done, retryMs * (attempt - 1)));
    try {
      const response = await fetchImpl(url, { redirect: "error", headers: { accept, "accept-language": "it" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.ok) return await response.text();
      reason = `HTTP ${String(response.status)}`;
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
  }
  throw new SourceUnavailableError(url.href, ATTEMPTS, reason);
}

// Una riga per trimestre, sesso e motivo. Il totale pubblicato (ALL) e i due sessi insieme (9) servono
// solo a controllare che i motivi facciano davvero il totale.
export function readReasons(csv: string): InactivityQuarter[] {
  const [headerLine, ...lines] = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const header = (headerLine ?? "").split(",");
  const column = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new ScriptError(`Colonna ${name} mancante nel CSV ISTAT`);
    return index;
  };
  const [sex, reason, period, value] = [column("SEX"), column("INACTIVITY_REASON"), column("TIME_PERIOD"), column("OBS_VALUE")];
  const counts = new Map<string, number>();
  const quarters = new Set<string>();
  for (const line of lines) {
    const cells = line.split(",");
    const quarter = cells[period] ?? "";
    const text = cells[value] ?? "";
    if (!/^\d{4}-Q[1-4]$/.test(quarter) || text === "" || !Number.isFinite(Number(text))) continue;
    quarters.add(quarter);
    counts.set(`${quarter} ${cells[sex] ?? ""} ${cells[reason] ?? ""}`, Number(text));
  }
  return [...quarters].sort().map(quarter => {
    const at = (who: string, code: string): number => {
      const count = counts.get(`${quarter} ${who} ${code}`);
      if (count === undefined) throw new SnapshotShapeError(OUTPUT, `Manca ${code} (sesso ${who}) nel ${quarter}`);
      return count;
    };
    const reasons = (who: string): Record<InactivityReason, number> => ({
      study: at(who, ISTAT_CODES.study),
      family: at(who, ISTAT_CODES.family),
      retired: at(who, ISTAT_CODES.retired),
      waiting: at(who, ISTAT_CODES.waiting),
      discouraged: at(who, ISTAT_CODES.discouraged),
      other: at(who, ISTAT_CODES.other)
    });
    const row: InactivityQuarter = { quarter, women: reasons("2"), men: reasons("1") };
    const sum = INACTIVITY_REASONS.reduce((total, item) => total + row.women[item] + row.men[item], 0);
    // Migliaia con tre decimali: uno scarto oltre l'arrotondamento vuol dire un motivo in più o in meno.
    if (Math.abs(sum - at("9", "ALL")) > 0.1) throw new SnapshotShapeError(OUTPUT, `I motivi non fanno il totale nel ${quarter}`);
    return row;
  });
}

export function buildInactivity(reasonsCsv: string, rateCsv: string, retrievedAt: string): InactivitySnapshot {
  const rates = readSdmxCsv(rateCsv).rows.filter(row => row.geo === "IT");
  const [first] = rates;
  if (first === undefined) throw new SnapshotShapeError(OUTPUT, "Nessuna osservazione per une_rt_q");
  const snapshot: InactivitySnapshot = {
    source: {
      label: "ISTAT · Inattivi per motivo; Eurostat · tasso di disoccupazione",
      note: "Serie esterne dichiarate: non provengono da BDAP. Motivi: persone da 15 a 64 anni, migliaia, dati trimestrali non destagionalizzati. Tasso: 15-74 anni, destagionalizzato.",
      url: `https://${ISTAT_HOST}/databrowser/`,
      retrievedAt,
      datasets: [
        { id: "reasons", code: ISTAT_FLOW, apiUrl: REASONS_URL },
        { id: "unemploymentRate", code: "une_rt_q", apiUrl: RATE_URL, updated: isoUpdated(first.updated) }
      ]
    },
    quarters: readReasons(reasonsCsv),
    unemployment: Object.fromEntries(rates.map(row => [row.period, row.value]))
  };
  validateInactivity(snapshot);
  return snapshot;
}

export function validateInactivity({ quarters, unemployment }: InactivitySnapshot): void {
  if (quarters[0]?.quarter !== FIRST_QUARTER) throw new SnapshotShapeError(OUTPUT, `I motivi non partono dal ${FIRST_QUARTER}`);
  const next = (quarter: string): string => {
    const [year = "", part = ""] = quarter.split("-Q");
    return part === "4" ? `${String(Number(year) + 1)}-Q1` : `${year}-Q${String(Number(part) + 1)}`;
  };
  quarters.forEach((row, index) => {
    const previous = quarters[index - 1];
    if (previous !== undefined && row.quarter !== next(previous.quarter)) throw new SnapshotShapeError(OUTPUT, `Manca un trimestre prima del ${row.quarter}`);
    for (const reason of INACTIVITY_REASONS)
      if (!(row.women[reason] > 0) || !(row.men[reason] > 0)) throw new SnapshotShapeError(OUTPUT, `Conteggio non positivo per ${reason} nel ${row.quarter}`);
  });
  const rates = Object.entries(unemployment);
  if (!rates.length || rates.some(([quarter, rate]) => !/^\d{4}-Q[1-4]$/.test(quarter) || !(rate > 0 && rate < 50)))
    throw new SnapshotShapeError(OUTPUT, "Tasso di disoccupazione non valido");
}

export async function syncInactivity({ output = OUTPUT, fetchImpl = fetch, retryMs = RETRY_MS }: SyncInactivityOptions = {}): Promise<InactivitySnapshot> {
  const [reasons, rate] = await Promise.all([
    download(officialIstatUrl(REASONS_URL), "application/vnd.sdmx.data+csv;version=1.0.0", fetchImpl, retryMs),
    download(officialEurostatUrl(RATE_URL), "text/csv, */*", fetchImpl, retryMs)
  ]);
  const snapshot = buildInactivity(reasons, rate, new Date().toISOString());
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Motivi degli inattivi: fino al ${snapshot.quarters.at(-1)?.quarter ?? "n.d."} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncInactivity().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
