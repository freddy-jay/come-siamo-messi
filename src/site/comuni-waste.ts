// La quinta domanda di /comuni, «Per i rifiuti, il tuo comune paga più dei vicini?»: una ruota con un raggio per
// comune, quello scelto e i confinanti, dal più alto in senso orario. La lunghezza parte dal bordo del mozzo (lo
// zero) e la scala è una sola; il cerchio è alto quanto il comune scelto, così un raggio che ne esce ha pagato di
// più. Foglia senza DOM: la usano src/site/comuni-page.ts e test/comuni.test.ts.
//
// Euro per residente = raccolta dei rifiuti (1.03.02.15.004) più conferimento in discarica (1.03.02.15.005),
// diviso i residenti al 1° gennaio. Un comune su quattro ha quasi zero su queste due voci: sotto MIN_WASTE non si
// confronta, perché quello zero non vuol dire che i rifiuti non si pagano.

import type { CardTable } from "./card-table.ts";
import type { CsvFile } from "./csv.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import type { ComuniNeighbour, Translate } from "./types.ts";

// Euro per residente: sotto, il dato non basta per un confronto. Scelta del portale.
export const MIN_WASTE = 50;

export interface WasteComune {
  readonly name: string;
  readonly value: number;
  readonly chosen: boolean;
}

export interface WasteSubjectName {
  readonly name: string;
  readonly residents: number | null;
}

export interface WasteComparison {
  readonly name: string;
  // null: il comune scelto ha troppo poco su queste voci (o ISTAT non ne pubblica i residenti).
  readonly own: number | null;
  // I comuni con il dato, dal più alto; compreso quello scelto, se ce l'ha.
  readonly shown: readonly WasteComune[];
  // I vicini fuori dal confronto; residents null: ISTAT non ne pubblica i residenti.
  readonly missing: readonly WasteSubjectName[];
  readonly higher: number;
  readonly neighbours: number;
}

export interface WasteSubject {
  readonly name: string;
  readonly residents: number | null;
  readonly waste: number;
  readonly neighbours: readonly ComuniNeighbour[];
}

const perResident = (euros: number, residents: number | null): number | null => {
  const value = residents !== null && residents > 0 ? euros / residents : null;
  return value !== null && value >= MIN_WASTE ? value : null;
};

export function compareWaste(subject: WasteSubject): WasteComparison {
  const own = perResident(subject.waste, subject.residents);
  const rows = subject.neighbours.map(row => ({ name: row.name, residents: row.residents, value: perResident(row.waste, row.residents) }));
  const near = rows.flatMap(({ name, value }): readonly WasteComune[] => (value === null ? [] : [{ name, value, chosen: false }]));
  const shown = [...(own === null ? [] : [{ name: subject.name, value: own, chosen: true }]), ...near].sort(
    (a, b) => b.value - a.value || Number(b.chosen) - Number(a.chosen) || a.name.localeCompare(b.name, "it")
  );
  return {
    name: subject.name,
    own,
    shown,
    missing: rows.filter(row => row.value === null).map(({ name, residents }) => ({ name, residents })),
    // Il confronto è fra le cifre stampate: a parità d'arrotondamento non si dice «di più».
    higher: own === null ? 0 : near.filter(row => Math.round(row.value) > Math.round(own)).length,
    neighbours: near.length
  };
}

// Che cosa dice la ruota, in una riga sotto la cifra.
function finding(t: Translate, waste: WasteComparison): string {
  const { neighbours, higher } = waste;
  if (neighbours === 0 && waste.missing.length === 0) return t`Non confina con nessun comune`;
  if (neighbours === 0) return t`Nessun comune confinante ha un dato da confrontare`;
  if (waste.own === null) return t`Troppo poco per un confronto. Nella ruota ci sono solo i vicini`;
  const equal = waste.shown.filter(row => !row.chosen && Math.round(row.value) === Math.round(waste.own ?? 0)).length;
  if (neighbours === 1)
    return higher === 1
      ? t`Il comune vicino nella ruota ha pagato di più`
      : equal === 1
        ? t`Il comune vicino nella ruota ha pagato uguale`
        : t`Il comune vicino nella ruota ha pagato di meno`;
  if (higher === neighbours) return t`Tutti i ${neighbours} comuni vicini nella ruota hanno pagato di più`;
  if (higher === 0)
    return equal === 0
      ? t`Tutti i ${neighbours} comuni vicini nella ruota hanno pagato di meno`
      : t`Nessuno dei ${neighbours} comuni vicini nella ruota ha pagato di più`;
  return higher === 1
    ? t`1 dei ${neighbours} comuni vicini nella ruota ha pagato di più`
    : t`${higher} dei ${neighbours} comuni vicini nella ruota hanno pagato di più`;
}

export function wasteTexts(t: Translate, locale: string, year: number, subject: WasteSubject, example: boolean): Readonly<Record<string, string>> {
  const waste = compareWaste(subject);
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  return {
    "comuni-waste-label":
      waste.own === null
        ? subject.residents === null
          ? t`Il comune di ${waste.name}: residenti non pubblicati, nessun confronto`
          : t`Il comune di ${waste.name} nel ${year}: meno di ${MIN_WASTE}\u00a0€ per residente pagati per raccolta e discarica dei rifiuti`
        : example
          ? t`Il comune di ${waste.name}, per esempio, nel ${year} ha pagato per raccolta e discarica dei rifiuti, per residente`
          : t`Il comune di ${waste.name} nel ${year} ha pagato per raccolta e discarica dei rifiuti, per residente`,
    "comuni-waste-value": waste.own === null ? "" : t`${integer.format(Math.round(waste.own))}\u00a0€`,
    "comuni-waste-note": finding(t, waste),
    "comuni-waste-key":
      waste.own === null
        ? t`Euro per residente`
        : waste.higher === 0
          ? t`Euro per residente. Il cerchio è la cifra di ${waste.name}`
          : t`Euro per residente. Il cerchio è la cifra di ${waste.name}: chi ne esce ha pagato di più`
  };
}

// --- La ruota ------------------------------------------------------------------------------------------

const SIZE = 358;
const CENTRE = SIZE / 2;
const HUB = 34;
// Dal mozzo alla punta del raggio più lungo: si accorcia, fino a SHORTEST, se un nome lungo non starebbe nel riquadro.
const REACH = 75;
const REACH_UPRIGHT = 100;
const SHORTEST = 28;
// Larghezza media di un carattere, in parti del corpo del testo (.neighbour-wheel text).
const GLYPH = 0.56;
const NAME_SIZE = 14;
const NAME_SIZE_RADIAL = 13;
const NAME_LINE = 14;
// Fino a otto raggi, 93 comuni su 100, i nomi stanno dritti; oltre si toccherebbero e seguono il raggio.
const UPRIGHT = 8;
const NAME_GAP = 6;
// Sotto questa lunghezza la cifra non sta nel raggio: va accanto al nome.
const FIGURE_ROOM = 25;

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

// Quanto spazio c'è dal centro al bordo del riquadro in una direzione.
const edge = (degrees: number): number => {
  const angle = (degrees * Math.PI) / 180;
  return CENTRE / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle)));
};

// Un testo lungo il raggio, sempre leggibile da sinistra a destra: a sinistra del centro si gira.
function along(radius: number, degrees: number, text: string, className: string, shift: number, inward: boolean): string {
  const flipped = degrees > 180;
  const anchor = inward === flipped ? "start" : "end";
  return `<text class="${className}" transform="translate(${point(radius, degrees)}) rotate(${(degrees + (flipped ? 90 : -90)).toFixed(1)})" y="${shift.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(text)}</text>`;
}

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

// Il disegno come SVG, vuoto se non c'è un confinante con il dato.
export function wasteWheel(t: Translate, locale: string, subject: WasteSubject): string {
  const waste = compareWaste(subject);
  const highest = waste.shown[0]?.value;
  if (waste.neighbours === 0 || highest === undefined) return "";
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const step = 360 / waste.shown.length;
  const half = Math.min(step * 0.45, 14);
  const straight = waste.shown.length <= UPRIGHT;
  // Il raggio con cui ogni nome, scritto fuori dal più lungo fra il suo raggio e il cerchio, resta nel riquadro.
  const room = waste.shown.map((row, index) => {
    const lines = nameLines(row.name);
    // Lungo il raggio una cifra che non ci sta va in coda al nome: quattro caratteri in più.
    const figure = !straight && (REACH * row.value) / highest < FIGURE_ROOM && lines.length > 1 ? 4 : 0;
    const wide = (Math.max(...lines.map(line => line.length)) + figure) * GLYPH * (straight ? NAME_SIZE : NAME_SIZE_RADIAL);
    const degrees = index * step;
    const [across, up] = [Math.abs(Math.sin((degrees * Math.PI) / 180)), Math.abs(Math.cos((degrees * Math.PI) / 180))];
    const free = straight
      ? Math.min(
          anchorAt(degrees) === "middle" ? CENTRE : (CENTRE - wide) / Math.max(across, 0.01),
          (CENTRE - (lines.length + 1) * NAME_LINE) / Math.max(up, 0.01)
        )
      : edge(degrees) - wide;
    return ((free - HUB - NAME_GAP) * highest) / Math.max(row.value, waste.own ?? 0);
  });
  const reach = Math.max(SHORTEST, Math.min(straight ? REACH_UPRIGHT : REACH, ...room));
  const length = (value: number): number => HUB + (reach * value) / highest;
  const ring = waste.own === null ? null : length(waste.own);
  const spokes = waste.shown.map((row, index) => {
    const angle = index * step;
    const end = length(row.value);
    const inside = end - HUB >= FIGURE_ROOM;
    const figure = integer.format(Math.round(row.value));
    const mine = row.chosen ? " is-chosen" : "";
    const lines = nameLines(row.name);
    // Una cifra che non sta nel raggio va sotto un nome di una riga, o in coda alla più corta delle due.
    const short = (lines[0]?.length ?? 0) < (lines[1]?.length ?? 0) ? 0 : 1;
    const names = inside ? lines : straight || lines.length === 1 ? [...lines, figure] : lines.map((line, at) => (at === short ? `${line} ${figure}` : line));
    const start = Math.max(end, ring ?? 0) + NAME_GAP;
    return {
      bar: `<path class="wheel-spoke${mine}" d="M${point(HUB, angle - half)}L${point(end, angle - half)}A${end.toFixed(1)} ${end.toFixed(1)} 0 0 1 ${point(end, angle + half)}L${point(HUB, angle + half)}A${String(HUB)} ${String(HUB)} 0 0 0 ${point(HUB, angle - half)}z"/>`,
      words: [
        !inside
          ? ""
          : straight
            ? `<text class="wheel-figure${mine}" transform="translate(${point(end - 14, angle)})" y="4.8" text-anchor="middle">${figure}</text>`
            : along(end - 4, angle, figure, `wheel-figure${mine}`, 4.4, true),
        ...(straight ? [upright(start, angle, names, `wheel-name${mine}`)] : []),
        ...(straight ? [] : names).map((line, at) =>
          along(start, angle, line, `wheel-name${mine}`, (at - (names.length - 1) / 2) * (NAME_LINE - 2) + 4.4, false)
        )
      ].join("")
    };
  });
  const label = t`${waste.name} e i comuni confinanti: un raggio per comune, lungo quanto gli euro per residente pagati per i rifiuti. I valori sono nella tabella dei dettagli.`;
  return `<svg class="neighbour-wheel${straight ? "" : " is-radial"}" viewBox="0 0 ${String(SIZE)} ${String(SIZE)}" role="img" aria-label="${escapeHtml(label)}">
${ring === null ? "" : `<circle class="wheel-disc" cx="${String(CENTRE)}" cy="${String(CENTRE)}" r="${ring.toFixed(1)}"/>`}<circle class="wheel-hub" cx="${String(CENTRE)}" cy="${String(CENTRE)}" r="${String(HUB)}"/>
${spokes.map(spoke => spoke.bar).join("")}${ring === null ? "" : `<circle class="wheel-ring" cx="${String(CENTRE)}" cy="${String(CENTRE)}" r="${ring.toFixed(1)}"/>`}
${spokes.map(spoke => spoke.words).join("")}
<path class="wheel-bin" transform="translate(${String(CENTRE - 12)} ${String(CENTRE - 14)})" d="M2 6h20M8.5 6V3h7v3M4.5 6l1.5 19h12l1.5-19M9.5 11l.5 9M14.5 11l-.5 9"/>
</svg>`;
}

// --- Tabella e file ------------------------------------------------------------------------------------

export function wasteTable(t: Translate, locale: string, year: number, subject: WasteSubject): CardTable {
  const two = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const waste = compareWaste(subject);
  return {
    caption: t`${waste.name} e i comuni confinanti, ${year}: euro per residente pagati per raccolta dei rifiuti e discarica. Calcoli del portale su SIOPE e ISTAT.`,
    head: [t`Comune`, t`Euro per residente`],
    rows: [
      ...waste.shown.map(row => [row.name, two.format(row.value)]),
      ...[...(waste.own === null ? [subject] : []), ...waste.missing].map(({ name, residents }) => [
        name,
        residents === null ? t`residenti non pubblicati` : t`meno di ${MIN_WASTE}, non confrontato`
      ])
    ]
  };
}

export function wasteCsv(t: Translate, year: number, istat: string, subject: WasteSubject): CsvFile {
  return {
    filename: `comune-${istat}-rifiuti-${String(year)}.csv`,
    head: [
      t`comune`,
      t`residenti al 1° gennaio ${year}`,
      t`euro pagati ${year} per i rifiuti (1.03.02.15.004 e 1.03.02.15.005)`,
      t`euro per residente (calcolo del portale)`
    ],
    rows: [subject, ...subject.neighbours].map(row => [
      row.name,
      row.residents,
      row.waste,
      row.residents !== null && row.residents > 0 ? row.waste / row.residents : null
    ])
  };
}
