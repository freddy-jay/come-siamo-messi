// Anteprima di /pressione-fiscale: la pressione presa alla lettera. La pressa nera spinge la cifra enorme (la parte
// di tasse e contributi) sulla base: 100 tacche, una per euro prodotto, scure esattamente quanto la cifra.
import { countryRanking, levelFigures } from "../../src/site/tax-burden-model.ts";
import { must } from "../../src/site/errors.ts";
import { isComeVaSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { CARD_HEIGHT, CARD_WIDTH, figure, pick, readSnapshot, type SocialCard } from "./card.ts";

const ORANGE = "#ff5a0a";
const BLACK = "#11100e";
const CONCRETE = "#c4c0b6";
const PAPER = "#f4f1ea";

interface Figures {
  readonly year: string;
  readonly italy: number;
  readonly higher: number;
}

function figures(): Figures {
  const snapshot = readSnapshot("come-va.json", isComeVaSnapshot);
  const level = must(levelFigures(snapshot), "pressione fiscale di Italia e UE");
  const ranking = must(countryRanking(snapshot), "classifica dei 27 paesi");
  return { year: level.year, italy: level.italy, higher: ranking.higher };
}

// Dove finisce la pressa e dove comincia la base.
const PLATE = 164;
const FLOOR = 450;

// La grana del cemento, con una formula fissa.
function grain(): string {
  return Array.from({ length: 200 }, (_, index) => {
    const x = (index * 397) % CARD_WIDTH;
    const y = FLOOR + 14 + ((index * 61) % (CARD_HEIGHT - FLOOR - 18));
    return `<circle cx="${String(x)}" cy="${String(y)}" r="${String(1 + (index % 3) * 0.7)}"/>`;
  }).join("");
}

// La base: 100 tacche uguali, una per euro; l'ultima scura è piena solo per la parte che le spetta.
function base(italy: number): string {
  const step = (CARD_WIDTH - 96) / 100;
  const cell = (x: number, width: number, fill: string): string => `<rect x="${x.toFixed(2)}" y="474" width="${width.toFixed(2)}" height="50" fill="${fill}"/>`;
  return Array.from({ length: 100 }, (_, index) => {
    const x = 48 + index * step;
    const share = Math.min(1, Math.max(0, italy - index));
    return cell(x, step - 3, PAPER) + (share > 0 ? cell(x, (step - 3) * share, BLACK) : "");
  }).join("");
}

// Le schegge dove la cifra schiacciata tocca la base.
function sparks(): string {
  const left = `M70 ${String(FLOOR - 8)}L22 ${String(FLOOR - 30)}M76 ${String(FLOOR - 44)}L42 ${String(FLOOR - 84)}`;
  const right = `M1130 ${String(FLOOR - 8)}L1178 ${String(FLOOR - 30)}M1124 ${String(FLOOR - 44)}L1158 ${String(FLOOR - 84)}`;
  return `<path d="${left}${right}" stroke="${BLACK}" stroke-width="14" stroke-linecap="round" fill="none"/>`;
}

function drawing(italy: number, amount: string): string {
  // La virgola ha aria ai lati e sale, perché la sua coda non finisca sotto il pavimento.
  const spaced = amount.replace(/([.,])(\d)/, (_, mark: string, next: string) => {
    const lift = mark === "," ? 36 : 0;
    return `<tspan dx="16" dy="${String(-lift)}">${mark}</tspan><tspan dx="16" dy="${String(lift)}">${next}</tspan>`;
  });
  return `<svg width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT)}" viewBox="0 0 ${String(CARD_WIDTH)} ${String(CARD_HEIGHT)}">
<defs><pattern id="hazard" width="56" height="56" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="56" height="56" fill="${BLACK}"/><rect width="28" height="56" fill="${CONCRETE}"/></pattern></defs>
<rect width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT)}" fill="${ORANGE}"/>
<text x="600" y="${String(FLOOR - 4)}" text-anchor="middle" textLength="1020" lengthAdjust="spacingAndGlyphs" font-family="Anton" font-size="314" fill="${PAPER}" stroke="${BLACK}" stroke-width="20" stroke-linejoin="round" paint-order="stroke">${spaced}</text>
${sparks()}
<rect width="${String(CARD_WIDTH)}" height="${String(PLATE)}" fill="${BLACK}"/>
<rect y="${String(PLATE - 30)}" width="${String(CARD_WIDTH)}" height="30" fill="url(#hazard)"/>
<rect y="${String(FLOOR)}" width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT - FLOOR)}" fill="${CONCRETE}"/>
<g fill="#8f8b82">${grain()}</g>
<rect y="${String(FLOOR)}" width="${String(CARD_WIDTH)}" height="10" fill="${BLACK}"/>
${base(italy)}
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, italy, higher } = figures();
    const value = figure(context, italy, 1);
    return pick(
      context,
      `Una pressa nera schiaccia la cifra ${value} € su una base di 100 tacche: in Italia nel ${year} tasse e contributi erano ${value} € ogni 100 € prodotti in un anno, di più solo in ${figure(context, higher)} paesi UE.`,
      `A black press squashes the figure €${value} onto a base of 100 ticks: in Italy in ${year} taxes and social contributions were €${value} of every €100 produced in a year, higher in only ${figure(context, higher)} EU countries.`
    );
  },
  css: `
body { margin: 0; width: ${String(CARD_WIDTH)}px; height: ${String(CARD_HEIGHT)}px; overflow: hidden; position: relative; }
svg { display: block; }
div { position: absolute; white-space: nowrap; line-height: 1; }
.what { left: 48px; top: 20px; font: 800 58px/1 "Bricolage Grotesque"; color: ${PAPER}; }
.rank { left: 48px; top: 90px; font: 700 34px/1 "Bricolage Grotesque"; color: ${ORANGE}; }
.sign { right: 48px; top: 92px; font: 700 30px/1 "Space Mono"; color: ${PAPER}; }
.of { left: 48px; top: 546px; font: 800 50px/1.1 "Bricolage Grotesque"; color: ${BLACK}; }
`,
  body: context => {
    const { year, italy, higher } = figures();
    const value = figure(context, italy, 1);
    const count = figure(context, higher);
    return `${drawing(italy, pick(context, `${value} €`, `€${value}`))}
<div class="what">${pick(context, `Tasse e contributi, Italia ${year}`, `Taxes and contributions, Italy ${year}`)}</div>
<div class="rank">${pick(context, `Solo ${count} paesi UE ne raccolgono di più`, `Only ${count} EU countries collect more`)}</div>
<div class="of">${pick(context, "ogni 100 € che l’Italia produce in un anno", "of every €100 Italy produces in a year")}</div>
<div class="sign">${SITE_DOMAIN}</div>`;
  }
};
