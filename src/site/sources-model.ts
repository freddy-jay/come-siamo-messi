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
import { escapeHtml } from "./text.ts";
import type {
  ComeVaSnapshot,
  DebtSnapshot,
  EuroJourneySnapshot,
  EuropeDebtSnapshot,
  EuropeWireSnapshot,
  ExecutionSnapshot,
  IncomeSnapshot,
  InequalitySnapshot,
  BenefitsSnapshot,
  InflationSnapshot,
  IrpefSnapshot,
  PensionsSnapshot,
  StateAccountSnapshot,
  TerritorialAccountsSnapshot,
  Translate,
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
  readonly "territorial-accounts.json": TerritorialAccountsSnapshot;
  readonly "irpef.json": IrpefSnapshot;
  readonly "euro-journey.json": EuroJourneySnapshot;
  readonly "income.json": IncomeSnapshot;
  readonly "wealth.json": WealthSnapshot;
  readonly "inequality.json": InequalitySnapshot;
  readonly "agevolazioni.json": BenefitsSnapshot;
}

export type SnapshotFile = keyof SourceSnapshots;

// Le fonti, in famiglie. Le prime sette danno dati; le ultime due sono riferimenti che alcune pagine
// citano (le norme dell'IVA, le date dei governi), non numeri.
export type SourceFamily =
  "bdap" | "eurostat" | "bancaditalia" | "finanze" | "taxExpenditures" | "cpt" | "oilBulletin" | "istat" | "governments" | "laws" | "revenueAgency";

export const SOURCE_FAMILIES = [
  "bdap",
  "eurostat",
  "bancaditalia",
  "finanze",
  "taxExpenditures",
  "cpt",
  "oilBulletin",
  "istat",
  "governments",
  "laws",
  "revenueAgency"
] as const satisfies readonly SourceFamily[];

interface FamilyInfo {
  readonly name: string;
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
        covers: t`Il bilancio dello Stato: previsioni definitive, pagamenti e riscossioni`,
        url: "https://bdap-opendata.rgs.mef.gov.it/",
        data: true
      };
    case "eurostat":
      return {
        name: t`Eurostat`,
        covers: t`Debito, crescita, lavoro, tasse, pensioni, disuguaglianza e spesa dei paesi UE; stipendi, consumi e abitanti`,
        url: "https://ec.europa.eu/eurostat/databrowser/",
        data: true
      };
    case "bancaditalia":
      return {
        name: t`Banca d’Italia`,
        covers: t`La ricchezza delle famiglie`,
        url: "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html",
        data: true
      };
    case "finanze":
      return {
        name: t`MEF · Dipartimento delle Finanze`,
        covers: t`Redditi e IRPEF dichiarati`,
        url: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes",
        data: true
      };
    case "taxExpenditures":
      return {
        name: t`MEF · Rapporto annuale sulle spese fiscali`,
        covers: t`Quante sono le agevolazioni fiscali e quanto costano allo Stato`,
        url: "https://www.mef.gov.it/ministero/commissioni/red_spe_fis/index.html",
        data: true
      };
    case "cpt":
      return {
        name: t`Conti Pubblici Territoriali · Presidenza del Consiglio`,
        covers: t`Entrate e spese pubbliche attribuite alle regioni`,
        url: "https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/",
        data: true
      };
    case "oilBulletin":
      return {
        name: t`Commissione europea · Bollettino petrolifero settimanale`,
        covers: t`Il prezzo della benzina, con e senza tasse`,
        url: "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en",
        data: true
      };
    case "istat":
      return {
        name: t`ISTAT`,
        covers: t`I prezzi al consumo, per «Rivalutato a oggi»`,
        url: "https://www.istat.it/tavole-di-dati/prezzi-al-consumo-dati/",
        data: true
      };
    case "governments":
      return {
        name: t`Presidenza del Consiglio · i governi`,
        covers: t`Inizio e fine dei governi`,
        url: "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/CessatiIncarico/index.html",
        data: false
      };
    case "laws":
      return {
        name: t`Normattiva ed EUR-Lex · le norme`,
        covers: t`Le regole su IVA, accise e agevolazioni fiscali`,
        url: "https://www.normattiva.it/",
        data: false
      };
    case "revenueAgency":
      return {
        name: t`Agenzia delle Entrate · guide e istruzioni`,
        covers: t`Come si chiedono le agevolazioni fiscali`,
        url: "https://www.agenziaentrate.gov.it/portale/",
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
    case "debt.json":
    case "pensions.json":
    case "inequality.json":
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
    case "wealth.json": {
      const source = data[file].source;
      return [{ key: "file", family: "bancaditalia", code: afterDot(source.label), url: source.fileUrl, year: null }];
    }
    case "agevolazioni.json": {
      const snapshot = data[file];
      const report = snapshot.report;
      // Le norme e le guide restano col nome italiano: sono i titoli ufficiali, non testo del portale.
      const unique = (items: readonly { readonly label: { readonly it: string }; readonly url: string }[]): typeof items =>
        items.filter((item, index) => items.findIndex(other => other.url === item.url) === index);
      return [
        { key: "report", family: "taxExpenditures", code: t`Rapporto annuale sulle spese fiscali ${report.edition}`, url: report.source.url, year: null },
        ...unique(snapshot.measures.map(measure => measure.law)).map(law => ({
          key: "laws",
          family: "laws" as const,
          code: law.label.it,
          url: law.url,
          year: null
        })),
        ...unique(snapshot.measures.map(measure => measure.guide)).map(guide => ({
          key: "guides",
          family: "revenueAgency" as const,
          code: guide.label.it,
          url: guide.url,
          year: null
        }))
      ];
    }
    default:
      return assertNever(file, "Snapshot nella mappa delle fonti");
  }
}

// Quello che una pagina prende da un file: le chiavi dei dataset e che cosa misurano, con le parole
// del portale. Una riga della mappa per ognuno.
interface SourceUse {
  readonly file: SnapshotFile;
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
      { file: "inflation.json", keys: ["nic"], about: t => t`Indice dei prezzi per «Rivalutato a oggi»: la rivalutazione è un calcolo del portale` }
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
      { file: "europe-debt.json", keys: ["populationJanuary"], about: t => t`Abitanti al 1° gennaio, per il debito per abitante calcolato dal portale` }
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
      }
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
        file: "come-va.json",
        keys: ["activityRate"],
        about: t => t`Tasso di attività da 15 a 64 anni (chi lavora, oppure cerca lavoro ed è disponibile), per distinguere disoccupati e inattivi`
      }
    ]
  },
  {
    href: "/crescita",
    page: "growth",
    uses: [
      { file: "come-va.json", keys: ["gdp"], about: t => t`PIL in volume, indice 2015 = 100, per trimestre, nei 27 paesi e nell’UE-27` },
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
      { file: "income.json", keys: ["ageTotals"], about: t => t`Contribuenti e reddito complessivo per classe di età` }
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
    href: "/disuguaglianza",
    page: "inequality",
    uses: [
      { file: "inequality.json", keys: ["ratio"], about: t => t`Rapporto S80/S20 del reddito disponibile, nei 27 paesi e nell’UE-27` },
      { file: "inequality.json", keys: ["shares"], about: t => t`Parte del reddito di ogni quinto della popolazione, Italia` },
      { file: "inequality.json", keys: ["meanIncome"], about: t => t`Reddito disponibile medio, Italia, per le medie dei quinti stimate dal portale` },
      { file: "inequality.json", keys: ["poverty"], about: t => t`Persone a rischio di povertà (sotto il 60% del reddito mediano), Italia e UE-27` },
      { file: "inequality.json", keys: ["threshold"], about: t => t`Soglia di rischio di povertà in euro l’anno, per tipo di famiglia` }
    ]
  },
  {
    href: "/agevolazioni",
    page: "benefits",
    uses: [
      { file: "agevolazioni.json", keys: ["report"], about: t => t`Quante agevolazioni fiscali ci sono, quanto costano e quante volte si usano` },
      { file: "agevolazioni.json", keys: ["laws"], about: t => t`Requisiti e importi delle agevolazioni, riletti dal portale sui testi in vigore` },
      { file: "agevolazioni.json", keys: ["guides"], about: t => t`Come si chiedono: canali, documenti e scadenze` }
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
  readonly url: string;
  readonly about: string;
  readonly file: SnapshotFile;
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
export type SourcesBlock = "lead" | "figure" | "families" | "map" | "files";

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
  return t`Le ${pages} pagine di dati del sito usano ${sources} fonti ufficiali: il bilancio dello Stato viene dal MEF (BDAP), il debito pubblico e i confronti europei da Eurostat, la ricchezza delle famiglie dalla Banca d’Italia.`;
}

function familiesMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  return familiesUsed(rows)
    .map(family => {
      const info = sourceFamily(input.t, family);
      const pages = [...new Set(rows.filter(row => row.family === family).map(row => row.href))];
      return `<tr><th scope="row">${outLink(info.url, escapeHtml(info.name))}<small>${escapeHtml(info.covers)}</small></th><td>${pages.map(href => pageLink(input, href)).join(" · ")}</td></tr>`;
    })
    .join("");
}

function codesMarkup(row: SourceRow): string {
  // Un codice (gov_10dd_edpt1, RND_SAL_CRU_ESERC_001) si scrive come codice; un nome ufficiale con gli
  // spazi (la norma, la pubblicazione MEF) resta testo.
  const codes = row.links
    .map(entry => outLink(entry.url, /\s/.test(entry.code) ? escapeHtml(entry.code) : `<code>${escapeHtml(entry.code)}</code>`))
    .join(", ");
  return row.years === null ? codes : `${codes}, ${row.years[0]}-${row.years[1]}`;
}

function mapMarkup(input: SourcesInput, rows: readonly SourceRow[]): string {
  const { t } = input;
  return SOURCE_PAGES.map(spec => {
    const page = pageName(input, spec.href);
    const items = rows
      .filter(row => row.href === spec.href)
      .map(
        row =>
          `<li><p>${escapeHtml(row.about)}</p><p class="sources-map-meta">${escapeHtml(sourceFamily(t, row.family).name)}: ${codesMarkup(row)} · ${t`file`} <a href="/data/${row.file}">${row.file}</a></p></li>`
      )
      .join("");
    return `<div><dt>${pageLink(input, spec.href)}<span>${escapeHtml(page.question)}</span></dt><dd><ul>${items}</ul></dd></div>`;
  }).join("");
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
    case "territorial-accounts.json":
    case "euro-journey.json":
    case "wealth.json":
    case "inequality.json":
      return t`Letto il ${day(locale, data[file].source.retrievedAt)}.`;
    case "agevolazioni.json":
      return t`Regole curate a mano dal portale sui testi ufficiali, rilette il ${day(locale, data[file].checkedOn)}; Rapporto sulle spese fiscali ${data[file].report.edition}.`;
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
  const { pages, sources } = sourcesCounts(t, rows);
  return {
    lead: escapeHtml(sourcesLead(t, rows)),
    figure: escapeHtml(t`${sources} fonti → ${pages} pagine`),
    families: familiesMarkup(input, rows),
    map: mapMarkup(input, rows),
    files: filesMarkup(input, rows)
  };
}
