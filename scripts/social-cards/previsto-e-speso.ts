// Anteprima di /previsto-e-speso: il nastro del ritiro bagagli, con sopra i soldi autorizzati e non pagati
// entro l'anno. Una valigia per categoria (quelle dello scontrino della pagina), l'area di ogni valigia in
// proporzione al suo importo; la più grande ha il cartellino con la cifra. Tutto esce dallo snapshot.
import { must } from "../../src/site/errors.ts";
import { categoryFigures, spendingFigures } from "../../src/site/execution-model.ts";
import { isExecutionSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const INK = "#17130f";
const PAPER = "#fff7e0";
const BILLION = 1_000_000_000;
// Il piano del nastro: le valigie ci poggiano sopra con le rotelle.
const BELT = 520;
const FIRST = 40;
const LAST = 1068;
const GAP = 16;
// Larghezza su altezza, uguale per tutte: così l'area segue l'importo.
const SHAPE = 1.2;
// La più grande e le altre; l'ultima è la somma delle categorie restanti, grigia.
const FILLS: readonly string[] = ["#e8432c", "#1f5fd6", "#12875a", "#7a3fb0", "#e8760f"];
const REST_FILL = "#8d867c";

interface Figures {
  readonly year: string;
  readonly unpaid: string;
  readonly lead: string;
  readonly values: readonly number[];
}

function read(context: CardContext): Figures {
  const data = readSnapshot("execution.json", isExecutionSnapshot);
  const spending = must(spendingFigures(data), "spese dell'ultimo rendiconto");
  const { tiles } = must(categoryFigures(data), "non pagato per categoria");
  return {
    year: String(spending.year),
    unpaid: figure(context, spending.unspent / BILLION, 1),
    lead: figure(context, tiles.lead.value / BILLION, 1),
    values: [tiles.lead, ...tiles.side].map(tile => tile.value)
  };
}

const n = (value: number): string => value.toFixed(1);

function rect(x: number, y: number, width: number, height: number, radius: number, extra: string): string {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${n(radius)}" ${extra}/>`;
}

function suitcases(values: readonly number[]): {
  readonly drawing: string;
  readonly lead: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
} {
  const roots = values.map(value => Math.sqrt(value));
  const unit = (LAST - FIRST - GAP * (values.length - 1)) / roots.reduce((sum, root) => sum + root, 0);
  let x = FIRST;
  let lead = { x: 0, y: 0, w: 0, h: 0 };
  const drawing = roots.map((root, index) => {
    const w = root * unit;
    const h = w / SHAPE;
    const y = BELT - h - 10;
    if (index === 0) lead = { x, y, w, h };
    const last = index === roots.length - 1;
    const fill = last ? REST_FILL : must(FILLS[index], "colore della valigia");
    const stroke = `stroke="${INK}" stroke-width="7"`;
    const handle = rect(x + w * 0.33, y - h * 0.13, w * 0.34, h * 0.2, 12, `fill="none" ${stroke}`);
    const wheels = [0.18, 0.82].map(at => `<circle cx="${n(x + w * at)}" cy="${n(BELT - 8)}" r="9" fill="${INK}"/>`).join("");
    // La più grande porta il cartellino: niente cinghie sotto il testo.
    const straps = index === 0 ? "" : [0.2, 0.72].map(at => rect(x + w * at, y, w * 0.08, h, 0, `fill="${INK}" opacity="0.28"`)).join("");
    // Un cartellino bianco appeso al manico: dice «bagaglio», non porta dati.
    const label =
      index === 0
        ? ""
        : `<path d="M${n(x + w * 0.56)} ${n(y - h * 0.1)} q14 4 14 24" fill="none" stroke="${INK}" stroke-width="3"/><g transform="rotate(-14 ${n(x + w * 0.56 + 14)} ${n(y - h * 0.1 + 24)})">${rect(x + w * 0.56, y - h * 0.1 + 22, 28, 42, 6, `fill="${PAPER}" stroke="${INK}" stroke-width="4"`)}<circle cx="${n(x + w * 0.56 + 14)}" cy="${n(y - h * 0.1 + 31)}" r="3.5" fill="${INK}"/></g>`;
    const out = `${handle}${wheels}${rect(x, y, w, h, Math.min(22, w * 0.14), `fill="${fill}" ${stroke}`)}${straps}${label}${index === 0 ? "" : `<text class="money" x="${n(x + w * 0.46)}" y="${n(y + h * 0.5 + w * 0.19)}" font-size="${n(w * 0.52)}">€</text>`}`;
    x += w + GAP;
    return out;
  });
  return { drawing: drawing.join(""), lead };
}

// Chi aspetta al nastro: un omino piccolo, con la sua valigia che non è arrivata.
const WAITER = `
<g transform="translate(1138 578) scale(1.18)" fill="${INK}">
  <path d="M-17 0 L-10 -62 H10 L17 0 H6 L0 -44 L-6 0 Z"/>
  <path d="M-19 -58 Q-18 -116 0 -116 Q18 -116 19 -58 Z"/>
  <circle cx="-2" cy="-139" r="19"/>
  <path d="M10 -104 Q40 -112 16 -141" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>
  <text class="puzzled" x="30" y="-132">?</text>
</g>`;

function belt(): string {
  const slats = Array.from({ length: 22 }, (_, index) => {
    const x = -20 + index * 52;
    return `<path d="M${String(x)} ${String(BELT + 4)} l-18 40" stroke="#57504a" stroke-width="5"/>`;
  }).join("");
  return `
<rect x="-10" y="${String(BELT)}" width="1112" height="48" rx="24" fill="#2e2925"/>
<g clip-path="url(#belt)">${slats}</g>
<rect x="-10" y="${String(BELT)}" width="1112" height="48" rx="24" fill="none" stroke="${INK}" stroke-width="6"/>`;
}

function body(context: CardContext): string {
  const f = read(context);
  const { drawing, lead } = suitcases(f.values);
  const unit = pick(context, "miliardi di euro", "billion euros");
  const what = pick(
    context,
    `<span>che nel ${f.year} lo Stato poteva</span><span>spendere e non ha pagato</span>`,
    `<span>the State could have spent</span><span>in ${f.year} but did not pay</span>`
  );
  const ask = pick(context, "Per chi erano?", "Who were they for?");
  const tag = [pick(context, "Regioni, Comuni", "Regions, towns"), pick(context, "e altri enti", "and other bodies")];
  const tagWidth = 266;
  const tagHeight = 150;
  const tagX = lead.x + (lead.w - tagWidth) / 2;
  const tagY = lead.y + (lead.h - tagHeight) / 2;
  const middle = n(tagX + tagWidth / 2);
  return `
<svg viewBox="0 0 1200 630" width="1200" height="630">
  <defs><clipPath id="belt"><rect x="-10" y="${String(BELT)}" width="1112" height="48" rx="24"/></clipPath></defs>
  <rect x="0" y="568" width="1200" height="62" fill="#e8b400"/>
  ${belt()}
  ${drawing}
  ${WAITER}
  <g transform="rotate(-3 ${middle} ${n(tagY + tagHeight / 2)})">
    ${rect(tagX, tagY, tagWidth, tagHeight, 14, `fill="${PAPER}" stroke="${INK}" stroke-width="5"`)}
    <text class="big" x="${middle}" y="${n(tagY + 68)}">${f.lead}</text>
    <text class="to" x="${middle}" y="${n(tagY + 103)}">${must(tag[0], "cartellino")}</text>
    <text class="to" x="${middle}" y="${n(tagY + 135)}">${must(tag[1], "cartellino")}</text>
  </g>
</svg>
<p class="hero">${f.unpaid}</p>
<div class="words"><p class="unit">${unit}</p><p class="what">${what}</p></div>
<p class="ask">${ask}</p>
<p class="site">${SITE_DOMAIN}</p>`;
}

const css = `
body { background: #ffcc00; color: ${INK}; }
svg { position: absolute; inset: 0; }
p { margin: 0; white-space: nowrap; }
.hero { position: absolute; left: 46px; top: 14px; font: 400 250px/1.05 "Anton", sans-serif; }
.words { position: absolute; left: 566px; top: 44px; }
.unit { font: 400 82px/1.1 "Anton", sans-serif; text-transform: uppercase; }
.what { font: 800 40px/1.18 "Bricolage Grotesque", sans-serif; }
.what span { display: block; }
.ask { position: absolute; right: 48px; top: 248px; padding: 4px 26px 14px; background: ${INK}; color: #ffcc00; font: 400 66px/1.1 "Caveat Brush", cursive; transform: rotate(-2deg); }
.site { position: absolute; left: 48px; bottom: 16px; font: 700 30px/34px "Space Mono", monospace; letter-spacing: -0.03em; }
.big { font: 400 66px "Anton", sans-serif; fill: ${INK}; text-anchor: middle; }
.to { font: 800 30px "Bricolage Grotesque", sans-serif; fill: ${INK}; text-anchor: middle; }
.money { font-family: "Anton", sans-serif; fill: ${PAPER}; text-anchor: middle; }
.puzzled { font: 400 62px "Caveat Brush", cursive; fill: ${INK}; text-anchor: middle; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const f = read(context);
    return pick(
      context,
      `Valigie su un nastro bagagli, grandi quanto gli importi: ${f.unpaid} miliardi di euro autorizzati per il ${f.year} e non pagati entro l'anno, di cui ${f.lead} per Regioni, Comuni e altri enti.`,
      `Suitcases on a baggage belt, sized by amount: ${f.unpaid} billion euros authorised for ${f.year} and not paid within the year, ${f.lead} of them for Regions, towns and other bodies.`
    );
  },
  css,
  body
};
