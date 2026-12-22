// Le colonne in fila, da zero (.column-chart in public/styles.css): gruppi di una o due colonne, ognuno con
// la sua scritta sotto, le cifre sopra le colonne che le hanno e, se serve, una linea con il valore
// dell'UE negli stessi anni. Le altezze sono in proporzione al valore più alto del disegno. Il markup lo
// scrivono nell'HTML scripts/build-abroad.ts e scripts/build-italy.ts. Foglia senza DOM.

import { escapeHtml } from "./text.ts";

export interface ChartColumn {
  readonly value: number;
  readonly tone: "answer" | "rest";
  // La cifra sopra la colonna; vuota quando la dice un'altra scritta.
  readonly figure: string;
}

export interface ColumnGroup {
  // La scritta sotto il gruppo: vuota dove le scritte si toccherebbero.
  readonly tick: string;
  readonly columns: readonly ChartColumn[];
  readonly reference: number | null;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;

export function columnChart(groups: readonly ColumnGroup[]): string {
  const values = groups.flatMap(group => [...group.columns.map(column => column.value), group.reference ?? 0]);
  const highest = Math.max(0, ...values);
  if (!(highest > 0) || values.some(value => !Number.isFinite(value) || value < 0)) throw new RangeError("le colonne partono da zero");
  const height = (value: number): string => `${String(Math.round((value / highest) * 1000) / 10)}%`;
  const bars = groups
    .map(({ tick, columns }) => {
      const drawn = columns.map(({ value, tone, figure }) => {
        const text = figure === "" ? "" : `<b>${escapeHtml(figure)}</b>`;
        return `<span class="column-bar${tone === "answer" ? " is-answer" : ""}" style="height:${height(value)}">${text}</span>`;
      });
      return `<li><span class="column-bars">${drawn.join("")}</span><small>${escapeHtml(tick)}</small></li>`;
    })
    .join("");
  return `${bars}${referenceLine(groups, highest)}`;
}

// La linea dell'UE passa per il centro di ogni gruppo; sta sopra le colonne, senza spezzarle.
function referenceLine(groups: readonly ColumnGroup[], top: number): string {
  const points = groups.flatMap(({ reference }, index) =>
    reference === null ? [] : [`${String(tenth(((index + 0.5) / groups.length) * 100))} ${String(tenth(100 - (reference / top) * 100))}`]
  );
  if (points.length === 0) return "";
  // Due tratti uguali: sotto quello chiaro, che stacca la linea dalle colonne.
  const line = (name: string): string => `<path${name} d="M${points.join("L")}" vector-effect="non-scaling-stroke"></path>`;
  return `<li class="column-line"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${line(' class="is-edge"')}${line("")}</svg></li>`;
}
