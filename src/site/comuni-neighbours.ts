// La quarta domanda di /comuni, «E rispetto ai comuni vicini?»: una ruota con un raggio per comune, quello scelto e i
// confinanti, dal più alto in senso orario. La lunghezza parte dal bordo del mozzo (lo zero) e la scala è una sola;
// il cerchio è alto quanto il comune scelto, così un raggio che ne esce ha pagato di più. Foglia senza DOM: la usano
// src/site/comuni-page.ts e test/comuni.test.ts.
//
// Euro per residente dei titoli 1 e 2, la stessa cifra delle domande prima: c'è per ogni comune, quindi nessun
// vicino resta fuori. La prima versione confrontava i rifiuti, ma dove li fattura il gestore il comune non paga quasi
// niente: 27 comuni su 100 non avevano una cifra da confrontare.

import type { CardTable } from "./card-table.ts";
import type { CsvFile } from "./csv.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { ComuniNeighbour, Translate } from "./types.ts";

export interface WheelComune {
  readonly name: string;
  readonly value: number;
  readonly chosen: boolean;
}

export interface NeighbourSubject extends ComuniNeighbour {
  readonly neighbours: readonly ComuniNeighbour[];
}

export interface NeighbourComparison {
  // Il comune scelto e i vicini, dal più alto.
  readonly shown: readonly WheelComune[];
  // null: ISTAT non pubblica i residenti del comune scelto.
  readonly own: number | null;
  // Il posto del comune scelto dal più alto, a parità di cifra stampata lo stesso.
  readonly rank: number;
}

const perResident = ({ euros, residents }: ComuniNeighbour): number | null => (residents !== null && residents > 0 ? euros / residents : null);

export function compareNeighbours(subject: NeighbourSubject): NeighbourComparison {
  const own = perResident(subject);
  const row = (comune: ComuniNeighbour, chosen: boolean): readonly WheelComune[] => {
    const value = perResident(comune);
    return value === null ? [] : [{ name: comune.name, value, chosen }];
  };
  const shown = [...row(subject, true), ...subject.neighbours.flatMap(comune => row(comune, false))].sort(
    (a, b) => b.value - a.value || Number(b.chosen) - Number(a.chosen) || a.name.localeCompare(b.name, "it")
  );
  // Il confronto è fra le cifre stampate: a parità d'arrotondamento nessuno sta sopra.
  return { shown, own, rank: 1 + shown.filter(({ value }) => Math.round(value) > Math.round(own ?? Number.POSITIVE_INFINITY)).length };
}

// La risposta: più o meno di quanti vicini, dalla parte dei più numerosi.
function versus(t: Translate, count: (value: number) => string, found: NeighbourComparison): readonly [word: "more" | "less" | "same", value: string] {
  const near = found.shown.filter(row => !row.chosen);
  const own = Math.round(found.own ?? 0);
  const more = near.filter(row => Math.round(row.value) < own).length;
  const less = found.rank - 1;
  const word = more >= less ? "more" : "less";
  const only = near.length === 1 ? near[0] : undefined;
  if (only !== undefined) return [more + less === 0 ? "same" : word, only.name];
  const beaten = Math.max(more, less);
  return [
    word,
    beaten === near.length
      ? t`tutti i ${count(beaten)} vicini`
      : beaten === 1
        ? t`1 vicino su ${count(near.length)}`
        : t`${count(beaten)} vicini su ${count(near.length)}`
  ];
}

export function neighbourTexts(t: Translate, locale: string, year: number, subject: NeighbourSubject, example: boolean): Readonly<Record<string, string>> {
  const found = compareNeighbours(subject);
  const { name } = subject;
  if (found.own === null || found.shown.length < 2)
    return {
      "comuni-near-label":
        found.own === null
          ? t`Per questo comune ISTAT non pubblica i residenti: il posto per residente non si può calcolare`
          : t`${name} non confina con nessun altro comune`,
      "comuni-near-value": "",
      "comuni-near-key": ""
    };
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const [word, value] = versus(t, count => integer.format(count), found);
  const subjectName = example ? t`${name}, per esempio,` : name;
  return {
    "comuni-near-label":
      word === "more"
        ? t`Per ogni residente, nel ${year} il comune di ${subjectName} ha pagato più di`
        : word === "less"
          ? t`Per ogni residente, nel ${year} il comune di ${subjectName} ha pagato meno di`
          : t`Per ogni residente, nel ${year} il comune di ${subjectName} ha pagato quanto`,
    "comuni-near-value": value,
    // Se nessuno esce dal cerchio la legenda lo dice: con «chi ne esce» un lettore cercava un raggio che non c'è.
    "comuni-near-key":
      found.rank === 1
        ? t`Pagamenti del comune, in euro per residente. Il cerchio è la cifra di ${name}: nessun vicino ne esce`
        : t`Pagamenti del comune, in euro per residente. Il cerchio è la cifra di ${name}: chi ne esce ha pagato di più`
  };
}

// --- La ruota ------------------------------------------------------------------------------------------

const SIZE = 358;
const CENTRE = SIZE / 2;
const HUB = 28;
// Dal mozzo alla punta del raggio più lungo: si accorcia, fino a SHORTEST, se un nome lungo non starebbe nel riquadro.
const REACH = 112;
const SHORTEST = 40;
// Larghezza media di un carattere, in parti del corpo del testo (.neighbour-wheel text).
const GLYPH = 0.56;
const NAME_SIZE = 14;
const NAME_LINE = 14;
const NAME_GAP = 6;
// Fino a otto raggi, 93 comuni su 100, ognuno ha accanto nome e cifra; oltre si toccherebbero: la ruota nomina solo
// il comune scelto e il più alto, e un elenco accanto (wheelList) dice tutti, nell'ordine dei raggi.
const NAMED = 8;
// Sotto questa distanza in gradi due nomi si toccherebbero: resta quello scelto.
const APART = 45;
// I raggi così vicini a un nome, in gradi, lo toccherebbero.
const BESIDE = 27;

// «Castel San Pietro Romano» su due righe il più possibile uguali; di un nome bilingue resta la prima lingua.
export function nameLines(name: string): readonly string[] {
  const own = name.split("/")[0]?.trim() ?? name;
  // Si va a capo dopo uno spazio o un trattino («Saint-Rhémy-» «en-Bosses»).
  const words = own.split(/(?<=[ -])/);
  if (words.length === 1 || own.length <= 10) return [own];
  let best: readonly string[] = [own];
  let width = own.length;
  for (let cut = 1; cut < words.length; cut += 1) {
    const lines = [words.slice(0, cut).join("").trimEnd(), words.slice(cut).join("")];
    const longest = Math.max(...lines.map(line => line.length));
    if (longest < width) [best, width] = [lines, longest];
  }
  return best;
}

const point = (radius: number, degrees: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(CENTRE + radius * Math.sin(angle)).toFixed(1)} ${(CENTRE - radius * Math.cos(angle)).toFixed(1)}`;
};

// Un testo orizzontale fuori dalla ruota: a destra del centro comincia dal raggio, a sinistra ci finisce.
type Anchor = "start" | "middle" | "end";
const anchorAt = (degrees: number): Anchor => {
  const side = Math.sin((degrees * Math.PI) / 180);
  return side > 0.3 ? "start" : side < -0.3 ? "end" : "middle";
};

function upright(radius: number, degrees: number, lines: readonly string[], className: string): string {
  // Il blocco di righe si sposta verso fuori: tutto sopra il punto in alto, tutto sotto in basso, a metà di lato.
  const down = -Math.cos((degrees * Math.PI) / 180);
  const first = (down * lines.length * NAME_LINE) / 2 - ((lines.length - 1) * NAME_LINE) / 2 + 4.8;
  return lines
    .map(
      (line, at) =>
        `<text class="${className}" transform="translate(${point(radius, degrees)})" y="${(first + at * NAME_LINE).toFixed(1)}" text-anchor="${anchorAt(degrees)}">${escapeHtml(line)}</text>`
    )
    .join("");
}

// Il disegno come SVG, vuoto se il comune non confina con nessuno.
export function neighbourWheel(t: Translate, locale: string, subject: NeighbourSubject): string {
  const { shown, own } = compareNeighbours(subject);
  const highest = shown[0]?.value;
  if (own === null || shown.length < 2 || highest === undefined) return "";
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const step = 360 / shown.length;
  const half = Math.min(step * 0.45, 18);
  const all = shown.length <= NAMED;
  const chosenAt = shown.findIndex(row => row.chosen) * step;
  const spokes = shown.map((row, index) => {
    const angle = index * step;
    const named = all || row.chosen || (index === 0 && Math.min(chosenAt, 360 - chosenAt) >= APART);
    return { row, angle, lines: named ? nameLines(row.name) : [], figure: integer.format(Math.round(row.value)) };
  });
  // Un nome sta fuori anche dai raggi accanto, che a pochi gradi gli finirebbero sotto.
  const beside = (angle: number): number =>
    Math.max(
      own,
      ...spokes.filter(spoke => Math.min(Math.abs(spoke.angle - angle), 360 - Math.abs(spoke.angle - angle)) < BESIDE).map(spoke => spoke.row.value)
    );
  // La lunghezza con cui ogni nome, scritto fuori dal più lungo fra il suo raggio e il cerchio, resta nel riquadro.
  const room = spokes.map(({ angle, lines }) => {
    if (lines.length === 0) return REACH;
    const wide = Math.max(...lines.map(line => line.length)) * GLYPH * NAME_SIZE;
    const [across, up] = [Math.abs(Math.sin((angle * Math.PI) / 180)), Math.abs(Math.cos((angle * Math.PI) / 180))];
    const free = Math.min(
      anchorAt(angle) === "middle" ? CENTRE : (CENTRE - wide) / Math.max(across, 0.01),
      (CENTRE - (lines.length + 1) * NAME_LINE) / Math.max(up, 0.01)
    );
    return ((free - HUB - NAME_GAP) * highest) / beside(angle);
  });
  const reach = Math.max(SHORTEST, Math.min(REACH, ...room));
  const length = (value: number): number => HUB + (reach * value) / highest;
  const ring = length(own);
  const drawn = spokes.map(({ row, angle, lines, figure }) => {
    const end = length(row.value);
    // La cifra, orizzontale, sta dentro il raggio con un margine dalla punta, più grande di lato che in alto; se non ci
    // sta anche in larghezza va sotto il nome.
    const wide = figure.length * GLYPH * NAME_SIZE;
    const radians = (angle * Math.PI) / 180;
    const depth = 14 * Math.abs(Math.cos(radians)) + (wide / 2 + 5) * Math.abs(Math.sin(radians));
    const across = 2 * (end - depth) * Math.sin((half * Math.PI) / 180);
    const inside = end - HUB >= depth + 11 && across >= wide * Math.abs(Math.cos(radians)) + 14 * Math.abs(Math.sin(radians));
    const mine = row.chosen ? " is-chosen" : "";
    return {
      bar: `<path class="wheel-spoke${mine}" d="M${point(HUB, angle - half)}L${point(end, angle - half)}A${end.toFixed(1)} ${end.toFixed(1)} 0 0 1 ${point(end, angle + half)}L${point(HUB, angle + half)}A${String(HUB)} ${String(HUB)} 0 0 0 ${point(HUB, angle - half)}z"/>`,
      words:
        lines.length === 0
          ? ""
          : `${inside ? `<text class="wheel-figure${mine}" transform="translate(${point(end - depth, angle)})" y="4.8" text-anchor="middle">${figure}</text>` : ""}${upright(length(beside(angle)) + NAME_GAP, angle, inside ? lines : [...lines, figure], `wheel-name${mine}`)}`
    };
  });
  const circle = (className: string, radius: number): string =>
    `<circle class="${className}" cx="${String(CENTRE)}" cy="${String(CENTRE)}" r="${radius.toFixed(1)}"/>`;
  const label = t`${subject.name} e i comuni confinanti: un raggio per comune, lungo quanto gli euro pagati per residente. I valori sono nella tabella dei dettagli.`;
  return `<svg class="neighbour-wheel" viewBox="0 0 ${String(SIZE)} ${String(SIZE)}" role="img" aria-label="${escapeHtml(label)}">
${circle("wheel-disc", ring)}${circle("wheel-hub", HUB)}
${drawn.map(spoke => spoke.bar).join("")}${circle("wheel-ring", ring)}
${drawn.map(spoke => spoke.words).join("")}
<text class="wheel-euro" x="${String(CENTRE)}" y="${String(CENTRE + 9)}" text-anchor="middle">€</text>
</svg>`;
}

// Con più di otto raggi, i comuni della ruota in fila dal più alto con la loro cifra; vuoto se li nomina la ruota.
export function wheelList(locale: string, subject: NeighbourSubject): string {
  const { shown, own } = compareNeighbours(subject);
  if (own === null || shown.length <= NAMED) return "";
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return shown
    .map(
      row =>
        `<li${row.chosen ? ' class="is-chosen"' : ""}><span>${escapeHtml(row.name.split("/")[0]?.trim() ?? row.name)}</span> <b>${integer.format(Math.round(row.value))}\u00a0€</b></li>`
    )
    .join("");
}

// --- Tabella e file ------------------------------------------------------------------------------------

export function neighbourTable(t: Translate, locale: string, year: number, subject: NeighbourSubject): CardTable {
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    caption: t`${subject.name} e i comuni confinanti, ${year}: pagamenti dei titoli 1 e 2 per residente. Calcoli del portale su SIOPE e ISTAT.`,
    head: [t`Comune`, t`Euro per residente`],
    rows: compareNeighbours(subject).shown.map(row => [row.name, two.format(row.value)])
  };
}

export function neighbourCsv(t: Translate, year: number, istat: string, subject: NeighbourSubject): CsvFile {
  return {
    filename: `comune-${istat}-vicini-${String(year)}.csv`,
    head: [t`comune`, t`residenti al 1° gennaio ${year}`, t`euro pagati ${year} (titoli 1 e 2)`, t`euro per residente (calcolo del portale)`],
    rows: [subject, ...subject.neighbours].map(row => [row.name, row.residents, row.euros, perResident(row)])
  };
}
