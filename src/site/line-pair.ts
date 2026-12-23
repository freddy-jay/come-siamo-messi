// Due linee sullo stesso zero, l'Italia e l'UE (.line-pair in public/styles.css): quanto è cambiata una
// misura dal primo periodo, o quanto vale, con la scala a sinistra, il nome e la cifra in fondo a ogni linea
// e, se serve, un tratto fra due momenti allo stesso livello o la cifra di un punto. Il markup lo scrive nell'HTML scripts/build-italy.ts. Foglia senza DOM.

import { must } from "./errors.ts";
import { escapeHtml, numberFormat } from "./text.ts";

export interface PairLine {
  readonly name: string;
  readonly figure: string;
  // Un valore per periodo; null dove manca, e la linea lì si interrompe.
  readonly values: readonly (number | null)[];
}

export interface LevelSpan {
  readonly from: number;
  readonly to: number;
  // Quanto dura, scritto sotto il tratto.
  readonly label: string;
}

export interface LineTick {
  readonly at: number;
  readonly label: string;
}

const round = (value: number): string => String(Math.round(value * 100) / 100);

// Il percorso di una linea, a tratti dove manca un valore o dove la serie ricomincia (restarts).
function path(values: readonly (number | null)[], x: (index: number) => number, y: (value: number) => number, restarts: readonly number[] = []): string {
  let pen = "M";
  return values
    .map((value, index) => {
      if (value === null) {
        pen = "M";
        return "";
      }
      if (restarts.includes(index)) pen = "M";
      const step = `${pen}${round(x(index))} ${round(y(value))}`;
      pen = "L";
      return step;
    })
    .join("");
}

// Le righe della scala: multipli di un passo tondo (1, 2 o 5 per una potenza di dieci), circa quattro, con
// lo zero sempre fra loro. Nessuna riga fuori dai valori disegnati.
function scaleValues(top: number, bottom: number): readonly number[] {
  const target = (top - bottom) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => candidate >= target) ?? 10 * magnitude;
  const first = Math.ceil(bottom / step - 1e-9);
  const last = Math.floor(top / step + 1e-9);
  // Più zero: senza, il multiplo zero di un passo negativo è «−0».
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step + 0);
}

export interface PairExtras {
  // Il tratto fra due momenti allo stesso livello della linea italiana.
  readonly span?: LevelSpan | null;
  // Un punto della linea italiana con la sua cifra (il massimo).
  readonly note?: { readonly at: number; readonly figure: string } | null;
  // Il nome del livello da cui parte il tratto, sopra il tratto.
  readonly spanName?: string | null;
  // I momenti da cui la linea italiana ricomincia: chi pubblica la serie ha cambiato il calcolo.
  readonly restarts?: readonly number[];
}

// scale scrive il valore di una riga della scala.
export function linePair(italy: PairLine, eu: PairLine, scale: (value: number) => string, ticks: readonly LineTick[], extras: PairExtras = {}): string {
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
  const span = extras.span ?? null;
  const note = extras.note ?? null;
  const dot = (index: number, value: number): string => `<i style="left:${round(x(index))}%;top:${round(y(value))}%"></i>`;
  let level = "";
  let marks = "";
  if (span !== null) {
    const value = must(italy.values[span.from], "il livello di partenza");
    level = line("is-level", `M${round(x(span.from))} ${round(y(value))}L${round(x(span.to))} ${round(y(value))}`);
    marks = [span.from, span.to].map(index => dot(index, value)).join("");
    marks += `<b class="line-pair-note is-under" style="left:${round(x((span.from + span.to) / 2))}%;top:${round(y(value))}%">${escapeHtml(span.label)}</b>`;
  }
  // Finisce un po' prima del secondo punto, dove le due linee gli lasciano posto.
  if (span !== null && extras.spanName != null) {
    const right = 100 - x(span.to) + (x(span.to) - x(span.from)) * 0.13;
    marks += `<em style="right:${round(right)}%;top:${round(y(must(italy.values[span.from], "il livello di partenza")))}%">${escapeHtml(extras.spanName)}</em>`;
  }
  if (note !== null) {
    const value = must(italy.values[note.at], "il valore del punto");
    marks += `${dot(note.at, value)}<b class="line-pair-note" style="left:${round(x(note.at))}%;top:${round(y(value))}%">${escapeHtml(note.figure)}</b>`;
  }
  const rows = scaleValues(top, bottom);
  const grid = rows.map(value => line(value === 0 ? "is-zero" : "is-grid", `M0 ${round(y(value))}L100 ${round(y(value))}`)).join("");
  const labels = rows.map(value => `<span class="line-pair-scale" style="top:${round(y(value))}%">${escapeHtml(scale(value))}</span>`).join("");
  const lines = `${grid}${line("is-eu", path(eu.values, x, y))}${level}${line("is-answer", path(italy.values, x, y, extras.restarts))}`;
  const years = ticks.map(({ at, label }) => `<small style="left:${round(x(at))}%">${escapeHtml(label)}</small>`).join("");
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${labels}${marks}${end(eu, "")}${end(italy, " is-answer")}${years}`;
}

// La scala di una variazione in %, con il segno: «+20%», «0», «−5%».
export function changeScale(locale: string): (value: number) => string {
  const signed = numberFormat(locale, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });
  return value => (value === 0 ? "0" : signed.format(value / 100));
}
