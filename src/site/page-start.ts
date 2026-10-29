// Che cosa chiede ogni pagina appena si apre: gli snapshot e il modulo proprio. È scritto qui una
// volta sola perché lo leggono in tre: src/site/app.ts, che riconosce la pagina con questi stessi
// selettori; scripts/build-preloads.ts, che ne ricava i <link rel="preload"> nella testata di ogni
// pagina (così il browser chiede i dati mentre scarica ancora app.js invece di aspettarlo) e
// l'elenco dei moduli che il caricatore in fondo alla pagina precarica; test/preloads.test.ts, che controlla che gli
// indirizzi scritti qui siano proprio quelli che il codice chiede (i letterali "/data/…" dentro la
// funzione che carica la pagina) e che ogni pagina abbia la testata rigenerata.
//
// Foglia senza dipendenze e senza DOM: la caricano anche Node e i test.

// La pagina principale: una sola per documento, riconosciuta nell'ordine di MAIN_PAGES (il primo
// selettore presente vince, come nella catena di if che c'era in app.ts). "ownModule" sono le
// pagine che montano un modulo proprio (europa, regioni, il viaggio di un euro):
// la parte principale lì lega solo il menu. "static" sono le pagine senza dati (la 404): menu e
// piè di pagina, nient'altro. "home" è il ripiego, senza selettore.
export type MainPageId =
  | "income"
  | "pensions"
  | "debt"
  | "growth"
  | "labour"
  | "taxBurden"
  | "wealth"
  | "inequality"
  | "execution"
  | "analysis"
  | "taxes"
  | "catalog"
  | "vocabulary"
  | "insights"
  | "ownModule"
  | "static"
  | "home";

// Le parti che si montano da sole, accanto alla pagina principale: il confronto europeo vive
// anche dentro /debito-pubblico.
export type SideFeatureId = "europe" | "europeSpending" | "europeDebt" | "regions" | "euroJourney";

// Un indirizzo che cambia con la lingua: l'atlante del catalogo ha la copia tradotta.
export interface LocalizedPath {
  readonly it: string;
  readonly en: string;
}

export type StartPath = string | LocalizedPath;

export interface StartEntry {
  // Il selettore che riconosce la pagina (null solo per la home, il ripiego).
  readonly selector: string | null;
  // Gli snapshot chiesti appena la pagina parte: si precaricano.
  readonly data: readonly StartPath[];
  // Gli snapshot che la pagina chiede apposta dopo il primo disegno, perché pesano e servono più
  // in basso: non si precaricano, così non tolgono banda alla risposta in cima.
  readonly later: readonly StartPath[];
  // La parte disegna un grafico ECharts appena arriva, senza che il lettore tocchi nulla: la pagina
  // precarica la libreria (a priorità bassa, dopo i dati) invece di chiederla solo al primo
  // grafico. Misurato il 3 ottobre 2026 aprendo ogni pagina a 390 e 1280 px senza toccarla: la
  // chiedono la home, pensioni, debito, ricchezza, disuguaglianza, in un grafico, europa, regioni,
  // lavoro, crescita, pressione fiscale e il viaggio di un euro; non la chiedono redditi, previsto
  // e speso, le mie tasse, catalogo, vocabolario, analisi e la 404.
  readonly charts: boolean;
  // I moduli caricati con import() dinamico, come li emette tsc sotto public/.
  readonly modules: readonly string[];
}

export const MAIN_PAGES: readonly (readonly [MainPageId, StartEntry])[] = [
  ["income", { selector: "#income-form", data: ["/data/income.json"], later: [], charts: false, modules: ["/redditi.js"] }],
  [
    "pensions",
    {
      selector: "#pensions-playground",
      data: ["/data/inflation.json", "/data/pensions.json"],
      // Il conto dello Stato serve solo dietro un dettaglio (initializePensions lo chiede quando un
      // dettaglio della pagina si apre): non si precarica.
      later: ["/data/state-account.json"],
      charts: true,
      // La scheda degli occupati per pensionato e, perché la importa, app/pensions.js con tutte le
      // schede della pagina: solo qui, non nel grafo di app.js.
      modules: ["/app/pensions-workers.js"]
    }
  ],
  [
    "debt",
    {
      selector: "#quanto-debito",
      data: ["/data/state-account.json", "/data/debt.json", "/data/europe-debt.json"],
      later: [],
      charts: true,
      modules: ["/debt-page.js"]
    }
  ],
  // /crescita sul modello A2: frasi e barre sono nell'HTML; il modulo disegna il grafico del ritorno al
  // livello del 2008 e scrive le tabelle dei dettagli.
  ["growth", { selector: "#italia-ue", data: ["/data/come-va.json"], later: [], charts: true, modules: ["/growth-page.js"] }],
  // /lavoro sul modello A2, come /crescita: il modulo disegna i quattro grafici a linee e le tabelle.
  ["labour", { selector: "#tasso-occupazione", data: ["/data/come-va.json"], later: [], charts: true, modules: ["/labour-page.js"] }],
  // /pressione-fiscale sul modello A2, come /crescita: il modulo disegna il grafico della storia e le tabelle.
  ["taxBurden", { selector: "#livello", data: ["/data/come-va.json"], later: [], charts: true, modules: ["/tax-burden-page.js"] }],
  [
    "wealth",
    {
      selector: "#wealth-playground",
      data: ["/data/state-account.json", "/data/inflation.json", "/data/wealth.json", "/data/households.json"],
      later: [],
      charts: true,
      modules: ["/app/wealth.js"]
    }
  ],
  // /disuguaglianza: lo snapshot EU-SILC e il modulo delle tre schede, solo qui.
  ["inequality", { selector: "#inequality-gini", data: ["/data/inequality.json"], later: [], charts: true, modules: ["/app/inequality.js"] }],
  [
    // execution.json: il ritaglio di analyses.json che legge /previsto-e-speso (sync-analyses.ts).
    "execution",
    { selector: "#execution-summary", data: ["/data/execution.json"], later: [], charts: false, modules: ["/app/execution.js", "/app/analyses.js"] }
  ],
  [
    "analysis",
    {
      selector: "#analysis-deck",
      data: ["/data/state-account.json", "/data/inflation.json", "/data/households.json", "/data/analyses.json"],
      later: [],
      charts: false,
      modules: ["/app/analyses.js", "/app/home.js"]
    }
  ],
  ["taxes", { selector: "#tax-form", data: ["/data/state-account.json"], later: [], charts: false, modules: ["/app/tax-receipt.js"] }],
  // Il primo disegno legge catalog-families.json (le famiglie, senza le pubblicazioni); catalog.json
  // arriva solo se il lettore chiede le pubblicazioni (loadFullCatalog in app.ts): non è un dato
  // d'avvio, quindi non sta né in data né in later.
  [
    "catalog",
    {
      selector: "#dataset-grid",
      data: ["/data/catalog-families.json", { it: "/data/atlas.json", en: "/data/atlas.en.json" }],
      later: [],
      charts: false,
      modules: ["/app/catalog.js"]
    }
  ],
  // Il vocabolario chiede i suoi snapshot solo quando il lettore apre un esempio: all'avvio nessuno.
  ["vocabulary", { selector: "[data-vocabulary]", data: [], later: [], charts: false, modules: ["/vocabolario.js"] }],
  // /in-un-grafico: i tre snapshot delle schede in vista. Le quattro schede dietro «Altri quattro
  // fatti» chiedono i loro (pensioni, redditi, ricchezza, regioni) solo quando il lettore lo apre,
  // come gli esempi del vocabolario: non sono dati d'avvio.
  [
    "insights",
    {
      selector: "[data-insights]",
      data: ["/data/state-account.json", "/data/come-va.json", "/data/europe-debt.json"],
      later: [],
      charts: true,
      modules: ["/in-un-grafico.js"]
    }
  ],
  ["ownModule", { selector: "[data-europe], [data-regions], [data-euro-journey]", data: [], later: [], charts: false, modules: [] }],
  ["static", { selector: "[data-static-page]", data: [], later: [], charts: false, modules: [] }],
  // La home non chiede più analyses.json: serviva alle anomalie, che non ci sono più (#37).
  ["home", { selector: null, data: ["/data/state-account.json", "/data/inflation.json"], later: [], charts: true, modules: ["/home-page.js"] }]
];

export const SIDE_FEATURES: readonly (readonly [SideFeatureId, StartEntry])[] = [
  // /europa legge tutto il confronto; dentro /debito-pubblico il confronto è fermo sul debito e
  // legge la sua fetta di europe.json (scripts/sync-europe.ts, debtSlice).
  ["europe", { selector: "[data-europe-full]", data: ["/data/europe.json"], later: [], charts: true, modules: ["/europe.js"] }],
  // La scheda della spesa per funzione, prima scheda di /europa: stesso europe.json, modulo suo.
  ["europeSpending", { selector: "[data-europe-spending]", data: ["/data/europe.json"], later: [], charts: true, modules: ["/europe-spending.js"] }],
  ["europeDebt", { selector: "[data-europe-debt]", data: ["/data/europe-debt.json"], later: [], charts: true, modules: ["/europe.js"] }],
  [
    "regions",
    {
      selector: "[data-regions]",
      data: ["/data/territorial-accounts.json", "/data/state-spending-regions.json", "/data/inflation.json"],
      later: [],
      charts: true,
      modules: ["/regioni.js"]
    }
  ],
  ["euroJourney", { selector: "[data-euro-journey]", data: ["/data/euro-journey.json"], later: [], charts: true, modules: ["/euro-journey.js"] }]
];

// La pagina principale del documento: has dice se un selettore c'è (nel browser querySelector,
// nei test una ricerca nel testo dell'HTML).
export function mainPage(has: (selector: string) => boolean): MainPageId {
  for (const [id, entry] of MAIN_PAGES) if (entry.selector !== null && has(entry.selector)) return id;
  return "home";
}

export function sideFeatures(has: (selector: string) => boolean): readonly SideFeatureId[] {
  return SIDE_FEATURES.filter(([, entry]) => entry.selector !== null && has(entry.selector)).map(([id]) => id);
}

export function startPath(path: StartPath, lang: "it" | "en"): string {
  return typeof path === "string" ? path : path[lang];
}
