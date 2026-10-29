// Il modello puro della scheda «Quante persone lavorano per ogni pensionato?» di /pensioni: il
// rapporto fra occupati e pensionati, le serie che in un anno mancano e le interruzioni di serie
// segnalate da Eurostat. Niente DOM: lo usa la pagina (app/pensions.ts) e lo leggono i test in Node,
// come europe-model.ts e income-model.ts. Le frasi prendono t da chi chiama, come in growth-model.ts.
import { assertNever } from "./errors.ts";
import { type CardFigure, pensionsWorkersFigure, workersRatioFormat } from "./leads.ts";
import type { PensionsSnapshot, PensionWorkersRow, Translate } from "./types.ts";

// Le due colonne della riga: gli occupati e i pensionati.
export type WorkersColumn = "employed" | "pensioners";

const WORKERS_COLUMNS: readonly WorkersColumn[] = ["employed", "pensioners"];

// Il valore di una colonna, letto per nome: l'insieme è chiuso e il compilatore lo verifica.
function workersValue(row: PensionWorkersRow, column: WorkersColumn): number | null {
  return column === "employed" ? row.employed : row.pensioners;
}

// Una colonna dei flag è una stringa qualunque (la mappa è aperta): quelle che la scheda non
// conosce restano fuori invece di diventare un nome inventato.
function knownColumn(column: string): WorkersColumn | null {
  return WORKERS_COLUMNS.find(item => item === column) ?? null;
}

// Un numero che si può usare: pubblicato e finito. null vuol dire che Eurostat quell'anno non lo
// pubblica, e non diventa mai uno zero.
function isPublished(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

// Gli occupati divisi per i pensionati dello stesso anno: è il calcolo del portale che la scheda
// dichiara accanto alla cifra. Solo con tutti e due i numeri e i pensionati sopra zero.
export function workersRatio(row: PensionWorkersRow): number | null {
  const { employed, pensioners } = row;
  if (!isPublished(employed) || !isPublished(pensioners) || pensioners <= 0) return null;
  return employed / pensioners;
}

// Le serie che in quell'anno Eurostat non pubblica. Un anno che nello snapshot non c'è affatto
// non ha né l'una né l'altra.
export function workersMissing(row: PensionWorkersRow | undefined): readonly WorkersColumn[] {
  if (row === undefined) return WORKERS_COLUMNS;
  return WORKERS_COLUMNS.filter(column => !isPublished(workersValue(row, column)));
}

// Le colonne in cui Eurostat segnala un'interruzione di serie (un flag che contiene "b") in quell'anno.
// Gli altri flag (provvisorio, stimato) non cambiano il disegno, come nella scheda dei beneficiari.
export function workersBreaks(row: PensionWorkersRow): readonly WorkersColumn[] {
  return Object.entries(row.flags ?? {}).flatMap(([column, flag]) => {
    const known = knownColumn(column);
    return known !== null && flag.includes("b") ? [known] : [];
  });
}

// Il dato che manca, detto con le parole della scheda.
function missingSeries(t: Translate, column: WorkersColumn): string {
  switch (column) {
    case "employed":
      return t`il dato degli occupati`;
    case "pensioners":
      return t`il dato dei pensionati`;
    default:
      return assertNever(column, "missingSeries");
  }
}

// Perché in un anno il rapporto non c'è, con il nome della serie che manca: la frase sta sotto la
// risposta quando l'anno scelto è «n.d.», e nel riquadro del confronto quando uno dei due anni lo
// è. Vuota se l'anno ha tutte e due le serie: lì il rapporto c'è e non serve spiegare niente.
export function workersMissingNote(t: Translate, rows: readonly PensionWorkersRow[], year: number): string {
  const missing = workersMissing(rows.find(row => row.year === year));
  const [only] = missing;
  if (only === undefined) return "";
  const what = missing.length > 1 ? t`il dato di tutte e due le serie` : missingSeries(t, only);
  return t`Per il ${year} il rapporto non si calcola: manca ${what}.`;
}

// La risposta della scheda alla prima resa: l'ultimo anno con tutte e due le serie. La scrive
// scripts/build-leads.ts nell'HTML, e la scheda la riscrive uguale con pensionsWorkersFigure.
export function pensionsWorkersCardFigure(t: Translate, locale: string, data: PensionsSnapshot): CardFigure | null {
  const latest = data.workersAndPensioners
    .map(row => ({ year: row.year, value: workersRatio(row) }))
    .filter(point => point.value !== null)
    .at(-1);
  return latest === undefined ? null : pensionsWorkersFigure(t, workersRatioFormat(locale), latest.year, latest.value, "");
}
