// Le barre sulla stessa scala che parte da zero (.scale-bars in public/styles.css): le larghezze escono da
// qui, le scrive nell'HTML scripts/build-leads.ts (data-lead-width) e le riscrive il browser con la
// stessa funzione. Foglia senza DOM.

import { widthStyle } from "./answer-bars.ts";

// Una quota di 100 come una barra intera (.scale-bars.is-share): la parte piena è la quota con un
// decimale, come la cifra stampata, e il tratteggio è quello che manca a 100, calcolato sulla cifra
// stampata: così 96,5 e 3,5 fanno 100 anche per chi li somma. Oltre 100 la barra è tutta piena e non
// manca niente.
export interface ShareBar {
  readonly fill: number;
  readonly rest: number;
}

// null per una quota negativa o non finita: non si disegna.
export function shareBar(perHundred: number): ShareBar | null {
  if (!Number.isFinite(perHundred) || perHundred < 0) return null;
  const fill = Math.min(100, Math.round(perHundred * 10) / 10);
  return { fill, rest: Math.round((100 - fill) * 10) / 10 };
}

// Le due larghezze, per nome di data-lead-width: «<prefisso>-fill» la parte piena, «<prefisso>-rest» il
// tratteggio. Senza una quota (null, negativa o non finita) valgono zero tutte e due: la barra resta
// vuota, senza un tratteggio che direbbe «manca tutto», e la scheda dice a parole che il dato non c'è.
export function shareBarWidths(prefix: string, perHundred: number | null): Readonly<Record<string, string>> {
  const bar = perHundred === null ? null : shareBar(perHundred);
  return { [`${prefix}-fill`]: widthStyle(bar?.fill ?? 0), [`${prefix}-rest`]: widthStyle(bar?.rest ?? 0) };
}

// La classe del disegno a due barre, risposta e riferimento sulla stessa scala (.scale-bars.is-pair): la
// distanza è un pezzo della barra della risposta, pieno quando la risposta sta sopra il riferimento,
// tratteggiato (.is-below) quando sta sotto. Con `share` la scala intera vale 100 e porta una tacca ogni 10
// (.is-share).
export function pairBarsClass(answer: number, reference: number, share = false): string {
  return `scale-bars${share ? " is-share" : ""} is-pair${answer < reference ? " is-below" : ""}`;
}

// La larghezza di una barra su una scala da zero a `limit`, in % del binario e con un decimale. null se
// il valore non sta nella scala (negativo, non finito o oltre il limite): la pagina non lo taglia in
// silenzio.
export function scaleBarWidth(value: number, limit: number): string | null {
  if (!Number.isFinite(value) || value < 0 || !(limit > 0) || value > limit) return null;
  return widthStyle(Math.round((value / limit) * 1000) / 10);
}
