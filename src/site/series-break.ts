// Il «momento chiave» della scheda scura del modello A2: in una serie annuale, il passo più grande
// fra un anno e il successivo, con il minimo e il massimo degli anni prima e il minimo degli anni
// dopo. La frase della scheda li legge da qui, così nessun anno è scelto a mano: se un sync cambia i
// dati, la frase segue. Le tre regole della scheda scura (al più una per pagina, un passo che il codice
// calcola dallo snapshot, cifre senza cause) stanno in CLAUDE.md, «Il modello A2». Foglia senza DOM.

export interface SeriesPoint {
  readonly year: number;
  readonly value: number;
}

export interface SeriesBreak {
  readonly firstYear: number;
  readonly lastYear: number;
  // L'anno in cui arriva il passo più grande e il valore di quell'anno.
  readonly breakYear: number;
  readonly breakValue: number;
  // Gli anni prima del passo: l'ultimo, il minimo e il massimo.
  readonly beforeLastYear: number;
  readonly beforeMin: number;
  readonly beforeMax: number;
  // Gli anni dopo il passo (null se il passo è l'ultimo anno): il minimo.
  readonly afterMin: number | null;
}

// null con meno di tre punti: un passo solo non ha un prima e un dopo da raccontare.
export function seriesBreak(points: readonly SeriesPoint[]): SeriesBreak | null {
  const series = points.filter(point => Number.isFinite(point.value)).sort((a, b) => a.year - b.year);
  if (series.length < 3) return null;
  let index = 1;
  for (let at = 2; at < series.length; at += 1) {
    const step = Math.abs((series[at]?.value ?? 0) - (series[at - 1]?.value ?? 0));
    const best = Math.abs((series[index]?.value ?? 0) - (series[index - 1]?.value ?? 0));
    if (step > best) index = at;
  }
  const first = series[0];
  const last = series.at(-1);
  const pivot = series[index];
  if (first === undefined || last === undefined || pivot === undefined) return null;
  const before = series.slice(0, index);
  const after = series.slice(index + 1);
  const beforeValues = before.map(point => point.value);
  return {
    firstYear: first.year,
    lastYear: last.year,
    breakYear: pivot.year,
    breakValue: pivot.value,
    beforeLastYear: before.at(-1)?.year ?? first.year,
    beforeMin: Math.min(...beforeValues),
    beforeMax: Math.max(...beforeValues),
    afterMin: after.length ? Math.min(...after.map(point => point.value)) : null
  };
}
