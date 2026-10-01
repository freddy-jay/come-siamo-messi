// Le voci del bilancio dello Stato: i nomi ufficiali riscritti in italiano corrente
// (missioni, categorie economiche, macroaggregati) e le somme prese dai capitoli del
// rendiconto. Il nome ufficiale resta sempre raggiungibile accanto a quello riscritto.

import type { AccountDeepDetails, AccountDetailItem, AccountDetails, BudgetExecutionYear, RevenueCollectionYear, StateAccountRow } from "../types.ts";
import { tidyLabel } from "./format.ts";
import { t } from "./i18n.ts";

// I due gruppi di spesa del rendiconto: le missioni si sommano su entrambi.
const SPENDING_GROUPS = ["currentSpending", "capitalSpending"] as const;

type SpendingGroup = (typeof SPENDING_GROUPS)[number];

// Il secondo e il primo livello di dettaglio di un anno, letti in modo tollerante.
// isStateAccountSnapshot controlla lo snapshot, non riga per riga: un anno che pubblica
// solo una parte del dettaglio esiste, e Object.values(undefined) farebbe saltare tutta
// la pagina. Qui il gruppo che manca vale "nessuna voce", non zero euro: chi chiama
// lascia fuori la voce invece di stamparne una vuota. Il parametro è volutamente più
// largo del tipo dichiarato, così il ripiego resta lecito senza asserzioni di tipo.
function deepGroupItems(deepDetails: Partial<AccountDeepDetails> | undefined, group: SpendingGroup): Readonly<Record<string, readonly AccountDetailItem[]>> {
  return deepDetails?.[group] ?? {};
}

function detailGroupItems(details: Partial<AccountDetails> | undefined, group: SpendingGroup): readonly AccountDetailItem[] {
  return details?.[group] ?? [];
}

// Una missione di spesa con il suo codice del rendiconto e il totale dell'anno.
export interface MissionTotal {
  readonly code: string;
  readonly label: string;
  readonly value: number;
}

// La chiave della mappa è "codice|nome ufficiale", come nell'originale: il nome viaggia
// insieme al codice, così ogni voce esce con il nome del rendiconto da cui è stata presa.
// Codice e nome restano campi a sé nella mappa: rileggerli spezzando la chiave li
// perderebbe se un nome del rendiconto contenesse a sua volta una barra verticale.
const MISSION_KEY_SEPARATOR = "|";

export function stateMissions(row: StateAccountRow): MissionTotal[] {
  const missions = new Map<string, MissionTotal>();
  for (const group of SPENDING_GROUPS) {
    for (const items of Object.values(deepGroupItems(row.deepDetails, group))) {
      for (const item of items) {
        const key = `${item.code}${MISSION_KEY_SEPARATOR}${item.label}`;
        missions.set(key, { code: item.code, label: item.label, value: (missions.get(key)?.value ?? 0) + item.value });
      }
    }
  }
  return [...missions.values()].filter(item => item.value > 0).sort((a, b) => b.value - a.value);
}

// I nomi ufficiali delle missioni sono scritti per la contabilità pubblica
// ("Relazioni finanziarie con le autonomie territoriali"), non per chi legge lo
// scontrino. Qui ognuna ha un nome in italiano corrente; il nome ufficiale resta
// visibile quando si apre la voce, così la riga del rendiconto è sempre ritrovabile.
export const MISSION_LABELS = {
  "001": t`Presidenza, Parlamento e organi dello Stato`,
  "002": t`Prefetture e uffici dello Stato sul territorio`,
  "003": t`Soldi a Regioni e Comuni (dentro c’è la sanità)`,
  "004": t`Unione europea, ambasciate e cooperazione`,
  "005": t`Difesa e Forze armate`,
  "006": t`Giustizia: tribunali e carceri`,
  "007": t`Polizia e Carabinieri`,
  "008": t`Vigili del fuoco e Protezione civile`,
  "009": t`Agricoltura e pesca`,
  "010": t`Energia`,
  "011": t`Incentivi e sostegni alle imprese`,
  "012": t`Regole e vigilanza sui mercati`,
  "013": t`Treni, autobus e strade`,
  "014": t`Opere pubbliche e infrastrutture`,
  "015": t`Poste, editoria e banda larga`,
  "016": t`Export e imprese italiane all’estero`,
  "017": t`Ricerca e innovazione`,
  "018": t`Ambiente e difesa del territorio`,
  "019": t`Casa e riqualificazione delle città`,
  "020": t`Sanità gestita direttamente dallo Stato`,
  "021": t`Cultura, musei e spettacolo`,
  "022": t`Scuola`,
  "023": t`Università e diritto allo studio`,
  "024": t`Assegno unico, povertà e disabilità`,
  "025": t`Pensioni: i trasferimenti dello Stato all’INPS`,
  "026": t`Lavoro: cassa integrazione e disoccupazione`,
  "027": t`Immigrazione e accoglienza`,
  "028": t`Fondi per il Sud e le aree in ritardo`,
  "029": t`Fisco, rimborsi d’imposta e macchina finanziaria`,
  "030": t`Giovani e sport`,
  "031": t`Turismo`,
  "032": t`Funzionamento dei ministeri`,
  "033": t`Fondi ancora da assegnare`,
  "034": t`Interessi sul debito pubblico`
} as const;

// I codici arrivano dai dati, quindi sono stringhe qualsiasi: hasCode dice se una di
// quelle stringhe è davvero una chiave della tabella, senza asserzioni di tipo.
function hasCode<K extends string>(table: Record<K, string>, code: string): code is K {
  return Object.hasOwn(table, code);
}

// Il nome in italiano corrente di una missione, oppure niente se il codice non è fra
// quelli riscritti: chi chiama tiene il nome ufficiale come ripiego.
export function missionLabel(code: string): string | undefined {
  return hasCode(MISSION_LABELS, code) ? MISSION_LABELS[code] : undefined;
}

// Esempi concreti per ogni missione di spesa: linguaggio quotidiano, dichiaratamente
// indicativi (le missioni contengono centinaia di capitoli). Le chiavi sono i codici
// missione del rendiconto.
export const MISSION_EXAMPLES = {
  "001": t`Il funzionamento delle istituzioni: Parlamento, Presidenza della Repubblica, Corte costituzionale, Presidenza del Consiglio.`,
  "002": t`La presenza dello Stato sul territorio: prefetture e uffici territoriali del Governo.`,
  "003": t`I soldi che lo Stato gira a Regioni e Comuni. Qui dentro c’è soprattutto il finanziamento della sanità regionale (ospedali, medici di famiglia, farmaci), più i fondi per i servizi dei Comuni.`,
  "004": t`Il contributo dell’Italia al bilancio dell’Unione europea, le ambasciate e i consolati, la cooperazione allo sviluppo.`,
  "005": t`Gli stipendi dei militari, i mezzi e le missioni delle Forze armate.`,
  "006": t`Tribunali e processi: stipendi di giudici e personale, funzionamento delle carceri.`,
  "007": t`Polizia e Carabinieri: stipendi, volanti, commissariati, sicurezza nelle città.`,
  "008": t`Vigili del fuoco e Protezione civile: soccorsi, emergenze, terremoti e alluvioni.`,
  "009": t`Sostegni all’agricoltura e alla pesca, controlli sulla qualità del cibo.`,
  "010": t`Politiche per l’energia: sicurezza degli approvvigionamenti e transizione energetica.`,
  "011": t`Incentivi alle imprese: crediti d’imposta, fondi di garanzia per i prestiti, sostegni a settori in crisi o strategici.`,
  "012": t`La regolazione dei mercati: tutela dei consumatori e vigilanza sulla concorrenza.`,
  "013": t`Treni, autobus e strade: i contratti con le ferrovie, il fondo per il trasporto pubblico locale, la sicurezza stradale.`,
  "014": t`Opere pubbliche: cantieri di strade, dighe, edilizia pubblica e caserme.`,
  "015": t`Poste e comunicazioni: contributi all’editoria, banda larga, servizi postali.`,
  "016": t`Il sostegno alle esportazioni e alle imprese italiane all’estero.`,
  "017": t`La ricerca: enti come il CNR, progetti scientifici e tecnologici.`,
  "018": t`L’ambiente: parchi nazionali, difesa del suolo, lotta al dissesto idrogeologico.`,
  "019": t`Le politiche per la casa e la riqualificazione delle città.`,
  "020": t`La quota di sanità gestita direttamente dallo Stato: è piccola perché quasi tutta la sanità passa dai trasferimenti alle Regioni (la voce “Soldi a Regioni e Comuni”).`,
  "021": t`Musei, siti archeologici, biblioteche, cinema e spettacolo dal vivo.`,
  "022": t`La scuola: gli stipendi di maestri e professori, il funzionamento degli istituti, il sostegno agli alunni con disabilità.`,
  "023": t`L’università: il fondo di finanziamento degli atenei, le borse di studio, il diritto allo studio.`,
  "024": t`I sostegni alle persone: assegno unico per i figli, misure contro la povertà come l’assegno di inclusione, sostegni per la disabilità e la non autosufficienza.`,
  "025": t`I trasferimenti dello Stato all’INPS: coprono la parte di pensioni e assegni sociali che i contributi dei lavoratori non bastano a pagare.`,
  "026": t`Il lavoro: cassa integrazione e NASpI (la disoccupazione), incentivi alle assunzioni, formazione.`,
  "027": t`L’accoglienza dei migranti e la gestione delle domande di asilo.`,
  "028": t`I fondi per ridurre il divario tra Nord e Sud: coesione territoriale e investimenti nelle aree in ritardo.`,
  "029": t`La macchina fiscale e finanziaria dello Stato: Agenzia delle Entrate e riscossione, rimborsi d’imposta ai contribuenti, gestione delle partecipazioni pubbliche.`,
  "030": t`Politiche per i giovani e per lo sport: impianti sportivi, servizio civile.`,
  "031": t`La promozione del turismo.`,
  "032": t`Il funzionamento quotidiano dei ministeri: personale amministrativo, sedi, acquisti.`,
  "033": t`Accantonamenti ancora da distribuire: per esempio i fondi messi da parte per i rinnovi dei contratti pubblici, in attesa di essere assegnati ai ministeri.`,
  "034": t`Gli interessi pagati a chi ha prestato soldi allo Stato comprando BTP, BOT e altri titoli.`,
  others: t`Le voci più piccole del bilancio messe insieme. Dentro ci sono anche polizia e carabinieri, tribunali e università, che da sole non entrano nelle prime dodici righe. Le maggiori sono elencate sotto con il loro importo.`
} as const;

// L'esempio concreto di una missione (o della riga "others" che raccoglie le minori),
// oppure niente se il codice non ne ha uno.
export function missionExample(code: string): string | undefined {
  return hasCode(MISSION_EXAMPLES, code) ? MISSION_EXAMPLES[code] : undefined;
}

// Sottovoci di una missione: quanto passa da ciascuna categoria economica del
// rendiconto (interventi, funzionamento, investimenti…). Dati BDAP, non stime.
export interface MissionBreakdownPart {
  readonly label: string;
  readonly value: number;
}

export function missionBreakdown(row: StateAccountRow, missionCode: string): MissionBreakdownPart[] {
  const parts = new Map<string, number>();
  for (const group of SPENDING_GROUPS) {
    for (const [detailCode, items] of Object.entries(deepGroupItems(row.deepDetails, group))) {
      const value = items.filter(item => item.code === missionCode).reduce((sum, item) => sum + item.value, 0);
      if (value <= 0) continue;
      const label = detailGroupItems(row.details, group).find(item => item.code === detailCode)?.label ?? detailCode;
      parts.set(label, (parts.get(label) ?? 0) + value);
    }
  }
  return [...parts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

export function missionValue(row: StateAccountRow, missionCode: string): number {
  return SPENDING_GROUPS.reduce(
    (total: number, group) =>
      total +
      Object.values(deepGroupItems(row.deepDetails, group))
        .flat()
        .filter(item => item.code === missionCode)
        .reduce((sum, item) => sum + item.value, 0),
    0
  );
}

// Un punto della serie storica di una missione. valueForRow può rispondere null quando
// per quell'anno la voce non c'è: i punti senza valore restano fuori dal grafico.
export interface MissionSeriesPoint {
  readonly year: number;
  readonly value: number;
}

export function missionSeriesPoints(series: readonly StateAccountRow[], valueForRow: (row: StateAccountRow) => number | null): MissionSeriesPoint[] {
  return series
    .map(row => ({ year: row.year, value: valueForRow(row) }))
    .filter((item): item is MissionSeriesPoint => item.value !== null && Number.isFinite(item.value) && item.value > 0);
}

// Le categorie economiche del bilancio hanno nomi da contabilità pubblica, in maiuscolo.
// Nel menu diventano leggibili; il nome ufficiale resta nei dati e nella fonte collegata.
const BUDGET_CATEGORY_LABELS = {
  "1": t`Stipendi dei dipendenti pubblici`,
  "2": t`Acquisti di beni e servizi`,
  "3": t`Imposte che lo Stato paga a sé stesso`,
  "4": t`Soldi girati a Regioni, Comuni e altri enti`,
  "5": t`Sussidi e trasferimenti alle famiglie`,
  "6": t`Trasferimenti alle imprese`,
  "7": t`Trasferimenti all’estero`,
  "8": t`Contributo dell’Italia al bilancio europeo`,
  "9": t`Interessi sul debito`,
  "10": t`Rimborsi d’imposta ai contribuenti`,
  "12": t`Altre spese correnti`,
  "13": t`Fondi non ancora assegnati (spesa corrente)`,
  "21": t`Opere, immobili e terreni`,
  "22": t`Contributi agli investimenti di enti pubblici`,
  "23": t`Contributi agli investimenti delle imprese`,
  "24": t`Contributi a investimenti di famiglie e no profit`,
  "25": t`Contributi a investimenti all’estero`,
  "26": t`Altri trasferimenti per investimenti`,
  "27": t`Fondi non ancora assegnati (investimenti)`,
  "31": t`Acquisto di partecipazioni e crediti`,
  "61": t`Rimborso di prestiti in scadenza`
} as const;

const REVENUE_CATEGORY_LABELS = {
  "1": t`Imposte e tasse`,
  "2": t`Entrate non tributarie`,
  "3": t`Vendita di beni pubblici e crediti riscossi`,
  "4": t`Nuovi prestiti accesi dallo Stato`
} as const;

// La riga di menu di una categoria del rendiconto: bastano codice e nome ufficiale, che
// hanno la stessa forma per la spesa e per le entrate.
export interface BudgetCategoryLike {
  readonly code: string;
  readonly label: string;
}

export function budgetCategoryLabel(item: BudgetCategoryLike, isSpesa: boolean): string {
  const readable = isSpesa
    ? hasCode(BUDGET_CATEGORY_LABELS, item.code)
      ? BUDGET_CATEGORY_LABELS[item.code]
      : undefined
    : hasCode(REVENUE_CATEGORY_LABELS, item.code)
      ? REVENUE_CATEGORY_LABELS[item.code]
      : undefined;
  return readable ?? tidyLabel(item.label);
}

// Spese finali ed entrate finali dai capitoli: il rendiconto per capitolo include anche
// il rimborso dei prestiti (categoria 61) e i nuovi prestiti (titolo IV), che nel resto
// del sito restano fuori dai totali "finali". Qui si sommano le voci senza quelle due.
const EXCLUDED_SPENDING_CODE = "61";
const EXCLUDED_REVENUE_CODE = "4";

export interface SpendingExecutionTotals {
  initial: number;
  variations: number;
  definitive: number;
  paidCompetence: number;
  paidResiduals: number;
}

export interface RevenueCollectionTotals {
  initial: number;
  variations: number;
  definitive: number;
  assessed: number;
  paidToTreasury: number;
  awaitingTransfer: number;
  awaitingCollection: number;
  collected: number;
}

// Le tre cifre della frase-risposta di /previsto-e-speso, al decimo di miliardo come le stampa
// formatBillions. La differenza si fa sulle cifre già arrotondate, così la sottrazione che il
// lettore fa a mente torna: 941,6 − 843,9 = 97,7, mentre sui valori pieni veniva 97,6.
export interface ExecutionAnswerFigures {
  readonly authorised: number;
  readonly paid: number;
  readonly unspent: number;
}

export function executionAnswerFigures(totals: SpendingExecutionTotals): ExecutionAnswerFigures {
  const tenth = 100_000_000;
  const authorised = Math.round(totals.definitive / tenth);
  const paid = Math.round(totals.paidCompetence / tenth);
  return { authorised: authorised * tenth, paid: paid * tenth, unspent: (authorised - paid) * tenth };
}

// Un importo come lo stampa formatCompactMoney: al decimo di miliardo, al decimo di milione o
// all'euro. Le differenze fra cifre stampate nella stessa scheda si fanno su questi valori, così
// «rimasto sulla carta» nel pannello «Voce per voce» dice 97,7 come la frase in cima alla pagina.
export function asShownCompact(value: number): number {
  const size = Math.abs(value);
  const step = size >= 1_000_000_000 ? 100_000_000 : size >= 1_000_000 ? 100_000 : 1;
  return Math.round(value / step) * step;
}

export function spendingExecutionTotals(row: BudgetExecutionYear): SpendingExecutionTotals {
  const totals: SpendingExecutionTotals = { initial: 0, variations: 0, definitive: 0, paidCompetence: 0, paidResiduals: 0 };
  for (const item of row.categories) {
    if (item.code === EXCLUDED_SPENDING_CODE) continue;
    totals.initial += item.initial;
    totals.variations += item.variations;
    totals.definitive += item.definitive;
    totals.paidCompetence += item.paidCompetence;
    totals.paidResiduals += item.paidResiduals;
  }
  return totals;
}

export function revenueCollectionTotals(row: RevenueCollectionYear): RevenueCollectionTotals {
  const totals: RevenueCollectionTotals = {
    initial: 0,
    variations: 0,
    definitive: 0,
    assessed: 0,
    paidToTreasury: 0,
    awaitingTransfer: 0,
    awaitingCollection: 0,
    collected: 0
  };
  for (const item of row.categories) {
    if (item.code === EXCLUDED_REVENUE_CODE) continue;
    totals.initial += item.initial;
    totals.variations += item.variations;
    totals.definitive += item.definitive;
    totals.assessed += item.assessed;
    totals.paidToTreasury += item.paidToTreasury;
    totals.awaitingTransfer += item.awaitingTransfer;
    totals.awaitingCollection += item.awaitingCollection;
    totals.collected += item.collected;
  }
  return totals;
}

// I macroaggregati del rendiconto arrivano col nome tecnico e con l'abbreviazione
// "c/capitale": nelle bolle li scriviamo in italiano corrente, e la riga di lettura
// tiene visibile il nome ufficiale ("Nel rendiconto: …") come nella ricevuta delle tasse.
export const SPENDING_MACRO_LABELS = {
  "currentSpending:1": t`Funzionamento dello Stato`,
  "currentSpending:2": t`Interventi e trasferimenti`,
  "currentSpending:5": t`Oneri comuni di parte corrente`,
  "currentSpending:7": t`Interessi e oneri sul debito`,
  "capitalSpending:3": t`Investimenti`,
  "capitalSpending:4": t`Altre spese in conto capitale`,
  "capitalSpending:10": t`Oneri comuni in conto capitale`
} as const;

// Il nome in italiano corrente di un macroaggregato ("gruppo:codice"), oppure niente:
// chi chiama tiene il nome ufficiale del rendiconto come ripiego.
export function spendingMacroLabel(key: string): string | undefined {
  return hasCode(SPENDING_MACRO_LABELS, key) ? SPENDING_MACRO_LABELS[key] : undefined;
}
