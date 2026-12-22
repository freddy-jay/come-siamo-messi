// Le colonne in ordine (.rank-strip.is-columns in public/styles.css): una colonna per voce, alta quanto il
// suo valore su una scala che parte da zero, così chi guarda vede il posto e anche le distanze. Le altezze
// escono da qui, le scrive nell'HTML scripts/build-leads.ts (data-lead-height) e le riscrive il browser
// con la stessa funzione. Foglia senza DOM.

function percent(part: number, whole: number): string {
  return whole > 0 ? `${String(Math.round((part / whole) * 1000) / 10)}%` : "0%";
}

// Colonne tutte da zero in su: la più alta (o il riferimento, se è più alto) riempie il riquadro.
export interface RankColumns {
  readonly heights: readonly string[];
  // L'altezza della linea di riferimento, sulla stessa scala. null se non c'è un riferimento.
  readonly reference: string | null;
}

// null se un valore è negativo o non finito: una colonna sotto lo zero qui non si può disegnare, e la
// pagina non la taglia in silenzio (per valori con il segno c'è signedColumns).
export function rankColumns(values: readonly number[], reference: number | null): RankColumns | null {
  const all = reference === null ? values : [...values, reference];
  if (all.some(value => !Number.isFinite(value) || value < 0)) return null;
  const limit = Math.max(0, ...all);
  return { heights: values.map(value => percent(value, limit)), reference: reference === null ? null : percent(reference, limit) };
}

// Colonne con il segno attorno a una riga dello zero: sopra i valori positivi, sotto i negativi, sulla
// stessa scala. `up` è la parte del riquadro sopra lo zero; `rises` e `falls` sono le altezze di ogni
// colonna dentro la sua metà (zero dall'altra parte). Un valore mancante (null) non ha colonna.
export interface SignedColumns {
  readonly up: string;
  readonly rises: readonly string[];
  readonly falls: readonly string[];
}

// null se non c'è nessun valore diverso da zero, o se uno non è finito.
export function signedColumns(values: readonly (number | null)[]): SignedColumns | null {
  const known = values.filter((value): value is number => value !== null);
  if (known.some(value => !Number.isFinite(value))) return null;
  const top = Math.max(0, ...known);
  const bottom = Math.max(0, ...known.map(value => -value));
  if (!(top + bottom > 0)) return null;
  return {
    up: percent(top, top + bottom),
    rises: values.map(value => percent(Math.max(0, value ?? 0), top)),
    falls: values.map(value => percent(Math.max(0, -(value ?? 0)), bottom))
  };
}
