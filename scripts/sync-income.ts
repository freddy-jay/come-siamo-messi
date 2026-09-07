import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SOURCES = {
  distribution: "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/cla_anno_calcolo_irpef_2025.csv?d=1615465800",
  ageTotals: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?aggiornato=1615465800&export=3&tree=2025AAPFTOT0104",
  catalog:
    "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?export=0&media=media&opendata=yes&page=1&personalizza=no&search_class%5B0%5D=cETA",
  methodology: "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/analisi_dati_2024_irpef.pdf"
};
const AGE_KEYS = ["0 - 14", "15 - 24", "25 - 44", "45 - 64", "oltre 64"];

// Come gli altri script di sincronizzazione: si scarica solo dal dominio ufficiale, in HTTPS.
const OFFICIAL_HOST = /(^|\.)finanze\.gov\.it$/i;
export function officialFinanceUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.username || url.password)
    throw new Error(`URL non ufficiale del Dipartimento delle Finanze: ${url.origin}`);
  return url.href;
}
const integer = text => {
  if (text === "" || text === "***") return null;
  if (!/^\d+(?:\.\d{3})*$/.test(text)) throw new Error(`Numero non valido: ${text}`);
  return Number(text.replaceAll(".", ""));
};
const lines = text =>
  text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .map(line => line.split(";").map(value => value.replace(/^"|"$/g, "").trim()));

export function parseIncomeCsv(text) {
  const [header, ...rows] = lines(text);
  if (header[0] !== "Classi di reddito complessivo in euro" || header[1] !== "Classi di eta'" || header[2] !== "Numero contribuenti")
    throw new Error("Schema CSV redditi cambiato");
  return rows.filter(row => row.length > 1).map(row => ({ band: row[0], age: row[1], count: integer(row[2]) }));
}

export function parseAgeTotals(text) {
  const rows = lines(text);
  const start = rows.findIndex(row => row[0] === "Classi di eta'" && row[2] === "Numero contribuenti - Frequenza");
  if (start < 0) throw new Error("Schema CSV età cambiato");
  return Object.fromEntries(
    rows
      .slice(start + 1)
      .filter(row => row.length > 2)
      .map(row => [row[0], integer(row[2])])
  );
}

function parseBand(label) {
  if (label === "zero") return { label, lower: 0, upper: 0 };
  if (label === "minore di -1.000") return { label, lower: null, upper: -1000 };
  if (label === "oltre 300.000") return { label, lower: 300000, upper: null };
  const match = label.match(/^da (-?[\d.]+) a (-?[\d.]+)$/);
  if (!match) throw new Error(`Classe sconosciuta: ${label}`);
  return { label, lower: Number(match[1].replaceAll(".", "")), upper: Number(match[2].replaceAll(".", "")) };
}

export function validateIncomeSnapshot(data) {
  if (data.taxYear !== 2024 || data.declarationYear !== 2025 || data.bands.length !== 34 || data.groups.length !== 5)
    throw new Error("Copertura snapshot cambiata");
  if (data.groups.reduce((sum, group) => sum + group.total, 0) !== data.total) throw new Error("Totale non riconciliato");
  if (data.groups.map(group => group.key).join("|") !== AGE_KEYS.join("|")) throw new Error("Classi età cambiate");
  if (
    data.bands[0].lower !== null ||
    data.bands[0].upper !== -1000 ||
    data.bands[2].lower !== 0 ||
    data.bands[2].upper !== 0 ||
    data.bands.at(-1).lower !== 300000 ||
    data.bands.at(-1).upper !== null
  )
    throw new Error("Classi di reddito non valide");
  for (let i = 1; i < data.bands.length; i++) {
    const band = data.bands[i];
    if (band.lower !== data.bands[i - 1].upper || (band.upper !== null && band.upper < band.lower))
      throw new Error("Classi di reddito non ordinate o discontinue");
  }
  for (const group of data.groups) {
    if (
      !Number.isSafeInteger(group.total) ||
      group.total <= 0 ||
      group.counts.length !== data.bands.length ||
      group.counts.some(n => n !== null && (!Number.isSafeInteger(n) || n < 0))
    )
      throw new Error("Conteggi non validi");
    const sum = group.counts.reduce((n, count) => n + (count ?? 0), 0);
    if (sum > group.total || (!group.counts.includes(null) && sum !== group.total)) throw new Error("Totale per età non riconciliato");
  }
  for (const [key, url] of Object.entries(SOURCES)) if (data.sources[key] !== url || officialFinanceUrl(url) !== url) throw new Error("Fonte non autorizzata");
}

export async function syncIncome() {
  const fetchText = async url => {
    const response = await fetch(officialFinanceUrl(url), { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`MEF: HTTP ${response.status}`);
    return response.text();
  };
  const [csv, ageCsv] = await Promise.all([fetchText(SOURCES.distribution), fetchText(SOURCES.ageTotals)]);
  const rows = parseIncomeCsv(csv);
  const totals = parseAgeTotals(ageCsv);
  const labels = [...new Set(rows.map(row => row.band))];
  if (rows.length !== 170) throw new Error("Numero righe inatteso");
  const data = {
    taxYear: 2024,
    declarationYear: 2025,
    sourceUpdatedAt: "2026-04-23",
    fetchedAt: new Date().toISOString(),
    source: "MEF · Dipartimento delle Finanze (fonte distinta da BDAP)",
    sources: SOURCES,
    measure: "Reddito complessivo, inclusa cedolare secca; esclusi i redditi del quadro LM (regimi forfetario e di vantaggio)",
    total: totals.TOTALE,
    bands: labels.map(parseBand),
    groups: AGE_KEYS.map(key => ({
      key,
      total: totals[key],
      counts: labels.map(label => {
        const matching = rows.filter(row => row.age === key && row.band === label);
        if (matching.length !== 1) throw new Error("Cella mancante o duplicata");
        return matching[0].count;
      })
    }))
  };
  validateIncomeSnapshot(data);
  const output = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/income.json");
  await mkdir(dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  await rename(`${output}.tmp`, output);
  console.log(`Redditi: ${data.total.toLocaleString("it-IT")} contribuenti, 34 classi × 5 fasce d’età.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncIncome().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
