// I blocchi JSON-LD «Dataset» e «BreadcrumbList» di ogni pagina di dati, in italiano e in inglese, per Google Dataset
// Search (https://developers.google.com/search/docs/appearance/structured-data/dataset).
// Nome = la domanda della pagina (h1), descrizione = la meta description (che build-leads.ts scrive
// dallo snapshot), url = il canonical, chi ha prodotto i dati = le fonti ufficiali della pagina,
// distribuzione = gli snapshot JSON che la pagina legge, licenza = la sezione «Con quale licenza?»
// delle note legali, che dà le condizioni di riuso fonte per fonte: il portale non dichiara una
// licenza sola per conto delle fonti (Banca d'Italia, per esempio, chiede di non modificare i
// dati), ma Google vuole il campo e un URL che porti alle condizioni vere è la risposta onesta.
// Gira dopo build-leads.ts (npm run build:leads).
//
//   node scripts/build-datasets.ts          riscrive i blocchi
//   node scripts/build-datasets.ts --check  esce con 1 se una pagina non è aggiornata
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ScriptError } from "./errors.ts";
import { SITE_ORIGIN } from "./site.ts";

const ORIGIN = SITE_ORIGIN;
const SITE = "Come siamo messi?";

interface Source {
  readonly name: string;
  readonly url: string;
}

const BDAP: Readonly<Source> = {
  name: "Ministero dell’Economia e delle Finanze, Ragioneria Generale dello Stato (BDAP)",
  url: "https://bdap-opendata.rgs.mef.gov.it"
};
const EUROSTAT: Readonly<Source> = { name: "Eurostat", url: "https://ec.europa.eu/eurostat" };
const BANCA_ITALIA: Readonly<Source> = { name: "Banca d’Italia", url: "https://www.bancaditalia.it" };
const FINANZE: Readonly<Source> = { name: "Ministero dell’Economia e delle Finanze, Dipartimento delle Finanze", url: "https://www1.finanze.gov.it" };
const CPT: Readonly<Source> = { name: "Conti Pubblici Territoriali", url: "https://politichecoesione.governo.it" };
const ISTAT: Readonly<Source> = { name: "ISTAT", url: "https://www.istat.it" };
const COMMISSION: Readonly<Source> = { name: "Commissione europea, Weekly Oil Bulletin", url: "https://energy.ec.europa.eu" };
const MIT: Readonly<Source> = { name: "Ministero delle Infrastrutture e dei Trasporti", url: "https://www.mit.gov.it" };
const SIOPE: Readonly<Source> = { name: "SIOPE, Ragioneria Generale dello Stato e Banca d’Italia", url: "https://www.siope.it" };

interface DatasetPage {
  readonly sources: readonly Source[];
  readonly files: readonly string[];
}

// Le pagine di dati (senza la home, che dichiara WebSite e Organization) con le loro fonti e i
// file da cui vengono i numeri, anche quando li legge solo scripts/build-leads.ts.
export const DATASET_PAGES: Readonly<Record<string, DatasetPage>> = {
  "previsto-e-speso": { sources: [BDAP], files: ["execution.json"] },
  comuni: { sources: [SIOPE, ISTAT, EUROSTAT], files: ["comuni.json", "comuni-elenco.json", "inflation.json"] },
  "le-mie-tasse": { sources: [FINANZE], files: ["irpef.json"] },
  "debito-pubblico": { sources: [EUROSTAT, BANCA_ITALIA, BDAP], files: ["debt.json", "europe-debt.json", "europe.json", "state-account.json"] },
  "risparmio-e-debito": { sources: [EUROSTAT], files: ["savings-debt.json", "debt.json", "public-spending.json"] },
  pensioni: { sources: [EUROSTAT], files: ["pensions.json"] },
  crescita: { sources: [EUROSTAT], files: ["come-va.json", "growth-rates.json"] },
  lavoro: { sources: [EUROSTAT, ISTAT], files: ["come-va.json", "inactivity.json", "pensions.json"] },
  autovelox: { sources: [MIT, ISTAT], files: ["speed-cameras.json"] },
  "pressione-fiscale": { sources: [EUROSTAT], files: ["come-va.json", "tax-items.json"] },
  europa: { sources: [EUROSTAT], files: ["europe.json"] },
  disuguaglianza: { sources: [EUROSTAT], files: ["inequality.json"] },
  redditi: { sources: [FINANZE], files: ["income.json", "irpef.json"] },
  regioni: { sources: [CPT, EUROSTAT, SIOPE], files: ["territorial-accounts.json", "comuni-transfers.json"] },
  "mappa-italia": { sources: [EUROSTAT, ISTAT, FINANZE], files: ["population-grid.json", "income-map.json"] },
  "italiani-nel-mondo": { sources: [ISTAT, EUROSTAT], files: ["italians-abroad.json", "world-shapes.json"] },
  ricchezza: { sources: [BANCA_ITALIA, ISTAT], files: ["wealth.json", "inflation.json"] },
  risparmi: { sources: [BANCA_ITALIA, ISTAT], files: ["wealth.json", "inflation.json"] },
  "viaggio-di-un-euro": { sources: [EUROSTAT, COMMISSION], files: ["euro-journey.json"] },
  "italia-in-numeri": {
    sources: [EUROSTAT],
    files: ["come-va.json", "debt.json", "europe-debt.json", "europe.json", "pensions.json", "wages.json", "public-spending.json"]
  }
};

function decodeEntities(text: string): string {
  return text
    .replaceAll("&nbsp;", "\u00a0")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function required(html: string, pattern: RegExp, page: string, what: string): string {
  const found = pattern.exec(html)?.[1];
  if (found === undefined) throw new ScriptError(`${page}: manca ${what}`);
  return found;
}

// Il testo dell'h1 senza markup: tolti i tag, decodificate le entità, poi via ogni < e > rimasto,
// così nel nome non può restare un pezzo di tag (e il JSON scritto dopo li escapa comunque).
function pageName(page: string, html: string): string {
  return decodeEntities(required(html, /<h1[^>]*>([\s\S]*?)<\/h1>/, page, "l'h1").replace(/<[^>]*>/g, " "))
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Le condizioni di riuso nella lingua della pagina: /note-legali#licenze o /en/note-legali#licenze.
export function licenseUrl(lang: string): string {
  return `${ORIGIN}${lang === "en" ? "/en" : ""}/note-legali#licenze`;
}

// Il blocco per una pagina, come lo legge Google: un oggetto JSON su una riga.
export function datasetBlock(page: string, html: string, entry: DatasetPage): string {
  const name = pageName(page, html);
  const description = decodeEntities(required(html, /<meta name="description" content="([^"]+)"/, page, "la meta description"));
  const url = required(html, /<link rel="canonical" href="([^"]+)">/, page, "il canonical");
  const lang = required(html, /<html lang="([^"]+)"/, page, "l'attributo lang");
  const dataset = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name,
    description,
    url,
    inLanguage: lang,
    isAccessibleForFree: true,
    license: licenseUrl(lang),
    creator: entry.sources.map(source => ({ "@type": "Organization", name: source.name, url: source.url })),
    publisher: { "@type": "Organization", name: SITE, url: `${ORIGIN}/` },
    distribution: entry.files.map(file => ({ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${ORIGIN}/data/${file}` }))
  };
  return `<script type="application/ld+json" data-dataset>${JSON.stringify(dataset).replaceAll("<", "\\u003c")}</script>`;
}

// La pagina con il blocco al suo posto: sostituito se c'è, altrimenti prima di </head>.
export function withDataset(page: string, html: string, entry: DatasetPage): string {
  const block = datasetBlock(page, html, entry);
  const existing = /<script type="application\/ld\+json" data-dataset>[^<]*<\/script>/;
  if (existing.test(html)) return html.replace(existing, block);
  return html.replace("  </head>", `    ${block}\n  </head>`);
}

// Il blocco «BreadcrumbList»: home della stessa lingua, poi la pagina con la sua domanda. Google lo
// usa per mostrare il percorso al posto dell'URL nei risultati
// (https://developers.google.com/search/docs/appearance/structured-data/breadcrumb).
export function breadcrumbBlock(page: string, html: string): string {
  const name = pageName(page, html);
  const url = required(html, /<link rel="canonical" href="([^"]+)">/, page, "il canonical");
  const lang = required(html, /<html lang="([^"]+)"/, page, "l'attributo lang");
  const home = lang === "en" ? `${ORIGIN}/en` : `${ORIGIN}/`;
  const trail = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE, item: home },
      { "@type": "ListItem", position: 2, name, item: url }
    ]
  };
  return `<script type="application/ld+json" data-breadcrumb>${JSON.stringify(trail).replaceAll("<", "\\u003c")}</script>`;
}

// La pagina con il percorso al suo posto: sostituito se c'è, altrimenti prima di </head>.
export function withBreadcrumb(page: string, html: string): string {
  const block = breadcrumbBlock(page, html);
  const existing = /<script type="application\/ld\+json" data-breadcrumb>[^<]*<\/script>/;
  if (existing.test(html)) return html.replace(existing, block);
  return html.replace("  </head>", `    ${block}\n  </head>`);
}

async function buildDatasets(check: boolean): Promise<void> {
  const root = new URL("../", import.meta.url);
  let stale = 0;
  for (const [stem, entry] of Object.entries(DATASET_PAGES)) {
    for (const page of [`${stem}.html`, `en/${stem}.html`]) {
      const target = new URL(`public/${page}`, root);
      const html = await readFile(target, "utf8");
      const next = withBreadcrumb(page, withDataset(page, html, entry));
      if (next === html) continue;
      stale += 1;
      if (check) console.log(`${page}: Dataset o percorso da aggiornare`);
      else await writeFile(target, next);
    }
  }
  if (check && stale > 0) process.exitCode = 1;
  else if (!check) console.log(`Dataset: ${String(stale)} pagine riscritte`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildDatasets(process.argv.includes("--check"));
