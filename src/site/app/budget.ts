// Le voci del bilancio dello Stato: i nomi ufficiali riscritti in italiano corrente
// (missioni, categorie economiche, macroaggregati). Il nome ufficiale resta sempre
// raggiungibile accanto a quello riscritto. Le somme dei capitoli del rendiconto (spese
// finali ed entrate finali, legge di bilancio, pagato, accertato) stanno in budget-totals.ts.

import { SPENDING_GROUPS, budgetCategoryLabels, deepGroupItems, hasCode, hasUnavailableDeepDetails, revenueTitleLabels } from "../budget-items.ts";
import type { StateAccountRow } from "../types.ts";
import { tidyLabel } from "./format.ts";
import { t } from "./i18n.ts";

// Le missioni dell'anno e i nomi riscritti stanno in budget-items.ts, la foglia senza DOM che usa
// anche scripts/build-leads.ts: qui arrivano con il t`…` della pagina.
export { stateMissions, type MissionTotal } from "../budget-items.ts";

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

export function missionValue(row: StateAccountRow, missionCode: string): number | null {
  if (hasUnavailableDeepDetails(row, SPENDING_GROUPS)) return null;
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

// Le categorie economiche del bilancio hanno nomi da contabilità pubblica, in maiuscolo: i nomi
// leggibili stanno in budget-items.ts, che li dà anche a /previsto-e-speso (src/site/execution-model.ts).
const BUDGET_CATEGORY_LABELS = budgetCategoryLabels(t);
const REVENUE_CATEGORY_LABELS = revenueTitleLabels(t);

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
