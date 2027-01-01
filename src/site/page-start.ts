// Che cosa chiede ogni pagina appena si apre: gli snapshot e il modulo proprio. È scritto qui una
// volta sola perché lo leggono in tre: src/site/pages.ts, che con questi stessi selettori riconosce la
// pagina, va a prendere proprio questi snapshot e li passa al modulo della pagina; scripts/build-preloads.ts,
// che ne ricava i <link rel="preload"> nella testata di ogni pagina (così il browser chiede i dati mentre
// scarica ancora app.js invece di aspettarlo) e l'elenco dei moduli che il caricatore in fondo alla
// pagina precarica; test/preloads.test.ts, che controlla che ogni pagina abbia la testata rigenerata.
//
// Gli snapshot di una pagina sono una funzione, snapshots(get), e non un elenco di indirizzi: il browser
// la chiama con fetchSnapshot e riceve i dati con il loro tipo, Node la chiama con un registratore
// (snapshotPaths) e ne ricava gli indirizzi da precaricare. Così l'elenco dei precarichi e quello che il
// codice chiede davvero non possono più divergere.
//
// Foglia senza DOM: la caricano anche Node e i test.

import { type GetSnapshot, type StartPath, SNAPSHOTS, startPath } from "./snapshots.ts";

export { type LocalizedPath, type StartPath, startPath } from "./snapshots.ts";

// La pagina principale: una sola per documento, riconosciuta nell'ordine di MAIN_PAGE_ORDER (il primo
// selettore presente vince). "static" sono le pagine senza dati (la 404): menu e piè di pagina,
// nient'altro. "home" è il ripiego, senza selettore.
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
  | "comuni"
  | "map"
  | "abroad"
  | "taxes"
  | "catalog"
  | "vocabulary"
  | "journey"
  | "static"
  | "home";

// Le parti che si montano da sole, accanto alla pagina principale: il confronto europeo vive
// anche dentro /debito-pubblico.
export type SideFeatureId = "europeDebt";

// Quello che una pagina dichiara. D è il tipo dei dati che snapshots restituisce: src/site/pages.ts lo
// passa al modulo della pagina, che lo riceve così com'è, senza asserzioni.
export interface StartDeclaration<D> {
  // Il selettore che riconosce la pagina (null solo per la home, il ripiego).
  readonly selector: string | null;
  // Gli snapshot chiesti appena la pagina parte: si precaricano. Le chiamate a get vanno fatte subito,
  // non dopo un await: snapshotPaths le registra senza aspettare.
  readonly snapshots: (get: GetSnapshot) => Promise<D>;
  // Gli snapshot che la pagina chiede apposta dopo il primo disegno, perché pesano e servono più
  // in basso: non si precaricano, così non tolgono banda alla risposta in cima.
  readonly later: readonly StartPath[];
  // La parte disegna un grafico ECharts appena arriva, senza che il lettore tocchi nulla: la pagina
  // precarica la libreria (a priorità bassa, dopo i dati) invece di chiederla solo al primo
  // grafico. Misurato il 3 ottobre 2026 aprendo ogni pagina a 390 e 1280 px senza toccarla: la
  // chiedono la home, pensioni, debito, ricchezza, disuguaglianza, in un grafico, europa, regioni,
  // lavoro, pressione fiscale e previsto e speso; non la chiedono redditi, le mie tasse, il
  // viaggio di un euro, catalogo, vocabolario e la 404.
  readonly charts: boolean;
  // I moduli caricati con import() dinamico, come li emette tsc sotto public/.
  readonly modules: readonly string[];
}

// Una voce come la leggono build-preloads e i test: con gli indirizzi degli snapshot già ricavati.
export interface StartEntry extends StartDeclaration<unknown> {
  readonly data: readonly StartPath[];
}

const none = (): Promise<null> => Promise.resolve(null);

// Ogni voce tiene il suo tipo (satisfies, non un'annotazione): pages.ts lo legge per controllare che il
// modulo della pagina accetti proprio quei dati.
export const START = {
  // /redditi sul modello A2, come /pensioni: il modulo scrive le tabelle e accende la ricerca della
  // classe; nessun grafico ECharts (le barre e gli intervalli per età sono HTML). irpef.json dà i conteggi
  // sopra le soglie: parte insieme, ma la ricerca non lo aspetta; se non arriva, restano quelli scritti
  // nell'HTML.
  income: {
    selector: "#income-search",
    snapshots: async get => {
      const irpef = get(SNAPSHOTS.irpef).catch(() => null);
      return { income: await get(SNAPSHOTS.income), irpef };
    },
    later: [],
    charts: false,
    modules: ["/income-page.js"]
  },
  // /pensioni sul modello A2, come /disuguaglianza: il modulo disegna il grafico della quota sul PIL e
  // le tabelle; niente indice dei prezzi (la pagina non rivaluta euro) e niente conto dello Stato.
  pensions: { selector: "#pensions-history-chart", snapshots: get => get(SNAPSHOTS.pensions), later: [], charts: true, modules: ["/pensions-page.js"] },
  debt: {
    selector: "#quanto-debito",
    snapshots: get => Promise.all([get(SNAPSHOTS.stateAccount), get(SNAPSHOTS.debt), get(SNAPSHOTS.europeDebt)]),
    later: [],
    charts: true,
    modules: ["/debt-page.js"]
  },
  // /crescita sul modello A2: frasi e disegni sono nell'HTML; il modulo scrive le tabelle dei dettagli.
  // Nessun grafico ECharts dal 13 dicembre 2026 (le due linee nel tempo sono un SVG scritto da scripts/build-italy.ts).
  growth: {
    selector: "#italia-ue",
    snapshots: get => Promise.all([get(SNAPSHOTS.comeVa), get(SNAPSHOTS.growthRates)]),
    later: [],
    charts: false,
    modules: ["/growth-page.js"]
  },
  // /lavoro sul modello A2, come /crescita: il modulo disegna i quattro grafici a linee e le tabelle.
  labour: { selector: "#tasso-occupazione", snapshots: get => get(SNAPSHOTS.comeVa), later: [], charts: true, modules: ["/labour-page.js"] },
  // /pressione-fiscale sul modello A2, come /crescita: il modulo scrive le colonne della storia e le tabelle, senza ECharts.
  // Due snapshot: la pressione fiscale (come-va.json) e le voci che la compongono (tax-items.json). Senza il
  // secondo la pagina funziona lo stesso: le voci restano quelle scritte nell'HTML.
  taxBurden: {
    selector: "#livello",
    snapshots: get => Promise.all([get(SNAPSHOTS.comeVa), get(SNAPSHOTS.taxItems).catch(() => null)]),
    later: [],
    charts: false,
    modules: ["/tax-burden-page.js"]
  },
  // /europa sul modello A2, come /pressione-fiscale: il modulo scrive le colonne della storia e le tabelle, senza ECharts.
  europe: { selector: "#spesa-ue", snapshots: get => get(SNAPSHOTS.europe), later: [], charts: false, modules: ["/europe-page.js"] },
  // /ricchezza sul modello A2, come /regioni: il modulo disegna la mediana dal 2010, scrive le tabelle e
  // accende la ricerca dell'intervallo. L'indice ISTAT serve solo alla colonna in euro costanti dei
  // dettagli: se non arriva, la pagina va avanti senza.
  wealth: {
    selector: "#wealth-history-chart",
    snapshots: get => Promise.all([get(SNAPSHOTS.wealth), get(SNAPSHOTS.inflation).catch(() => null)]),
    later: [],
    charts: true,
    modules: ["/wealth-page.js"]
  },
  // /risparmi: frasi, cifre, barre e tasselli sono nell'HTML (scripts/build-leads.ts, da
  // src/site/savings-model.ts); il modulo disegna la linea dei depositi tolta l'inflazione.
  savings: {
    selector: "#savings-history-chart",
    snapshots: get => Promise.all([get(SNAPSHOTS.wealth), get(SNAPSHOTS.inflation)]),
    later: [],
    charts: true,
    modules: ["/savings-page.js"]
  },
  // /risparmio-e-debito: frasi, barre e pile sono nell'HTML (scripts/build-leads.ts, da
  // src/site/savings-debt-model.ts); il modulo riscrive le frasi e scrive le tabelle.
  savingsDebt: {
    selector: "#sd-groups",
    snapshots: get => Promise.all([get(SNAPSHOTS.savingsDebt), get(SNAPSHOTS.debt)]),
    later: [],
    charts: false,
    modules: ["/savings-debt-page.js"]
  },
  // /disuguaglianza sul modello A2, come /europa: il modulo disegna i quattro grafici e le tabelle.
  inequality: { selector: "#quinti", snapshots: get => get(SNAPSHOTS.inequality), later: [], charts: true, modules: ["/inequality-page.js"] },
  // /previsto-e-speso sul modello A2, come /debito-pubblico: il modulo disegna il grafico della seconda
  // domanda e scrive le tabelle. execution.json è il ritaglio di analyses.json che scrive sync-analyses.ts.
  execution: { selector: "#execution-history-chart", snapshots: get => get(SNAPSHOTS.execution), later: [], charts: true, modules: ["/execution-page.js"] },
  // /regioni sul modello A2, come /previsto-e-speso: il modulo riscrive frasi e barre per il territorio
  // scelto, disegna la storia e scrive tabelle e file. Le fonti: i CPT con gli abitanti
  // Eurostat e, per la mappa dei comuni, SIOPE.
  regions: {
    selector: "#regions-history-chart",
    snapshots: get => Promise.all([get(SNAPSHOTS.territorialAccounts), get(SNAPSHOTS.comuniTransfers)]),
    later: [],
    charts: true,
    modules: ["/regioni-page.js"]
  },
  // /comuni sul modello A2, come /regioni: il modulo riscrive frasi e disegni per il comune scelto e
  // disegna la linea degli anni tolta l'inflazione. L'elenco dei 7.896 comuni (ricerca e classifica)
  // arriva dopo il primo disegno, le voci di un comune quando lo si sceglie (comuniItems).
  comuni: {
    selector: "#comuni-history-chart",
    snapshots: get => Promise.all([get(SNAPSHOTS.comuni), get(SNAPSHOTS.inflation)]),
    later: [SNAPSHOTS.comuniList.path],
    charts: true,
    modules: ["/comuni-page.js"]
  },
  // /mappa-italia: il rilievo della prima vista è un'immagine nell'HTML, con frasi, nomi e città
  // (scripts/build-map.ts). La griglia pesa 280 KB compressi e serve solo a girare, accendere e toccare la
  // carta: il modulo la chiede da sé (later), dopo che l'immagine è già sullo schermo.
  map: {
    selector: "[data-relief]",
    snapshots: none,
    later: [SNAPSHOTS.populationGrid.path, SNAPSHOTS.incomeMap.path],
    charts: false,
    modules: ["/map-page.js"]
  },
  // /italiani-nel-mondo: la prima vista è un'immagine e un HTML già scritto; le forme dei paesi arrivano dopo, per girare la mappa.
  abroad: {
    selector: "[data-world-map]",
    snapshots: get => get(SNAPSHOTS.italiansAbroad),
    later: [SNAPSHOTS.worldShapes.path],
    charts: false,
    modules: ["/abroad-page.js"]
  },
  // /le-mie-tasse sul modello A2, come /redditi: il modulo scrive le tabelle e accende la ricerca della
  // classe; nessun grafico ECharts (le barre sono HTML).
  taxes: { selector: "#tax-search", snapshots: get => get(SNAPSHOTS.irpef), later: [], charts: false, modules: ["/taxes-page.js"] },
  // /catalogo, «Da dove vengono i numeri?»: la mappa delle fonti è HTML statico (scripts/build-sources.ts).
  // Il catalogo BDAP in fondo sta chiuso: catalog-families.json e l'atlante arrivano quando lo si apre (later,
  // non precaricati), catalog.json solo se il lettore chiede le pubblicazioni (app/catalog.ts).
  catalog: {
    selector: "#dataset-grid",
    snapshots: none,
    later: [SNAPSHOTS.catalogFamilies.path, SNAPSHOTS.atlas.path],
    charts: false,
    modules: ["/app/catalog.js"]
  },
  // Il vocabolario chiede i suoi snapshot solo quando il lettore apre un esempio: all'avvio nessuno.
  vocabulary: { selector: "[data-vocabulary]", snapshots: none, later: [], charts: false, modules: ["/vocabolario.js"] },
  // /viaggio-di-un-euro sul modello A2, come /le-mie-tasse: il modulo riscrive frasi e barre e scrive le
  // tabelle; nessun grafico ECharts (waterfall e panieri sono barre HTML).
  journey: { selector: "[data-journey-table]", snapshots: get => get(SNAPSHOTS.euroJourney), later: [], charts: false, modules: ["/euro-journey-page.js"] },
  static: { selector: "[data-static-page]", snapshots: none, later: [], charts: false, modules: [] },
  // La home non chiede più analyses.json: serviva alle anomalie, che non ci sono più (#37).
  home: {
    selector: null,
    snapshots: get => Promise.all([get(SNAPSHOTS.stateAccount), get(SNAPSHOTS.inflation)]),
    later: [],
    charts: true,
    modules: ["/home-page.js"]
  }
} as const satisfies Readonly<Record<MainPageId, StartDeclaration<unknown>>>;

// L'ordine in cui si provano i selettori: il primo presente vince, la home per ultima.
const MAIN_PAGE_ORDER: readonly MainPageId[] = [
  "income",
  "pensions",
  "debt",
  "growth",
  "labour",
  "taxBurden",
  "europe",
  "wealth",
  "savings",
  "savingsDebt",
  "inequality",
  "execution",
  "regions",
  "comuni",
  "map",
  "abroad",
  "taxes",
  "catalog",
  "vocabulary",
  "journey",
  "static",
  "home"
];

export const SIDE_START = {
  // Il confronto europeo dentro /debito-pubblico, fermo sul debito: legge la sua fetta di europe.json
  // (scripts/sync-europe.ts, debtSlice). /europa è una pagina principale.
  europeDebt: { selector: "[data-europe-debt]", snapshots: get => get(SNAPSHOTS.europeDebt), later: [], charts: true, modules: ["/europe.js"] }
} as const satisfies Readonly<Record<SideFeatureId, StartDeclaration<unknown>>>;

// Gli indirizzi che snapshots chiede, senza scaricare niente: ogni get si annota e resta in attesa per
// sempre, e nessuno la aspetta.
export function snapshotPaths(snapshots: (get: GetSnapshot) => Promise<unknown>): StartPath[] {
  const paths: StartPath[] = [];
  const record: GetSnapshot = spec => {
    paths.push(spec.path);
    return new Promise<never>(() => undefined);
  };
  void snapshots(record);
  return paths;
}

function withData(declaration: StartDeclaration<unknown>): StartEntry {
  return { ...declaration, data: snapshotPaths(declaration.snapshots) };
}

export const MAIN_PAGES: readonly (readonly [MainPageId, StartEntry])[] = MAIN_PAGE_ORDER.map(id => [id, withData(START[id])] as const);

export const SIDE_FEATURES: readonly (readonly [SideFeatureId, StartEntry])[] = [["europeDebt", withData(SIDE_START.europeDebt)]];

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

// Gli indirizzi di una voce nella lingua della pagina.
export function entryPaths(entry: StartEntry, lang: "it" | "en"): string[] {
  return entry.data.map(path => startPath(path, lang));
}
