// Due linee sullo stesso zero, l'Italia e l'UE (.line-pair in public/styles.css): quanto è cambiata una
// misura dal primo periodo, con il nome e la cifra in fondo a ogni linea e un tratto che lega due momenti
// allo stesso livello. Il markup lo scrive nell'HTML scripts/build-italy.ts. Foglia senza DOM.

import { must } from "./errors.ts";
import { escapeHtml } from "./text.ts";

export interface PairLine {
  readonly name: string;
  readonly figure: string;
  // Un valore per periodo; null dove manca, e la linea lì si interrompe.
  readonly values: readonly (number | null)[];
}

export interface LevelSpan {
  readonly from: number;
  readonly to: number;
}

export interface LineTick {
  readonly at: number;
  readonly label: string;
}

const round = (value: number): string => String(Math.round(value * 100) / 100);

// Il percorso di una linea, a tratti dove manca un valore.
function path(values: readonly (number | null)[], x: (index: number) => number, y: (value: number) => number): string {
  let pen = "M";
  return values
    .map((value, index) => {
      if (value === null) {
        pen = "M";
        return "";
      }
      const step = `${pen}${round(x(index))} ${round(y(value))}`;
      pen = "L";
      return step;
    })
    .join("");
}

export function linePair(italy: PairLine, eu: PairLine, span: LevelSpan | null, ticks: readonly LineTick[]): string {
  const known = [...italy.values, ...eu.values].filter(value => value !== null);
  const top = Math.max(0, ...known);
  const bottom = Math.min(0, ...known);
  const last = italy.values.length - 1;
  if (last < 1 || !(top > bottom) || eu.values.length !== italy.values.length) throw new RangeError("le due linee non hanno gli stessi periodi");
  const x = (index: number): number => (index / last) * 100;
  const y = (value: number): number => ((top - value) / (top - bottom)) * 100;
  const line = (name: string, d: string): string => `<path class="${name}" d="${d}" vector-effect="non-scaling-stroke"></path>`;
  const end = (item: PairLine, name: string): string => {
    const value = must(item.values[last], `l'ultimo valore: ${item.name}`);
    return `<b class="line-pair-end${name}" style="top:${round(y(value))}%">${escapeHtml(item.name)}<span>${escapeHtml(item.figure)}</span></b>`;
  };
  let level = "";
  let marks = "";
  if (span !== null) {
    const at = y(must(italy.values[span.from], "il livello di partenza"));
    level = line("is-level", `M${round(x(span.from))} ${round(at)}L${round(x(span.to))} ${round(at)}`);
    marks = [span.from, span.to].map(index => `<i style="left:${round(x(index))}%;top:${round(at)}%"></i>`).join("");
  }
  const lines = `${line("is-zero", `M0 ${round(y(0))}L100 ${round(y(0))}`)}${line("is-eu", path(eu.values, x, y))}${level}${line("is-answer", path(italy.values, x, y))}`;
  const years = ticks.map(({ at, label }) => `<small style="left:${round(x(at))}%">${escapeHtml(label)}</small>`).join("");
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${marks}${end(eu, "")}${end(italy, " is-answer")}${years}`;
}
