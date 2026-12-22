// Anteprima di /previsto-e-speso: una vasca da 100 euro autorizzati, piena di liquido fino alla quota pagata
// entro l'anno; il protagonista è il vuoto in cima, con la sua cifra. Livello e vuoto escono dallo snapshot.
import { must } from "../../src/site/errors.ts";
import { spendingFigures } from "../../src/site/execution-model.ts";
import { shareBar } from "../../src/site/scale-bars.ts";
import { isExecutionSnapshot } from "../../src/site/types.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

// L'interno della vasca: il fondo vale 0, l'orlo vale 100.
const LEFT = 826;
const WIDTH = 310;
const TOP = 52;
const HEIGHT = 532;
const RADIUS = 40;
const INK = "#2b0b35";
const LIQUID = "#ff6426";
const LILAC = "#cbb5ff";

interface Figures {
  readonly year: string;
  readonly whole: string;
  readonly paid: string;
  readonly rest: string;
  // La y del pelo del liquido.
  readonly level: number;
}

function read(context: CardContext): Figures {
  const figures = must(spendingFigures(readSnapshot("execution.json", isExecutionSnapshot)), "spese dell'ultimo rendiconto");
  const bar = must(shareBar(figures.share), "quota pagata");
  const euro = (value: string): string => pick(context, `${value}\u00a0€`, `€${value}`);
  return {
    year: String(figures.year),
    whole: euro(figure(context, 100)),
    paid: euro(figure(context, figures.share, 1)),
    rest: euro(figure(context, bar.rest, 1)),
    level: TOP + HEIGHT * (1 - figures.share / 100)
  };
}

// Il profilo dell'interno: pareti dritte, fondo arrotondato.
const INSIDE = `M${String(LEFT)} ${String(TOP)} H${String(LEFT + WIDTH)} V${String(TOP + HEIGHT - RADIUS)} q0 ${String(RADIUS)} ${String(-RADIUS)} ${String(RADIUS)} H${String(LEFT + RADIUS)} q${String(-RADIUS)} 0 ${String(-RADIUS)} ${String(-RADIUS)} Z`;
const GLASS = `M${String(LEFT - 24)} ${String(TOP - 16)} Q${String(LEFT)} ${String(TOP - 12)} ${String(LEFT)} ${String(TOP + 14)} V${String(TOP + HEIGHT - RADIUS)} q0 ${String(RADIUS)} ${String(RADIUS)} ${String(RADIUS)} H${String(LEFT + WIDTH - RADIUS)} q${String(RADIUS)} 0 ${String(RADIUS)} ${String(-RADIUS)} V${String(TOP + 14)} Q${String(LEFT + WIDTH)} ${String(TOP - 12)} ${String(LEFT + WIDTH + 24)} ${String(TOP - 16)}`;

function body(context: CardContext): string {
  const f = read(context);
  const level = String(f.level);
  const lead = pick(
    context,
    `<span>Nel ${f.year}, su ${f.whole} autorizzati,</span><span>lo Stato non ne ha pagati</span>`,
    `<span>In ${f.year}, of every ${f.whole} authorised,</span><span>the State did not pay</span>`
  );
  const saved = pick(context, "Risparmiati? Non per forza.", "Saved? Not necessarily.");
  const paid = pick(context, "pagati", "paid");
  const middle = String(LEFT + WIDTH / 2);
  const gap = (TOP + f.level) / 2;
  return `
<svg viewBox="0 0 1200 630" width="1200" height="630">
  <defs>
    <clipPath id="inside"><path d="${INSIDE}"/></clipPath>
    <pattern id="missing" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="22" fill="${INK}"/></pattern>
  </defs>
  <path d="${INSIDE}" fill="url(#missing)"/>
  <g clip-path="url(#inside)">
    <rect x="${String(LEFT)}" y="${level}" width="${String(WIDTH)}" height="${String(TOP + HEIGHT - f.level)}" fill="${LIQUID}"/>
    <rect x="${String(LEFT)}" y="${level}" width="${String(WIDTH)}" height="10" fill="${INK}"/>
    <rect x="${String(LEFT + 18)}" y="${String(f.level + 32)}" width="11" height="${String(TOP + HEIGHT - f.level - 80)}" rx="5.5" fill="#ff8d5c"/>
    <g fill="none" stroke="#ff9d72" stroke-width="4">
      <circle cx="${String(LEFT + 82)}" cy="500" r="14"/><circle cx="${String(LEFT + 118)}" cy="538" r="8"/>
      <circle cx="${String(LEFT + 248)}" cy="188" r="10"/>
    </g>
  </g>
  <path d="${GLASS}" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>
  <text class="paid" x="${middle}" y="354">${f.paid}</text>
  <text class="word" x="${middle}" y="408">${paid}</text>
  <path d="M724 344 C 712 190, 718 ${String(gap)}, 784 ${String(gap)}" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
  <path d="M758 ${String(gap - 27)} L790 ${String(gap)} L758 ${String(gap + 27)}" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
<h1>${lead}</h1>
<p class="rest">${f.rest}</p>
<p class="saved">${saved}</p>
<p class="site">comesiamomessi.it</p>`;
}

const css = `
body { background: ${LILAC}; color: ${INK}; }
svg { position: absolute; inset: 0; }
h1 { position: absolute; left: 56px; top: 48px; font: 800 45px/1.18 "Bricolage Grotesque", sans-serif; letter-spacing: -0.01em; white-space: nowrap; }
h1 span { display: block; }
html[lang="en"] h1 { font-size: 42px; line-height: 1.24; }
.rest { position: absolute; left: 50px; top: 176px; font: 400 272px/1 "Anton", sans-serif; white-space: nowrap; }
.saved { position: absolute; left: 56px; top: 466px; font: 400 56px/1 "Anton", sans-serif; text-transform: uppercase; white-space: nowrap; }
.site { position: absolute; left: 56px; bottom: 34px; font: 700 30px "Space Mono", monospace; letter-spacing: -0.03em; }
.paid { font: 400 92px "Anton", sans-serif; fill: ${INK}; text-anchor: middle; }
.word { font: 800 44px "Bricolage Grotesque", sans-serif; fill: ${INK}; text-anchor: middle; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const f = read(context);
    return pick(
      context,
      `Una vasca da ${f.whole} autorizzati, piena fino a ${f.paid}: nel ${f.year} lo Stato non ha pagato ${f.rest}, e non è per forza un risparmio.`,
      `A tank of ${f.whole} authorised, filled to ${f.paid}: in ${f.year} the State did not pay ${f.rest}, and that is not necessarily a saving.`
    );
  },
  css,
  body
};
