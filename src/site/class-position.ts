// Dove sta una classe di reddito fra tutti i contribuenti: il risultato della ricerca di /redditi e di
// /le-mie-tasse (gruppo C, 14 dicembre 2026, «teach through graphics»: «personal position in a
// distribution → highlighted interval within the complete distribution»). Una barra di 100 contribuenti
// in ordine di reddito dichiarato, dal più basso al più alto: in grigio chi sta nelle classi più basse,
// in primario chi sta nella stessa classe ufficiale, in grigio chiaro chi sta in quelle più alte; sopra,
// una parentesi segna la fascia della prima domanda di /redditi che contiene la classe. Non è un
// percentile e non dice in che punto della classe cade un importo: le parti sono classi intere, come le
// conta il MEF. Dove il MEF nasconde delle celle una parte è un intervallo, e la chiave lo dice con i due
// estremi; il disegno usa i soli conteggi pubblicati, e il resto non si assegna a nessuna parte. Foglia
// senza DOM: la pagina mette la stringa nel riquadro del risultato.

import { escapeHtml, numberFormat } from "./text.ts";
import type { Translate } from "./types.ts";

// Le persone su 100 di una parte: i due estremi possibili e quanto si disegna (i soli conteggi pubblicati).
export interface PositionPart {
  readonly low: number;
  readonly high: number;
  readonly drawn: number;
}

export interface ClassPosition {
  readonly below: PositionPart;
  readonly inside: PositionPart;
  readonly above: PositionPart;
  // La fascia che contiene la classe, in % della barra: dove comincia e quanto è larga.
  readonly bandStart: number;
  readonly bandWidth: number;
}

// I conteggi di un insieme di classi: i due estremi (uguali dove il MEF pubblica tutto) e la somma
// delle sole celle pubblicate.
export interface ClassCounts {
  readonly bounds: (indices: readonly number[]) => readonly [number, number];
  readonly known: (indices: readonly number[]) => number;
}

function range(from: number, to: number): readonly number[] {
  return Array.from({ length: Math.max(0, to - from) }, (_unused, index) => from + index);
}

// null se il totale non è positivo o se la classe non è fra quelle della fascia.
export function classPosition(classes: number, index: number, band: readonly number[], total: number, counts: ClassCounts): ClassPosition | null {
  if (!(total > 0) || index < 0 || index >= classes || !band.includes(index)) return null;
  const part = (indices: readonly number[]): PositionPart => {
    const [low, high] = counts.bounds(indices);
    return { low: (low / total) * 100, high: (high / total) * 100, drawn: (counts.known(indices) / total) * 100 };
  };
  const first = Math.min(...band);
  const last = Math.max(...band);
  return {
    below: part(range(0, index)),
    inside: part([index]),
    above: part(range(index + 1, classes)),
    bandStart: (counts.known(range(0, first)) / total) * 100,
    bandWidth: (counts.known(range(first, last + 1)) / total) * 100
  };
}

function width(value: number): string {
  return `${String(Math.round(Math.max(0, value) * 10) / 10)}%`;
}

export interface PositionLabels {
  // Che cosa è la barra: «100 contribuenti, dal reddito dichiarato più basso al più alto».
  readonly title: string;
  // Il nome della fascia sopra la parentesi, «Fascia 35.000–50.000 €».
  readonly band: string;
  // La frase per chi non vede il disegno.
  readonly description: string;
}

// La barra e la sua chiave, come HTML da mettere nel riquadro del risultato.
export function classPositionMarkup(t: Translate, locale: string, position: ClassPosition, labels: PositionLabels): string {
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const value = (part: PositionPart): string => {
    const a = one.format(part.low);
    const b = one.format(part.high);
    return a === b ? a : t`${a}–${b}`;
  };
  // La parentesi della fascia: il nome parte dal suo bordo sinistro se la fascia sta nella metà sinistra
  // della barra, altrimenti finisce sul bordo destro, così non esce dalla scheda.
  const start = position.bandStart + position.bandWidth / 2 < 50;
  return `<p class="class-place-title">${escapeHtml(labels.title)}</p>
<div class="class-place" role="img" aria-label="${escapeHtml(labels.description)}">
<p class="crowd-bracket${start ? " is-start" : ""}" aria-hidden="true"><span style="width:${width(position.bandStart)}"></span><b style="flex:none;width:${width(position.bandWidth)}">${escapeHtml(labels.band)}</b></p>
<span class="class-place-bar" aria-hidden="true"><span class="class-place-below" style="width:${width(position.below.drawn)}"></span><span class="class-place-in" style="width:${width(position.inside.drawn)}"></span><span class="class-place-above" style="width:${width(position.above.drawn)}"></span></span>
</div>
<ul class="crowd-key is-place">
<li><i></i><b>${escapeHtml(value(position.below))}</b><span>${escapeHtml(t`in classi più basse`)}</span></li>
<li class="is-answer"><i></i><b>${escapeHtml(value(position.inside))}</b><span>${escapeHtml(t`in questa classe`)}</span></li>
<li class="is-alt"><i></i><b>${escapeHtml(value(position.above))}</b><span>${escapeHtml(t`in classi più alte`)}</span></li>
</ul>`;
}
