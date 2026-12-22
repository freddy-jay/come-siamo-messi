// Anteprima di /pensioni: illustrazione a carta ritagliata, metà Novecento. La moneta intera sono 100 € di
// PIL; lo spicchio tirato fuori è la spesa in pensioni, la linea tratteggiata dove arriva l'UE.
import { must } from "../../src/site/errors.ts";
import { pensionsWords, weightFigures, type WeightFigures } from "../../src/site/pensions-model.ts";
import { isPensionsSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const TEAL = "#175e5c";
const DEEP = "#0f4443";
const CREAM = "#f4e8cc";
const MUSTARD = "#eeac1f";
const TOMATO = "#d9573a";
const INK = "#132b2b";

function weight(): WeightFigures {
  return must(weightFigures(readSnapshot("pensions.json", isPensionsSnapshot)), "quota sul PIL delle pensioni");
}

// Un importo sul disegno, come lo scrive il sito nella lingua della scheda.
function money(context: CardContext, value: number): string {
  const text = pensionsWords(context.t, context.locale).two.format(value);
  return pick(context, `${text}\u00a0€`, `€${text}`);
}

function whole(context: CardContext): string {
  const text = figure(context, 100);
  return pick(context, `${text}\u00a0€`, `€${text}`);
}

// Angoli in gradi, in senso orario dalle ore 12.
function point(cx: number, cy: number, r: number, degrees: number): string {
  const a = (degrees * Math.PI) / 180;
  return `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
}

function sector(cx: number, cy: number, r: number, from: number, to: number): string {
  const large = to - from > 180 ? 1 : 0;
  return `M${String(cx)} ${String(cy)}L${point(cx, cy, r, from)}A${String(r)} ${String(r)} 0 ${String(large)} 1 ${point(cx, cy, r, to)}Z`;
}

// La zigrinatura del bordo, dentro un arco: è il conio, non un dato.
function reeding(cx: number, cy: number, r: number, from: number, to: number, colour: string): string {
  const inner = r - 17;
  const a = from + 2.2;
  return `<path d="M${point(cx, cy, inner, a)}A${String(inner)} ${String(inner)} 0 ${to - from > 180 ? "1" : "0"} 1 ${point(cx, cy, inner, to - 2.2)}" fill="none" stroke="${colour}" stroke-width="10" stroke-dasharray="3 9"/>`;
}

// Granelli di carta, con una formula fissa: sempre gli stessi.
function grain(): string {
  return Array.from({ length: 420 }, (_, i) => {
    const x = (i * 619.37) % 1200;
    const y = (i * 263.91 + (i % 7) * 41) % 630;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${String(1 + (i % 3) * 0.5)}" fill="${i % 2 ? CREAM : INK}" opacity=".16"/>`;
  }).join("");
}

// La panchina con il pensionato, il bastone e il piccione.
const BENCH = `
<g transform="translate(515 372)">
  <ellipse cx="125" cy="207" rx="150" ry="13" fill="${INK}" opacity=".35"/>
  <g stroke="${INK}" stroke-width="11" stroke-linecap="round" fill="none">
    <path d="M30 70 L44 205"/><path d="M222 70 L208 205"/><path d="M40 150 L14 205"/><path d="M212 150 L238 205"/>
  </g>
  <path d="M6 66 L246 60 L247 84 L7 89 Z" fill="${TOMATO}"/>
  <path d="M8 98 L245 95 L244 116 L9 120 Z" fill="${TOMATO}"/>
  <path d="M112 44 C146 34 176 52 178 92 L180 150 L106 154 C96 108 94 66 112 44 Z" fill="${MUSTARD}"/>
  <path d="M-4 142 L258 136 L254 160 L0 164 Z" fill="${TOMATO}"/>
  <path d="M178 132 L86 128 C68 128 62 138 64 152 L66 196 L90 196 L94 158 L172 162 Z" fill="${INK}"/>
  <path d="M66 190 L90 190 L92 206 L44 206 C44 196 54 191 66 190 Z" fill="${DEEP}"/>
  <circle cx="130" cy="20" r="28" fill="#e9a889"/>
  <path d="M104 26 L90 34 L106 36 Z" fill="#e9a889"/>
  <path d="M96 8 C104 -18 152 -18 162 6 L160 14 L90 16 Z" fill="${DEEP}"/>
  <path d="M148 14 C164 20 160 44 142 46 L140 30 Z" fill="${CREAM}"/>
  <path d="M108 30 C116 40 128 40 134 34 C126 30 116 28 108 30 Z" fill="${CREAM}"/>
  <circle cx="118" cy="14" r="3.5" fill="${INK}"/>
  <path d="M146 60 C136 96 112 112 66 106 L68 88 C98 90 112 80 124 58 Z" fill="#c98a0e"/>
  <circle cx="62" cy="97" r="11" fill="#e9a889"/>
  <path d="M62 94 L32 206" stroke="${CREAM}" stroke-width="8" stroke-linecap="round" fill="none"/>
  <path d="M62 96 C58 76 38 80 42 96" stroke="${CREAM}" stroke-width="8" stroke-linecap="round" fill="none"/>
  <g transform="translate(-58 180)">
    <path d="M0 8 C6 -6 22 -4 26 6 L52 16 L24 22 C10 24 0 18 0 8 Z" fill="${CREAM}"/>
    <circle cx="6" cy="0" r="9" fill="${CREAM}"/><path d="M-2 0 L-13 4 L-1 6 Z" fill="${MUSTARD}"/><circle cx="4" cy="-2" r="2" fill="${INK}"/>
    <path d="M14 22 L12 29 M24 22 L25 29" stroke="${TOMATO}" stroke-width="3"/>
  </g>
</g>`;

function drawing(context: CardContext): string {
  const { italy, eu } = weight();
  const r = 238;
  const cx = 905;
  const cy = 338;
  const slice = italy * 3.6;
  const mid = 299;
  const from = mid - slice / 2;
  const to = from + slice;
  const euAt = from + eu * 3.6;
  // Lo spicchio esce lungo la sua bisettrice.
  const axis = (mid * Math.PI) / 180;
  const [ox, oy] = [38 * Math.sin(axis), -38 * Math.cos(axis)];
  const sx = Number((cx + ox).toFixed(2));
  const sy = Number((cy + oy).toFixed(2));
  return `<svg viewBox="0 0 1200 630" width="1200" height="630">
  <rect width="1200" height="630" fill="${TEAL}"/>
  <path d="M0 562 C260 540 520 584 760 566 S1080 544 1200 556 L1200 630 L0 630 Z" fill="${DEEP}"/>
  <path d="${sector(cx + 12, cy + 14, r, to, from + 360)}" fill="${INK}" opacity=".35"/>
  <path d="${sector(cx, cy, r, to, from + 360)}" fill="${CREAM}"/>
  ${reeding(cx, cy, r, to, from + 360, "#d6c49b")}
  <path d="${sector(sx + 12, sy + 14, r, from, to)}" fill="${INK}" opacity=".35"/>
  <path d="${sector(sx, sy, r, from, to)}" fill="${MUSTARD}"/>
  ${reeding(sx, sy, r, from, to, "#c4860a")}
  <text x="${String(cx + 34)}" y="${String(cy + 62)}" text-anchor="middle" class="whole">${whole(context)}</text>
  <path d="M${point(sx, sy, 52, euAt)}L${point(sx, sy, r, euAt)}" stroke="${INK}" stroke-width="7" stroke-dasharray="15 9" fill="none"/>
  <path d="M${point(sx, sy, r, euAt)}L${point(sx, sy, r + 50, euAt)}" stroke="${CREAM}" stroke-width="7" stroke-dasharray="15 9" fill="none"/>
  <text x="${point(sx, sy, r + 50, euAt).split(" ")[0] ?? ""}" y="88" text-anchor="middle" class="eu">${pick(context, "UE", "EU")}: ${money(context, eu)}</text>
  <g transform="translate(670 582) scale(1.08) translate(-628 -582)">${BENCH}</g>
  ${grain()}
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { italy, eu, year } = weight();
    return pick(
      context,
      `Una moneta da ${whole(context)} di PIL con uno spicchio tirato fuori: nel ${String(year)} in Italia su ${whole(context)} prodotti ${money(context, italy)} vanno in pensioni (UE ${money(context, eu)}); accanto, un anziano su una panchina.`,
      `A ${whole(context)} coin of GDP with one slice pulled out: in ${String(year)} in Italy ${money(context, italy)} of every ${whole(context)} went to pensions (EU ${money(context, eu)}); beside it, an old man on a bench.`
    );
  },
  css: `
svg { display: block; }
.copy { position: absolute; left: 56px; top: 66px; color: ${CREAM}; font-family: "Bricolage Grotesque"; }
.copy p { white-space: nowrap; }
.top { font-size: 46px; font-weight: 700; line-height: 1.08; letter-spacing: -0.01em; }
.big { font-family: "Fraunces"; font-weight: 900; font-variation-settings: "opsz" 144, "SOFT" 100; font-size: 188px; line-height: 1; color: ${MUSTARD}; letter-spacing: -0.04em; margin: 16px 0 6px -6px; }
.end { font-size: 58px; font-weight: 800; line-height: 1.05; letter-spacing: -0.015em; }
.sign { position: absolute; left: 56px; bottom: 22px; font: 700 30px "Bricolage Grotesque"; color: ${CREAM}; }
.whole { font: 900 74px "Fraunces"; fill: ${TEAL}; }
.eu { font: 800 42px "Bricolage Grotesque"; fill: ${CREAM}; }
`,
  body: context => {
    const { italy, year } = weight();
    return `${drawing(context)}
<div class="copy">
  <p class="top">${pick(context, `Su ${whole(context)} prodotti<br>in Italia nel ${String(year)},`, `Of every ${whole(context)} Italy<br>produced in ${String(year)},`)}</p>
  <p class="big">${money(context, italy)}</p>
  <p class="end">${pick(context, `vanno in pensioni.`, `went to pensions.`)}</p>
</div>
<p class="sign">${SITE_DOMAIN}</p>`;
  }
};
