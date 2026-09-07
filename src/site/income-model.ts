// Calcoli puri condivisi dalla pagina, dallo script che costruisce lo snapshot e dai test.
import type { IncomeSnapshot } from "./types.ts";
import { must, PortalError } from "./errors.ts";

// Un conteggio non e' un numero solo ma un intervallo: dove la fonte non pubblica la cella
// il conteggio minimo certo e quello massimo possibile non coincidono.
export type CountBounds = readonly [number, number];

// Del modello di una classe di reddito servono solo i due estremi, non l'etichetta
// ufficiale: cosi' i test possono costruire classi finte senza inventare i nomi della fonte.
export interface IncomeBandBounds {
  readonly lower: number | null;
  readonly upper: number | null;
}

// Di un gruppo di eta' servono il totale pubblicato e i conteggi classe per classe.
export interface IncomeCounts {
  readonly total: number;
  readonly counts: readonly (number | null)[];
}

// Dove si colloca un importo: la classe che lo contiene, il totale del confronto e i tre
// intervalli di conteggio (sotto, sopra, stessa classe).
export interface IncomeComparison {
  readonly index: number;
  readonly total: number;
  readonly below: CountBounds;
  readonly above: CountBounds;
  readonly sameBand: CountBounds;
}

// Le tre chiavi di intervallo, sommabili gruppo per gruppo.
type BoundsKey = "below" | "above" | "sameBand";

// L'importo arriva da un campo di testo: se non e' un numero finito ci si ferma qui invece
// di collocare il lettore in una classe sbagliata.
function requireIncome(amount: unknown): number {
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new PortalError("Reddito non valido");
  return amount;
}

export function compactShare([low, high]: CountBounds, total: number): string {
  const label = (count: number): string => {
    const percent = (count / total) * 100;
    if (count > 0 && percent < 1) return "<1";
    if (percent > 99 && percent < 100) return ">99";
    return String(Math.round(percent));
  };
  if (low === high) return label(low);
  if ((high / total) * 100 < 1) return "<1*";
  return label(low) === label(high) ? `${label(low)}*` : "*";
}

export function locateIncome(bands: readonly IncomeBandBounds[], amount: unknown): number {
  const income = requireIncome(amount);
  const index = bands.findIndex(band => {
    if (band.lower === 0 && band.upper === 0) return income === 0;
    // La prima classe non ha un limite sotto: il confronto usa quello sopra, che nella
    // fonte c'e' sempre (una classe senza nessuno dei due limiti non esiste).
    if (band.lower === null) return income < must(band.upper, "limite superiore della prima classe di reddito");
    if (band.upper === null) return income > band.lower;
    if (band.upper === 0) return income >= band.lower && income < 0;
    return income > band.lower && income <= band.upper;
  });
  if (index < 0) throw new PortalError("Classe di reddito non disponibile");
  return index;
}

// Una cella mancante non e' uno zero. Il conteggio che potrebbe contenere e' limitato dal
// residuo fra il totale di eta' pubblicato e la somma dei conteggi noti. Se l'insieme
// selezionato comprende tutte le celle mancanti, quel residuo appartiene tutto all'insieme.
export function countBounds(group: IncomeCounts, indices: readonly number[]): CountBounds {
  const selected = new Set(indices);
  const known = group.counts.reduce<number>((sum, value, i) => sum + (selected.has(i) ? (value ?? 0) : 0), 0);
  const missing = group.counts.flatMap((value, i) => (value === null ? [i] : []));
  const residual = group.total - group.counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const included = missing.filter(i => selected.has(i)).length;
  return [known + (included && included === missing.length ? residual : 0), known + (included ? residual : 0)];
}

export function compareIncome(bands: readonly IncomeBandBounds[], group: IncomeCounts, amount: unknown): IncomeComparison {
  const income = requireIncome(amount);
  const index = locateIncome(bands, income);
  const indices = bands.map((_, i) => i);
  const below = countBounds(
    group,
    indices.filter(i => i < index)
  );
  const above = countBounds(
    group,
    indices.filter(i => i > index)
  );
  const belowInclusive = countBounds(
    group,
    indices.filter(i => i <= index)
  );
  const aboveInclusive = countBounds(
    group,
    indices.filter(i => i >= index)
  );
  // Su un estremo compreso, la stessa classe non puo' contenere valori dall'altra parte di
  // quell'estremo. Solo la classe dello zero e' esatta da entrambi i lati.
  const band = must(bands[index], "classe di reddito individuata");
  return {
    index,
    total: group.total,
    below: [below[0], income === band.lower ? below[1] : belowInclusive[1]],
    above: [above[0], income === band.upper ? above[1] : aboveInclusive[1]],
    sameBand: countBounds(group, [index])
  };
}

export function nationalBounds(data: IncomeSnapshot, indices: readonly number[]): CountBounds {
  return data.groups.reduce<CountBounds>(
    (sum, group) => {
      const bounds = countBounds(group, indices);
      return [sum[0] + bounds[0], sum[1] + bounds[1]];
    },
    [0, 0]
  );
}

export function nationalComparison(data: IncomeSnapshot, amount: unknown): IncomeComparison {
  const results = data.groups.map(group => compareIncome(data.bands, group, amount));
  const sum = (key: BoundsKey): CountBounds => results.reduce<CountBounds>((total, result) => [total[0] + result[key][0], total[1] + result[key][1]], [0, 0]);
  return {
    index: must(results[0], "primo gruppo di eta' del confronto").index,
    total: data.total,
    below: sum("below"),
    above: sum("above"),
    sameBand: sum("sameBand")
  };
}
