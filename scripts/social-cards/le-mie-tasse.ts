// Lo scontrino dell'IRPEF strappato in due: ogni pezzo è largo quanto la sua quota di imposta e porta le sue
// persone, tutte della stessa misura. Due pezzi quasi uguali, uno con poche persone.
import { must } from "../../src/site/errors.ts";
import { pairGroups, taxFigures } from "../../src/site/taxes-model.ts";
import { isIrpefSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const INK = "#0d2a21";
const PAPER = "#fffdf3";
const RED = "#e8380d";
const MINT = "#37e2a5";

interface Split {
  readonly year: number;
  readonly limit: number;
  // Persone ed euro di IRPEF su 100 del gruppo più alto, arrotondati al decimo come sulla pagina.
  readonly people: number;
  readonly euros: number;
}

function split(): Split {
  const figures = must(taxFigures(readSnapshot("irpef.json", isIrpefSnapshot)), "cifre dell'IRPEF");
  const top = must(pairGroups(figures).at(-1), "gruppo più alto");
  const tenth = (value: number): number => Math.round(value * 10) / 10;
  return { year: figures.taxYear, limit: must(top.lower, "soglia del gruppo"), people: tenth(top.taxpayerShare), euros: tenth(top.taxShare) };
}

function euro(context: CardContext, value: number, decimals: number): string {
  const number = figure(context, value, decimals);
  return pick(context, `${number} €`, `€${number}`);
}

const TOP = 118;
const BOTTOM = 600;
const LEFT = 48;
const RIGHT = 1152;
const GAP = 34;
const TOOTH = 9;
// La stessa misura per tutte le persone, nei due pezzi.
const SCALE = 0.78;
const PITCH = 21.8;

// Lo strappo: denti alterni attorno al bordo nominale, con media zero, così la larghezza resta esatta.
function tear(x: number): string[] {
  const steps = 16;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const edge = i === 0 || i === steps ? 0 : (i % 2 === 0 ? 1 : -1) * (i % 4 < 2 ? TOOTH : TOOTH * 1.7);
    return `${(x + edge).toFixed(1)},${(TOP + ((BOTTOM - TOP) * i) / steps).toFixed(1)}`;
  });
}

function paper(from: number, to: number, torn: "left" | "right"): string {
  const points =
    torn === "right"
      ? [`${String(from)},${String(TOP)}`, ...tear(to), `${String(from)},${String(BOTTOM)}`]
      : [...tear(from), `${to.toFixed(1)},${String(BOTTOM)}`, `${to.toFixed(1)},${String(TOP)}`];
  return `<polygon points="${points.join(" ")}" fill="${PAPER}"/>`;
}

// Una persona, intera o solo la parte fra start ed end della sua larghezza.
function person(x: number, y: number, colour: string, start: number, end: number): string {
  const shape = `<circle cx="13" cy="7" r="7"/><path d="M1 33V26C1 19 6 16 13 16S25 19 25 26V33Z"/>`;
  const whole = start === 0 && end === 1;
  const id = `cut-${String(Math.round(start * 100))}-${String(Math.round(end * 100))}`;
  const clip = whole ? "" : `<clipPath id="${id}"><rect x="${String(start * 26)}" y="0" width="${String((end - start) * 26)}" height="34"/></clipPath>`;
  const ghost = whole ? "" : `<g fill="${INK}" opacity="0.13">${shape}</g>`;
  return `<g transform="translate(${x.toFixed(1)} ${String(y)}) scale(${String(SCALE)})">${clip}${ghost}<g fill="${colour}"${whole ? "" : ` clip-path="url(#${id})"`}>${shape}</g></g>`;
}

// count persone in righe da columns; l'ultima può essere una frazione.
function crowd(x: number, y: number, count: number, columns: number, colour: string, fromRight: boolean): string {
  const whole = Math.floor(count + 1e-9);
  const rest = Math.round((count - whole) * 10) / 10;
  return Array.from({ length: whole + (rest > 0 ? 1 : 0) }, (_, i) => {
    const partial = i === whole;
    // La persona divisa fra i due gruppi: a sinistra la prima parte, a destra il resto.
    const start = partial && fromRight ? 1 - rest : 0;
    const end = partial && !fromRight ? rest : 1;
    return person(x + (i % columns) * PITCH, y + Math.floor(i / columns) * 30, colour, start, end);
  }).join("");
}

function text(x: number, y: number, size: number, content: string, colour = INK, extra = ""): string {
  return `<text x="${x.toFixed(1)}" y="${String(y)}" font-size="${String(size)}" fill="${colour}" ${extra}>${content}</text>`;
}

// La riga tratteggiata dello scontrino sopra l'importo.
function rule(from: number, to: number): string {
  return `<path d="M${from.toFixed(1)} ${String(TOP + 289)}H${to.toFixed(1)}" stroke="${INK}" stroke-width="3" stroke-dasharray="10 9" opacity="0.45"/>`;
}

interface Half {
  readonly x: number;
  readonly to: number;
  readonly colour: string;
  readonly people: number;
  readonly euros: number;
  readonly income: string;
  readonly fromRight: boolean;
}

// Ogni pezzo è una frase intera, dall'alto in basso: quanti contribuenti, quanta IRPEF.
function half(context: CardContext, part: Half): string {
  const percent = (value: number): string => `${figure(context, value, 1)}%`;
  const bold = `font-weight="700" letter-spacing="-3"`;
  const { x, colour } = part;
  return `${text(x - 2, TOP + 74, 76, percent(part.people), colour, bold)}
${text(x, TOP + 113, 32, pick(context, "dei contribuenti,", "of taxpayers,"), INK, `font-weight="700" letter-spacing="-1"`)}
${text(x, TOP + 148, 30, part.income, INK, `letter-spacing="-1"`)}
${crowd(x, TOP + 162, part.people, 24, colour, part.fromRight)}
${rule(x, part.to - 30)}
${text(x, TOP + 323, 40, pick(context, "pagano il", "pay"), colour, bold)}
${text(x - 5, TOP + 416, 108, percent(part.euros), colour, `font-weight="700" letter-spacing="-6"`)}
${text(x, TOP + 458, 40, pick(context, "dell’IRPEF", "of income tax"), colour, bold)}`;
}

function body(context: CardContext): string {
  const data = split();
  const cut = LEFT + ((RIGHT - LEFT - GAP) * data.euros) / 100;
  const rest = cut + GAP;
  const limit = euro(context, data.limit, 0);
  const year = String(data.year);
  const title = pick(context, `Chi paga l’IRPEF? ${year}`, `Who pays IRPEF? Italy ${year}`);
  const top: Half = {
    x: LEFT + 30,
    to: cut,
    colour: RED,
    people: data.people,
    euros: data.euros,
    income: pick(context, `redditi oltre ${limit}`, `income over ${limit}`),
    fromRight: false
  };
  const others: Half = {
    x: rest + 34,
    to: RIGHT,
    colour: INK,
    people: 100 - data.people,
    euros: 100 - data.euros,
    income: pick(context, `redditi fino a ${limit}`, `income up to ${limit}`),
    fromRight: true
  };
  return `<svg width="1200" height="630" viewBox="0 0 1200 630" font-family="Space Mono, monospace">
<rect width="1200" height="630" fill="${MINT}"/>
${text(LEFT, 84, context.lang === "en" ? 48 : 56, title, INK, `font-weight="700" letter-spacing="-2"`)}
${text(RIGHT, 82, 30, SITE_DOMAIN, INK, `text-anchor="end" letter-spacing="-1.5"`)}
<g transform="rotate(-1.2 ${String(cut)} ${String(BOTTOM)})">
<g transform="translate(10 12)" opacity="0.16">${paper(LEFT, cut, "right").replace(PAPER, INK)}</g>
${paper(LEFT, cut, "right")}
${half(context, top)}
</g>
<g transform="rotate(0.7 ${String(rest)} ${String(BOTTOM)})">
<g transform="translate(10 12)" opacity="0.16">${paper(rest, RIGHT, "left").replace(PAPER, INK)}</g>
${paper(rest, RIGHT, "left")}
${half(context, others)}
</g>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const data = split();
    const limit = euro(context, data.limit, 0);
    const n = (value: number): string => figure(context, value, 1);
    return pick(
      context,
      `Chi paga l’IRPEF nel ${String(data.year)}, su uno scontrino strappato in due: il ${n(data.people)}% dei contribuenti, con redditi oltre ${limit}, paga il ${n(data.euros)}%; il ${n(100 - data.people)}% paga il ${n(100 - data.euros)}%.`,
      `Who pays Italy’s income tax (IRPEF) in ${String(data.year)}, on a receipt torn in two: ${n(data.people)}% of taxpayers, with income over ${limit}, pay ${n(data.euros)}%; ${n(100 - data.people)}% pay ${n(100 - data.euros)}%.`
    );
  },
  css: "svg { display: block; }",
  body
};
