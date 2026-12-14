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
// selettore presente vince, come nella catena di if che c'era in app.ts). "static" sono le pagine
// senza dati (la 404): menu e piè di pagina, nient'altro. "home" è il ripiego, senza selettore.
export type MainPageId =
  | "income"
  | "pensions"
  | "debt"
  | "growth"
  | "labour"
  | "taxBurden"
  | "europe"
  | "wealth"
  | "savings"
  | "savingsDebt"
  | "inequality"
  | "execution"
  | "regions"
  | "analysis"
  | "taxes"
  | "catalog"
  | "vocabulary"
  | "journey"
  | "static"
  | "home";

// Le parti che si montano da sole, accanto alla pagina principale: il confronto europeo vive
// anche dentro /debito-pubblico.
export type SideFeatureId = "europeDebt";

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
  // lavoro, pressione fiscale e previsto e speso; non la chiedono redditi, le mie tasse, il
  // viaggio di un euro, catalogo, vocabolario, analisi e la 404.
  readonly charts: boolean;
  // I moduli caricati con import() dinamico, come li emette tsc sotto public/.
  readonly modules: readonly string[];
}

export const MAIN_PAGES: readonly (readonly [MainPageId, StartEntry])[] = [
  // /redditi sul modello A2, come /pensioni: il modulo scrive le tabelle e accende la ricerca della
  // classe; nessun grafico ECharts (le barre e gli intervalli per età sono HTML).
  ["income", { selector: "#income-search", data: ["/data/income.json"], later: [], charts: false, modules: ["/income-page.js"] }],
  // /pensioni sul modello A2, come /disuguaglianza: il modulo disegna il grafico della quota sul PIL e
  // le tabelle; niente indice dei prezzi (la pagina non rivaluta euro) e niente conto dello Stato.
  ["pensions", { selector: "#pensions-history-chart", data: ["/data/pensions.json"], later: [], charts: true, modules: ["/pensions-page.js"] }],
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
  // /crescita sul modello A2: frasi e disegni sono nell'HTML; il modulo scrive le tabelle dei dettagli.
  // Nessun grafico ECharts dal 13 dicembre 2026 (il ritorno al 2008 è una coppia di strisce HTML).
  ["growth", { selector: "#italia-ue", data: ["/data/come-va.json"], later: [], charts: false, modules: ["/growth-page.js"] }],
  // /lavoro sul modello A2, come /crescita: il modulo disegna i quattro grafici a linee e le tabelle.
  ["labour", { selector: "#tasso-occupazione", data: ["/data/come-va.json"], later: [], charts: true, modules: ["/labour-page.js"] }],
  // /pressione-fiscale sul modello A2, come /crescita: il modulo scrive le colonne della storia e le tabelle, senza ECharts.
  ["taxBurden", { selector: "#livello", data: ["/data/come-va.json"], later: [], charts: false, modules: ["/tax-burden-page.js"] }],
  // /europa sul modello A2, come /pressione-fiscale: il modulo scrive le colonne della storia e le tabelle, senza ECharts.
  ["europe", { selector: "#spesa-ue", data: ["/data/europe.json"], later: [], charts: false, modules: ["/europe-page.js"] }],
  // /ricchezza sul modello A2, come /regioni: il modulo disegna la mediana dal 2010, scrive le tabelle e
  // accende la ricerca dell'intervallo; niente indice dei prezzi (la pagina non rivaluta euro).
  ["wealth", { selector: "#wealth-history-chart", data: ["/data/wealth.json", "/data/inflation.json"], later: [], charts: true, modules: ["/wealth-page.js"] }],
  // /risparmi: frasi, cifre, barre e tasselli sono nell'HTML (scripts/build-leads.ts, da
  // src/site/savings-model.ts); il modulo disegna la linea dei depositi tolta l'inflazione.
  [
    "savings",
    { selector: "#savings-history-chart", data: ["/data/wealth.json", "/data/inflation.json"], later: [], charts: true, modules: ["/savings-page.js"] }
  ],
  // /risparmio-e-debito: frasi, barre e pile sono nell'HTML (scripts/build-leads.ts, da
  // src/site/savings-debt-model.ts); il modulo scrive le colonne degli anni, disegna i paesi e le tabelle.
  [
    "savingsDebt",
    { selector: "#sd-countries-chart", data: ["/data/savings-debt.json", "/data/debt.json"], later: [], charts: true, modules: ["/savings-debt-page.js"] }
  ],
  // /disuguaglianza sul modello A2, come /europa: il modulo disegna i quattro grafici e le tabelle.
  ["inequality", { selector: "#quinti", data: ["/data/inequality.json"], later: [], charts: true, modules: ["/inequality-page.js"] }],
  // /previsto-e-speso sul modello A2, come /debito-pubblico: il modulo disegna il grafico della seconda
  // domanda e scrive le tabelle. execution.json è il ritaglio di analyses.json che scrive sync-analyses.ts.
  ["execution", { selector: "#execution-history-chart", data: ["/data/execution.json"], later: [], charts: true, modules: ["/execution-page.js"] }],
  // /regioni sul modello A2, come /previsto-e-speso: il modulo riscrive frasi e barre per il territorio
  // scelto, disegna la storia e scrive tabelle e file. Una sola fonte: i CPT con gli abitanti Eurostat.
  ["regions", { selector: "#regions-history-chart", data: ["/data/territorial-accounts.json"], later: [], charts: true, modules: ["/regioni-page.js"] }],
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
  // /le-mie-tasse sul modello A2, come /redditi: il modulo scrive le tabelle e accende la ricerca della
  // classe; nessun grafico ECharts (le barre sono HTML).
  ["taxes", { selector: "#tax-search", data: ["/data/irpef.json"], later: [], charts: false, modules: ["/taxes-page.js"] }],
  // /catalogo, «Da dove vengono i numeri?»: la mappa delle fonti è HTML statico (scripts/build-sources.ts).
  // Il catalogo BDAP in fondo sta chiuso: catalog-families.json e l'atlante arrivano quando lo si apre (later,
  // non precaricati), catalog.json solo se il lettore chiede le pubblicazioni (loadFullCatalog in app.ts).
  [
    "catalog",
    {
      selector: "#dataset-grid",
      data: [],
      later: ["/data/catalog-families.json", { it: "/data/atlas.json", en: "/data/atlas.en.json" }],
      charts: false,
      modules: ["/app/catalog.js"]
    }
  ],
  // Il vocabolario chiede i suoi snapshot solo quando il lettore apre un esempio: all'avvio nessuno.
  ["vocabulary", { selector: "[data-vocabulary]", data: [], later: [], charts: false, modules: ["/vocabolario.js"] }],
  // /viaggio-di-un-euro sul modello A2, come /le-mie-tasse: il modulo riscrive frasi e barre e scrive le
  // tabelle; nessun grafico ECharts (waterfall e panieri sono barre HTML).
  ["journey", { selector: "[data-journey-table]", data: ["/data/euro-journey.json"], later: [], charts: false, modules: ["/euro-journey-page.js"] }],
  ["static", { selector: "[data-static-page]", data: [], later: [], charts: false, modules: [] }],
  // La home non chiede più analyses.json: serviva alle anomalie, che non ci sono più (#37).
  ["home", { selector: null, data: ["/data/state-account.json", "/data/inflation.json"], later: [], charts: true, modules: ["/home-page.js"] }]
];

export const SIDE_FEATURES: readonly (readonly [SideFeatureId, StartEntry])[] = [
  // Il confronto europeo dentro /debito-pubblico, fermo sul debito: legge la sua fetta di europe.json
  // (scripts/sync-europe.ts, debtSlice). /europa è una pagina principale (MAIN_PAGES).
  ["europeDebt", { selector: "[data-europe-debt]", data: ["/data/europe-debt.json"], later: [], charts: true, modules: ["/europe.js"] }]
];

// La pagina principale del documento: has dice se un selettore c'è (nel browser querySelector,
// nei test una ricerca nel testo dell'HTML).
export function mainPage(has: (selector: string) => boolean): MainPageId {
  for (const [id, entry] of MAIN_PAGES) if (entry.selector !== null && has(entry.selector)) return id;
  return "home";
}

// Le parti accanto alla pagina principale presenti nel documento, con quello che chiedono all'avvio.
export function sideFeatureEntries(has: (selector: string) => boolean): readonly StartEntry[] {
  return SIDE_FEATURES.flatMap(([, entry]) => (entry.selector !== null && has(entry.selector) ? [entry] : []));
}

export function startPath(path: StartPath, lang: "it" | "en"): string {
  return typeof path === "string" ? path : path[lang];
}
