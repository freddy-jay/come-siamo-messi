// Le voci del bilancio dello Stato: i nomi ufficiali riscritti in italiano corrente
// (missioni, categorie economiche, macroaggregati). Il nome ufficiale resta sempre
// raggiungibile accanto a quello riscritto. Le somme dei capitoli del rendiconto (spese
// finali ed entrate finali, legge di bilancio, pagato, accertato) stanno in budget-totals.ts.

import { SPENDING_GROUPS, type SpendingGroup, deepGroupItems, hasCode, missionExamples, missionLabels } from "../budget-items.ts";
import type { AccountDetailItem, AccountDetails, StateAccountRow } from "../types.ts";
import { tidyLabel } from "./format.ts";
import { t } from "./i18n.ts";

// Le missioni dell'anno e i nomi riscritti stanno in budget-items.ts, la foglia senza DOM che usa
// anche scripts/build-leads.ts: qui arrivano con il t`…` della pagina.
export { stateMissions, type MissionTotal } from "../budget-items.ts";

function detailGroupItems(details: Partial<AccountDetails> | undefined, group: SpendingGroup): readonly AccountDetailItem[] {
  return details?.[group] ?? [];
}

// I nomi ufficiali delle missioni sono scritti per la contabilità pubblica
// ("Relazioni finanziarie con le autonomie territoriali"), non per chi legge lo
// scontrino. Qui ognuna ha un nome in italiano corrente; il nome ufficiale resta
// visibile quando si apre la voce, così la riga del rendiconto è sempre ritrovabile.
export const MISSION_LABELS = missionLabels(t);

// Il nome in italiano corrente di una missione, oppure niente se il codice non è fra
// quelli riscritti: chi chiama tiene il nome ufficiale come ripiego.
export function missionLabel(code: string): string | undefined {
  return hasCode(MISSION_LABELS, code) ? MISSION_LABELS[code] : undefined;
}

// Esempi concreti per ogni missione di spesa: linguaggio quotidiano, dichiaratamente
// indicativi (le missioni contengono centinaia di capitoli). Le chiavi sono i codici
// missione del rendiconto.
export const MISSION_EXAMPLES = missionExamples(t);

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

// Due cifre degli interessi dello stesso bilancio dello Stato, tutte e due previsioni definitive:
// la home mostra la voce «Oneri del debito pubblico» della spesa corrente (macroaggregato 7 del
// rendiconto, «Interessi e oneri sul debito»), /debito-pubblico la riga «Spese per interessi» del
// dataset dei saldi. Le due tabelle classificano le voci in modo diverso e non coincidono: la frase lo
// dice nei dettagli di tutte e due le schede, con la cifra dell'altra, così nessuno vede due numeri per
// la stessa cosa senza spiegazione. null se l'anno non ha il macroaggregato.
export function interestGapNote(published: StateAccountRow, format: (value: number) => string, page: "home" | "debt", revalued: boolean): string | null {
  const charges = published.details.currentSpending.find(item => item.code === "7")?.value;
  if (charges === undefined || !Number.isFinite(charges)) return null;
  // Ogni scheda scrive solo la cifra dell'altra: la sua sta già nella risposta e nel grafico (SITO-74,
  // una cifra al massimo due volte per scheda). Le cifre sono sempre quelle del rendiconto come
  // pubblicato (published): con «Rivalutato a oggi» acceso la frase lo dice.
  const text =
    page === "home"
      ? t`In Debito pubblico gli interessi del ${published.year} sono ${format(published.actual.interestSpending)}: è la riga «Spese per interessi» dei saldi del bilancio, mentre qui «Interessi e oneri sul debito» è la voce «Oneri del debito pubblico» della spesa corrente. Sono due tabelle dello stesso rendiconto che classificano le voci in modo diverso, tutte e due previsioni definitive: non sono dati Eurostat.`
      : t`Nella home «Interessi e oneri sul debito» del ${published.year} vale ${format(charges)}: è la voce «Oneri del debito pubblico» della spesa corrente, mentre qui c’è la riga «Spese per interessi» dei saldi del bilancio. Sono due tabelle dello stesso rendiconto che classificano le voci in modo diverso, tutte e due previsioni definitive: non sono dati Eurostat.`;
  return revalued ? `${text} ${t`La cifra è come pubblicata, senza rivalutazione.`}` : text;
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

// I macroaggregati del rendiconto arrivano col nome tecnico e con l'abbreviazione
// "c/capitale": nell'elenco del conto sul telefono li scriviamo in italiano corrente, e il
// dettaglio che la riga apre tiene visibile il nome ufficiale («Nel rendiconto: …»), come la
// ricevuta delle tasse.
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
