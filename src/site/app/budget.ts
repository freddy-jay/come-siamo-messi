// Le voci del bilancio dello Stato: i nomi ufficiali riscritti in italiano corrente
// (missioni, categorie economiche, macroaggregati). Il nome ufficiale resta sempre
// raggiungibile accanto a quello riscritto. Le somme dei capitoli del rendiconto (spese
// finali ed entrate finali, legge di bilancio, pagato, accertato) stanno in budget-totals.ts.

import { SPENDING_GROUPS, deepGroupItems, hasUnavailableDeepDetails } from "../budget-items.ts";
import type { StateAccountRow } from "../types.ts";

// Le missioni dell'anno e i nomi riscritti stanno in budget-items.ts, la foglia senza DOM che usa
// anche scripts/build-leads.ts: qui arrivano con il t`…` della pagina.
export { stateMissions, type MissionTotal } from "../budget-items.ts";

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
