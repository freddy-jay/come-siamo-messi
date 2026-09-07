import { mkdir, writeFile, rename } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/wealth.json");

// Fonte esterna dichiarata: non proviene da BDAP. La Banca d'Italia pubblica i
// Conti distributivi sulla ricchezza delle famiglie italiane (Distributional
// Wealth Accounts, DWA): conti trimestrali che ripartiscono la ricchezza dei
// conti patrimoniali nazionali per decile di ricchezza netta famigliare,
// integrando l'indagine campionaria HFCS con i totali di contabilità nazionale,
// secondo la metodologia concordata nel Sistema europeo di banche centrali.
// La Banca pubblica un unico file Excel con tutte le serie: lo scarichiamo,
// lo leggiamo senza dipendenze esterne e ne estraiamo le serie che servono.
const INDEX_URL = "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html";
export const OFFICIAL_HOST = /(^|\.)bancaditalia\.it$/i;

// Gli strumenti come compaiono nelle chiavi serie DWA (posizione 7 della chiave).
export const INSTRUMENTS = {
  NWA: "netWealth",
  F_NNA: "totalAssetsOrLiabilities", // A = attività, L = passività
  NUN: "housing",
  F2M: "deposits",
  F3: "debtSecurities",
  F511: "listedShares",
  F52: "fundShares",
  F62: "insurance",
  F51M: "financialBusiness",
  NUB: "nonFinancialBusiness",
  F4B: "mortgages",
  F4X: "otherDebt"
};

export const GROUPS = [
  { key: "b50", code: "B50", label: "La metà meno ricca", fromPercentile: 0, toPercentile: 50 },
  { key: "d6", code: "D6", label: "Sesto decile", fromPercentile: 50, toPercentile: 60 },
  { key: "d7", code: "D7", label: "Settimo decile", fromPercentile: 60, toPercentile: 70 },
  { key: "d8", code: "D8", label: "Ottavo decile", fromPercentile: 70, toPercentile: 80 },
  { key: "d9", code: "D9", label: "Nono decile", fromPercentile: 80, toPercentile: 90 },
  { key: "d10", code: "D10", label: "Il 10% più ricco", fromPercentile: 90, toPercentile: 100 }
];

// Soglie ufficiali dei decili di ricchezza netta: il valore alla base di ogni
// gruppo. D6 parte dal 50° percentile (è la mediana), D10 dal 90°; i quintili
// Q2 e Q3 coprono il 20° e il 40°. Q4 e Q5 duplicano D7 e D9 e non servono.
const THRESHOLD_CODES = { Q2: 20, Q3: 40, D6: 50, D7: 60, D8: 70, D9: 80, D10: 90 };

function decodeXml(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

// Un file .xlsx è un archivio ZIP di file XML: leggiamo la central directory
// in coda all'archivio e decomprimiamo le sole voci che servono (deflate raw).
export function readZipEntries(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Archivio ZIP non riconosciuto: manca la end of central directory");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("Voce della central directory non riconosciuta");
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return {
    read(name) {
      const entry = entries.get(name);
      if (!entry) throw new Error(`Voce mancante nell'archivio: ${name}`);
      if (buffer.readUInt32LE(entry.localOffset) !== 0x04034b50) throw new Error(`Intestazione locale non valida per ${name}`);
      const nameLength = buffer.readUInt16LE(entry.localOffset + 26);
      const extraLength = buffer.readUInt16LE(entry.localOffset + 28);
      const start = entry.localOffset + 30 + nameLength + extraLength;
      const raw = buffer.subarray(start, start + entry.compressedSize);
      if (entry.method === 0) return raw.toString("utf8");
      if (entry.method === 8) return inflateRawSync(raw).toString("utf8");
      throw new Error(`Metodo di compressione non gestito (${entry.method}) per ${name}`);
    }
  };
}

function parseSharedStrings(xml) {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => {
    const texts = [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => decodeXml(t[1]));
    return texts.join("");
  });
}

function columnIndex(letters) {
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function parseSheetRows(xml, sharedStrings) {
  const rows = [];
  for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const cell of row[1].matchAll(/<c\s+([^>]*?)\/?>(?:([\s\S]*?)<\/c>)?/g)) {
      const attrs = Object.fromEntries([...cell[1].matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
      const body = cell[2] ?? "";
      const ref = attrs.r?.match(/^([A-Z]+)\d+$/);
      if (!ref) continue;
      let value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? null;
      if (attrs.t === "s" && value !== null) value = sharedStrings[Number(value)] ?? null;
      else if (attrs.t === "inlineStr") value = decodeXml(body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "");
      else if (value !== null && attrs.t !== "str") value = decodeXml(value);
      cells[columnIndex(ref[1])] = value;
    }
    rows.push(cells);
  }
  return rows;
}

// Restituisce le righe di ogni foglio, indicizzate per nome foglio.
export function parseWorkbook(buffer) {
  const zip = readZipEntries(buffer);
  const sharedStrings = parseSharedStrings(zip.read("xl/sharedStrings.xml"));
  const workbook = zip.read("xl/workbook.xml");
  const rels = zip.read("xl/_rels/workbook.xml.rels");
  const targets = new Map([...rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g)].map(m => [m[1], m[2]]));
  const sheets = new Map();
  for (const sheet of workbook.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/>/g)) {
    const target = targets.get(sheet[2]);
    if (!target) continue;
    sheets.set(decodeXml(sheet[1]), parseSheetRows(zip.read(`xl/${target.replace(/^\//, "")}`), sharedStrings));
  }
  return sheets;
}

// Le colonne dati hanno intestazioni "2010 Q4" … "2025 Q4": per ogni serie
// teniamo un valore per anno, l'ultimo trimestre disponibile di quell'anno.
function seriesByKey(rows) {
  const header = rows[0] ?? [];
  const quarters = [];
  header.forEach((label, index) => {
    const match = typeof label === "string" && label.match(/^(\d{4})\s*Q([1-4])$/);
    if (match) quarters.push({ index, year: Number(match[1]), quarter: Number(match[2]) });
  });
  if (!quarters.length) throw new Error("Nessuna colonna trimestrale riconosciuta nel foglio");
  const map = new Map();
  for (const row of rows.slice(1)) {
    const key = row[5];
    if (!key || !key.startsWith("DWA.")) continue;
    const values = new Map();
    for (const { index, year, quarter } of quarters) {
      const value = Number.parseFloat(row[index]);
      if (!Number.isFinite(value)) continue;
      const current = values.get(year);
      if (!current || quarter > current.quarter) values.set(year, { quarter, value });
    }
    map.set(key, values);
  }
  return map;
}

function yearsOf(series) {
  const years = new Set();
  for (const values of series.values()) for (const year of values.keys()) years.add(year);
  return [...years].sort((left, right) => left - right);
}

// Nel file le passività hanno segno negativo: le riportiamo sempre in positivo,
// così "mutui" e "altri debiti" sono importi e il segno lo mette il testo.
function pick(series, key, year) {
  const value = series.get(key)?.get(year)?.value ?? null;
  if (value === null) return null;
  return key.startsWith("DWA.Q.IT.S14.L.") ? Math.abs(value) : value;
}

const round = value => (value === null ? null : Math.round(value));
const round1 = value => (value === null ? null : Math.round(value * 10) / 10);

export function buildSnapshot(sheets, { fileUrl = null, retrievedAt = new Date().toISOString() } = {}) {
  const indicators = seriesByKey(sheets.get("1_indicatori") ?? []);
  const totals = seriesByKey(sheets.get("2_totali") ?? []);
  const byDecile = seriesByKey(sheets.get("3_per_decile_ricchezza") ?? []);
  const thresholdRows = seriesByKey(sheets.get("6_threshold_decili") ?? []);

  const years = yearsOf(totals);
  if (!years.length) throw new Error("Nessun anno estratto dal foglio dei totali");

  const totalKey = (side, instrument) => `DWA.Q.IT.S14.${side}.LE.${instrument}._Z.EUR.S.N`;
  const perHouseholdKey = (side, instrument) => `DWA.Q.IT.S14.${side}.LE.${instrument}._Z.EUR_R_NH.S.N`;

  const series = years.map(year => {
    const quarter = totals.get(totalKey("N", "NWA"))?.get(year)?.quarter ?? null;
    const millions = key => {
      const value = pick(totals, key, year);
      return value === null ? null : round(value * 1e6);
    };
    const thousands = key => {
      const value = pick(totals, key, year);
      return value === null ? null : round(value * 1e3);
    };
    const netWealth = millions(totalKey("N", "NWA"));
    const perHouseholdNet = thousands(perHouseholdKey("N", "NWA"));
    const row = {
      year,
      quarter,
      netWealth,
      totalAssets: millions(totalKey("A", "F_NNA")),
      totalLiabilities: millions(totalKey("L", "F_NNA")),
      housing: millions(totalKey("A", "NUN")),
      deposits: millions(totalKey("A", "F2M")),
      debtSecurities: millions(totalKey("A", "F3")),
      listedShares: millions(totalKey("A", "F511")),
      fundShares: millions(totalKey("A", "F52")),
      insurance: millions(totalKey("A", "F62")),
      financialBusiness: millions(totalKey("A", "F51M")),
      nonFinancialBusiness: millions(totalKey("A", "NUB")),
      mortgages: millions(totalKey("L", "F4B")),
      otherDebt: millions(totalKey("L", "F4X")),
      perHousehold: {
        netWealth: perHouseholdNet,
        housing: thousands(perHouseholdKey("A", "NUN")),
        deposits: thousands(perHouseholdKey("A", "F2M"))
      },
      meanWealth: round(pick(indicators, "DWA.Q.IT.S14.N.LE.NWA._Z.EUR_MN.S.N", year)),
      medianWealth: round(pick(indicators, "DWA.Q.IT.S14.N.LE.NWA._Z.EUR_MD.S.N", year)),
      gini: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA._Z.GI.S.N", year)),
      top5Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.T5.PT.S.N", year)),
      top10Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.T10.PT.S.N", year)),
      bottom50Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.B50.PT.S.N", year)),
      // Numero di famiglie ricavato dal rapporto tra totale e valore per famiglia:
      // è un calcolo del portale, non una serie pubblicata nel file.
      households: netWealth && perHouseholdNet ? round(netWealth / perHouseholdNet) : null
    };
    return row;
  });

  const thresholds = years
    .map(year => {
      const row = { year };
      for (const [code, percentile] of Object.entries(THRESHOLD_CODES)) {
        const value = pick(thresholdRows, `DWA.Q.IT.S14.N.TH.NWA.${code}.EUR.S.N`, year);
        row[`p${percentile}`] = value === null ? null : round(value * 1e3);
      }
      return row;
    })
    .filter(row => Object.keys(THRESHOLD_CODES).every(code => row[`p${THRESHOLD_CODES[code]}`] !== null));

  const groups = GROUPS.map(group => ({
    key: group.key,
    label: group.label,
    fromPercentile: group.fromPercentile,
    toPercentile: group.toPercentile,
    years: years
      .map(year => {
        const total = pick(byDecile, `DWA.Q.IT.S14.N.LE.NWA.${group.code}.EUR.S.N`, year);
        const netWealthAll = pick(totals, totalKey("N", "NWA"), year);
        const perHousehold = {};
        for (const [code, name] of Object.entries(INSTRUMENTS)) {
          if (code === "F_NNA") {
            perHousehold.totalAssets = round((pick(byDecile, `DWA.Q.IT.S14.A.LE.F_NNA.${group.code}.EUR_R_NH.S.N`, year) ?? 0) * 1e3);
            perHousehold.totalLiabilities = round((pick(byDecile, `DWA.Q.IT.S14.L.LE.F_NNA.${group.code}.EUR_R_NH.S.N`, year) ?? 0) * 1e3);
            continue;
          }
          const side = code === "F4B" || code === "F4X" ? "L" : code === "NWA" ? "N" : "A";
          const value = pick(byDecile, `DWA.Q.IT.S14.${side}.LE.${code}.${group.code}.EUR_R_NH.S.N`, year);
          perHousehold[name] = value === null ? null : round(value * 1e3);
        }
        return {
          year,
          shareOfNetWealth: total !== null && netWealthAll ? round1((total / netWealthAll) * 100) : null,
          perHousehold
        };
      })
      .filter(row => row.perHousehold.netWealth !== null)
  }));

  const latest = series.at(-1);
  const snapshot = {
    source: {
      label: "Banca d'Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
      note: "Serie esterna dichiarata: non proviene da BDAP. La Banca d'Italia ripartisce la ricchezza dei conti patrimoniali nazionali per decile di ricchezza netta famigliare, integrando l'indagine campionaria europea HFCS con i totali di contabilità nazionale (metodologia concordata nel Sistema europeo di banche centrali). Statistiche classificate dalla fonte come sperimentali.",
      url: INDEX_URL,
      fileUrl,
      retrievedAt
    },
    coverage: {
      startYear: years[0],
      latestYear: latest.year,
      latestQuarter: latest.quarter,
      note: "Per ogni anno usiamo l'ultimo trimestre pubblicato: il quarto, salvo l'anno più recente se la serie si ferma prima."
    },
    series,
    thresholds,
    groups
  };
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot) {
  const { series, thresholds, groups } = snapshot;
  if (!series.length) throw new Error("Snapshot senza serie");
  const sortedYears = series.map(row => row.year);
  if (new Set(sortedYears).size !== sortedYears.length) throw new Error("Anni duplicati nella serie");
  for (const row of series) {
    if (row.netWealth === null || row.totalAssets === null || row.totalLiabilities === null) continue;
    const identity = Math.abs(row.totalAssets - row.totalLiabilities - row.netWealth);
    if (identity / row.netWealth > 0.005) throw new Error(`Identità attività−passività≠ricchezza netta violata nel ${row.year}`);
  }
  const percentiles = [20, 40, 50, 60, 70, 80, 90];
  for (const row of thresholds) {
    for (let i = 1; i < percentiles.length; i += 1) {
      if (row[`p${percentiles[i]}`] <= row[`p${percentiles[i - 1]}`]) throw new Error(`Soglie non crescenti nel ${row.year}`);
    }
    const median = series.find(item => item.year === row.year)?.medianWealth;
    if (median && Math.abs(row.p50 - median) / median > 0.02) throw new Error(`La soglia del 50° percentile non coincide con la mediana nel ${row.year}`);
  }
  for (const row of series) {
    const shares = groups
      .map(group => group.years.find(item => item.year === row.year)?.shareOfNetWealth)
      .filter(value => value !== null && value !== undefined);
    if (groups.length && shares.length === groups.length) {
      const sum = shares.reduce((total, value) => total + value, 0);
      if (Math.abs(sum - 100) > 1.5) throw new Error(`Le quote dei gruppi non sommano a 100 nel ${row.year} (${sum})`);
    }
  }
}

async function fetchOfficial(url, { binary = false } = {}) {
  const parsed = new URL(url);
  if (!OFFICIAL_HOST.test(parsed.hostname)) throw new Error(`Host non ufficiale rifiutato: ${parsed.hostname}`);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(parsed, {
        headers: { Accept: "*/*", "User-Agent": "come-siamo-messi/0.2" },
        signal: AbortSignal.timeout(60_000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
      return binary ? Buffer.from(await response.arrayBuffer()) : await response.text();
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 800));
    }
  }
}

// Il nome del file cambia a ogni trimestre (…2010q4-2025q4.xlsx): lo ricaviamo
// dalla pagina ufficiale invece di fissarlo nel codice.
export function findWorkbookUrl(html) {
  const matches = [...html.matchAll(/href=['"]\s*([^'"]*Conti-Distributivi-della-Ricchezza[^'"]*?\.xlsx)\s*['"]/gi)].map(match => match[1].trim());
  if (!matches.length) throw new Error("Nessun file dei Conti distributivi trovato nella pagina ufficiale");
  const stamp = url => {
    const period = url.match(/(\d{4})q([1-4])\.xlsx$/i);
    return period ? Number(period[1]) * 10 + Number(period[2]) : 0;
  };
  matches.sort((left, right) => stamp(right) - stamp(left));
  return new URL(matches[0], INDEX_URL).href;
}

export async function syncWealth({ output = DEFAULT_OUTPUT } = {}) {
  console.log("Lettura della pagina Banca d'Italia sui conti distributivi…");
  const fileUrl = findWorkbookUrl(await fetchOfficial(INDEX_URL));
  console.log(`Scarico ${fileUrl}…`);
  const buffer = await fetchOfficial(fileUrl, { binary: true });
  const snapshot = buildSnapshot(parseWorkbook(buffer), { fileUrl });

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Ricchezza delle famiglie scritta in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear}.`);
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncWealth().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
