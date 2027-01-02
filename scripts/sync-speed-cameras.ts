import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { SpeedCamerasSnapshot } from "../src/site/types.ts";
import { OfficialHostError, SnapshotShapeError } from "./errors.ts";

// Gli autovelox (/autovelox): quelli in regola e quelli spenti, le multe per velocità e quanto costano.
// Come inflation.json sono valori copiati a mano da documenti ufficiali: un comunicato, rapporti in PDF e
// norme, senza una versione da leggere con un programma. Lo script non scarica niente: controlla e scrive.
//
// Che cosa aggiornare, e quando:
// - CENSUS e REGIONS, quando il ministero pubblica un conteggio nuovo di omologati e spenti;
// - YEARLY, a luglio, con il rapporto ISTAT sugli incidenti stradali (prospetto delle sanzioni, art. 142);
// - BANDS e il blocco degli aumenti, quando cambia l'articolo 142 del codice della strada su Normattiva.
const OUTPUT = fileURLToPath(new URL("../public/data/speed-cameras.json", import.meta.url));
const OFFICIAL_HOST = /^www\.(mit\.gov\.it|istat\.it|normattiva\.it)$/;
// Il giorno in cui i valori qui sotto sono stati confrontati con i documenti.
const CHECKED_AT = "2027-01-02T00:00:00.000Z";

const MINISTRY_URL = "https://www.mit.gov.it/comunicazione/news/autovelox-disattivati-i-dispositivi-non-regola";
const REGIONS_URL = "https://www.mit.gov.it/nfsmitgov/files/media/notizia/2026-07/autovelox%20dettaglio%20regionale%20per%20sito%2018lug26.pdf";
const LAW_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art142";
const POINTS_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art126-bis";
const TOLERANCE_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.del.presidente.della.repubblica:1992-12-16;495~art345";
const FREEZE_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2026-12-31;244~art8";
const istat = (path: string): string => `https://www.istat.it/wp-content/uploads/${path}`;

const CENSUS = { date: "2026-07-18", approved: 2593, off: 712 } as const satisfies SpeedCamerasSnapshot["census"];

// Le province autonome di Bolzano e Trento sono separate anche nell'elenco del ministero.
const REGIONS = [
  { name: "Lombardia", off: 144 },
  { name: "Piemonte", off: 131 },
  { name: "Emilia-Romagna", off: 94 },
  { name: "Veneto", off: 84 },
  { name: "Toscana", off: 69 },
  { name: "Friuli-Venezia Giulia", off: 47 },
  { name: "Lazio", off: 33 },
  { name: "Bolzano", off: 18 },
  { name: "Liguria", off: 16 },
  { name: "Marche", off: 15 },
  { name: "Abruzzo", off: 12 },
  { name: "Trento", off: 9 },
  { name: "Sicilia", off: 8 },
  { name: "Campania", off: 7 },
  { name: "Puglia", off: 7 },
  { name: "Sardegna", off: 6 },
  { name: "Calabria", off: 4 },
  { name: "Valle d’Aosta", off: 4 },
  { name: "Umbria", off: 3 },
  { name: "Basilicata", off: 1 },
  { name: "Molise", off: 0 }
] as const satisfies SpeedCamerasSnapshot["regions"];

// Art. 142, commi 7, 8, 9 e 9-bis: euro, minimo e massimo; over è il primo eccesso escluso, in km/h.
// I punti sono nella tabella dell'articolo 126-bis, la sospensione nello stesso articolo 142.
const BANDS = [
  { over: 0, upTo: 10, minimum: 42, maximum: 173, points: 0, suspension: null },
  { over: 10, upTo: 40, minimum: 173, maximum: 694, points: 3, suspension: null },
  { over: 40, upTo: 60, minimum: 543, maximum: 2170, points: 6, suspension: { from: 1, to: 3 } },
  { over: 60, upTo: null, minimum: 845, maximum: 3382, points: 10, suspension: { from: 6, to: 12 } }
] as const satisfies SpeedCamerasSnapshot["bands"];

// Multe per l'art. 142 contate da ISTAT: Polizia stradale, carabinieri e polizie locali dei capoluoghi di
// provincia. Il rapporto sul 2024 stampa per la Polizia stradale il valore del 2023 (591.383): qui c'è
// quello delle tavole dello stesso anno, 457.705, l'unico che torna con le variazioni che ISTAT dichiara.
const YEARLY = [
  {
    year: 2019,
    roadPolice: 577238,
    carabinieri: 804,
    localPolice: 1947241,
    url: istat("2020/07/Incidenti-stradali-in-Italia-Anno-2019-aggiornamento27ottobre2020.pdf")
  },
  { year: 2020, roadPolice: 464530, carabinieri: 529, localPolice: 1645984, url: istat("2021/07/Incidenti-stradali_2020.pdf") },
  { year: 2021, roadPolice: 502961, carabinieri: 516, localPolice: 1911213, url: istat("2022/07/REPORT_INCIDENTI_STRADALI_2021.pdf") },
  { year: 2022, roadPolice: 312977, carabinieri: 638, localPolice: 2627237, url: istat("2023/07/REPORT_INCIDENTI_STRADALI_2022_IT.pdf") },
  { year: 2023, roadPolice: 591383, carabinieri: 369, localPolice: 2527495, url: istat("2024/07/REPORT-INCIDENTI-STRADALI-2023.pdf") },
  { year: 2024, roadPolice: 457705, carabinieri: 241, localPolice: 2451617, url: istat("2025/07/Capitolo1_5_Tavole2024_EdizioneLuglio2025.zip") },
  { year: 2025, roadPolice: 557882, carabinieri: 268, localPolice: 2198584, url: istat("2026/07/REPORT_INCIDENTI_STRADALI_2025.pdf") }
] as const satisfies SpeedCamerasSnapshot["yearly"];

function officialUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname)) throw new OfficialHostError(value, `Fonte non ufficiale: ${value}`);
  return value;
}

export function buildSpeedCameras(): SpeedCamerasSnapshot {
  const snapshot: SpeedCamerasSnapshot = {
    source: {
      label: "Ministero delle Infrastrutture e dei Trasporti · autovelox omologati e spenti",
      note: "Valori copiati a mano da un comunicato, da rapporti in PDF e dalle norme: non provengono da BDAP.",
      url: MINISTRY_URL,
      retrievedAt: CHECKED_AT,
      datasets: [
        { id: "census", code: "Autovelox, disattivati i dispositivi non in regola, 18 luglio 2026", url: MINISTRY_URL },
        { id: "regions", code: "Elenco dispositivi spenti, 18 luglio 2026", url: REGIONS_URL },
        { id: "fines", code: "Incidenti stradali in Italia, sanzioni per l’art. 142", url: istat("2026/07/REPORT_INCIDENTI_STRADALI_2025.pdf") },
        { id: "law", code: "Codice della strada (d.lgs. 285/1992), art. 142", url: LAW_URL },
        { id: "points", code: "Codice della strada (d.lgs. 285/1992), tabella dei punteggi dell’art. 126-bis", url: POINTS_URL },
        { id: "tolerance", code: "Regolamento del codice della strada (d.P.R. 495/1992), art. 345", url: TOLERANCE_URL },
        { id: "freeze", code: "Decreto-legge 244/2026, art. 8, comma 1", url: FREEZE_URL }
      ]
    },
    census: CENSUS,
    regions: REGIONS,
    bands: BANDS,
    yearly: YEARLY
  };
  validateSpeedCameras(snapshot);
  return snapshot;
}

// Prima di scrivere: solo indirizzi ufficiali, regioni in ordine che sommano al totale degli spenti, fasce che
// si toccano e costano sempre di più, anni di fila.
export function validateSpeedCameras({ source, census, regions, bands, yearly }: SpeedCamerasSnapshot): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(OUTPUT, message);
  };
  for (const url of [source.url, ...source.datasets.map(item => item.url), ...yearly.map(item => item.url)]) officialUrl(url);
  if (!(census.approved > 0 && census.off > 0)) fail("Conteggio degli autovelox non positivo");
  if (regions.length !== 21 || new Set(regions.map(item => item.name)).size !== 21) fail("Servono i 21 territori, una volta sola");
  if (regions.reduce((total, item) => total + item.off, 0) !== census.off) fail("Gli spenti dei territori non fanno il totale");
  if (regions.some((item, index) => item.off < 0 || item.off > (regions[index - 1]?.off ?? Infinity))) fail("Territori non in ordine");
  bands.forEach((band, index) => {
    const before = bands[index - 1];
    if (band.over !== (before === undefined ? 0 : before.upTo) || !(band.minimum < band.maximum)) fail("Fasce di velocità staccate");
    if (before !== undefined && (band.minimum <= before.minimum || band.points <= before.points)) fail("Una fascia più veloce non costa di più");
  });
  if (bands.length < 2 || bands.at(-1)?.upTo !== null) fail("L'ultima fascia deve essere aperta");
  if (yearly.length < 2 || yearly.some((row, index) => index > 0 && row.year !== (yearly[index - 1]?.year ?? 0) + 1)) fail("Anni mancanti o fuori ordine");
  if (yearly.some(row => ![row.roadPolice, row.carabinieri, row.localPolice].every(value => value > 0))) fail("Multe non positive");
}

export async function syncSpeedCameras(output = OUTPUT): Promise<SpeedCamerasSnapshot> {
  const snapshot = buildSpeedCameras();
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${String(process.pid)}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(`Autovelox: ${String(snapshot.census.approved)} omologati e ${String(snapshot.census.off)} spenti il ${snapshot.census.date} → ${output}`);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncSpeedCameras().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
