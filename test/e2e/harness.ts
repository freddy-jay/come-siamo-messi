// La base della suite che attraversa il sito a clic (`npm run e2e`). L'oracolo è
// docs/comportamento-atteso.md: ogni test porta il codice di un controllo (SITO-07, PEN-12…) e
// le «Misure comuni» di quel documento sono scritte qui una volta sola, così cinque file di test
// misurano la prima schermata, i bersagli da 44 px o gli errori in console allo stesso modo.
//
// Come si scrive un file di test (test/e2e/<pagina>.e2e.ts):
//
//   const run = await startE2E();
//   check(run, "PEN-03", "…", async ({ open }) => {
//     const page = await open("/pensioni", { width: 390, theme: "dark", lang: "en" });
//     …asserzioni con node:assert…
//   });
//
// check() dà il nome «PEN-03: …» al test, salva in verifica/e2e/ una schermata di ogni pagina aperta
// con open() se il test fallisce, e chiude le pagine alla fine. knownDefect() è per i DIFETTI NOTI
// (passa finché il difetto c'è, fallisce quando sparisce: allora va tolto il segno); toConfirm() è
// per le osservazioni del proprietario, con asserzioni bloccanti e rapporti separati per worker.
// Il primo argomento è sempre run: lo stato della suite viaggia esplicito, come AppContext nel sito.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { after, test, type TestContext } from "node:test";
import { chromium, type Browser, type BrowserContext, type ConsoleMessage, type Locator, type Page } from "playwright";
import { isRecord, isUnknownArray } from "../../scripts/guards.ts";
import { assertNever } from "../../src/site/errors.ts";
import {
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogIndexSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuroJourneySnapshot,
  isEuropeDebtSnapshot,
  isEuropeWireSnapshot,
  isExecutionSnapshot,
  isHouseholdsSnapshot,
  isIncomeSnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot,
  type AnalysesSnapshot,
  type AtlasSnapshot,
  type CatalogIndexSnapshot,
  type CatalogSnapshot,
  type ComeVaSnapshot,
  type DebtSnapshot,
  type EuroJourneySnapshot,
  type EuropeDebtSnapshot,
  type EuropeWireSnapshot,
  type ExecutionSnapshot,
  type HouseholdsSnapshot,
  type IncomeSnapshot,
  type InflationSnapshot,
  type PensionsSnapshot,
  type StateAccountSnapshot,
  type StateSpendingRegionsSnapshot,
  type TerritorialAccountsSnapshot,
  type WealthSnapshot
} from "../../src/site/types.ts";
import { E2EError, PROJECT_ROOT, REPORT_DIR, e2ePort, sharedServices, startStaticServer, type SharedServices } from "./services.ts";

// ─── Errori ──────────────────────────────────────────────────────────────────────────────────

// Un codice che docs/comportamento-atteso.md non conosce, o scritto con l'involucro sbagliato
// (un DIFETTO NOTO con check(), un controllo fermo con toConfirm()).
export class OracleError extends E2EError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "OracleError";
  }
}

// Un DIFETTO NOTO che non si presenta più: il test va riscritto con check() e il difetto tolto
// dall'elenco in docs/comportamento-atteso.md.
export class KnownDefectFixedError extends E2EError {
  readonly id: CheckId;

  constructor(id: CheckId) {
    super(`DIFETTO NOTO ${id} non si presenta più: scrivi il test con check() e togli ${id} dai «Difetti noti» di docs/comportamento-atteso.md`);
    this.name = "KnownDefectFixedError";
    this.id = id;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ─── Il registro delle pagine ────────────────────────────────────────────────────────────────

export type PageCode =
  | "HOME"
  | "PES"
  | "DEB"
  | "PEN"
  | "LAV"
  | "REG"
  | "EUR"
  | "CRE"
  | "PRF"
  | "TAS"
  | "RED"
  | "RIC"
  | "RIS"
  | "COM"
  | "CAT"
  | "VOC"
  | "VIA"
  | "DIS"
  | "MAP"
  | "MON"
  | "GRA";
export type CheckPrefix = "SITO" | PageCode;
// Il codice di un controllo, come in docs/comportamento-atteso.md: «SITO-07», «PEN-12».
export type CheckId = `${CheckPrefix}-${number}`;

// Una pagina del sito per la suite. answer è l'elemento che contiene la frase-risposta scritta dal
// codice (quella delle «Misure comuni»); ready è un selettore che esiste solo quando i dati della
// pagina sono arrivati. Letti nel ramo d'integrazione del 30 settembre 2026: se una pagina cambia
// markup, si cambia qui e basta.
export interface SitePage {
  readonly path: string;
  readonly code: PageCode;
  // Nel menu (NAV_LINKS): la home ci sta come «I conti», /catalogo e /vocabolario no.
  readonly inMenu: boolean;
  readonly answer: string;
  readonly ready: string;
}

export const SITE_PAGES = [
  { path: "/", code: "HOME", inMenu: true, answer: ".home-lead", ready: "#home-history-chart svg" },
  { path: "/previsto-e-speso", code: "PES", inMenu: true, answer: "#execution-answer", ready: '[data-execution-table="history"] table' },
  { path: "/debito-pubblico", code: "DEB", inMenu: true, answer: "#debito-intro-answer", ready: "#debito-intro-answer:not(:empty)" },
  { path: "/pensioni", code: "PEN", inMenu: true, answer: "#pensioni-intro-answer", ready: "#pensioni-intro-answer:not(:empty)" },
  { path: "/lavoro", code: "LAV", inMenu: true, answer: "#lavoro-intro-answer", ready: '[data-labour-table="history"] table' },
  { path: "/regioni", code: "REG", inMenu: true, answer: "#regions-answer", ready: '[data-regions-table="history"] table' },
  { path: "/europa", code: "EUR", inMenu: true, answer: "#europa-intro-answer", ready: '[data-europe-table="history"] table' },
  { path: "/crescita", code: "CRE", inMenu: true, answer: "#crescita-intro-answer", ready: '[data-growth-table="recovery"] table' },
  { path: "/pressione-fiscale", code: "PRF", inMenu: true, answer: "#pressione-fiscale-intro-answer", ready: '[data-tax-table="history"] table' },
  { path: "/le-mie-tasse", code: "TAS", inMenu: true, answer: "#tasse-intro-answer", ready: '[data-irpef-table="classes"] table' },
  { path: "/redditi", code: "RED", inMenu: true, answer: "#redditi-intro-answer", ready: '[data-income-table="bands"] table' },
  { path: "/ricchezza", code: "RIC", inMenu: true, answer: "#ricchezza-intro-answer", ready: '[data-wealth-table="median"] table' },
  { path: "/risparmi", code: "RIS", inMenu: true, answer: "#risparmi-intro-answer", ready: "#savings-history-chart svg" },
  { path: "/comuni", code: "COM", inMenu: true, answer: "#comuni-intro-answer", ready: '[data-comuni-table="all"] table' },
  { path: "/catalogo", code: "CAT", inMenu: false, answer: ".home-lead", ready: "#fonti .sources-case tbody tr" },
  { path: "/vocabolario", code: "VOC", inMenu: false, answer: "[data-vocabulary-lead]", ready: "#vocabolario-voci .vocabulary-entry" },
  { path: "/viaggio-di-un-euro", code: "VIA", inMenu: true, answer: "#viaggio-intro-answer", ready: '[data-journey-table="steps"] table' },
  { path: "/disuguaglianza", code: "DIS", inMenu: true, answer: "#disuguaglianza-intro-answer", ready: '[data-inequality-table="ratio"] table' },
  { path: "/mappa-italia", code: "MAP", inMenu: true, answer: "#mappa-answer", ready: '[data-relief="ready"]' },
  { path: "/italiani-nel-mondo", code: "MON", inMenu: true, answer: "#mondo-answer", ready: '[data-world-map][data-relief="ready"]' }
] as const satisfies readonly SitePage[];

export type SitePath = (typeof SITE_PAGES)[number]["path"];

// Le pagine del menu: quelle su cui valgono SITO-01, SITO-29 e gli altri controlli «ogni pagina del menu».
export const MENU_PAGES: readonly SitePage[] = SITE_PAGES.filter(page => page.inMenu);

// Le misure comuni: tre larghezze, due temi, due lingue. La prima schermata è sempre 390×844.
export const WIDTHS = [390, 820, 1280] as const;
export const FIRST_SCREEN = { width: 390, height: 844 } as const;
export const HEIGHTS = { 390: 844, 820: 1180, 1280: 800, 1440: 900 } as const;
export type Theme = "light" | "dark";
export const THEMES: readonly Theme[] = ["light", "dark"];
export type Lang = "it" | "en";
export const LANGS: readonly Lang[] = ["it", "en"];
// La chiave che lo script in testa a ogni pagina legge per il tema (CLAUDE.md, «The dark theme»).
export const THEME_STORAGE_KEY = "come-siamo-messi:tema";

// Nessun controllo deve durare più di 10 secondi, nessuna attesa più di 5 (decisione del proprietario,
// 28 ottobre 2026): un controllo bloccato fallisce subito invece di tenere ferma la suite per minuti.
// Un controllo che ha bisogno di più tempo si divide (SITO-69 è un controllo per pagina).
const DATA_TIMEOUT_MS = 5_000;
const ACTION_TIMEOUT_MS = 5_000;
const TEST_TIMEOUT_MS = 10_000;

// ─── Le fette della suite (E2E_SHARD) ────────────────────────────────────────────────────────

// In CI la suite gira in più lavori paralleli: ognuno ha E2E_SHARD="<i>/<n>" ed esegue solo i
// controlli il cui nome cade nella sua fetta. La fetta si decide dal nome del test (FNV-1a, rimescolato), non
// dall'ordine: aggiungere o togliere un controllo sposta solo quel controllo, e lo stesso nome cade
// sempre nella stessa fetta. Senza E2E_SHARD (in locale) girano tutti. I controlli non condividono
// pagine né stato fra loro (ognuno apre i suoi contesti), quindi si possono dividere uno per uno.
export interface Shard {
  readonly index: number;
  readonly total: number;
}

export function parseShard(raw: string | undefined): Shard | null {
  if (raw === undefined || raw === "") return null;
  const match = /^(\d+)\/(\d+)$/.exec(raw);
  const index = match === null ? Number.NaN : Number.parseInt(match[1] ?? "", 10);
  const total = match === null ? Number.NaN : Number.parseInt(match[2] ?? "", 10);
  if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 1 || index > total) {
    throw new E2EError(`E2E_SHARD deve essere «<i>/<n>» con 1 ≤ i ≤ n: «${raw}»`);
  }
  return { index, total };
}

export function shardOfName(name: string, total: number): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  // I bit bassi di FNV-1a variano poco fra nomi simili («… 1», «… 2»): il rimescolamento finale
  // di MurmurHash3 li sparge, altrimenti con otto fette metà resterebbe vuota.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  return ((hash >>> 0) % total) + 1;
}

// Le opzioni di un controllo: fuori dalla fetta è registrato ma saltato. Registrarlo comunque serve:
// un file senza test non esegue after(), il collegamento al browser resta aperto e il processo del
// file non finisce più.
export function shardSkip(name: string): string | false {
  const shard = parseShard(process.env["E2E_SHARD"]);
  if (shard === null) return false;
  const own = shardOfName(name, shard.total);
  return own === shard.index ? false : `fetta ${own}/${shard.total}`;
}

export function testOptions(name: string): { readonly timeout: number; readonly skip: string | false } {
  return { timeout: TEST_TIMEOUT_MS, skip: shardSkip(name) };
}

// ─── L'oracolo ───────────────────────────────────────────────────────────────────────────────

const ORACLE_FILE = new URL("../../docs/comportamento-atteso.md", import.meta.url);

export interface Oracle {
  // Ogni codice definito («- **SITO-07.** …»).
  readonly ids: ReadonlySet<string>;
  // «Da confermare» e «Da confermare all'unione» del riepilogo finale.
  readonly toConfirm: ReadonlySet<string>;
  // «Difetti noti (fallimenti attesi)» del riepilogo finale.
  readonly knownDefects: ReadonlySet<string>;
}

// I codici elencati sotto un titolo del riepilogo: «- LAV-06, CRE-06: …» dà LAV-06 e CRE-06.
// I difetti noti possono essere zero (allowEmpty): il riepilogo lo dice con una riga senza codici.
function listedIds(lines: readonly string[], heading: string, allowEmpty = false): Set<string> {
  const start = lines.indexOf(heading);
  if (start === -1) throw new OracleError(`docs/comportamento-atteso.md: manca il titolo «${heading}» nel riepilogo`);
  const found = new Set<string>();
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("#")) break;
    if (!line.startsWith("- ")) continue;
    const colon = line.indexOf(":");
    for (const match of (colon === -1 ? line : line.slice(0, colon)).matchAll(/[A-Z]+-\d{2,3}/g)) found.add(match[0]);
  }
  if (found.size === 0 && !allowEmpty) throw new OracleError(`docs/comportamento-atteso.md: nessun codice sotto «${heading}»`);
  return found;
}

export function parseOracle(markdown: string): Oracle {
  const text = markdown.replaceAll("\r\n", "\n");
  const ids = new Set<string>();
  for (const match of text.matchAll(/^- \*\*([A-Z]+-\d{2,3})\.\*\*/gm)) if (match[1] !== undefined) ids.add(match[1]);
  if (ids.size === 0) throw new OracleError("docs/comportamento-atteso.md: nessun controllo nella forma «- **SITO-01.** …»");
  const summaryStart = text.indexOf("\n## Riepilogo per la suite\n");
  if (summaryStart === -1) throw new OracleError("docs/comportamento-atteso.md: manca «## Riepilogo per la suite»");
  const summary = text.slice(summaryStart).split("\n");
  const toConfirm = new Set([...listedIds(summary, "### Da confermare", true), ...listedIds(summary, "### Da confermare all'unione", true)]);
  const knownDefects = listedIds(summary, "### Difetti noti (fallimenti attesi)", true);
  for (const id of [...toConfirm, ...knownDefects]) {
    if (!ids.has(id)) throw new OracleError(`docs/comportamento-atteso.md: ${id} sta nel riepilogo ma non è definito`);
  }
  return { ids, toConfirm, knownDefects };
}

type Wrapper = "check" | "knownDefect" | "toConfirm";

function assertInOracle(oracle: Oracle, id: CheckId, wrapper: Wrapper): void {
  if (!oracle.ids.has(id)) throw new OracleError(`${id} non è in docs/comportamento-atteso.md: controlla il codice (due cifre, «SITO-07»)`);
  switch (wrapper) {
    case "check":
      if (oracle.knownDefects.has(id)) throw new OracleError(`${id} è un DIFETTO NOTO: scrivilo con knownDefect(), che si aspetta il fallimento`);
      return;
    case "knownDefect":
      if (!oracle.knownDefects.has(id)) throw new OracleError(`${id} non è fra i «Difetti noti» di docs/comportamento-atteso.md: scrivilo con check()`);
      return;
    case "toConfirm":
      if (!oracle.toConfirm.has(id))
        throw new OracleError(`${id} non è fra i comportamenti «Da confermare» di docs/comportamento-atteso.md: scrivilo con check()`);
      return;
    default:
      assertNever(wrapper, "involucro del test");
  }
}

// ─── Il giro: server, browser, oracolo ───────────────────────────────────────────────────────

export interface E2ERun {
  // Dove risponde il sito, per esempio http://127.0.0.1:4400.
  readonly origin: string;
  readonly browser: Browser;
  readonly oracle: Oracle;
  close(): Promise<void>;
}

async function connectToSharedServices(shared: SharedServices, oracle: Oracle): Promise<E2ERun> {
  const browser = await chromium.connect(shared.wsEndpoint);
  return { origin: shared.origin, browser, oracle, close: () => browser.close() };
}

async function startOwnServices(oracle: Oracle): Promise<E2ERun> {
  const server = await startStaticServer(e2ePort());
  try {
    const browser = await chromium.launch();
    return {
      origin: server.origin,
      browser,
      oracle,
      close: async () => {
        await browser.close();
        await server.stop();
      }
    };
  } catch (error) {
    await server.stop();
    throw error;
  }
}

// Si chiama una volta in cima a ogni file di test (`const run = await startE2E();`). Con
// `npm run e2e` si collega al server e al Chromium accesi da global-setup.ts; lanciato da solo
// (`node --test test/e2e/<file>.e2e.ts`, dopo `npm run build:site`) li accende per sé. In tutti e
// due i casi registra da sé la chiusura in after(): un browser rimasto collegato terrebbe vivo il
// processo del file e la suite non finirebbe.
export async function startE2E(): Promise<E2ERun> {
  const oracle = parseOracle(await readFile(ORACLE_FILE, "utf8"));
  const shared = sharedServices();
  const run = shared === null ? await startOwnServices(oracle) : await connectToSharedServices(shared, oracle);
  after(() => run.close());
  return run;
}

// ─── Aprire una pagina ───────────────────────────────────────────────────────────────────────

// "none": nessuna scelta salvata, decide il dispositivo (SITO-12, con colorScheme).
export type ThemeChoice = Theme | "none";
// "clipboard": navigator.share non c'è e la copia negli appunti è registrata (il computer);
// "system": navigator.share c'è ed è registrato (il telefono). Vedi stubShareAndClipboard().
export type ShareMode = "clipboard" | "system";

export interface OpenOptions {
  // Finestra: 390×844 se non detto (la prima schermata delle «Misure comuni»).
  readonly width?: number;
  readonly height?: number;
  // Tema salvato in localStorage prima del caricamento: "light" se non detto.
  readonly theme?: ThemeChoice;
  // "en" apre la gemella inglese (/en/<pagina>, /en per la home).
  readonly lang?: Lang;
  // Preferenza del dispositivo (prefers-color-scheme); Playwright parte da "light".
  readonly colorScheme?: Theme;
  readonly reducedMotion?: "reduce" | "no-preference";
  // Telefono con il tocco (hasTouch + isMobile). Spento se non detto.
  readonly touch?: boolean;
  // false: pagina con JavaScript spento (SITO-28); in quel caso non si aspettano i dati.
  readonly javaScript?: boolean;
  readonly share?: ShareMode;
  // Chiamata dopo la creazione della pagina e prima di goto(): il posto di routeSnapshot(),
  // blockSnapshot() e di ogni page.route().
  readonly prepare?: (page: Page) => Promise<void>;
  // false: non aspettare i dati (per esempio quando prepare ne blocca uno). true se non detto.
  readonly waitForData?: boolean;
}

// Il percorso della gemella: "/pensioni?anno=2020" → "/en/pensioni?anno=2020", "/" → "/en".
export function localizedPath(path: string, lang: Lang): string {
  if (!path.startsWith("/")) throw new E2EError(`Il percorso deve iniziare con «/»: «${path}»`);
  if (lang === "it") return path;
  const url = new URL(path, "http://127.0.0.1");
  return `${url.pathname === "/" ? "/en" : `/en${url.pathname}`}${url.search}${url.hash}`;
}

// Eseguita nella pagina prima di ogni suo script. Scrive il tema solo se non c'è ancora una scelta:
// così un tocco sull'interruttore seguito da un ricaricamento tiene il tema scelto (SITO-09).
function seedTheme(seed: { readonly key: string; readonly theme: Theme }): void {
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  if (localStorage.getItem(seed.key) === null) localStorage.setItem(seed.key, seed.theme);
}

// Apre `path` (sempre il percorso italiano: la lingua la sceglie options.lang) in un contesto nuovo,
// quindi con localStorage, permessi e finestra suoi, e aspetta i dati (waitForData). Chi la usa
// fuori da check() chiude la pagina con `await page.context().close()`.
export async function openPage(run: E2ERun, path: string, options: OpenOptions = {}): Promise<Page> {
  const lang = options.lang ?? "it";
  const theme = options.theme ?? "light";
  const javaScript = options.javaScript ?? true;
  const touch = options.touch ?? false;
  const context = await run.browser.newContext({
    viewport: { width: options.width ?? FIRST_SCREEN.width, height: options.height ?? FIRST_SCREEN.height },
    locale: lang === "en" ? "en-GB" : "it-IT",
    timezoneId: "Europe/Rome",
    javaScriptEnabled: javaScript,
    hasTouch: touch,
    isMobile: touch,
    ...(options.colorScheme === undefined ? {} : { colorScheme: options.colorScheme }),
    ...(options.reducedMotion === undefined ? {} : { reducedMotion: options.reducedMotion })
  });
  // 5 secondi per clic e attese di Playwright invece di 30: un selettore sbagliato fallisce prima.
  context.setDefaultTimeout(ACTION_TIMEOUT_MS);
  try {
    if (theme !== "none") await context.addInitScript(seedTheme, { key: THEME_STORAGE_KEY, theme });
    if (options.share !== undefined) await stubShareAndClipboard(context, options.share);
    const page = await context.newPage();
    if (options.prepare !== undefined) await options.prepare(page);
    const url = `${run.origin}${localizedPath(path, lang)}`;
    const response = await page.goto(url, { waitUntil: "load" });
    if (!response?.ok()) throw new E2EError(`${url} ha risposto ${response === null ? "niente" : String(response.status())}`);
    if (javaScript && (options.waitForData ?? true)) await waitForData(page);
    return page;
  } catch (error) {
    await context.close();
    throw error;
  }
}

// La voce del registro per la pagina aperta, italiana o inglese.
export function sitePageFor(page: Page): SitePage {
  const pathname = new URL(page.url()).pathname.replace(/\/+$/, "");
  const italian = pathname === "" || pathname === "/en" ? "/" : pathname.startsWith("/en/") ? pathname.slice(3) : pathname;
  const found = SITE_PAGES.find(entry => entry.path === italian);
  if (found === undefined) throw new E2EError(`${pathname} non è in SITE_PAGES (test/e2e/harness.ts)`);
  return found;
}

// «Dati caricati» delle Misure comuni: il selettore ready c'è, la frase-risposta non è vuota e non
// ha .value-skeleton, nessun elemento ha aria-busy="true" fuori da un <details> chiuso. Dentro un
// details chiuso i dati possono arrivare solo all'apertura (su /pensioni state-account.json si
// scarica quando il lettore apre «Altre domande», integrazione aaf06e26): li aspetta openAllDetails().
function dataArrived(selectors: { readonly ready: string; readonly answer: string }): boolean {
  if (document.querySelector(selectors.ready) === null) return false;
  const answer = document.querySelector(selectors.answer);
  if (answer === null || answer.textContent.trim() === "") return false;
  return [...document.querySelectorAll(".value-skeleton, [aria-busy='true']")].every(element => element.closest("details:not([open])") !== null);
}

// Dice quale delle condizioni di dataArrived manca, per un messaggio d'errore che serva.
function describeMissingData(selectors: { readonly ready: string; readonly answer: string }): string {
  const missing: string[] = [];
  if (document.querySelector(selectors.ready) === null) missing.push(`manca ${selectors.ready}`);
  const answer = document.querySelector(selectors.answer);
  if (answer === null) missing.push(`manca ${selectors.answer}`);
  else if (answer.textContent.trim() === "") missing.push(`${selectors.answer} è vuoto`);
  const busy = [...document.querySelectorAll(".value-skeleton, [aria-busy='true']")]
    .filter(element => element.closest("details:not([open])") === null)
    .slice(0, 5);
  for (const element of busy)
    missing.push(`in caricamento: ${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}.${[...element.classList].join(".")}`);
  return missing.join("; ");
}

// Aspetta che la pagina aperta abbia i suoi dati, poi che caratteri e disegno si fermino (settle).
export async function waitForData(page: Page, options: { readonly timeout?: number } = {}): Promise<void> {
  const entry = sitePageFor(page);
  const selectors = { ready: entry.ready, answer: entry.answer };
  const timeout = options.timeout ?? DATA_TIMEOUT_MS;
  try {
    await page.waitForFunction(dataArrived, selectors, { timeout });
  } catch (error) {
    const reason = page.isClosed() ? "pagina chiusa" : await page.evaluate(describeMissingData, selectors);
    throw new E2EError(`Dati non arrivati su ${page.url()} entro ${timeout} ms: ${reason}`, { cause: error });
  }
  await settle(page);
}

// Aspetta i caratteri, la fine delle animazioni e transizioni CSS in corso (al massimo due secondi;
// quelle infinite, come lo scheletro di caricamento, non contano) e due fotogrammi: dopo, misure e
// schermate vedono la pagina ferma. Serve anche dopo un clic: fino al 14 dicembre 2026 le schede
// entravano con `stage-in`, che le scalava a .99 per 320 ms, e un bottone da 44 px misurato in quel
// momento ne misurava 43,7; oggi restano l'accento sui segni della risposta e il «Rivedi il viaggio».
// Si guarda playState a ogni fotogramma invece di aspettare animation.finished: misurato su
// /pensioni, le promesse di stage-in restavano appese anche ad animazioni finite.
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const nextFrame = (): Promise<void> =>
      new Promise<void>(resolve => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    const moving = (): boolean =>
      document.getAnimations().some(animation => {
        const end = animation.effect?.getComputedTiming().endTime;
        return (animation.pending || animation.playState === "running") && typeof end === "number" && Number.isFinite(end);
      });
    const deadline = performance.now() + 2000;
    while (moving() && performance.now() < deadline) await nextFrame();
    // Anche lo scorrimento è movimento: il foglio di stile ha `scroll-behavior: smooth`, e un'ancora
    // raggiunta da codice (scrollIntoView) arriva in mezzo secondo. Si aspetta che scrollY resti fermo
    // per tre fotogrammi di fila (prima l'ingresso a dissolvenza dei palchi copriva questa attesa).
    let still = 0;
    let last = window.scrollY;
    while (still < 3 && performance.now() < deadline + 1000) {
      await nextFrame();
      still = window.scrollY === last ? still + 1 : 0;
      last = window.scrollY;
    }
    await nextFrame();
    await nextFrame();
  });
}

// Riporta la pagina in cima subito: il foglio di stile ha `scroll-behavior: smooth`, e uno
// scorrimento animato lascerebbe le misure a metà strada.
export async function scrollToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  });
  await settle(page);
}

// Spazi e a capo ridotti a uno spazio, come chiedono le «Misure comuni» per confrontare l'h1 con la
// domanda del menu. Lo spazio indivisibile resta: SITO-65 lo cerca.
export function normalizeText(text: string): string {
  return text.replace(/[ \t\r\n]+/g, " ").trim();
}

// Una riga di .scale-bars (src/site/scale-bars.ts) come la vede chi guarda: il nome, la cifra, se è la
// risposta, la riga sotto la barra, e le lunghezze misurate sul binario in % con un decimale: la parte
// piena, il resto tratteggiato (.scale-bar-rest) e la distanza dal riferimento (.scale-bar-gap); 0 dove il
// pezzo non c'è.
export interface ScaleBarRow {
  readonly name: string;
  readonly value: string;
  readonly answer: boolean;
  readonly note: string;
  readonly fill: number;
  readonly rest: number;
  readonly gap: number;
}

// Le righe visibili delle barre dentro `scope`, nell'ordine in cui si leggono.
export async function scaleBarRows(scope: Locator): Promise<readonly ScaleBarRow[]> {
  return scope.locator(".scale-bars > .scale-bar:visible").evaluateAll(rows =>
    rows.map(row => {
      const text = (selector: string): string => (row.querySelector(selector)?.textContent ?? "").replace(/[ \t\r\n]+/g, " ").trim();
      const track = row.querySelector(".scale-bar-track")?.getBoundingClientRect().width ?? 0;
      const part = (selector: string): number => {
        const width = row.querySelector(selector)?.getBoundingClientRect().width ?? 0;
        return track > 0 ? Math.round((width / track) * 1000) / 10 : 0;
      };
      return {
        name: text(".scale-bar-name"),
        value: text(".scale-bar-value"),
        answer: row.classList.contains("is-answer"),
        note: text(".scale-bar-note"),
        fill: part(".scale-bar-fill"),
        rest: part(".scale-bar-rest"),
        gap: part(".scale-bar-gap")
      };
    })
  );
}

// Due barre sulla stessa scala, la risposta e il riferimento (.scale-bars.is-pair): quella del riferimento
// è lunga il suo valore; quella della risposta arriva al più basso dei due e il tratto che segue è la
// distanza. Le lunghezze sono in percentuale della scala, con mezzo punto di tolleranza.
export function assertPairBars(rows: readonly ScaleBarRow[], answer: number, reference: number, limit: number, what: string): void {
  const [first, second] = rows;
  if (first === undefined || second === undefined || rows.length !== 2) throw new E2EError(`${what}: attese due barre, trovate ${String(rows.length)}`);
  if (!first.answer || second.answer) throw new E2EError(`${what}: solo la prima barra, la risposta, è in primario`);
  const near = (drawn: number, value: number, part: string): void => {
    const expected = (value / limit) * 100;
    if (Math.abs(drawn - expected) > 0.5) throw new E2EError(`${what}: ${part} al ${String(drawn)}% della scala, atteso ${expected.toFixed(1)}%`);
  };
  near(second.fill, reference, "la barra del riferimento");
  near(first.fill, Math.min(answer, reference), "la parte comune della barra della risposta");
  near(first.gap, Math.abs(answer - reference), "il tratto della distanza");
  if (second.gap !== 0) throw new E2EError(`${what}: la barra del riferimento non ha un tratto di distanza`);
}

// Le colonne attorno allo zero (.rank-strip.is-signed): quanta parte del riquadro sta sopra la riga dello
// zero, l'altezza di ogni colonna sopra e sotto (in percentuale della propria metà) e gli anni scritti.
export interface SignedColumnsShape {
  readonly up: number;
  readonly rises: readonly number[];
  readonly falls: readonly number[];
  readonly years: readonly string[];
}

export async function signedColumnsShape(strip: Locator): Promise<SignedColumnsShape> {
  return strip.evaluate(node => {
    const box = node.querySelector(".rank-columns");
    const up = node.querySelector(".rank-strip-cells.is-up");
    const down = node.querySelector(".rank-strip-cells.is-down");
    const share = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
    // L'altezza utile della fila, senza i bordi e senza arrotondarla al pixel (clientHeight la arrotonda, e
    // su una fila bassa mezzo pixel vale due punti).
    const inner = (list: Element): number => {
      const style = getComputedStyle(list);
      return list.getBoundingClientRect().height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth);
    };
    const heights = (list: Element | null): number[] =>
      list === null ? [] : [...list.querySelectorAll(".rank-cell")].map(cell => share(cell.getBoundingClientRect().height, inner(list)));
    return {
      up: box && up ? share(up.getBoundingClientRect().height, box.clientHeight) : 0,
      rises: heights(up),
      falls: heights(down),
      years: [...node.querySelectorAll(".rank-strip-cells.is-years > .rank-year")].map(year => year.textContent.trim())
    };
  });
}

// Le altezze delle colonne di una fila in ordine (.rank-strip.is-columns), in % del riquadro e con un
// decimale, e quella della riga di riferimento; `answer` è il posto della colonna in primario, da zero.
export interface RankColumnsShape {
  readonly heights: readonly number[];
  readonly reference: number | null;
  readonly answer: number;
  readonly widths: readonly number[];
}

export async function rankColumnsShape(strip: Locator): Promise<RankColumnsShape> {
  return strip.evaluate(node => {
    const box = node.querySelector(".rank-columns")?.getBoundingClientRect();
    const share = (height: number): number => (box && box.height > 0 ? Math.round((height / box.height) * 1000) / 10 : 0);
    const cells = [...node.querySelectorAll(".rank-strip-cells:not(.is-years) > .rank-cell")];
    const reference = node.querySelector(".rank-reference:not(.is-missing-row)");
    return {
      heights: cells.map(cell => share(cell.getBoundingClientRect().height)),
      reference: reference && box ? share(box.bottom - reference.getBoundingClientRect().top) : null,
      answer: cells.findIndex(cell => cell.classList.contains("is-answer")),
      widths: cells.map(cell => cell.getBoundingClientRect().width)
    };
  });
}

// Le righe visibili di uno scontrino (.receipt), dall'alto: nome, cifra e la barretta in percentuale della
// riga, com'è misurata nella pagina.
export interface ReceiptLine {
  readonly name: string;
  readonly figure: string;
  readonly bar: number;
  readonly answer: boolean;
  readonly rest: boolean;
}

export async function receiptLines(receipt: Locator): Promise<readonly ReceiptLine[]> {
  return receipt.locator(".receipt-line:visible").evaluateAll(lines =>
    lines.map(line => {
      const text = (selector: string): string => (line.querySelector(selector)?.textContent ?? "").replace(/[ \t\r\n]+/g, " ").trim();
      const full = line.getBoundingClientRect().width;
      const bar = line.querySelector(".receipt-bar")?.getBoundingClientRect().width ?? 0;
      return {
        name: text(".receipt-name"),
        figure: text(":scope > b"),
        bar: full > 0 ? (bar / full) * 100 : 0,
        answer: line.classList.contains("is-answer"),
        rest: line.classList.contains("is-rest")
      };
    })
  );
}

// Le barrette di uno scontrino sono lunghe quanto i valori pieni sulla riga più lunga, entro un punto e mezzo.
export function assertReceiptBars(lines: readonly ReceiptLine[], values: readonly number[], what: string): void {
  if (lines.length !== values.length) throw new E2EError(`${what}: ${String(lines.length)} righe, attese ${String(values.length)}`);
  const longest = Math.max(...values);
  values.forEach((value, index) => {
    const expected = (value / longest) * 100;
    const bar = lines[index]?.bar ?? -1;
    if (Math.abs(bar - expected) > 1.5)
      throw new E2EError(`${what}: barretta ${String(index + 1)} al ${bar.toFixed(1)}% della riga, attesa al ${expected.toFixed(1)}%`);
  });
}

// Le pile di monete (.coin-stacks): per ogni pila in vista la cifra sopra, il nome sotto, le monete
// (l'altezza della pila divisa per lo spessore di una moneta, --coin), se è in primario e dove sta la base.
export interface CoinPileShape {
  readonly figure: string;
  readonly name: string;
  readonly coins: number;
  readonly answer: boolean;
  readonly top: number;
  readonly bottom: number;
}

export async function coinPilesShape(stacks: Locator): Promise<readonly CoinPileShape[]> {
  return stacks.evaluate(node => {
    const coin = parseFloat(getComputedStyle(node).getPropertyValue("--coin"));
    return [...node.querySelectorAll(".coin-stack")]
      .filter(stack => stack.getClientRects().length > 0)
      .map(stack => {
        const element = stack.querySelector(".coin-pile");
        const pile = element?.getBoundingClientRect();
        // L'altezza che si vede, dalla cima della faccia alla base: la faccia sta dentro la pila (top 0) e
        // non aggiunge altezza, quindi le monete sono l'altezza della scatola. Se la faccia sporgesse, le
        // monete misurate crescerebbero di quanto sporge.
        const overhang = element ? -Math.min(0, parseFloat(getComputedStyle(element, "::before").top)) : 0;
        return {
          figure: stack.querySelector(".coin-count")?.textContent ?? "",
          name: stack.querySelector(".coin-name")?.textContent ?? "",
          coins: pile && coin > 0 ? (pile.height + overhang) / coin : -1,
          answer: stack.classList.contains("is-answer"),
          top: pile?.top ?? -1,
          bottom: pile?.bottom ?? -1
        };
      });
  });
}

// Una pila è alta quante monete ha (le parti su 100 del totale), entro un terzo di moneta; solo la prima è
// in primario, o nessuna (answer: null) dove la risposta è la somma di più pile; le pile che stanno sulla stessa riga hanno la stessa base, così si confrontano.
export function assertCoinPiles(shape: readonly CoinPileShape[], coins: readonly number[], what: string, answer: 0 | null = 0): void {
  if (shape.length !== coins.length) throw new E2EError(`${what}: ${String(shape.length)} pile, attese ${String(coins.length)}`);
  coins.forEach((expected, index) => {
    const pile = shape[index];
    if (pile === undefined || Math.abs(pile.coins - expected) > 0.34)
      throw new E2EError(`${what}: la pila ${String(index + 1)} ha ${String(pile?.coins)} monete, attese ${expected.toFixed(2)}`);
    if (pile.answer !== (index === answer)) throw new E2EError(`${what}: in primario la pila sbagliata (pila ${String(index + 1)})`);
    const row = shape.filter(other => other.bottom > pile.top && other.top < pile.bottom + 1);
    if (row.some(other => Math.abs(other.bottom - pile.bottom) > 0.6))
      throw new E2EError(`${what}: le pile della stessa riga non hanno la stessa base (pila ${String(index + 1)})`);
  });
}

// Le persone a gruppi (.crowd-groups): per ogni gruppo la cifra, le parole, se è in primario e le figure
// disegnate: le righe piene (l'altezza del pezzo pieno divisa per l'altezza di una riga) per le figure di
// una riga, più quelle dell'ultima riga (la sua larghezza divisa per quella di una figura).
export interface CrowdGroupShape {
  readonly figure: string;
  readonly words: string;
  readonly answer: boolean;
  readonly people: number;
}

export async function crowdGroupsShape(groups: Locator, perRow: number): Promise<readonly CrowdGroupShape[]> {
  return groups.evaluate(
    (node, columns) =>
      [...node.querySelectorAll(".crowd-group")].map(group => {
        const figures = group.querySelector(".crowd-figures")?.getBoundingClientRect();
        const full = group.querySelector(".crowd-full")?.getBoundingClientRect();
        const rest = group.querySelector(".crowd-rest")?.getBoundingClientRect();
        const person = figures ? figures.width / columns : 0;
        const rows = rest && full && rest.height > 0 ? full.height / rest.height : 0;
        return {
          figure: group.querySelector(".crowd-head > b")?.textContent ?? "",
          words: group.querySelector(".crowd-head > span")?.textContent ?? "",
          answer: group.classList.contains("is-answer"),
          people: person > 0 && rest ? Math.round(rows * columns * 100 + (rest.width / person) * 100) / 100 : -1
        };
      }),
    perRow
  );
}

// Le colonne in ordine (.rank-strip.is-columns): ogni colonna è alta quanto il suo valore sul più alto fra
// i valori e il riferimento, tutte da zero; la linea tratteggiata sta all'altezza del riferimento; una
// sola colonna, al suo posto, è in primario, e tutte sono larghe uguali.
export function assertRankColumns(shape: RankColumnsShape, values: readonly number[], reference: number | null, place: number, what: string): void {
  if (shape.heights.length !== values.length) throw new E2EError(`${what}: ${String(shape.heights.length)} colonne, attese ${String(values.length)}`);
  const limit = Math.max(0, ...values, reference ?? 0);
  const near = (drawn: number | null | undefined, value: number, part: string): void => {
    const expected = limit > 0 ? (value / limit) * 100 : 0;
    if (drawn == null || Math.abs(drawn - expected) > 1) throw new E2EError(`${what}: ${part} alta ${String(drawn)}%, attesa ${expected.toFixed(1)}%`);
  };
  values.forEach((value, index) => {
    near(shape.heights[index], value, `la colonna ${String(index + 1)}`);
  });
  if (reference === null) {
    if (shape.reference !== null) throw new E2EError(`${what}: una linea di riferimento senza il suo dato`);
  } else near(shape.reference, reference, "la linea del riferimento");
  if (shape.answer !== place) throw new E2EError(`${what}: in primario la colonna ${String(shape.answer + 1)}, attesa la ${String(place + 1)}`);
  if (Math.max(...shape.widths) - Math.min(...shape.widths) > 0.5) throw new E2EError(`${what}: le colonne non sono larghe uguali`);
}

// ─── Misure ──────────────────────────────────────────────────────────────────────────────────

// Un comando misurato: control lo descrive («button#nav-toggle.nav-toggle «Apri il menu»»).
export interface ControlBox {
  readonly control: string;
  readonly top: number;
  readonly bottom: number;
}

export interface FirstScreen {
  readonly viewport: { readonly width: number; readonly height: number };
  // L'innerText dell'h1 con spazi e a capo ridotti (normalizeText).
  readonly h1: string;
  // false per un h1 nascosto alla vista (.visually-hidden, la home: HOME-01).
  readonly h1Visible: boolean;
  readonly h1InFirstScreen: boolean;
  // #primary-nav a[aria-current="page"] span; null su /catalogo e /vocabolario.
  readonly menuQuestion: string | null;
  // Il testo dell'elemento answer del registro: la frase-risposta.
  readonly answer: string;
  readonly answerTop: number;
  readonly answerBottom: number;
  readonly answerInFirstScreen: boolean;
  // Il primo comando visibile dentro <main>, dall'alto: button, select, input, summary, [role=slider].
  readonly firstControl: ControlBox | null;
  // I comandi visibili il cui bordo superiore sta sopra il bordo inferiore della frase-risposta.
  // Vuoto = «la frase viene prima di qualunque comando» (SITO-01, SITO-71).
  readonly controlsBeforeAnswer: readonly ControlBox[];
}

// Eseguita nella pagina: Playwright ne serializza il testo, quindi normalize e describe stanno
// dentro (una funzione del modulo, lì, non esisterebbe). Lo stesso vale per measureTapTargets.
function measureFirstScreen(answerSelector: string): FirstScreen {
  const normalize = (text: string): string => text.replace(/[ \t\r\n]+/g, " ").trim();
  const describe = (element: Element): string => {
    const label = normalize(element.getAttribute("aria-label") ?? (element instanceof HTMLElement ? element.innerText : "")).slice(0, 40);
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}${label === "" ? "" : ` «${label}»`}`;
  };
  const fold = window.innerHeight;
  const h1 = document.querySelector("main h1") ?? document.querySelector("h1");
  const h1Rect = h1?.getBoundingClientRect() ?? null;
  const phone = document.querySelector(".phone-answer");
  const answer = phone?.checkVisibility() ? phone : document.querySelector(answerSelector);
  const answerRect = answer?.getBoundingClientRect() ?? null;
  const answerBottom = answerRect?.bottom ?? Number.POSITIVE_INFINITY;
  const controls = [...document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary, [role="slider"])')]
    .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(element => ({ element, rect: element.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0)
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)
    .map(({ element, rect }) => ({ control: describe(element), top: Math.round(rect.top), bottom: Math.round(rect.bottom) }));
  const menu = document.querySelector('#primary-nav a[aria-current="page"] span');
  return {
    viewport: { width: window.innerWidth, height: fold },
    h1: h1 instanceof HTMLElement ? normalize(h1.innerText) : "",
    h1Visible:
      h1 !== null && h1Rect !== null && h1.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && h1Rect.width > 1 && h1Rect.height > 1,
    h1InFirstScreen: h1Rect !== null && h1Rect.bottom <= fold,
    menuQuestion: menu === null ? null : normalize(menu.textContent),
    answer: answer instanceof HTMLElement ? normalize(answer.innerText) : "",
    answerTop: Math.round(answerRect?.top ?? -1),
    answerBottom: Math.round(answerRect?.bottom ?? -1),
    answerInFirstScreen: answerRect !== null && answerRect.top >= 0 && answerRect.height > 0 && answerRect.bottom <= fold,
    firstControl: controls[0] ?? null,
    controlsBeforeAnswer: controls.filter(control => control.top < answerBottom)
  };
}

// La prima schermata delle «Misure comuni»: riporta la pagina in cima (scrollY 0) e misura h1,
// domanda del menu, frase-risposta e comandi. La finestra è quella della pagina: per la prima
// schermata vera aprila a 390×844 (il default di openPage).
export async function firstScreen(page: Page): Promise<FirstScreen> {
  const answer = sitePageFor(page).answer;
  await scrollToTop(page);
  return page.evaluate(measureFirstScreen, answer);
}

// L'unico errore di console ammesso: lo script di Vercel Analytics, che il server locale non ha
// e che quindi risponde 404 (Misure comuni, «Errore in console»).
const ALLOWED_CONSOLE_ERROR_PATHS: readonly string[] = ["/_vercel/insights/script.js"];

function isAllowedConsoleError(message: ConsoleMessage): boolean {
  const location = message.location().url;
  if (location === "") return false;
  return ALLOWED_CONSOLE_ERROR_PATHS.includes(new URL(location).pathname) && message.text().includes("404");
}

// Ogni console.error e ogni pageerror della pagina dalla sua apertura, anche attraverso più
// navigazioni, tranne quelli ammessi. Vuoto = console pulita (SITO-06).
export async function consoleErrors(page: Page): Promise<readonly string[]> {
  const logged = (await page.consoleMessages({ filter: "all" }))
    .filter(message => message.type() === "error" && !isAllowedConsoleError(message))
    .map(message => `console.error: ${message.text()}${message.location().url === "" ? "" : ` (${message.location().url})`}`);
  const thrown = (await page.pageErrors({ filter: "all" })).map(error => `pageerror: ${error.message}`);
  return [...logged, ...thrown];
}

export interface OverflowReport {
  // scrollWidth > clientWidth del documento: è l'errore di SITO-05.
  readonly overflows: boolean;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  // Fino a otto elementi che escono a destra o a sinistra, fuori da contenitori che ritagliano:
  // servono a trovare il colpevole, non fanno parte della misura.
  readonly offenders: readonly string[];
}

function measureOverflow(): OverflowReport {
  const root = document.documentElement;
  const clientWidth = root.clientWidth;
  const scrollWidth = root.scrollWidth;
  const offenders: string[] = [];
  if (scrollWidth > clientWidth) {
    for (const element of document.body.querySelectorAll("*")) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || (rect.right <= clientWidth + 0.5 && rect.left >= -0.5)) continue;
      let clipped = false;
      for (let parent = element.parentElement; parent !== null && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX !== "visible") {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      const classes = [...element.classList]
        .slice(0, 2)
        .map(name => `.${name}`)
        .join("");
      offenders.push(
        `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes} (da ${Math.round(rect.left)} a ${Math.round(rect.right)} px)`
      );
      if (offenders.length === 8) break;
    }
  }
  return { overflows: scrollWidth > clientWidth, scrollWidth, clientWidth, offenders };
}

// Scorrimento orizzontale delle «Misure comuni». Con openAllDetails apre prima ogni <details> della
// pagina (e li lascia aperti) e aspetta che i grafici dentro si ridisegnino (SITO-05, [#30]).
export async function horizontalOverflow(page: Page, options: { readonly openAllDetails?: boolean } = {}): Promise<OverflowReport> {
  if (options.openAllDetails === true) await openAllDetails(page);
  return page.evaluate(measureOverflow);
}

// Su che cosa si misura il bersaglio (Misure comuni, «Bersaglio da 44×44 px»): l'elemento stesso,
// la scatola di un menu o di un campo, l'etichetta di una casella di spunta (da confermare,
// SITO-31), oppure il quadrato di 44×44 px centrato sul link IT/EN, tutto sul link.
export type TapMeasure = "element" | "field-box" | "label" | "hit-area";

// Le scatole dei campi: .field-box e le etichette che il foglio di stile tratta allo stesso modo,
// cioè la lista della regola `:where(.field-box, …):focus-within` di public/styles.css, dove
// l'anello del fuoco sta sulla scatola e non sul menu (SITO-32). Se quella lista cambia, cambia qui.
export const FIELD_BOX_SELECTOR =
  ".field-box, .playground-controls label, .analysis-controls label, .history-copy label, .come-va-select, .catalog-tools label, .search-field, .sankey-year";

export interface TapTarget {
  readonly control: string;
  readonly measuredOn: TapMeasure;
  readonly width: number;
  readonly height: number;
  readonly ok: boolean;
  // Per il quadrato del link IT/EN: quanti punti su 25 non cadono sul link. Altrimenti "".
  readonly detail: string;
}

function measureTapTargets(fieldBoxSelector: string): TapTarget[] {
  const minimum = 44;
  const normalize = (text: string): string => text.replace(/[ \t\r\n]+/g, " ").trim();
  const describe = (element: Element): string => {
    const label = normalize(element.getAttribute("aria-label") ?? (element instanceof HTMLElement ? element.innerText : "")).slice(0, 40);
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}${label === "" ? "" : ` «${label}»`}`;
  };
  const measured = new Set<Element>();
  const targets: TapTarget[] = [];
  const selector = 'button, select, input:not([type="hidden"]), summary, [role="slider"], [role="switch"], .lang-toggle a';
  for (const control of document.querySelectorAll(selector)) {
    if (!control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const own = control.getBoundingClientRect();
    if (own.width === 0 && own.height === 0) continue;
    if (control.matches(".lang-toggle a")) {
      const centerX = own.left + own.width / 2;
      const centerY = own.top + own.height / 2;
      let misses = 0;
      for (let row = 0; row < 5; row += 1) {
        for (let column = 0; column < 5; column += 1) {
          const x = centerX - minimum / 2 + 0.5 + (column * (minimum - 1)) / 4;
          const y = centerY - minimum / 2 + 0.5 + (row * (minimum - 1)) / 4;
          const hit = document.elementFromPoint(x, y);
          if (hit === null || !control.contains(hit)) misses += 1;
        }
      }
      targets.push({
        control: describe(control),
        measuredOn: "hit-area",
        width: minimum,
        height: minimum,
        ok: misses === 0,
        detail: misses === 0 ? "" : `${misses} punti su 25 fuori dal link`
      });
      continue;
    }
    const isCheckable = control instanceof HTMLInputElement && (control.type === "checkbox" || control.type === "radio");
    const box = control.matches("select, input") && !isCheckable ? control.closest(fieldBoxSelector) : null;
    const label = isCheckable ? control.closest("label") : null;
    const target = box ?? label ?? control;
    if (measured.has(target)) continue;
    measured.add(target);
    const rect = target.getBoundingClientRect();
    targets.push({
      control: describe(control),
      measuredOn: box !== null ? "field-box" : label !== null ? "label" : "element",
      width: Math.round(rect.width * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
      ok: rect.width + 0.01 >= minimum && rect.height + 0.01 >= minimum,
      detail: ""
    });
  }
  return targets;
}

// Ogni comando visibile della pagina intera (intestazione compresa) con la sua misura; i link non
// sono comandi, tranne IT/EN. Riporta la pagina in cima, perché il quadrato del link IT/EN si misura
// colpendo la pagina e serve la barra in vista. I bersagli piccoli: `.filter(target => !target.ok)`.
export async function tapTargets(page: Page): Promise<readonly TapTarget[]> {
  await scrollToTop(page);
  return page.evaluate(measureTapTargets, FIELD_BOX_SELECTOR);
}

// ─── «Confronta due anni» (#45) ──────────────────────────────────────────────────────────────

// «Confronta due anni» c'è tre volte nella fila degli anni: in fila da 768 px (.compare-inline), e
// sotto i 768 px dentro l'elenco di «Tutti gli anni» (finestra o riquadro, .year-picker-compare).
// Il foglio di stile ne mostra uno per larghezza. Questo aiuto preme quello che il lettore vede.
export async function startCompare(scope: Locator): Promise<void> {
  const inline = scope.locator("[data-compare-start].compare-inline").first();
  if (await inline.isVisible()) {
    await inline.click();
    return;
  }
  await scope.locator("[data-all-years]").first().click();
  await scope.locator("[data-compare-start].year-picker-compare:visible").first().click();
}

// ─── Il commutatore «Come pubblicato / Rivalutato a oggi» (D36) ────────────────────────────────

// Dal 2 ottobre 2026 (D38) il commutatore c'è una volta per pagina, nell'apertura:
// #value-mode-switch, con i pulsanti [data-value-mode="nominal" | "real"] e aria-pressed. Prima stava
// in ogni scheda (.euro-switch, [data-euro-mode], data-euro-state). Questi aiuti leggono e premono
// tutti e due, e tengono il linguaggio dei test: «acceso» vuol dire «Rivalutato a oggi» scelto.
export const VALUE_SWITCH = "#value-mode-switch";

export function valueSwitch(page: Page): Locator {
  return page.locator(VALUE_SWITCH);
}

export async function euroSwitchChecked(euroSwitch: Locator): Promise<"true" | "false" | null> {
  const state = await euroSwitch.getAttribute("data-euro-state");
  if (state !== null) return state === "real" ? "true" : state === "nominal" ? "false" : null;
  const real = euroSwitch.locator('[data-value-mode="real"]');
  if ((await real.count()) === 0) return null;
  return (await real.first().getAttribute("aria-pressed")) === "true" ? "true" : "false";
}

// Preme la voce del commutatore che non è scelta: da «Come pubblicato» a «Rivalutato a oggi» e ritorno.
export async function toggleEuroSwitch(euroSwitch: Locator): Promise<void> {
  await euroSwitch.locator(':is([data-euro-mode], [data-value-mode]):not([aria-pressed="true"])').first().click();
}

// ─── Impaginazione delle schede (SITO-73, SITO-74) ───────────────────────────────────────────

// Le schede dei dati: quelle con la serie o le barre (.analysis-playground, anche su /regioni), le
// schede di /lavoro, /crescita, /pressione-fiscale, del viaggio e del bilancio (.analysis-card),
// quelle di /previsto-e-speso (.execution-card) e i due pannelli di /europa. Restano fuori le
// schede-vetrina in griglia (carosello della home, catalogo, «Lo sapevi?», voci del vocabolario):
// la griglia le allunga all'altezza della vicina, e il vuoto in fondo viene da lì, non da loro.
export const CARD_SELECTOR = "main :is(.analysis-playground, .analysis-card, .execution-card, .europe-panel)";

// Apre ogni <details> della pagina, aspetta i dati che arrivano solo all'apertura (nessun
// .value-skeleton né aria-busy="true" rimasto) e che i grafici dentro si ridisegnino. Li lascia aperti.
export async function openAllDetails(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const details of document.querySelectorAll("details")) details.open = true;
  });
  await page.waitForFunction(() => document.querySelector(".value-skeleton, [aria-busy='true']") === null, undefined, { timeout: DATA_TIMEOUT_MS });
  // L'evento toggle arriva in un compito successivo e i grafici che si ridisegnano al toggle
  // cambiano a loro volta l'altezza della pagina: due giri di attesa, non uno.
  for (let round = 0; round < 2; round += 1) {
    await settle(page);
  }
}

// Una scheda misurata da deadSpace(): la fascia vuota più alta che trova in una delle sue colonne.
export interface DeadSpaceCard {
  readonly card: string;
  readonly width: number;
  readonly height: number;
  readonly emptyPx: number;
  // emptyPx in percento dell'altezza della scheda.
  readonly emptyPct: number;
  // Dove sta la fascia, in px dal bordo della scheda: «colonna 413–1214, da 330 a 956».
  readonly where: string;
  // emptyPx entro il 20% dell'altezza della scheda e entro 200 px (SITO-73).
  readonly ok: boolean;
}

interface CardMeasureArgs {
  readonly cardSelector: string;
  readonly limitRatio: number;
  readonly limitPx: number;
}

// Eseguita nella pagina. Le colonne di una scheda sono i suoi figli diretti raggruppati per bordo
// sinistro (scendendo nei contenitori che hanno un figlio solo). Il contenuto è quello che si vede:
// i pezzi di testo, le immagini, gli SVG e i canvas dei grafici, i comandi, e gli elementi senza
// figli che dipingono qualcosa (sfondo o bordo). Per ogni colonna si proietta in verticale il
// contenuto che le sta sopra e si cerca il tratto più alto senza nulla, dentro il bordo interno
// della scheda: è la fascia vuota. Un contenitore vuoto non è contenuto, quindi non copre niente.
function measureDeadSpace(args: CardMeasureArgs): DeadSpaceCard[] {
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const describe = (element: Element): string => {
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}`;
  };
  // Un antenato largo o alto al più un pixel (.visually-hidden) nasconde quello che contiene.
  const clippedAway = (element: Element, card: Element): boolean => {
    for (let node: Element | null = element; node !== null && node !== card; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return true;
    }
    return false;
  };
  const paints = (element: Element): boolean => {
    const style = getComputedStyle(element);
    const hasBackground = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent";
    const hasBorder = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].some(
      width => Number.parseFloat(width) > 0
    );
    return hasBackground || style.backgroundImage !== "none" || hasBorder;
  };
  // Una colonna piena (.column-bar) porta dentro la sua cifra: è disegno anche se ha un figlio.
  const graphic = "img, svg, canvas, video, iframe, input, select, textarea, button, hr, progress, meter, object, .column-bar";
  const results: DeadSpaceCard[] = [];
  for (const card of document.querySelectorAll(args.cardSelector)) {
    if (!visible(card)) continue;
    const box = card.getBoundingClientRect();
    if (box.width < 50 || box.height < 50) continue;
    const style = getComputedStyle(card);
    const innerTop = box.top + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth);
    const innerBottom = box.bottom - Number.parseFloat(style.paddingBottom) - Number.parseFloat(style.borderBottomWidth);
    const laidOut = (element: Element): Element[] =>
      [...element.children].filter(child => {
        const position = getComputedStyle(child).position;
        return visible(child) && child.getBoundingClientRect().height > 0 && position !== "absolute" && position !== "fixed";
      });
    let root: Element = card;
    let children = laidOut(root);
    while (children.length === 1 && children[0] !== undefined) {
      root = children[0];
      children = laidOut(root);
    }
    const columns = new Map<number, { left: number; right: number }>();
    for (const child of children) {
      const rect = child.getBoundingClientRect();
      const key = Math.round(rect.left);
      const known = columns.get(key);
      if (known === undefined || rect.right < known.right) columns.set(key, { left: rect.left, right: rect.right });
    }
    if (columns.size === 0) columns.set(Math.round(box.left), { left: box.left, right: box.right });
    const content: DOMRect[] = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (node.textContent === null || node.textContent.trim() === "" || parent === null || !visible(parent) || clippedAway(parent, card)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width >= 1 && rect.height >= 1) content.push(rect);
    }
    for (const element of card.querySelectorAll("*")) {
      if (!element.matches(graphic) && (element.children.length > 0 || !paints(element))) continue;
      if (!visible(element) || clippedAway(element, card)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width >= 2 && rect.height >= 2) content.push(rect);
    }
    let worst = 0;
    let where = "";
    for (const column of columns.values()) {
      const spans = content
        .filter(rect => rect.right > column.left + 1 && rect.left < column.right - 1)
        .map(rect => ({ top: Math.max(rect.top, innerTop), bottom: Math.min(rect.bottom, innerBottom) }))
        .filter(span => span.bottom > span.top)
        .sort((a, b) => a.top - b.top);
      let cursor = innerTop;
      let gap = 0;
      let gapStart = innerTop;
      for (const span of spans) {
        if (span.top - cursor > gap) {
          gap = span.top - cursor;
          gapStart = cursor;
        }
        cursor = Math.max(cursor, span.bottom);
      }
      if (innerBottom - cursor > gap) {
        gap = innerBottom - cursor;
        gapStart = cursor;
      }
      if (gap > worst) {
        worst = gap;
        where = `colonna ${Math.round(column.left - box.left)}–${Math.round(column.right - box.left)}, da ${Math.round(gapStart - box.top)} a ${Math.round(gapStart + gap - box.top)}`;
      }
    }
    results.push({
      card: describe(card),
      width: Math.round(box.width),
      height: Math.round(box.height),
      emptyPx: Math.round(worst),
      emptyPct: Math.round((100 * worst) / box.height),
      where,
      ok: worst <= Math.min(args.limitRatio * box.height, args.limitPx)
    });
  }
  return results;
}

// SITO-73: apre ogni <details>, poi misura in ogni scheda (CARD_SELECTOR, o cardSelector) la fascia
// vuota più alta. Le schede in difetto: `.filter(card => !card.ok)`.
export async function deadSpace(page: Page, options: { readonly cardSelector?: string } = {}): Promise<readonly DeadSpaceCard[]> {
  await openAllDetails(page);
  return page.evaluate(measureDeadSpace, { cardSelector: options.cardSelector ?? CARD_SELECTOR, limitRatio: 0.2, limitPx: 200 });
}

// Una cifra con unità che compare in una scheda più volte del consentito.
export interface RepeatedFigure {
  readonly card: string;
  // Come compare la prima volta, spazi ridotti: «319,3 mld €», «47,6%», «€319.3bn».
  readonly figure: string;
  readonly count: number;
}

// Eseguita nella pagina. Il testo visibile di ogni scheda, compresi i <text> degli SVG dei grafici,
// raccolto per blocchi (un elemento che non è inline, un pulsante, un <text> SVG) così che
// «<b>319,3</b> mld €» resti una cifra sola; il testo nascosto (display, visibility, opacità,
// .visually-hidden) non conta, e nemmeno le celle delle tabelle, che danno ogni valore nella sua
// casella. Conta una cifra scritta come dato: con la sua unità (€, %, punti, mld, mln, mila, milioni,
// miliardi, bn, m, k, million, billion, thousand) e con la virgola decimale, il separatore delle
// migliaia o una scala. Anni, numeri nudi e percentuali intere che nominano un gruppo («il 10% più
// ricco», «oltre il 40% del reddito») non contano, e nemmeno i limiti di una fascia, che nominano un
// gruppo («Oltre 50.000 €», «Fino a 20.000 €», «35.000–50.000 €»): BAND_LIMIT di scripts/card-checks.ts.
function measureRepeatedFigures(args: { readonly cardSelector: string; readonly maxRepeats: number }): RepeatedFigure[] {
  const visible = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const describe = (element: Element): string => {
    const classes = [...element.classList]
      .slice(0, 2)
      .map(name => `.${name}`)
      .join("");
    return `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`}${classes}`;
  };
  const clippedAway = (element: Element, card: Element): boolean => {
    for (let node: Element | null = element; node !== null && node !== card; node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return true;
    }
    return false;
  };
  const blockOf = (element: Element, card: Element): Element => {
    const svgText = element.closest("text");
    if (svgText !== null && card.contains(svgText)) return svgText;
    for (let node: Element | null = element; node !== null && node !== card; node = node.parentElement) {
      const display = getComputedStyle(node).display;
      if (display !== "inline" && display !== "contents") return node;
    }
    return card;
  };
  const figure =
    /(?<![\p{L}\p{N}.,])[-+−]?(?:€ ?)?\d+(?:[.,]\d+)*(?: ?(?:mld|mln|mila|milioni|miliardi|bn|m|k|million|billion|thousand)(?!\p{L}))?(?: ?(?:€|%|punti(?!\p{L})|points(?!\p{L})|pp(?!\p{L})))?/gu;
  const hasUnit = /€|%|\p{L}/u;
  const isDatum = /\d[.,]\d|\p{L}/u;
  const bandLimit = /(?:(?:^|[^\p{L}])(?:oltre|fino a|over|up to)\s|\d\s?[–-]\s?)$/iu;
  const results: RepeatedFigure[] = [];
  for (const card of document.querySelectorAll(args.cardSelector)) {
    if (!visible(card)) continue;
    const blocks = new Map<Element, string>();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (node.textContent === null || parent?.closest("td, th, [data-category-label]") !== null) continue;
      if (!visible(parent) || clippedAway(parent, card)) continue;
      const block = blockOf(parent, card);
      blocks.set(block, `${blocks.get(block) ?? ""}${node.textContent}`);
    }
    const counts = new Map<string, { figure: string; count: number }>();
    for (const text of blocks.values()) {
      const normalized = text.replace(/\s+/g, " ");
      for (const match of normalized.matchAll(figure)) {
        if (bandLimit.test(normalized.slice(0, match.index))) continue;
        const found = match[0].trim();
        if (!hasUnit.test(found) || !isDatum.test(found)) continue;
        const key = found.replace(/\s+/g, "").replaceAll("−", "-");
        const known = counts.get(key);
        counts.set(key, { figure: known?.figure ?? found, count: (known?.count ?? 0) + 1 });
      }
    }
    for (const { figure: shown, count } of counts.values()) {
      if (count > args.maxRepeats) results.push({ card: describe(card), figure: shown, count });
    }
  }
  return results;
}

// SITO-74: apre ogni <details>, poi conta in ogni scheda le cifre con unità, anche nei grafici. Vuoto =
// nessuna cifra compare più di due volte nella stessa scheda (la risposta e il grafico).
export async function repeatedFigures(page: Page, options: { readonly cardSelector?: string } = {}): Promise<readonly RepeatedFigure[]> {
  await openAllDetails(page);
  return page.evaluate(measureRepeatedFigures, { cardSelector: options.cardSelector ?? CARD_SELECTOR, maxRepeats: 2 });
}

// ─── Condividi, appunti, snapshot ────────────────────────────────────────────────────────────

// Eseguita nella pagina prima di ogni suo script. Quello che la pagina condivide o copia finisce,
// una riga per indirizzo, in <html data-e2e-shared>: sharedUrls() lo rilegge.
function installShareStub(mode: ShareMode): void {
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  const record = (text: string): Promise<void> => {
    const root = document.documentElement;
    root.dataset["e2eShared"] = `${root.dataset["e2eShared"] ?? ""}${text}\n`;
    return Promise.resolve();
  };
  const share = mode === "system" ? (data?: ShareData): Promise<void> => record(data?.url ?? data?.text ?? "") : undefined;
  Object.defineProperty(Navigator.prototype, "share", { configurable: true, writable: true, value: share });
  if ("Clipboard" in window) Object.defineProperty(Clipboard.prototype, "writeText", { configurable: true, writable: true, value: record });
}

// Sostituisce navigator.share e navigator.clipboard.writeText in tutte le pagine del contesto,
// dalla prossima navigazione (Misure comuni, «Condividi nei test»): "clipboard" toglie
// navigator.share, come su un computer senza condivisione del sistema; "system" lo mette, come sul
// telefono. In tutti e due i casi niente raggiunge gli appunti veri, quindi nessun permesso serve.
// Con openPage basta l'opzione share.
export async function stubShareAndClipboard(context: BrowserContext, mode: ShareMode): Promise<void> {
  await context.addInitScript(installShareStub, mode);
}

// Gli indirizzi che la pagina ha condiviso o copiato da quando è stata caricata, in ordine.
export async function sharedUrls(page: Page): Promise<readonly string[]> {
  const recorded = await page.evaluate(() => document.documentElement.dataset["e2eShared"] ?? "");
  return recorded.split("\n").filter(line => line !== "");
}

// Gli snapshot di public/data/ e il loro tipo in src/site/types.ts. europe.json è il formato compatto
// di trasporto (EuropeWireSnapshot): chi vuole le serie le ricava con decodeEuropeSnapshot().
export interface SnapshotTypes {
  analyses: AnalysesSnapshot;
  atlas: AtlasSnapshot;
  "atlas.en": AtlasSnapshot;
  catalog: CatalogSnapshot;
  "catalog-families": CatalogIndexSnapshot;
  "come-va": ComeVaSnapshot;
  debt: DebtSnapshot;
  "euro-journey": EuroJourneySnapshot;
  europe: EuropeWireSnapshot;
  "europe-debt": EuropeDebtSnapshot;
  execution: ExecutionSnapshot;
  households: HouseholdsSnapshot;
  income: IncomeSnapshot;
  inflation: InflationSnapshot;
  pensions: PensionsSnapshot;
  "state-account": StateAccountSnapshot;
  "state-spending-regions": StateSpendingRegionsSnapshot;
  "territorial-accounts": TerritorialAccountsSnapshot;
  wealth: WealthSnapshot;
}

export type SnapshotName = keyof SnapshotTypes;

const SNAPSHOT_GUARDS: Readonly<{ [Name in SnapshotName]: (value: unknown) => value is SnapshotTypes[Name] }> = {
  analyses: isAnalysesSnapshot,
  atlas: isAtlasSnapshot,
  "atlas.en": isAtlasSnapshot,
  catalog: isCatalogSnapshot,
  "catalog-families": isCatalogIndexSnapshot,
  "come-va": isComeVaSnapshot,
  debt: isDebtSnapshot,
  "euro-journey": isEuroJourneySnapshot,
  europe: isEuropeWireSnapshot,
  "europe-debt": isEuropeDebtSnapshot,
  execution: isExecutionSnapshot,
  households: isHouseholdsSnapshot,
  income: isIncomeSnapshot,
  inflation: isInflationSnapshot,
  pensions: isPensionsSnapshot,
  "state-account": isStateAccountSnapshot,
  "state-spending-regions": isStateSpendingRegionsSnapshot,
  "territorial-accounts": isTerritorialAccountsSnapshot,
  wealth: isWealthSnapshot
};

function snapshotUrl(name: SnapshotName): (url: URL) => boolean {
  return url => url.pathname === `/data/${name}.json`;
}

// Il «Metodo suggerito per "scritta dal codice"»: la pagina riceve /data/<name>.json passato da
// mutate, che vede lo snapshot vero già tipato e ne restituisce una copia cambiata. Si chiama prima
// del caricamento, cioè dentro OpenOptions.prepare. Esempio (SITO-03):
//   prepare: page => routeSnapshot(page, "debt", debt => ({ ...debt, … }))
export async function routeSnapshot<Name extends SnapshotName>(
  page: Page,
  name: Name,
  mutate: (snapshot: SnapshotTypes[Name]) => SnapshotTypes[Name]
): Promise<void> {
  const guard = SNAPSHOT_GUARDS[name];
  await page.route(snapshotUrl(name), async route => {
    const response = await route.fetch();
    const original: unknown = await response.json();
    if (!guard(original)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
    await route.fulfill({ response, json: mutate(original) });
  });
}

// Le richieste che corrispondono arrivano con un ritardo fisso. Serve a rendere ripetibile un
// difetto che dipende dall'ordine di arrivo (la libreria dei grafici dopo i dati, D33/D35): senza,
// lo stesso controllo passa o fallisce secondo la velocità della macchina. Va dentro prepare.
export async function delayRequests(page: Page, matches: (url: URL) => boolean, milliseconds: number): Promise<void> {
  await page.route(matches, async route => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, milliseconds);
    });
    await route.continue();
  });
}

// La libreria dei grafici, vendorizzata (src/site/echarts.ts, ECHARTS_SRC).
export function isEchartsScript(url: URL): boolean {
  return url.pathname === "/vendor/echarts.min.js";
}

// La richiesta di /data/<name>.json fallisce come un errore di rete (HOME-16, VOC-15). La console
// della pagina registrerà quel fallimento.
export async function blockSnapshot(page: Page, name: SnapshotName): Promise<void> {
  await page.route(snapshotUrl(name), route => route.abort("failed"));
}

// ─── Prove: schermate e rapporto «da confermare» ─────────────────────────────────────────────

// Schermata della pagina intera in verifica/e2e/<ID>.png, o <ID>-<variant>.png. Restituisce il percorso.
export async function shot(page: Page, id: CheckId, variant?: string): Promise<string> {
  await mkdir(REPORT_DIR, { recursive: true });
  const suffix = variant === undefined || variant === "" ? "" : `-${variant.replace(/[^\w.-]+/g, "-")}`;
  const file = join(REPORT_DIR, `${basename(testFile(), ".ts")}-${id}${suffix}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export interface Observation {
  readonly label: string;
  readonly value: JsonValue;
}

// Una voce di verifica/e2e/osservazioni-<file>.json: quello che la pagina fa davvero, per il proprietario.
export interface ToConfirmEntry {
  // Il nome del test senza «(da confermare)»: «SITO-11: …». Una voce per nome: rilanciare la sostituisce.
  readonly key: string;
  readonly id: CheckId;
  readonly title: string;
  // true se il comportamento è quello descritto nel documento (le asserzioni del test sono passate).
  readonly asDescribed: boolean;
  readonly error: string | null;
  readonly observed: readonly Observation[];
  readonly file: string;
  readonly recordedAt: string;
}

async function previousEntries(file: string): Promise<readonly unknown[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
  const parsed: unknown = JSON.parse(text);
  const entries = isRecord(parsed) ? parsed["entries"] : undefined;
  if (!isUnknownArray(entries)) throw new E2EError(`${file} non ha la forma { entries: [...] }: cancellalo e rilancia`);
  return entries;
}

function keyOf(entry: unknown): string {
  if (!isRecord(entry)) return "";
  const key = entry["key"];
  return typeof key === "string" ? key : "";
}

// Ogni file di test scrive il proprio rapporto: due worker non possono sovrascriversi.
// Le voci dello stesso worker restano ordinate e la scrittura è atomica (temporaneo, poi rename).
export async function recordToConfirm(entry: ToConfirmEntry): Promise<void> {
  await mkdir(REPORT_DIR, { recursive: true });
  const file = join(REPORT_DIR, `osservazioni-${basename(entry.file, ".ts")}.json`);
  const kept = (await previousEntries(file)).filter(previous => keyOf(previous) !== entry.key);
  const entries = [...kept, entry].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  const report = {
    about: "Comportamenti «(da confermare)» di docs/comportamento-atteso.md, come li vede la suite e2e. asDescribed: il comportamento è quello descritto.",
    entries
  };
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(report, null, 2)}\n`);
  await rename(temporary, file);
}

// ─── I tre involucri dei test ────────────────────────────────────────────────────────────────

export interface CheckScope {
  // openPage() più la contabilità del test: schermata se fallisce, chiusura alla fine.
  readonly open: (path: string, options?: OpenOptions) => Promise<Page>;
}

export interface ToConfirmScope extends CheckScope {
  // Annota un valore osservato; finisce nella rapporto del file.
  readonly observe: (label: string, value: JsonValue) => void;
}

interface OpenedPage {
  readonly page: Page;
  readonly label: string;
}

// «pensioni-390-dark-en»: il nome della schermata dice che cosa si guardava.
function pageLabel(path: string, options: OpenOptions): string {
  const name = path.replace(/[?#].*$/, "").replace(/^\/+/, "");
  return [name === "" ? "home" : name, String(options.width ?? FIRST_SCREEN.width), options.theme ?? "light", options.lang ?? "it"].join("-");
}

function scopeFor(run: E2ERun, opened: OpenedPage[]): CheckScope {
  return {
    open: async (path, options = {}) => {
      const page = await openPage(run, path, options);
      // La stessa pagina aperta due volte nello stesso test: la seconda schermata non copre la prima.
      const label = pageLabel(path, options);
      const repeats = opened.filter(item => item.label === label || item.label.startsWith(`${label}-`)).length;
      opened.push({ page, label: repeats === 0 ? label : `${label}-${repeats + 1}` });
      return page;
    }
  };
}

async function saveShots(t: TestContext, id: CheckId, opened: readonly OpenedPage[]): Promise<void> {
  for (const { page, label } of opened) {
    if (page.isClosed()) continue;
    try {
      t.diagnostic(`schermata: ${relative(PROJECT_ROOT, await shot(page, id, label))}`);
    } catch (error) {
      t.diagnostic(`schermata non salvata (${label}): ${messageOf(error)}`);
    }
  }
}

async function closeAll(opened: readonly OpenedPage[]): Promise<void> {
  await Promise.all(opened.map(({ page }) => page.context().close()));
}

function testFile(): string {
  const script = process.argv[1];
  return script === undefined ? "" : relative(PROJECT_ROOT, script).replaceAll("\\", "/");
}

// Un controllo fermo: il test si chiama «<ID>: <title>» e fallisce se il comportamento non c'è.
export function check(run: E2ERun, id: CheckId | readonly [CheckId, ...CheckId[]], title: string, body: (scope: CheckScope) => Promise<void>): void {
  const ids = typeof id === "string" ? ([id] as const) : id;
  for (const entry of ids) assertInOracle(run.oracle, entry, "check");
  const name = `${ids.join(" + ")}: ${title}`;
  void test(name, testOptions(name), async t => {
    const opened: OpenedPage[] = [];
    try {
      await body(scopeFor(run, opened));
    } catch (error) {
      await saveShots(t, ids[0], opened);
      throw error;
    } finally {
      await closeAll(opened);
    }
  });
}

// Un DIFETTO NOTO, come test.fail di Playwright: body descrive il comportamento giusto, quindi oggi
// fallisce e il test passa; il giorno in cui body passa, il difetto è corretto e il test fallisce
// con KnownDefectFixedError, per ricordare di passarlo a check().
export function knownDefect(run: E2ERun, id: CheckId, title: string, body: (scope: CheckScope) => Promise<void>): void {
  assertInOracle(run.oracle, id, "knownDefect");
  const name = `${id}: ${title} (DIFETTO NOTO)`;
  void test(name, testOptions(name), async t => {
    const opened: OpenedPage[] = [];
    try {
      try {
        await body(scopeFor(run, opened));
      } catch (error) {
        t.diagnostic(`DIFETTO NOTO ${id} ancora presente: ${messageOf(error)}`);
        return;
      }
      await saveShots(t, id, opened);
      throw new KnownDefectFixedError(id);
    } finally {
      await closeAll(opened);
    }
  });
}

// Le osservazioni documentano i comportamenti da rivedere col proprietario. Le asserzioni
// sono sempre bloccanti: nessun errore reale viene nascosto da un TODO di node:test.
export function toConfirm(run: E2ERun, id: CheckId, title: string, body: (scope: ToConfirmScope) => Promise<void>): void {
  assertInOracle(run.oracle, id, "toConfirm");
  const key = `${id}: ${title}`;
  void test(key, testOptions(key), async t => {
    const opened: OpenedPage[] = [];
    const observed: Observation[] = [];
    const scope: ToConfirmScope = {
      ...scopeFor(run, opened),
      observe: (label, value) => {
        observed.push({ label, value });
      }
    };
    let outcome: { readonly asDescribed: true } | { readonly asDescribed: false; readonly error: unknown } = { asDescribed: true };
    try {
      await body(scope);
    } catch (error) {
      outcome = { asDescribed: false, error };
      await saveShots(t, id, opened);
    } finally {
      await closeAll(opened);
    }
    await recordToConfirm({
      key,
      id,
      title,
      asDescribed: outcome.asDescribed,
      error: outcome.asDescribed ? null : messageOf(outcome.error),
      observed,
      file: testFile(),
      recordedAt: new Date().toISOString()
    });
    if (!outcome.asDescribed) throw outcome.error;
  });
}
