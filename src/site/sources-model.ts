// /catalogo, «Da dove vengono i numeri?», sul modello A2 (consegna in docs/design/developer-handoff,
// «Da dove vengono i numeri?»): la mappa fonte → pagina, i perimetri e i file da controllare. Foglia
// senza DOM: la usa scripts/build-sources.ts, che scrive la mappa nell'HTML italiano e inglese, e
// test/sources.test.ts, che controlla che l'HTML dica ancora quello che dicono gli snapshot.
//
// Che cosa viene dai dati e che cosa no. Dagli snapshot (il blocco source di ogni public/data/*.json)
// vengono i codici dei dataset, gli indirizzi ufficiali, gli anni dei rendiconti e le date in cui il
// portale li ha letti; da src/site/page-start.ts quali file chiede ogni pagina (il test confronta le
// due cose). Scritte qui, a mano, sono le parole: quali dataset di un file usa ogni pagina e che cosa
// misurano (il «perimetro»), e il nome di ogni fonte. Se un dataset sparisce da uno snapshot la mappa
// non si scrive e lo script si ferma con il suo nome: una riga che punta a un dataset che non c'è più
// non arriva in pagina.
//
// /in-un-grafico non è nella mappa: la pagina sta per essere accorpata (consegna, «In un grafico · da
// accorpare») e ognuna delle sue schede usa i file e i dataset delle pagine che la spiegano per intero.
// Le pagine di riferimento (/catalogo, /vocabolario) non hanno numeri propri.

import { PortalError, assertNever } from "./errors.ts";
import type { MainPageId } from "./page-start.ts";
import { sourceYear } from "./source-years.ts";
import { escapeHtml } from "./text.ts";
import type {
  ComeVaSnapshot,
  ComuniListSnapshot,
  ComuniSnapshot,
  ComuniTransfersSnapshot,
  DebtSnapshot,
  EuroJourneySnapshot,
  EuropeDebtSnapshot,
  EuropeWireSnapshot,
  ExecutionSnapshot,
  IncomeMapSnapshot,
  InactivitySnapshot,
  IncomeSnapshot,
  InequalitySnapshot,
  InflationSnapshot,
  IrpefSnapshot,
  ItaliansAbroadSnapshot,
  WorldShapes,
  PensionsSnapshot,
  PopulationGridSnapshot,
  SavingsDebtSnapshot,
  StateAccountSnapshot,
  TaxItemsSnapshot,
  TerritorialAccountsSnapshot,
  Translate,
  PublicSpendingSnapshot,
  GrowthRatesSnapshot,
  SpeedCamerasSnapshot,
  WagesSnapshot,
  WealthSnapshot
} from "./types.ts";

// Gli snapshot che le pagine di dati leggono, per nome di file.
export interface SourceSnapshots {
  readonly "state-account.json": StateAccountSnapshot;
  readonly "inflation.json": InflationSnapshot;
  readonly "execution.json": ExecutionSnapshot;
  readonly "debt.json": DebtSnapshot;
  readonly "europe-debt.json": EuropeDebtSnapshot;
  readonly "europe.json": EuropeWireSnapshot;
  readonly "come-va.json": ComeVaSnapshot;
  readonly "pensions.json": PensionsSnapshot;
  readonly "population-grid.json": PopulationGridSnapshot;
  readonly "income-map.json": IncomeMapSnapshot;
  readonly "italians-abroad.json": ItaliansAbroadSnapshot;
  readonly "world-shapes.json": WorldShapes;
  readonly "territorial-accounts.json": TerritorialAccountsSnapshot;
  readonly "irpef.json": IrpefSnapshot;
  readonly "euro-journey.json": EuroJourneySnapshot;
  readonly "income.json": IncomeSnapshot;
  readonly "wealth.json": WealthSnapshot;
  readonly "inequality.json": InequalitySnapshot;
  readonly "savings-debt.json": SavingsDebtSnapshot;
  readonly "comuni.json": ComuniSnapshot;
  readonly "comuni-elenco.json": ComuniListSnapshot;
  readonly "comuni-transfers.json": ComuniTransfersSnapshot;
  readonly "wages.json": WagesSnapshot;
  readonly "public-spending.json": PublicSpendingSnapshot;
  readonly "tax-items.json": TaxItemsSnapshot;
  readonly "growth-rates.json": GrowthRatesSnapshot;
  readonly "inactivity.json": InactivitySnapshot;
  readonly "speed-cameras.json": SpeedCamerasSnapshot;
}

export type SnapshotFile = keyof SourceSnapshots;

// Le fonti, in famiglie. Le prime nove danno dati; le ultime due sono riferimenti che alcune pagine
// citano (le norme dell'IVA, le date dei governi), non numeri.
export type SourceFamily = "bdap" | "eurostat" | "bancaditalia" | "finanze" | "cpt" | "siope" | "oilBulletin" | "istat" | "mit" | "governments" | "laws";

export const SOURCE_FAMILIES = [
  "bdap",
  "eurostat",
  "bancaditalia",
  "finanze",
  "cpt",
  "siope",
  "oilBulletin",
  "istat",
  "mit",
  "governments",
  "laws"
] as const satisfies readonly SourceFamily[];

interface FamilyInfo {
  readonly name: string;
  // Il nome corto, per la testata di una colonna della tabella pagine × fonti: dice che cosa dà la
  // fonte, senza sigle da sapere già. Il nome ufficiale sta in «Chi pubblica i dati?».
  readonly short: string;
  // Chi è, con le sigle sciolte.
  readonly who: string;
  readonly covers: string;
  // La pagina ufficiale da cui partire per controllare.
  readonly url: string;
  // false per i riferimenti: le norme e l'elenco dei governi non sono una fonte di dati.
  readonly data: boolean;
}

export function sourceFamily(t: Translate, family: SourceFamily): FamilyInfo {
  switch (family) {
    case "bdap":
      return {
        name: t`MEF · Ragioneria Generale dello Stato (BDAP)`,
        short: t`MEF · Bilancio`,
        who: t`Ministero dell’Economia e delle Finanze (MEF); BDAP è la Banca Dati delle Amministrazioni Pubbliche`,
        covers: t`Il bilancio dello Stato: spese autorizzate, entrate previste, pagamenti e incassi`,
        url: "https://bdap-opendata.rgs.mef.gov.it/",
        data: true
      };
    case "eurostat":
      return {
        name: t`Eurostat`,
        short: t`Eurostat`,
        who: t`L’ufficio statistico dell’Unione europea`,
        covers: t`Debito, crescita, lavoro, tasse, pensioni, disuguaglianza e spesa dei paesi UE; stipendi, consumi e abitanti`,
        url: "https://ec.europa.eu/eurostat/databrowser/",
        data: true
      };
    case "bancaditalia":
      return {
        name: t`Banca d’Italia`,
        short: t`Banca d’Italia`,
        who: t`La banca centrale italiana`,
        covers: t`La ricchezza delle famiglie e il debito pubblico dell’ultimo mese`,
        url: "https://statistiche.bancaditalia.it/aggiornamenti/conti-distributivi-sulla-ricchezza-delle-famiglie",
        data: true
      };
    case "finanze":
      return {
        name: t`MEF · Dipartimento delle Finanze`,
        short: t`MEF · Redditi`,
        who: t`Ministero dell’Economia e delle Finanze (MEF), l’ufficio che raccoglie i dati delle dichiarazioni`,
        covers: t`Redditi e IRPEF dichiarati`,
        url: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes",
        data: true
      };
    case "cpt":
      return {
        name: t`Conti Pubblici Territoriali · Presidenza del Consiglio`,
        short: t`Conti territoriali`,
        who: t`Il sistema che divide per regione entrate e spese pubbliche`,
        covers: t`Entrate e spese pubbliche attribuite alle regioni`,
        url: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/",
        data: true
      };
    case "siope":
      return {
        name: t`SIOPE · Ragioneria Generale dello Stato e Banca d’Italia`,
        short: t`Conti dei comuni`,
        who: t`Il sistema che registra ogni incasso e pagamento degli enti pubblici`,
        covers: t`I pagamenti dei comuni, voce per voce`,
        url: "https://www.siope.it/",
        data: true
      };
    case "oilBulletin":
      return {
        name: t`Commissione europea · Bollettino petrolifero settimanale`,
        short: t`Commissione UE`,
        who: t`L’organo esecutivo dell’Unione europea`,
        covers: t`Il prezzo della benzina, con e senza tasse`,
        url: "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en",
        data: true
      };
    case "istat":
      return {
        name: t`ISTAT`,
        short: t`ISTAT`,
        who: t`L’Istituto nazionale di statistica`,
        covers: t`Prezzi al consumo, italiani all’estero, residenti e confini dei comuni, multe per velocità`,
        url: "https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/",
        data: true
      };
    case "mit":
      return {
        name: t`Ministero delle Infrastrutture e dei Trasporti`,
        short: t`Trasporti`,
        who: t`Il ministero che omologa gli autovelox`,
        covers: t`Autovelox in regola e spenti`,
        url: "https://www.mit.gov.it/",
        data: true
      };
    case "governments":
      return {
        name: t`Presidenza del Consiglio · i governi`,
        short: t`Governi`,
        who: t`Un riferimento, non una fonte di dati`,
        covers: t`Inizio e fine dei governi`,
        url: "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/CessatiIncarico/index.html",
        data: false
      };
    case "laws":
      return {
        name: t`Normattiva ed EUR-Lex · le norme`,
        short: t`Norme`,
        who: t`Un riferimento, non una fonte di dati`,
        covers: t`Le regole su IVA, accise e multe per velocità`,
        url: "https://www.normattiva.it/",
        data: false
      };
    default:
      return assertNever(family, "Famiglia di fonti");
  }
}

// Un dataset come lo dichiara il blocco source di uno snapshot: la chiave con cui la mappa lo sceglie
// (l'id, o il ruolo per BDAP), la fonte, il codice ufficiale, l'indirizzo da aprire e, per i
// rendiconti BDAP che sono un file per anno, l'anno.
export interface SourceEntry {
  readonly key: string;
  readonly family: SourceFamily;
  readonly code: string;
  readonly url: string;
  readonly year: number | null;
}

// La pagina di un dataset Eurostat nel databrowser: lo stesso dataset dell'interrogazione salvata
// nello snapshot (apiUrl), in una pagina che si legge.
export function eurostatPage(code: string): string {
  return `https://ec.europa.eu/eurostat/databrowser/view/${encodeURIComponent(code)}/default/table`;
}

function eurostat(datasets: readonly { readonly id: string; readonly code: string }[]): SourceEntry[] {
  return datasets.map(item => ({ key: item.id, family: "eurostat", code: item.code, url: eurostatPage(item.code), year: null }));
}

// I rendiconti BDAP sono un file per anno: il codice del 2017 è «2017_RND_SPE_ELB_CAP_001», quello del
// 2011 «RND_SPE_ELB_CAP_001». Il codice della serie è lo stesso senza l'anno davanti; l'anno sta
// all'inizio del titolo («2011 - Rendiconto Pubblicato…»).
function bdapCode(code: string): string {
  return code.replace(/^\d{4}_/, "");
}

function titleYear(title: string): number | null {
  const year = /^(\d{4})\b/.exec(title)?.[1];
  return year === undefined ? null : Number(year);
}

// Dopo «·» il nome della fonte (wealth.json: «Banca d'Italia · Conti distributivi…»).
function afterDot(label: string): string {
  return label.split(" · ").slice(1).join(" · ") || label;
}

export function sourceEntries(t: Translate, file: SnapshotFile, data: SourceSnapshots): readonly SourceEntry[] {
  switch (file) {
    case "state-account.json":
      return data[file].source.datasets.map(item => ({ key: item.role, family: "bdap", code: item.code, url: item.apiUrl, year: null }));
    case "execution.json":
      return data[file].source.datasets.map(item => ({
        key: item.role,
        family: "bdap",
        code: bdapCode(item.code),
        url: item.apiUrl,
        year: titleYear(item.title)
      }));
    case "inflation.json": {
      const source = data[file].source;
      return [{ key: "nic", family: "istat", code: afterDot(source.label), url: source.url, year: null }];
    }
    case "debt.json": {
      const { source, monthly } = data[file];
      return [...eurostat(source.datasets), { key: "monthly", family: "bancaditalia", code: monthly.source.code, url: monthly.source.url, year: null }];
    }
    case "pensions.json":
    case "inequality.json":
    case "savings-debt.json":
    case "wages.json":
    case "public-spending.json":
    case "tax-items.json":
    case "growth-rates.json":
    case "europe.json":
    case "europe-debt.json":
      return eurostat(data[file].source.datasets);
    case "come-va.json": {
      const source = data[file].source;
      return [
        ...eurostat(source.datasets),
        ...source.governments.map(url => ({ key: "governments", family: "governments" as const, code: t`Governi cessati e in carica`, url, year: null }))
      ];
    }
    case "inactivity.json":
      return data[file].source.datasets.map(item =>
        item.id === "reasons"
          ? { key: item.id, family: "istat", code: t`Inattivi per motivo`, url: data[file].source.url, year: null }
          : { key: item.id, family: "eurostat", code: item.code, url: eurostatPage(item.code), year: null }
      );
    case "speed-cameras.json":
      return data[file].source.datasets.map(({ id, code, url }) => ({
        key: id,
        family: id === "census" || id === "regions" ? "mit" : id === "fines" ? "istat" : "laws",
        code,
        url,
        year: null
      }));
    case "euro-journey.json": {
      const { source, rates } = data[file];
      const rate = (key: "vatStandard" | "vatReduced" | "vatSuperReduced"): SourceEntry[] =>
        rates[key].slice(-1).map(item => ({ key, family: "laws", code: item.reference, url: item.url, year: null }));
      return [
        ...eurostat(source.datasets),
        { key: "oilBulletin", family: "oilBulletin", code: t`Weekly Oil Bulletin, storico dei prezzi`, url: source.oilBulletin.fileUrl, year: null },
        ...source.laws.map(law => ({ key: law.id, family: "laws" as const, code: law.reference, url: law.url, year: null })),
        ...rate("vatStandard"),
        ...rate("vatReduced"),
        ...rate("vatSuperReduced")
      ];
    }
    case "territorial-accounts.json": {
      const source = data[file].source;
      return [
        ...source.datasets.map(item => ({ key: item.id, family: "cpt" as const, code: item.code, url: item.url, year: null })),
        { key: "population", family: "eurostat", code: source.population.code, url: eurostatPage(source.population.code), year: null }
      ];
    }
    case "irpef.json": {
      const snapshot = data[file];
      return [
        {
          key: "classes",
          family: "finanze",
          code: t`Dichiarazioni ${snapshot.declarationYear}, anno d’imposta ${snapshot.taxYear}`,
          url: snapshot.sources.classes,
          year: null
        }
      ];
    }
    case "income.json": {
      const snapshot = data[file];
      const code = t`Dichiarazioni ${snapshot.declarationYear}, anno d’imposta ${snapshot.taxYear}`;
      return [
        { key: "distribution", family: "finanze", code, url: snapshot.sources.distribution, year: null },
        { key: "ageTotals", family: "finanze", code, url: snapshot.sources.ageTotals, year: null }
      ];
    }
    case "population-grid.json": {
      const { source } = data[file];
      return [{ key: "grid", family: "eurostat", code: "ESTAT_Census_2021_V3", url: source.url, year: null }];
    }
    case "italians-abroad.json": {
      const { source, year } = data[file];
      return [
        { key: "abroad", family: "istat", code: t`Popolazione italiana residente all’estero, ${year}`, url: source.url, year: null },
        { key: "graduates", family: "istat", code: t`Migrazioni interne e internazionali, figura 6`, url: source.graduatesUrl, year: null },
        { key: "residentGraduates", family: "eurostat", code: "edat_lfs_9911", url: source.residentGraduatesUrl, year: null },
        { key: "places", family: "eurostat", code: "CNTR_LB_2024", url: source.placesUrl, year: null }
      ];
    }
    case "world-shapes.json":
      return [{ key: "shapes", family: "eurostat", code: "CNTR_RG_20M_2024", url: data[file].source.url, year: null }];
    case "income-map.json": {
      const { source, taxYear } = data[file];
      return [
        { key: "income", family: "finanze", code: t`Dichiarazioni ${taxYear + 1}, anno d’imposta ${taxYear}`, url: source.url, year: null },
        { key: "borders", family: "istat", code: t`Confini dei comuni ${taxYear + 1}`, url: source.bordersUrl, year: null }
      ];
    }
    case "wealth.json": {
      const source = data[file].source;
      return [{ key: "file", family: "bancaditalia", code: afterDot(source.label), url: source.fileUrl, year: null }];
    }
    case "comuni.json": {
      const source = data[file].source;
      return [
        ...source.files.map(item => ({ key: "payments", family: "siope" as const, code: item.label, url: item.url, year: null })),
        { key: "receipts", family: "siope", code: source.receipts.label, url: source.receipts.url, year: null },
        { key: "residents", family: "istat", code: source.residents.label, url: source.residents.url, year: null },
        { key: "registry", family: "istat", code: source.registry.label, url: source.registry.url, year: null },
        { key: "borders", family: "eurostat", code: source.borders.label, url: source.borders.url, year: null },
        { key: "population", family: "eurostat", code: source.nationalResidents.code, url: eurostatPage(source.nationalResidents.code), year: null }
      ];
    }
    // L'elenco nasce dalla stessa sync di comuni.json: le fonti sono quelle dichiarate lì.
    case "comuni-elenco.json": {
      const { source } = data["comuni.json"];
      return [
        ...source.files.map(item => ({ key: "payments", family: "siope" as const, code: item.label, url: item.url, year: null })),
        { key: "residents", family: "istat", code: source.residents.label, url: source.residents.url, year: null }
      ];
    }
    case "comuni-transfers.json": {
      const { receipts } = data["comuni.json"].source;
      return [{ key: "receipts", family: "siope", code: receipts.label, url: receipts.url, year: null }];
    }
    default:
      return assertNever(file, "Snapshot nella mappa delle fonti");
  }
}

// Quello che una pagina prende da un file: le chiavi dei dataset e che cosa misurano, con le parole
// del portale. Una riga della mappa per ognuno.
interface SourceUse {
  readonly file: SnapshotFile;
  // Lo legge solo scripts/build-leads.ts per scrivere l'HTML. Non serve al browser.
  readonly buildOnly?: true;
  readonly keys: readonly string[];
  readonly about: (t: Translate) => string;
}

export interface SourcePageSpec {
  // L'indirizzo della pagina come sta in NAV_LINKS (la home è «/#conti»).
  readonly href: string;
  // La pagina in src/site/page-start.ts: il test confronta i file qui sotto con quelli che chiede.
  readonly page: MainPageId;
  readonly uses: readonly SourceUse[];
}

const DEBT_HOLDERS = [
  "holderCentralBank",
  "holderOtherBanks",
  "holderOtherFinancial",
  "holderHouseholdsOther",
  "holderNonFinancialCorp",
  "holderRestOfWorld"
] as const;
const DEBT_INSTRUMENTS = ["instrumentSecurities", "instrumentLoans", "instrumentCurrencyDeposits"] as const;
const DEBT_MATURITY = ["maturityUpTo1", "maturity1to5", "maturity5to10", "maturity10to30", "maturityOver30"] as const;

// Le pagine di dati nell'ordine del menu (NAV_LINKS), /in-un-grafico escluso (vedi in cima).
export const SOURCE_PAGES: readonly SourcePageSpec[] = [
  {
    href: "/#conti",
    page: "home",
    uses: [
      {
        file: "state-account.json",
        keys: ["actual"],
        about: t => t`Entrate previste e spese autorizzate del bilancio dello Stato (previsioni definitive), anno per anno`
      },
      { file: "state-account.json", keys: ["spending-deep"], about: t => t`Spese autorizzate per missione` },
      { file: "state-account.json", keys: ["revenue-deep"], about: t => t`Entrate previste per imposta` },
      { file: "inflation.json", keys: ["nic"], about: t => t`Indice dei prezzi per «Rivalutato a oggi»: la rivalutazione è un calcolo del portale` },
      {
        file: "debt.json",
        buildOnly: true,
        keys: ["stockEuro", "stockGdpShare"],
        about: t => t`Debito delle amministrazioni pubbliche a fine anno, in euro e in % del PIL`
      },
      { file: "europe-debt.json", buildOnly: true, keys: ["debt_PC_GDP"], about: t => t`Il debito dei 27 paesi UE, in % del PIL e in euro` }
    ]
  },
  {
    href: "/previsto-e-speso",
    page: "execution",
    uses: [
      { file: "execution.json", keys: ["budget-execution"], about: t => t`Spese dello Stato capitolo per capitolo: autorizzato, impegnato e pagato` },
      {
        file: "execution.json",
        keys: ["revenue-collection"],
        about: t => t`Entrate dello Stato articolo per articolo: previsto, accertato, riscosso e versato, anche per tipo di imposta`
      }
    ]
  },
  {
    href: "/debito-pubblico",
    page: "debt",
    uses: [
      {
        file: "debt.json",
        keys: ["stockEuro", "stockGdpShare"],
        about: t => t`Debito di tutte le amministrazioni pubbliche a fine anno, in euro e in % del PIL`
      },
      { file: "debt.json", keys: ["monthly"], about: t => t`Debito di tutte le amministrazioni pubbliche a fine mese, l’ultimo pubblicato` },
      { file: "debt.json", keys: DEBT_HOLDERS, about: t => t`Chi detiene il debito: Banca d’Italia, banche, altri intermediari, famiglie e imprese, estero` },
      { file: "debt.json", keys: DEBT_INSTRUMENTS, about: t => t`In che forma è il debito: titoli, prestiti, valuta e depositi` },
      { file: "debt.json", keys: DEBT_MATURITY, about: t => t`Il debito per durata stabilita al momento dell’emissione` },
      {
        file: "debt.json",
        keys: ["interestPaid"],
        about: t => t`Interessi passivi maturati in un anno da tutte le amministrazioni pubbliche (competenza economica)`
      },
      {
        file: "state-account.json",
        keys: ["actual"],
        about: t => t`Spesa per interessi del solo bilancio dello Stato (previsione definitiva), accanto a quella Eurostat`
      },
      {
        file: "state-account.json",
        keys: ["spending-deep"],
        about: t =>
          t`Spese autorizzate dal bilancio dello Stato per le missioni «Istruzione scolastica» (022) e «Istruzione universitaria e formazione post-universitaria» (023), confrontate con gli interessi dello stesso anno`
      },
      { file: "europe-debt.json", keys: ["debt_PC_GDP", "debt_MIO_EUR"], about: t => t`Il debito dei 27 paesi UE, in % del PIL e in euro` },
      { file: "europe-debt.json", keys: ["populationJanuary"], about: t => t`Abitanti al 1° gennaio, per il debito per abitante calcolato dal portale` },
      {
        file: "europe.json",
        buildOnly: true,
        keys: ["spending_MIO_EUR"],
        about: t => t`Spesa pubblica per sanità e istruzione in euro, accanto agli interessi dello stesso anno`
      }
    ]
  },
  {
    href: "/pensioni",
    page: "pensions",
    uses: [
      { file: "pensions.json", keys: ["gdpShareItaly", "gdpShareEu27"], about: t => t`Spesa per pensioni in % del PIL, Italia e UE-27` },
      {
        file: "pensions.json",
        keys: ["expenditureTotal", "expenditureOldAge", "expenditureSurvivors", "expenditureDisability"],
        about: t => t`Spesa per pensioni in euro: vecchiaia, superstiti, invalidità`
      },
      {
        file: "pensions.json",
        keys: ["receiptsTotal", "receiptsContributions", "receiptsGeneralGovernment", "receiptsOther"],
        about: t => t`Entrate di tutta la protezione sociale, non delle sole pensioni`
      },
      {
        file: "pensions.json",
        keys: ["beneficiariesTotal", "beneficiariesFR", "beneficiariesDE", "beneficiariesES"],
        about: t => t`Persone con almeno una pensione al 31 dicembre: Italia, Francia, Germania, Spagna`
      },
      {
        file: "pensions.json",
        keys: ["employed", "employedFR", "employedDE", "employedES"],
        about: t => t`Occupati da 15 a 64 anni, media dell’anno, negli stessi quattro paesi`
      },
      {
        file: "pensions.json",
        keys: ["expenditureFR", "expenditureDE", "expenditureES"],
        about: t => t`Spesa per pensioni in euro di Francia, Germania e Spagna`
      }
    ]
  },
  {
    href: "/autovelox",
    page: "static",
    // Nessun dato chiesto nel browser: ogni cifra la scrive scripts/build-leads.ts.
    uses: [
      { file: "speed-cameras.json", buildOnly: true, keys: ["census", "regions"], about: t => t`Autovelox omologati e spenti, in Italia e per regione` },
      {
        file: "speed-cameras.json",
        buildOnly: true,
        keys: ["law", "points", "tolerance", "freeze"],
        about: t => t`Quanto costa una multa per velocità, punti della patente e km/h che si tolgono`
      },
      {
        file: "speed-cameras.json",
        buildOnly: true,
        keys: ["fines"],
        about: t => t`Multe per velocità di Polizia stradale, carabinieri e polizie locali dei capoluoghi`
      }
    ]
  },
  {
    href: "/italia-in-numeri",
    page: "static",
    // La pagina riassunto non chiede dati nel browser: ogni cifra la scrive scripts/build-leads.ts.
    uses: [
      { file: "come-va.json", buildOnly: true, keys: ["gdp"], about: t => t`PIL in volume, per la crescita dell’Italia e dell’UE-27 sugli stessi trimestri` },
      { file: "come-va.json", buildOnly: true, keys: ["employmentRate"], about: t => t`Tasso di occupazione da 15 a 64 anni, Italia e UE-27` },
      { file: "come-va.json", buildOnly: true, keys: ["taxes"], about: t => t`Tasse e contributi sociali in % del PIL, Italia e UE-27` },
      { file: "debt.json", buildOnly: true, keys: ["stockGdpShare"], about: t => t`Debito delle amministrazioni pubbliche in % del PIL` },
      { file: "europe-debt.json", buildOnly: true, keys: ["debt_PC_GDP"], about: t => t`Il debito dei 27 paesi UE, in % del PIL e in euro` },
      { file: "europe.json", buildOnly: true, keys: ["spending_PC_GDP"], about: t => t`Spesa pubblica in % del PIL, Italia e UE-27` },
      { file: "pensions.json", buildOnly: true, keys: ["gdpShareItaly", "gdpShareEu27"], about: t => t`Spesa per pensioni in % del PIL, Italia e UE-27` },
      { file: "wages.json", buildOnly: true, keys: ["wages"], about: t => t`Stipendio medio lordo per dipendente, Italia e UE-27` },
      { file: "wages.json", buildOnly: true, keys: ["prices"], about: t => t`Prezzi al consumo, per dire quanto si compra con lo stipendio` },
      {
        file: "public-spending.json",
        buildOnly: true,
        keys: ["total", "oldAge", "survivors", "health", "school", "interest"],
        about: t => t`Spesa pubblica totale, per vecchiaia, superstiti, sanità e istruzione, e interessi sul debito, Italia e UE-27`
      }
    ]
  },
  {
    href: "/regioni",
    page: "regions",
    uses: [
      { file: "territorial-accounts.json", keys: ["revenue"], about: t => t`Entrate di tutta la pubblica amministrazione attribuite a ogni regione` },
      { file: "territorial-accounts.json", keys: ["spending"], about: t => t`Spese di tutta la pubblica amministrazione attribuite a ogni regione` },
      { file: "territorial-accounts.json", keys: ["interest"], about: t => t`Interessi sul debito, tolti dalla spesa nel residuo calcolato dal portale` },
      {
        file: "territorial-accounts.json",
        keys: ["population"],
        about: t => t`Abitanti di ogni regione al 1° gennaio, per i valori per abitante calcolati dal portale`
      },
      {
        file: "comuni-transfers.json",
        keys: ["receipts"],
        about: t => t`Incassi dei comuni, titoli 1, 2 e 3: quanti ne hanno avuto più di metà da altri enti pubblici`
      }
    ]
  },
  {
    href: "/mappa-italia",
    page: "map",
    uses: [
      { file: "population-grid.json", keys: ["grid"], about: t => t`Residenti al censimento 2021 in quadrati di un chilometro di lato` },
      { file: "income-map.json", keys: ["income"], about: t => t`Redditi e stipendi dichiarati in ogni comune` },
      { file: "income-map.json", keys: ["borders"], about: t => t`Confini dei comuni, per disegnare i redditi sulla mappa` }
    ]
  },
  {
    href: "/italiani-nel-mondo",
    page: "abroad",
    uses: [
      {
        file: "italians-abroad.json",
        keys: ["abroad"],
        about: t => t`Cittadini italiani all’estero per paese e per regione italiana, nati in Italia e all’estero, partiti e tornati`
      },
      { file: "italians-abroad.json", keys: ["graduates"], about: t => t`Laureati fra chi parte` },
      { file: "italians-abroad.json", keys: ["residentGraduates"], about: t => t`Laureati fra gli italiani che vivono in Italia` },
      { file: "italians-abroad.json", keys: ["places"], about: t => t`Il punto di ogni paese sulla carta` },
      { file: "world-shapes.json", keys: ["shapes"], about: t => t`Confini dei paesi, per disegnare il rilievo` }
    ]
  },
  {
    href: "/europa",
    page: "europe",
    uses: [
      {
        file: "europe.json",
        keys: ["spending_PC_GDP"],
        about: t => t`Spesa delle amministrazioni pubbliche in % del PIL, in totale e per funzione, nei 27 paesi e nell’UE-27`
      }
    ]
  },
  {
    href: "/lavoro",
    page: "labour",
    uses: [
      { file: "come-va.json", keys: ["employmentRate"], about: t => t`Tasso di occupazione da 15 a 64 anni, per trimestre, Italia e UE-27, donne e uomini` },
      {
        file: "pensions.json",
        buildOnly: true,
        keys: ["employed"],
        about: t => t`Occupati da 15 a 64 anni in Italia, media annua (somma dei quattro dati trimestrali divisa per quattro)`
      },
      {
        file: "come-va.json",
        keys: ["activityRate"],
        about: t => t`Tasso di attività da 15 a 64 anni (chi lavora, oppure cerca lavoro ed è disponibile), per distinguere disoccupati e inattivi`
      },
      {
        file: "inactivity.json",
        buildOnly: true,
        keys: ["reasons"],
        about: t => t`Persone inattive da 15 a 64 anni in Italia per motivo dichiarato, donne e uomini`
      },
      { file: "inactivity.json", buildOnly: true, keys: ["unemploymentRate"], about: t => t`Tasso di disoccupazione da 15 a 74 anni in Italia, per trimestre` }
    ]
  },
  {
    href: "/crescita",
    page: "growth",
    uses: [
      { file: "come-va.json", keys: ["gdp"], about: t => t`PIL in volume, indice 2015 = 100, per trimestre, nei 27 paesi e nell’UE-27` },
      { file: "growth-rates.json", keys: ["perPerson"], about: t => t`PIL per abitante, tolti gli aumenti dei prezzi, per anno, nei 27 paesi e nell’UE-27` },
      { file: "growth-rates.json", keys: ["perHour"], about: t => t`Prodotto per ora lavorata, tolti gli aumenti dei prezzi, per anno, Italia e UE-27` },
      { file: "come-va.json", keys: ["governments"], about: t => t`Inizio e fine di ogni governo, per i periodi dei governi` }
    ]
  },
  {
    href: "/pressione-fiscale",
    page: "taxBurden",
    uses: [
      { file: "come-va.json", keys: ["taxes"], about: t => t`Tasse e contributi sociali in % del PIL, nei 27 paesi e nell’UE-27` },
      {
        file: "come-va.json",
        keys: ["corporateTaxes"],
        about: t => t`Imposte sui redditi delle società in % del PIL: Italia, Germania, Francia, Spagna, UE-27`
      },
      {
        file: "tax-items.json",
        keys: ["total", "contributions", "personal", "vat", "corporate"],
        about: t => t`Contributi, imposte sui redditi delle persone e delle società, IVA e totale in % del PIL, Italia e UE-27`
      },
      { file: "come-va.json", keys: ["governments"], about: t => t`Inizio e fine di ogni governo, per i periodi dei governi` }
    ]
  },
  {
    href: "/le-mie-tasse",
    page: "taxes",
    uses: [{ file: "irpef.json", keys: ["classes"], about: t => t`IRPEF dichiarata per classe di reddito: contribuenti, reddito e imposta netta` }]
  },
  {
    href: "/viaggio-di-un-euro",
    page: "journey",
    uses: [
      {
        file: "euro-journey.json",
        keys: ["earnings"],
        about: t => t`Dal costo del lavoro allo stipendio netto del lavoratore single con lo stipendio medio: contributi e imposta sul reddito`
      },
      {
        file: "euro-journey.json",
        keys: ["taxes"],
        about: t => t`Gettito annuo di IVA e accise nei conti nazionali, per la parte di tasse nel carrello stimata dal portale`
      },
      { file: "euro-journey.json", keys: ["consumption"], about: t => t`Spesa per consumi delle famiglie, l’altra metà della stessa stima` },
      {
        file: "euro-journey.json",
        keys: ["spending"],
        about: t => t`Spesa di tutte le amministrazioni pubbliche per funzione, riportata a 100 euro`
      },
      { file: "euro-journey.json", keys: ["countries"], about: t => t`Lo stesso lavoratore single con lo stipendio medio negli altri paesi dell’UE` },
      { file: "euro-journey.json", keys: ["oilBulletin"], about: t => t`Prezzo della benzina in Italia con e senza tasse, settimana per settimana` },
      { file: "euro-journey.json", keys: ["vatStandard", "vatReduced", "vatSuperReduced"], about: t => t`Aliquote IVA ordinaria, ridotta e minima` },
      { file: "euro-journey.json", keys: ["petrolVat"], about: t => t`La benzina paga l’aliquota IVA ordinaria` },
      { file: "euro-journey.json", keys: ["vatOnExcise"], about: t => t`L’IVA si calcola su un prezzo che comprende l’accisa` }
    ]
  },
  {
    href: "/redditi",
    page: "income",
    uses: [
      { file: "income.json", keys: ["distribution"], about: t => t`Contribuenti per classe di reddito complessivo dichiarato` },
      { file: "income.json", keys: ["ageTotals"], about: t => t`Contribuenti e reddito complessivo per classe di età` },
      { file: "irpef.json", keys: ["classes"], about: t => t`Contribuenti di tutte le età per classe di reddito, per contare chi supera una soglia` }
    ]
  },
  {
    href: "/ricchezza",
    page: "wealth",
    uses: [
      {
        file: "wealth.json",
        keys: ["file"],
        about: t => t`Patrimonio netto delle famiglie, distribuzione e soglie per trimestre; statistiche sperimentali`
      },
      { file: "inflation.json", keys: ["nic"], about: t => t`Indice dei prezzi per confrontare il patrimonio al netto dell’inflazione: calcolo del portale` }
    ]
  },
  {
    href: "/risparmi",
    page: "savings",
    uses: [
      {
        file: "wealth.json",
        keys: ["file"],
        about: t => t`Depositi, attività per voce e patrimonio netto per famiglia, di tutte le famiglie e per gruppo; statistiche sperimentali`
      },
      { file: "inflation.json", keys: ["nic"], about: t => t`Indice dei prezzi per confrontare i depositi al netto dell’inflazione: calcolo del portale` }
    ]
  },
  {
    href: "/risparmio-e-debito",
    page: "savingsDebt",
    uses: [
      {
        file: "savings-debt.json",
        keys: ["balances", "gdp"],
        about: t => t`Quanto ogni settore presta o prende in prestito in un anno, Italia e area dell’euro, e il PIL`
      },
      { file: "savings-debt.json", keys: ["saving", "debt"], about: t => t`Risparmio lordo e debito pubblico dei paesi UE` },
      { file: "savings-debt.json", keys: ["householdRate"], about: t => t`Risparmio delle famiglie ogni 100 euro di reddito, paesi UE` },
      { file: "savings-debt.json", keys: ["householdBonds"], about: t => t`Titoli di Stato italiani in mano alle famiglie, dal 2012` },
      {
        file: "savings-debt.json",
        keys: ["budget", "consumerPrices"],
        about: t => t`Reddito e spese delle famiglie italiane, e i prezzi di quello che comprano`
      },
      { file: "savings-debt.json", keys: ["interest"], about: t => t`Interessi sul debito ogni 100 euro di PIL, Italia e UE` },
      { file: "savings-debt.json", keys: ["households"], about: t => t`Attività finanziarie delle famiglie per voce, Italia e area dell’euro` },
      { file: "debt.json", keys: DEBT_HOLDERS, about: t => t`Chi detiene il debito italiano` },
      { file: "debt.json", buildOnly: true, keys: ["interestPaid"], about: t => t`Interessi sul debito di tutte le amministrazioni pubbliche in un anno` },
      {
        file: "public-spending.json",
        buildOnly: true,
        keys: ["health", "school"],
        about: t => t`Spesa pubblica per sanità e istruzione, accanto agli interessi`
      }
    ]
  },
  {
    href: "/comuni",
    page: "comuni",
    uses: [
      { file: "comuni.json", keys: ["payments"], about: t => t`Pagamenti dei comuni, titoli 1 e 2, per voce e macroaggregato; dal 2017 per anno` },
      { file: "comuni.json", keys: ["receipts"], about: t => t`Incassi dei comuni, titoli 0, 1, 2, 3, 4 e 6, divisi dal portale per fonte` },
      {
        file: "comuni.json",
        keys: ["residents", "registry"],
        about: t => t`Elenco dei comuni e residenti al 1° gennaio, per gli euro per residente calcolati dal portale`
      },
      { file: "comuni.json", keys: ["borders"], about: t => t`Confini dei comuni, per sapere chi confina con chi e per la mappa` },
      { file: "comuni.json", keys: ["population"], about: t => t`Residenti in Italia al 1° gennaio, per la serie per residente` },
      { file: "comuni-elenco.json", keys: ["payments"], about: t => t`Pagamenti di ogni comune, per la ricerca e il confronto fra i comuni` },
      { file: "comuni-elenco.json", keys: ["residents"], about: t => t`Residenti di ogni comune, per la ricerca e il confronto fra i comuni` },
      { file: "inflation.json", keys: ["nic"], about: t => t`Indice dei prezzi per confrontare gli anni al netto dell’inflazione: calcolo del portale` }
    ]
  },
  {
    href: "/disuguaglianza",
    page: "inequality",
    uses: [
      { file: "inequality.json", keys: ["ratio"], about: t => t`Rapporto S80/S20 del reddito disponibile, nei 27 paesi e nell’UE-27` },
      { file: "inequality.json", keys: ["shares"], about: t => t`Parte del reddito di ogni quinto della popolazione, Italia` },
      { file: "inequality.json", keys: ["meanIncome"], about: t => t`Reddito disponibile medio, Italia, per le medie dei quinti stimate dal portale` },
      { file: "inequality.json", keys: ["poverty"], about: t => t`Persone a rischio di povertà (sotto il 60% del reddito mediano), Italia e UE-27` },
      { file: "inequality.json", keys: ["threshold"], about: t => t`Soglia di rischio di povertà in euro l’anno, per tipo di famiglia` }
    ]
  }
];

// Una riga della mappa: una pagina, una fonte, i codici dei dataset, che cosa misurano, il file.
export interface SourceRow {
  readonly href: string;
  readonly family: SourceFamily;
  readonly codes: readonly string[];
  // Un collegamento per riferimento; per le serie BDAP annuali basta il file dell’ultimo anno.
  readonly links: readonly SourceEntry[];
  // Il primo e l'ultimo anno dei rendiconti BDAP (un file per anno); null per gli altri.
  readonly years: readonly [number, number] | null;
  // Gli anni più recenti dei dataset della riga, in ordine; vuoto per norme, governi e confini.
  readonly latest: readonly number[];
  readonly url: string;
  readonly about: string;
  readonly file: SnapshotFile;
}

function distinctYears(years: readonly (number | null)[]): readonly number[] {
  return [...new Set(years.filter(year => year !== null))].sort((a, b) => a - b);
}

function rowOf(t: Translate, href: string, use: SourceUse, data: SourceSnapshots): SourceRow {
  const entries = sourceEntries(t, use.file, data);
  const picked = use.keys.flatMap(key => {
    const found = entries.filter(entry => entry.key === key);
    if (!found.length) throw new PortalError(`${use.file}: il dataset «${key}» che la mappa delle fonti assegna a ${href} non c'è più nello snapshot`);
    return found;
  });
  const family = picked[0]?.family;
  if (family === undefined || picked.some(entry => entry.family !== family))
    throw new PortalError(`${use.file}: una riga della mappa per ${href} mescola fonti diverse`);
  const years = picked.flatMap(entry => (entry.year === null ? [] : [entry.year]));
  const last = picked.reduce((latest, entry) => ((entry.year ?? 0) >= (latest.year ?? 0) ? entry : latest));
  return {
    href,
    family,
    codes: [...new Set(picked.map(entry => entry.code))],
    links: picked.filter(
      (entry, index) =>
        !picked.some(other => other.code === entry.code && (other.year ?? 0) > (entry.year ?? 0)) &&
        picked.findIndex(other => other.code === entry.code && other.url === entry.url) === index
    ),
    years: years.length ? [Math.min(...years), Math.max(...years)] : null,
    latest: distinctYears(use.keys.map(key => sourceYear(data, use.file, key))),
    url: last.url,
    about: use.about(t),
    file: use.file
  };
}

export function sourceRows(t: Translate, data: SourceSnapshots): readonly SourceRow[] {
  return SOURCE_PAGES.flatMap(page => page.uses.map(use => rowOf(t, page.href, use, data)));
}

// Il nome e la domanda di una pagina, dal registro NAV_LINKS, e il suo indirizzo nella lingua della pagina.
export interface SourcePageName {
  readonly href: string;
  readonly label: string;
  readonly question: string;
}

export interface SourcesInput {
  readonly t: Translate;
  readonly locale: string;
  readonly pages: readonly SourcePageName[];
  readonly localHref: (path: string) => string;
  readonly data: SourceSnapshots;
}

// I blocchi che scripts/build-sources.ts scrive nella pagina, fra i segnaposto con lo stesso nome.
export type SourcesBlock = "lead" | "figure" | "matrix" | "families" | "map" | "files";

const ARROW = `&nbsp;<span aria-hidden="true">↗</span>`;

function outLink(url: string, text: string): string {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${text}${ARROW}</a>`;
}

function pageName(input: SourcesInput, href: string): SourcePageName {
  const page = input.pages.find(item => item.href === href);
  if (page === undefined) throw new PortalError(`${href}: pagina della mappa delle fonti assente da NAV_LINKS`);
  return page;
}

function pageLink(input: SourcesInput, href: string): string {
  return `<a href="${escapeHtml(input.localHref(href))}">${escapeHtml(pageName(input, href).label)}</a>`;
}

function day(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(iso));
}

function familiesUsed(rows: readonly SourceRow[]): readonly SourceFamily[] {
  return SOURCE_FAMILIES.filter(family => rows.some(row => row.family === family));
}

// Quante pagine e quante fonti di dati (le norme e l'elenco dei governi non sono dati).
export function sourcesCounts(t: Translate, rows: readonly SourceRow[]): { readonly pages: number; readonly sources: number } {
  return {
    pages: new Set(rows.map(row => row.href)).size,
    sources: familiesUsed(rows).filter(family => sourceFamily(t, family).data).length
  };
}

// La frase d'apertura: quante pagine, quante fonti di dati, e le tre che si confondono più spesso.
export function sourcesLead(t: Translate, rows: readonly SourceRow[]): string {
  const { pages, sources } = sourcesCounts(t, rows);
  return t`Le ${pages} pagine di dati usano ${sources} fonti ufficiali: il bilancio dello Stato viene dal Ministero dell’Economia (MEF), debito e confronti europei da Eurostat, la ricchezza delle famiglie dalla Banca d’Italia.`;
}

// Fino a che anno arrivano i dati, quando i dataset di una pagina o di una fonte si fermano ad anni
// diversi: fino a tre anni si scrivono tutti, di più il primo e l'ultimo. Non è la data di lettura, che
// sta accanto ai file.
function latestText(t: Translate, rows: readonly SourceRow[]): string | null {
  const years = distinctYears(rows.flatMap(row => row.latest));
  const first = years[0];
  const last = years.at(-1);
  if (first === undefined || last === undefined) return null;
  if (first === last) return t`Dati più recenti: ${last}`;
  if (years.length <= 3) return t`Dati più recenti: ${years.slice(0, -1).join(", ")} e ${last}`;
  return t`Dati più recenti: dal ${first} al ${last}, a seconda della pagina`;
}

// Chi pubblica i dati: una riga per fonte, con chi è, che cosa dà e fino a che anno; in fondo i due
// riferimenti (governi e norme), che spiegano i punti vuoti della tabella. Le pagine che la
// usano le dice già la tabella di punti qui sopra: ripeterle era la cosa che i lettori non si
// aspettavano (lettura alla cieca del 22 dicembre 2026).
function familiesMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  const { t } = input;
  return familiesUsed(rows)
    .map(family => {
      const info = sourceFamily(t, family);
      const latest = latestText(
        t,
        rows.filter(row => row.family === family)
      );
      return `<tr><th scope="row">${outLink(info.url, escapeHtml(info.name))}<small>${escapeHtml(info.who)}</small></th><td>${escapeHtml(info.covers)}${latest === null ? "" : `<small>${escapeHtml(latest)}</small>`}</td></tr>`;
    })
    .join("");
}

// La cifra della prima domanda: la fonte che regge più pagine, dalla riga in fondo alla tabella di punti.
function topSource(t: Translate, rows: readonly SourceRow[]): string {
  const { pages } = sourcesCounts(t, rows);
  const ranked = familiesUsed(rows)
    .filter(family => sourceFamily(t, family).data)
    .map(family => ({ family, used: new Set(rows.filter(row => row.family === family).map(row => row.href)).size }))
    .sort((a, b) => b.used - a.used);
  const top = ranked[0];
  if (top === undefined) throw new PortalError("La mappa delle fonti non ha nessuna fonte di dati");
  return t`${sourceFamily(t, top.family).name}, in ${top.used} pagine su ${pages}`;
}

function codesMarkup(row: SourceRow): string {
  // Un codice (gov_10dd_edpt1, RND_SAL_CRU_ESERC_001) si scrive come codice; un nome ufficiale con gli
  // spazi (la norma, la pubblicazione MEF) resta testo.
  const codes = row.links
    .map(entry => outLink(entry.url, /\s/.test(entry.code) ? escapeHtml(entry.code) : `<code>${escapeHtml(entry.code)}</code>`))
    .join(", ");
  return row.years === null ? codes : `${codes}, ${row.years[0]}-${row.years[1]}`;
}

// L'ancora di una pagina. Le pagine scritte tutte nell'HTML hanno la stessa chiave («static»): lì vale l'indirizzo.
function pageAnchor({ page, href }: SourcePageSpec): string {
  return page === "static" ? href.slice(1) : page;
}

// Pagina per pagina: una riga chiusa per pagina, con il nome e l'anno dei dati; aperta, i dataset, che
// cosa misurano e il file. È la strada di chi arriva da un grafico (revisione grafica del 14 dicembre
// 2026) e la risposta a «Come posso controllarli?»: la tabella di punti in cima porta a ognuna con
// #fonte-<pagina>, che la apre.
function mapMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  const { t } = input;
  return SOURCE_PAGES.map(spec => {
    const page = pageName(input, spec.href);
    const own = rows.filter(row => row.href === spec.href);
    const latest = latestText(t, own);
    const items = own
      .map(
        row =>
          `<li><p>${escapeHtml(row.about)}</p><p class="sources-map-meta">${escapeHtml(sourceFamily(t, row.family).name)}: ${codesMarkup(row)} · ${t`file`} <a href="/data/${row.file}">${row.file}</a></p></li>`
      )
      .join("");
    return `<details class="sources-page" id="fonte-${pageAnchor(spec)}"><summary><b>${escapeHtml(page.label)}</b>${latest === null ? "" : `<span>${escapeHtml(latest)}</span>`}</summary><div class="sources-page-body"><p>${pageLink(input, spec.href)}: ${escapeHtml(page.question)}</p><ul>${items}</ul></div></details>`;
  }).join("");
}

// Le pagine e le fonti in una tabella di punti: una riga per pagina, una colonna per fonte, un punto
// dove la pagina usa la fonte. Le otto fonti di dati vengono prima, staccate dai due riferimenti
// (governi e norme), che non danno numeri; in fondo, quante pagine usa ogni fonte. Si legge senza
// testo che Eurostat regge quasi tutto e che ogni altra fonte serve una o due pagine.
function matrixMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  const { t } = input;
  const families = familiesUsed(rows);
  const data = families.filter(family => sourceFamily(t, family).data);
  const references = families.filter(family => !sourceFamily(t, family).data);
  const columns = [...data, ...references];
  const kind = (family: SourceFamily): string => (sourceFamily(t, family).data ? "is-data" : "is-reference");
  const head = columns.map(family => `<th scope="col" class="${kind(family)}"><span>${escapeHtml(sourceFamily(t, family).short)}</span></th>`).join("");
  const body = SOURCE_PAGES.map(spec => {
    const used = new Set(rows.filter(row => row.href === spec.href).map(row => row.family));
    const cells = columns
      .map(family =>
        used.has(family)
          ? `<td class="${kind(family)} is-used"><span class="visually-hidden">${escapeHtml(t`sì`)}</span></td>`
          : `<td class="${kind(family)}"><span class="visually-hidden">${escapeHtml(t`no`)}</span></td>`
      )
      .join("");
    return `<tr><th scope="row"><a href="#fonte-${pageAnchor(spec)}">${escapeHtml(pageName(input, spec.href).label)}</a></th>${cells}</tr>`;
  }).join("");
  const totals = columns
    .map(family => `<td class="${kind(family)}">${new Set(rows.filter(row => row.family === family).map(row => row.href)).size}</td>`)
    .join("");
  return `<table class="source-matrix" aria-label="${escapeHtml(t`Quali fonti usa ogni pagina`)}"><thead><tr><td><span class="visually-hidden">${escapeHtml(t`Pagina`)}</span></td><th scope="colgroup" colspan="${data.length}" class="is-data">${escapeHtml(t`Fonti di dati`)}</th><th scope="colgroup" colspan="${references.length}" class="is-reference">${escapeHtml(t`Riferimenti`)}</th></tr><tr><th scope="col"><span class="visually-hidden">${escapeHtml(t`Pagina`)}</span></th>${head}</tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">${escapeHtml(t`Pagine`)}</th>${totals}</tr></tfoot></table>`;
}

// Quando il portale ha letto il file e, dove la fonte lo dichiara, quando la fonte l'ha pubblicato.
function fileDates(input: SourcesInput, file: SnapshotFile): string {
  const { t, locale, data } = input;
  switch (file) {
    case "inflation.json":
      return t`Serie curata a mano dal portale sui dati ISTAT, fino al ${data[file].latestYear}.`;
    case "income.json":
    case "irpef.json":
      return t`Letto il ${day(locale, data[file].fetchedAt)}; pubblicato dalla fonte il ${day(locale, data[file].sourceUpdatedAt)}.`;
    case "state-account.json": {
      const read = t`Letto il ${day(locale, data[file].source.retrievedAt)}.`;
      return data[file].series.some(row => Object.keys(row.deepDetailsUnavailable ?? {}).length > 0)
        ? `${read} ${t`Alcuni dettagli non sono disponibili perché il file MEF contiene importi mancanti. I totali pubblicati restano disponibili; le lacune sono indicate nel file del portale e non valgono zero.`}`
        : read;
    }
    case "execution.json":
    case "debt.json":
    case "europe-debt.json":
    case "europe.json":
    case "come-va.json":
    case "pensions.json":
    case "population-grid.json":
    case "italians-abroad.json":
    case "world-shapes.json":
    case "income-map.json":
    case "territorial-accounts.json":
    case "euro-journey.json":
    case "wealth.json":
    case "inequality.json":
    case "savings-debt.json":
    case "comuni.json":
    case "wages.json":
    case "public-spending.json":
    case "tax-items.json":
    case "growth-rates.json":
    case "inactivity.json":
    case "speed-cameras.json":
      return t`Letto il ${day(locale, data[file].source.retrievedAt)}.`;
    case "comuni-elenco.json":
    case "comuni-transfers.json":
      return t`Letto il ${day(locale, data[file].retrievedAt)}.`;
    default:
      return assertNever(file, "Snapshot nella mappa delle fonti");
  }
}

function filesMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  const { t } = input;
  const files = [...new Set(rows.map(row => row.file))];
  return files
    .map(file => {
      const own = rows.filter(row => row.file === file);
      const families = [...new Set(own.map(row => row.family))].map(family => {
        const info = sourceFamily(t, family);
        return outLink(info.url, escapeHtml(info.name));
      });
      const pages = [...new Set(own.map(row => row.href))].map(href => pageLink(input, href));
      return `<tr><th scope="row"><a href="/data/${file}">${file}</a></th><td>${families.join(" · ")}<small>${escapeHtml(fileDates(input, file))} ${t`Pagine:`} ${pages.join(" · ")}</small></td></tr>`;
    })
    .join("");
}

export function sourcesMarkup(input: SourcesInput): Readonly<Record<SourcesBlock, string>> {
  const { t } = input;
  const rows = sourceRows(t, input.data);
  return {
    lead: escapeHtml(sourcesLead(t, rows)),
    figure: escapeHtml(topSource(t, rows)),
    matrix: matrixMarkup(input, rows),
    families: familiesMarkup(input, rows),
    map: mapMarkup(input, rows),
    files: filesMarkup(input, rows)
  };
}
