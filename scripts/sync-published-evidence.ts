// Snapshot di dati trascritti a mano da due PDF ufficiali, verificati nella revisione
// editoriale. Questo script non estrae testo e non cerca nuove edizioni: prima della
// pubblicazione ricontrolla gli SHA-256 dei byte originali. Un hash diverso ferma tutto
// e richiede una nuova verifica della trascrizione.
import { createHash } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PublishedEvidenceSnapshot } from "../src/site/types.ts";
import { isPublishedEvidenceSnapshot } from "../src/site/types.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";

export const PENSION_PDF_URL =
  "https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/Attivit--i/Spesa-soci/Attivita_di_previsione_RGS/2025/nda/Rapporto-2025-n26-NdA.pdf";
export const WAGES_PDF_URL = "https://www.istat.it/wp-content/uploads/2026/05/Sintesi-Rapporto-Annuale-2026-9giugno2026.pdf";
const PENSION_SHA256 = "b6c278e1e92d7d0ef01dc404572282f9a1d8b2f533493f66c02c710921ac5b52";
const WAGES_SHA256 = "33151d7383a51ecce1ed681cbed5e6aee64ba831654c73a1b62c5dee77c0efa0";
const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/published-evidence.json");
const OFFICIAL_HOSTS: ReadonlySet<string> = new Set(["www.rgs.mef.gov.it", "www.istat.it"]);

export function isAllowedPublishedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && OFFICIAL_HOSTS.has(url.hostname) && url.port === "" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

function officialUrl(value: string): URL {
  if (!isAllowedPublishedUrl(value)) throw new OfficialHostError(value, `Fonte PDF non ufficiale rifiutata: ${value}`);
  return new URL(value);
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function reviewedRows(retrievedAt: string): PublishedEvidenceSnapshot {
  return {
    retrievedAt,
    pensions: {
      source: {
        label: "RGS · Rapporto n. 26, Nota di aggiornamento 2025",
        url: PENSION_PDF_URL,
        sha256: PENSION_SHA256,
        publication: "2025",
        policyCutoff: "DPFP 2025; excludes Budget Law 2026"
      },
      // Tabella A1.N3.1, p. 34 stampata (PDF p. 40): quota della spesa pensionistica sul PIL.
      spending: [
        { year: 2025, gdpShare: 15.2 },
        { year: 2030, gdpShare: 15.6 },
        { year: 2035, gdpShare: 16.6 },
        { year: 2040, gdpShare: 17.0 },
        { year: 2045, gdpShare: 16.9 },
        { year: 2050, gdpShare: 16.0 },
        { year: 2055, gdpShare: 15.0 },
        { year: 2060, gdpShare: 14.1 },
        { year: 2065, gdpShare: 13.9 },
        { year: 2070, gdpShare: 14.0 }
      ],
      // Tabella 1, p. 4 stampata (PDF p. 10): persone di 65+ ogni 100 persone di 15–64.
      dependency: [
        { year: 2023, olderPer100WorkingAge: 37.8 },
        { year: 2030, olderPer100WorkingAge: 44.0 },
        { year: 2040, olderPer100WorkingAge: 57.3 },
        { year: 2050, olderPer100WorkingAge: 63.6 },
        { year: 2060, olderPer100WorkingAge: 62.5 },
        { year: 2070, olderPer100WorkingAge: 62.4 }
      ],
      // Tabella 3, p. 18 stampata (PDF p. 24), soli dipendenti privati. Carriere fisse: 38 anni
      // di contribuzione; continue: ingresso a 30 anni, nessuna interruzione, uscita per vecchiaia.
      replacement: [
        {
          year: 2030,
          fixedCareerGross: 71.9,
          fixedCareerNet: 76.8,
          fixedCareerAge: "67+6m",
          continuousCareerGross: 70.8,
          continuousCareerNet: 75.9,
          continuousCareerAge: "67+6m",
          continuousCareerYears: "37+6m"
        },
        {
          year: 2040,
          fixedCareerGross: 61.9,
          fixedCareerNet: 67.5,
          fixedCareerAge: "65+5m",
          continuousCareerGross: 68.2,
          continuousCareerNet: 73.4,
          continuousCareerAge: "68+2m",
          continuousCareerYears: "38+2m"
        },
        {
          year: 2050,
          fixedCareerGross: 60.5,
          fixedCareerNet: 66.2,
          fixedCareerAge: "66+3m",
          continuousCareerGross: 68.1,
          continuousCareerNet: 73.3,
          continuousCareerAge: "69",
          continuousCareerYears: "39"
        },
        {
          year: 2060,
          fixedCareerGross: 59.0,
          fixedCareerNet: 64.8,
          fixedCareerAge: "67",
          continuousCareerGross: 67.9,
          continuousCareerNet: 73.2,
          continuousCareerAge: "69+9m",
          continuousCareerYears: "39+9m"
        },
        {
          year: 2070,
          fixedCareerGross: 58.5,
          fixedCareerNet: 64.3,
          fixedCareerAge: "67+6m",
          continuousCareerGross: 68.0,
          continuousCareerNet: 73.2,
          continuousCareerAge: "70+3m",
          continuousCareerYears: "40+3m"
        }
      ]
    },
    wages: {
      source: { label: "ISTAT · Rapporto annuale 2026, Sintesi, p. 6", url: WAGES_PDF_URL, sha256: WAGES_SHA256, publication: "2026-05-21" },
      baselineYear: 2019,
      period: "2025-12",
      realPayLossPercent: 8.6
    }
  };
}

export function buildPublishedEvidenceSnapshot(retrievedAt = new Date().toISOString()): PublishedEvidenceSnapshot {
  return reviewedRows(retrievedAt);
}

export function validatePublishedEvidenceSnapshot(value: unknown): asserts value is PublishedEvidenceSnapshot {
  if (!isPublishedEvidenceSnapshot(value)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Snapshot published-evidence.json fuori forma");
}

type FetchImpl = (input: string | URL, init?: RequestInit) => Promise<Response>;
export interface SyncPublishedEvidenceOptions {
  readonly output?: string;
  readonly fetchImpl?: FetchImpl;
}

async function fetchPdf(url: string, fetchImpl: FetchImpl): Promise<Uint8Array> {
  let current = officialUrl(url);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetchImpl(current, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location === null) throw new SnapshotShapeError(current.href, "Redirect PDF senza destinazione");
      current = officialUrl(new URL(location, current).href);
      continue;
    }
    if (!response.ok) throw new SnapshotShapeError(current.href, `PDF non disponibile: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  throw new SnapshotShapeError(url, "Troppi redirect PDF");
}

export async function syncPublishedEvidence({
  output = DEFAULT_OUTPUT,
  fetchImpl = fetch
}: SyncPublishedEvidenceOptions = {}): Promise<PublishedEvidenceSnapshot> {
  const pensionBytes = await fetchPdf(PENSION_PDF_URL, fetchImpl);
  const wagesBytes = await fetchPdf(WAGES_PDF_URL, fetchImpl);
  if (sha256(pensionBytes) !== PENSION_SHA256 || sha256(wagesBytes) !== WAGES_SHA256)
    throw new SnapshotShapeError(output, "SHA-256 PDF cambiato: richiedere una nuova revisione della trascrizione");
  const snapshot = buildPublishedEvidenceSnapshot();
  validatePublishedEvidenceSnapshot(snapshot);
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
    await rename(temporary, output);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
  return snapshot;
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(resolve(entryPoint)).href)
  syncPublishedEvidence().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
