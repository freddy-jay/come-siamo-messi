// Gli aiuti del gruppo D (/europa, /pressione-fiscale, /crescita, /regioni) per la classifica con i nomi,
// .rank-bars di src/site/rank-bars.ts: una riga per voce con il nome, una barra sulla scala comune e la
// cifra. Stanno fuori da harness.ts perché li leggono solo i controlli di queste quattro pagine.
import type { Locator } from "playwright";
import { E2EError } from "./services.ts";

// Una riga com'è disegnata: nome e cifra (spazi, anche indivisibili, ridotti a uno), se è in primario o sotto lo zero, e la barra misurata sul suo
// binario in % con un decimale (start: dove comincia, width: quanto è lunga).
export interface RankBarRow {
  readonly name: string;
  readonly value: string;
  readonly answer: boolean;
  readonly negative: boolean;
  readonly start: number;
  readonly width: number;
}

// Le righe e le due linee della guida, in % del binario: lo zero e, se c'è, la linea tratteggiata del
// riferimento (l'UE).
export interface RankBarsShape {
  readonly rows: readonly RankBarRow[];
  readonly zero: number | null;
  readonly reference: number | null;
}

export async function rankBarsShape(bars: Locator): Promise<RankBarsShape> {
  return bars.evaluate(node => {
    const text = (row: Element, selector: string): string => (row.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ").trim();
    const share = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
    const rows = [...node.querySelectorAll(".rank-bars-list > .rank-bar")].map(row => {
      const track = row.querySelector(".rank-bar-track")?.getBoundingClientRect();
      const fill = row.querySelector(".rank-bar-fill")?.getBoundingClientRect();
      return {
        name: text(row, ".rank-bar-name"),
        value: text(row, ".rank-bar-value"),
        answer: row.classList.contains("is-answer"),
        negative: row.classList.contains("is-negative"),
        start: track && fill ? share(fill.left - track.left, track.width) : -1,
        width: track && fill ? share(fill.width, track.width) : -1
      };
    });
    const guide = node.querySelector(".rank-bars-guide")?.getBoundingClientRect();
    const line = (selector: string): number | null => {
      const span = node.querySelector(selector);
      // La linea è il bordo destro della scritta, largo due pixel: la posizione è il suo centro.
      return span && guide
        ? share(span.getBoundingClientRect().right - parseFloat(getComputedStyle(span).borderRightWidth) / 2 - guide.left, guide.width)
        : null;
    };
    return { rows, zero: line(".rank-bars-guide > span.is-zero"), reference: line(".rank-bars-guide > span:not(.is-zero)") };
  });
}

// Le barre sulla scala comune: lo zero dentro il binario quando ci sono valori di segno diverso, ogni
// barra da zero e lunga quanto il suo valore (entro un punto della scala), i negativi a sinistra con la
// loro classe, la linea del riferimento al suo valore, e una sola riga in primario, al posto atteso.
export function assertRankBars(shape: RankBarsShape, values: readonly number[], reference: number | null, place: number, what: string): void {
  if (shape.rows.length !== values.length) throw new E2EError(`${what}: ${String(shape.rows.length)} righe, attese ${String(values.length)}`);
  const all = reference === null ? values : [...values, reference];
  const low = Math.min(0, ...all);
  const range = Math.max(0, ...all) - low;
  const at = (value: number): number => ((value - low) / range) * 100;
  const near = (drawn: number | null | undefined, expected: number, part: string): void => {
    if (drawn == null || Math.abs(drawn - expected) > 1) throw new E2EError(`${what}: ${part} al ${String(drawn)}%, atteso ${expected.toFixed(1)}%`);
  };
  values.forEach((value, index) => {
    const row = shape.rows[index];
    const label = `la riga ${String(index + 1)}`;
    if (row === undefined) throw new E2EError(`${what}: manca ${label}`);
    near(row.start, at(Math.min(0, value)), `${label} comincia`);
    near(row.width, at(Math.abs(value) + low) - at(low), `${label} è lunga`);
    if (row.negative !== value < 0) throw new E2EError(`${what}: ${label} dalla parte sbagliata dello zero`);
    if (row.name === "" || row.value === "") throw new E2EError(`${what}: ${label} senza nome o senza cifra`);
  });
  near(shape.zero, at(0), "lo zero");
  if (reference === null) {
    if (shape.reference !== null) throw new E2EError(`${what}: una linea di riferimento senza il suo dato`);
  } else near(shape.reference, at(reference), "la linea del riferimento");
  const answers = shape.rows.flatMap((row, index) => (row.answer ? [index] : []));
  if (answers.length !== 1 || answers[0] !== place)
    throw new E2EError(`${what}: in primario le righe ${answers.map(index => String(index + 1)).join(", ")}, attesa la ${String(place + 1)}`);
}
