// I conteggi dei contribuenti con le celle che il MEF non pubblica: una foglia piccola, senza DOM, che
// leggono la pagina /redditi (income-model.ts) e la scheda dei redditi di /in-un-grafico
// (insights-model.ts). Sta a parte perché /in-un-grafico non si porti dietro tutto il modello di /redditi.
import type { IncomeSnapshot } from "./types.ts";

// Un conteggio non è un numero solo ma un intervallo: dove la fonte non pubblica la cella il conteggio
// minimo certo e quello massimo possibile non coincidono.
export type CountBounds = readonly [number, number];

// Di un gruppo di età servono il totale pubblicato e i conteggi classe per classe.
export interface IncomeCounts {
  readonly total: number;
  readonly counts: readonly (number | null)[];
}

// Una cella mancante non è uno zero. Il conteggio che potrebbe contenere è limitato dal residuo fra il
// totale di età pubblicato e la somma dei conteggi noti, e il residuo si assegna una volta sola
// all'insieme delle celle nascoste, non una volta a ciascuna: se l'insieme selezionato comprende tutte
// le celle nascoste, il residuo gli appartiene tutto; se ne comprende una parte, può appartenergli tutto
// o niente.
export function countBounds(group: IncomeCounts, indices: readonly number[]): CountBounds {
  const selected = new Set(indices);
  const known = group.counts.reduce<number>((sum, value, i) => sum + (selected.has(i) ? (value ?? 0) : 0), 0);
  const missing = group.counts.flatMap((value, i) => (value === null ? [i] : []));
  const residual = group.total - group.counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const included = missing.filter(i => selected.has(i)).length;
  return [known + (included && included === missing.length ? residual : 0), known + (included ? residual : 0)];
}

// Lo stesso intervallo su tutte le età: la somma degli intervalli dei cinque gruppi.
export function nationalBounds(data: IncomeSnapshot, indices: readonly number[]): CountBounds {
  return data.groups.reduce<CountBounds>(
    (sum, group) => {
      const bounds = countBounds(group, indices);
      return [sum[0] + bounds[0], sum[1] + bounds[1]];
    },
    [0, 0]
  );
}
