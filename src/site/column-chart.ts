// Le colonne in fila, da zero (.column-chart in public/styles.css): gruppi di una o due colonne, ognuno con
// la sua scritta sotto, le cifre sopra le colonne che le hanno. Le altezze sono in proporzione al valore più alto del disegno. Il markup lo
// scrive nell'HTML scripts/build-abroad.ts. Foglia senza DOM.

import { escapeHtml } from "./text.ts";

export interface ChartColumn {
  readonly value: number;
  readonly tone: "answer" | "rest";
  // La cifra sopra la colonna; vuota quando la dice un'altra scritta.
  readonly figure: string;
  // La cifra sta all'altezza di questo valore: quello della colonna accanto, quando è più alta e la coprirebbe.
  readonly clears?: number;
}

export interface ColumnGroup {
  // La scritta sotto il gruppo: vuota dove le scritte si toccherebbero.
  readonly tick: string;
  readonly columns: readonly ChartColumn[];
}

export function columnChart(groups: readonly ColumnGroup[]): string {
  const values = groups.flatMap(group => group.columns.map(column => column.value));
  const highest = Math.max(0, ...values);
  if (!(highest > 0) || values.some(value => !Number.isFinite(value) || value < 0)) throw new RangeError("le colonne partono da zero");
  const height = (value: number): string => `${String(Math.round((value / highest) * 1000) / 10)}%`;
  return groups
    .map(({ tick, columns }) => {
      const drawn = columns.map(({ value, tone, figure, clears = 0 }) => {
        const lift = clears > value ? ` style="bottom:${String(Math.round((clears / value) * 1000) / 10)}%"` : "";
        const text = figure === "" ? "" : `<b${lift}>${escapeHtml(figure)}</b>`;
        return `<span class="column-bar${tone === "answer" ? " is-answer" : ""}" style="height:${height(value)}">${text}</span>`;
      });
      return `<li><span class="column-bars">${drawn.join("")}</span><small>${escapeHtml(tick)}</small></li>`;
    })
    .join("");
}
