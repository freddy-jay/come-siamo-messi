// Dove sta una classe di reddito fra tutti i contribuenti: il risultato della ricerca di /redditi e di
// /le-mie-tasse (gruppo C, 14 dicembre 2026, «teach through graphics»: «personal position in a
// distribution → highlighted interval within the complete distribution»). Una barra di 100 contribuenti
// in ordine di reddito dichiarato, dal più basso al più alto: in grigio scuro chi sta nelle classi più
// basse, in primario chi sta nella stessa classe ufficiale, in grigio chiaro chi sta in quelle più alte.
// Ogni parte è larga quanto i suoi contribuenti, anche quando è più sottile di un pixel: la classe la
// indica una freccia fuori dalla barra, sotto, con il suo nome ufficiale, così una classe al bordo si
// trova senza allargarla. Sopra, una parentesi segna la fascia più ampia (quella delle domande sulle
// fasce) che contiene la classe, con un nome diverso: classe e fascia non si confondono. Non è un
// percentile e non dice in che punto della classe cade un importo: le parti sono classi intere, come le
// conta il MEF. Dove il MEF nasconde delle celle una parte è un intervallo, e la chiave lo dice con i due
// estremi; il disegno usa i soli conteggi pubblicati, e il resto non si assegna a nessuna parte. La
// chiave ha gli stessi tre colori della barra, presi dalla stessa classe. Foglia senza DOM: la pagina
// mette la stringa nel riquadro del risultato.

import { must } from "./errors.ts";
import type { IncomeRange } from "./income-classes.ts";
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
  // Il nome della fascia più ampia sopra la parentesi, «Fascia più ampia: fra 35.000 e 50.000 €».
  readonly band: string;
  // Il nome della classe ufficiale sotto la freccia, «Classe ufficiale «da 35.000 a 40.000»».
  readonly official: string;
  // La frase per chi non vede il disegno.
  readonly description: string;
}

// I nomi del disegno, uguali su /redditi e /le-mie-tasse: la fascia più ampia a parole («fra 35.000 e
// 50.000 €»), la classe con il suo nome ufficiale MEF e la frase per chi non vede il disegno. integer
// scrive un numero intero e money un importo in euro, nella lingua della pagina.
export function placeLabels(
  t: Translate,
  integer: (value: number) => string,
  money: (value: number) => string,
  range: IncomeRange,
  official: string
): Omit<PositionLabels, "title"> {
  const words =
    range.lower === null
      ? t`fino a ${money(must(range.upper, "limite della prima fascia"))}`
      : range.upper === null
        ? t`oltre ${money(range.lower)}`
        : t`fra ${integer(range.lower)} e ${money(range.upper)}`;
  return {
    band: t`Fascia più ampia: ${words}`,
    official: t`Classe ufficiale «${official}»`,
    description: t`100 contribuenti in ordine di reddito dichiarato: è evidenziata la classe ufficiale «${official}», dentro la fascia più ampia ${words}.`
  };
}

// Le persone su 100 di una parte, con un decimale. Una parte che c'è ma arrotonda a zero si dice «meno
// di 0,1», mai «0,0»: zero vuol dire nessuno. Dove il MEF nasconde delle celle restano i due estremi.
export function placeShare(t: Translate, locale: string, part: Pick<PositionPart, "low" | "high">): string {
  const one = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const tiny = (value: number): boolean => value > 0 && value < 0.05;
  const single = (value: number): string => (tiny(value) ? t`meno di ${one.format(0.1)}` : one.format(value));
  const a = single(part.low);
  const b = single(part.high);
  if (a === b) return a;
  // «meno di 0,1–2,3» non si legge: con le parole l'intervallo si dice «da … a …».
  return tiny(part.low) || tiny(part.high) ? t`da ${a} a ${b}` : t`${a}–${b}`;
}

// La barra e la sua chiave, come HTML da mettere nel riquadro del risultato.
export function classPositionMarkup(t: Translate, locale: string, position: ClassPosition, labels: PositionLabels): string {
  // La parentesi della fascia: il nome parte dal suo bordo sinistro se la fascia sta nella metà sinistra
  // della barra, altrimenti finisce sul bordo destro, così non esce dalla scheda.
  const start = position.bandStart + position.bandWidth / 2 < 50;
  // La freccia sta al centro della classe disegnata; il nome parte dalla freccia verso il centro della barra.
  const at = position.below.drawn + position.inside.drawn / 2;
  const left = at < 50;
  const mark = left
    ? `<span style="width:${width(at)}"></span><b>${escapeHtml(labels.official)}</b>`
    : `<b>${escapeHtml(labels.official)}</b><span style="width:${width(100 - at)}"></span>`;
  return `<p class="class-place-title">${escapeHtml(labels.title)}</p>
<div class="class-place" role="img" aria-label="${escapeHtml(labels.description)}">
<p class="crowd-bracket${start ? " is-start" : ""}" aria-hidden="true"><span style="width:${width(position.bandStart)}"></span><b style="flex:none;width:${width(position.bandWidth)}">${escapeHtml(labels.band)}</b></p>
<span class="class-place-bar" aria-hidden="true"><span class="class-place-below" style="width:${width(position.below.drawn)}"></span><span class="class-place-in" style="width:${width(position.inside.drawn)}"></span><span class="class-place-above" style="width:${width(position.above.drawn)}"></span></span>
<p class="class-place-mark${left ? " is-start" : " is-end"}" aria-hidden="true">${mark}</p>
</div>
<ul class="crowd-key is-place">
<li class="class-place-below"><i></i><b>${escapeHtml(placeShare(t, locale, position.below))}</b><span>${escapeHtml(t`in classi più basse`)}</span></li>
<li class="class-place-in is-answer"><i></i><b>${escapeHtml(placeShare(t, locale, position.inside))}</b><span>${escapeHtml(t`in questa classe`)}</span></li>
<li class="class-place-above"><i></i><b>${escapeHtml(placeShare(t, locale, position.above))}</b><span>${escapeHtml(t`in classi più alte`)}</span></li>
</ul>`;
}
