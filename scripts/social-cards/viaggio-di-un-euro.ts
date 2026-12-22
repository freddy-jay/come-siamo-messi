// Una striscia da 100 euro tagliata con le forbici: i quattro pezzi delle uscite volano via, resta il
// carrello. Ogni pezzo è largo quanto i suoi euro, con la stessa scala (quelli caduti sono girati di un
// quarto, col loro nome sopra); la trama continua da un taglio
// all'altro, così si vede che era una striscia sola. Non è una banconota vera.
import { journey, OUTFLOW_IDS, PAGE_CASE, roundedJourney } from "../../src/site/euro-journey-model.ts";
import { must } from "../../src/site/errors.ts";
import { isEuroJourneySnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const CYAN = "#00b9e4";
const YELLOW = "#ffdd00";
const INK = "#06213f";
const WHITE = "#ffffff";

// Pixel per euro, uguale per tutti i pezzi, e altezza della striscia.
const UNIT = 11;
const HEIGHT = 250;

interface Cut {
  readonly year: number;
  readonly total: number;
  readonly left: number;
  // Le uscite nell'ordine in cui stanno sulla striscia, da sinistra: l'ultima a uscire è la più vicina.
  readonly pieces: readonly number[];
}

function cut(): Cut {
  const data = readSnapshot("euro-journey.json", isEuroJourneySnapshot);
  const year = data.coverage.latestYear;
  const rounded = roundedJourney(must(journey(data, PAGE_CASE, "average", year), "viaggio dello stipendio medio"));
  const pieces = [...OUTFLOW_IDS].reverse().map(id => rounded.outflows[id]);
  return { year, total: pieces.reduce((sum, value) => sum + value, rounded.residual), left: rounded.residual, pieces };
}

function euro(context: CardContext, value: number): string {
  const number = figure(context, value);
  return pick(context, `${number} €`, `€${number}`);
}

// Rosette e onde da carta valori, disegnate sulla striscia intera: ogni pezzo ne mostra la sua parte.
function guilloche(width: number): string {
  const waves = Array.from({ length: 15 }, (_, row) => {
    const points = Array.from({ length: Math.ceil(width / 6) + 1 }, (__, i) => {
      const x = i * 6;
      const y = 22 + row * 16.2 + Math.sin(x / 34 + row * 0.55) * 11;
      return `${String(x)},${y.toFixed(1)}`;
    });
    return `<polyline points="${points.join(" ")}"/>`;
  }).join("");
  const rosette = (cx: number, cy: number): string =>
    Array.from(
      { length: 18 },
      (_, i) => `<ellipse cx="${String(cx)}" cy="${String(cy)}" rx="112" ry="38" transform="rotate(${String(i * 10)} ${String(cx)} ${String(cy)})"/>`
    ).join("");
  return `<g fill="none" stroke="#e59a00" stroke-width="1.4" opacity=".55">${waves}${rosette(width * 0.42, HEIGHT / 2)}${rosette(width * 0.88, HEIGHT / 2)}</g>`;
}

// Un pezzo della striscia: from e euros in euro dall'inizio, poi spostato e ruotato senza cambiare misura.
function piece(id: string, from: number, euros: number, total: number, x: number, y: number, turn: number, content: string, shade = { x: 10, y: 16 }): string {
  const width = euros * UNIT;
  const offset = from * UNIT;
  return `<g transform="translate(${x.toFixed(1)} ${String(y)}) rotate(${String(turn)} ${(width / 2).toFixed(1)} ${String(HEIGHT / 2)})">
<rect x="${String(shade.x)}" y="${String(shade.y)}" width="${width.toFixed(1)}" height="${String(HEIGHT)}" fill="${INK}" opacity=".22"/>
<clipPath id="${id}"><rect width="${width.toFixed(1)}" height="${String(HEIGHT)}"/></clipPath>
<g clip-path="url(#${id})"><g transform="translate(${(-offset).toFixed(1)} 0)">
<rect width="${(total * UNIT).toFixed(1)}" height="${String(HEIGHT)}" fill="${YELLOW}"/>
${guilloche(total * UNIT)}
<rect x="9" y="9" width="${(total * UNIT - 18).toFixed(1)}" height="${String(HEIGHT - 18)}" fill="none" stroke="${INK}" stroke-width="4"/>
</g></g>${content}</g>`;
}

function label(x: number, y: number, size: number, text: string, extra = ""): string {
  return `<text x="${x.toFixed(1)}" y="${String(y)}" font-size="${String(size)}" text-anchor="middle" ${extra}>${text}</text>`;
}

// Forbici aperte, con le lame verso l'alto: il perno è nell'origine.
function scissors(x: number, y: number, turn: number): string {
  const half = (side: 1 | -1): string => `<g transform="scale(${String(side)} 1) rotate(17)">
<path d="M-4 16 L-17 -6 L-3 -128 Q1 -138 5 -128 L17 2 L6 20 Z" fill="${WHITE}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
<path d="M-3 8 Q4 38 26 58" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/>
<ellipse cx="44" cy="86" rx="28" ry="36" transform="rotate(-36 44 86)" fill="none" stroke="${INK}" stroke-width="19"/>
</g>`;
  return `<g transform="translate(${x.toFixed(1)} ${String(y)}) rotate(${String(turn)})">${half(1)}${half(-1)}<circle r="10" fill="${YELLOW}" stroke="${INK}" stroke-width="5"/></g>`;
}

interface Fallen {
  // Angolo in alto a sinistra e inclinazione del pezzo caduto.
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  // Nome breve, su una o due righe.
  readonly name: readonly string[];
}

// I quattro posti, nell'ordine dei pezzi sulla striscia: IVA e accise, imposta, lavoratore, azienda.
function places(context: CardContext): readonly Fallen[] {
  const contributions = pick(context, "contributi", "contributions");
  return [
    { x: 644, y: 489, turn: -4, name: [pick(context, "IVA e accise", "VAT, duties")] },
    { x: 902, y: 211, turn: 4, name: [pick(context, "IRPEF", "income tax")] },
    { x: 900, y: 425, turn: -5, name: [contributions, pick(context, "lavoratore", "by worker")] },
    { x: 634, y: 197, turn: -3, name: [contributions, pick(context, "azienda", "by company")] }
  ];
}

// Un pezzo caduto: la sua parte di striscia girata di un quarto (larga HEIGHT, alta quanto i suoi euro),
// con cifra e nome diritti: affiancati se il pezzo è basso, in colonna se è alto.
function fallen(id: string, from: number, euros: number, total: number, place: Fallen, amount: string): string {
  const height = euros * UNIT;
  const middle = height / 2;
  const art = piece(id, from, euros, total, 0, 0, 0, "", { x: 16, y: -10 });
  const lines = (x: number, y: number, size: number): string => place.name.map((line, i) => label(x, y + i * size, size, line, `class="name"`)).join("");
  let words: string;
  if (height > 130) {
    const two = place.name.length > 1;
    const size = two ? 100 : 92;
    const top = middle - (size * 0.8 + place.name.length * 42 + 10) / 2;
    words = `${label(HEIGHT / 2, top + size * 0.8, size, amount, `class="out"`)}${lines(HEIGHT / 2, top + size * 0.8 + 50, 42)}`;
  } else if (place.name.length > 1) {
    words = `${label(50, middle + 19, 54, amount, `class="out"`)}${lines(161, middle - 5, place.name[0] === "contributions" ? 30 : 32)}`;
  } else {
    words = `<text x="${String(HEIGHT / 2)}" y="${(middle + 18).toFixed(1)}" text-anchor="middle"><tspan class="out" font-size="54">${amount}</tspan><tspan class="name" font-size="34" dx="12">${place.name.join(" ")}</tspan></text>`;
  }
  return `<g transform="translate(${String(place.x)} ${String(place.y)}) rotate(${String(place.turn)} ${String(HEIGHT / 2)} ${middle.toFixed(1)})">
<g transform="translate(${String(HEIGHT)} 0) rotate(90)">${art}</g>${words}</g>`;
}

function drawing(context: CardContext): string {
  const { year, total, left, pieces } = cut();
  const heroX = 48;
  const heroY = 228;
  const heroWidth = left * UNIT;
  const spots = places(context);
  let from = left;
  const flying = pieces.map((euros, i) => {
    const art = fallen(`p${String(i)}`, from, euros, total, must(spots[i], "posto del pezzo"), euro(context, euros));
    from += euros;
    return art;
  });
  const hero = piece(
    "hero",
    0,
    left,
    total,
    heroX,
    heroY,
    0,
    `${label(heroWidth / 2, 52, 40, pick(context, "nel carrello circa", "in the cart, about"), `class="note"`)}
${label(heroWidth / 2, 190, 150, euro(context, left), `class="big"`)}
${label(heroWidth / 2, 231, 40, pick(context, "tolte anche IVA e accise", "after VAT and duties too"), `class="note"`)}`
  );
  const cutX = heroX + heroWidth + 27;
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
${hero}${flying.join("")}
<path d="M${cutX.toFixed(1)} 204 V400" stroke="${INK}" stroke-width="5" stroke-dasharray="14 12" fill="none"/>
${scissors(cutX, 466, 0)}
<text x="48" y="582" class="foot">${pick(context, `Single, paga media, ${String(year)}`, `Single, average pay, ${String(year)}`)}</text>
<text x="1152" y="72" class="site" text-anchor="end">${SITE_DOMAIN}</text>
</svg>`;
}

const css = `
body { background: ${CYAN}; }
svg { position: absolute; inset: 0; fill: ${INK}; }
h1 { position: absolute; z-index: 1; left: 48px; top: 34px; font: 800 82px/1 "Bricolage Grotesque"; letter-spacing: -.02em; color: ${INK}; }
h1 span { display: block; font-size: 40px; font-weight: 600; letter-spacing: 0; margin-bottom: 8px; }
h1 b { font-weight: 800; color: ${WHITE}; }
.big { font-family: "Anton"; }
.out { font-family: "Anton"; }
.note { font: 700 40px "Bricolage Grotesque"; paint-order: stroke; stroke: ${YELLOW}; stroke-width: 8px; }
.name { font-family: "Anton"; letter-spacing: .01em; paint-order: stroke; stroke: ${YELLOW}; stroke-width: 7px; stroke-linejoin: round; }
.foot { font: 600 32px "Bricolage Grotesque"; }
.site { font: 700 30px "Space Mono"; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { total, left } = cut();
    return pick(
      context,
      `Una striscia da ${euro(context, total)} tagliata con le forbici: quattro pezzi volano via (IVA e accise, IRPEF, contributi del lavoratore e dell’azienda) e ne resta uno da circa ${euro(context, left)}, quello che finisce nel carrello, tolte anche le tasse nei prezzi.`,
      `A ${euro(context, total)} strip cut with scissors: four pieces fly off (VAT and duties, income tax, worker’s and company’s contributions) and one of about ${euro(context, left)} is left, what ends up in the cart after the taxes in prices too.`
    );
  },
  css,
  body: context => {
    const { total } = cut();
    const headline = pick(
      context,
      `<span>Per uno stipendio</span>l’azienda spende <b>${euro(context, total)}</b>`,
      `<span>For one salary</span>a company spends <b>${euro(context, total)}</b>`
    );
    return `<h1>${headline}</h1>${drawing(context)}`;
  }
};
