// Manifesto in nero e rosa: una moneta sola accanto a una torre di monete, sullo stesso pavimento. Le monete
// sono tutte uguali: l'altezza del fianco della torre è il rapporto per quello di una moneta.
import { must } from "../../src/site/errors.ts";
import { ratioFigures } from "../../src/site/inequality-model.ts";
import { isInequalitySnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const PINK = "#ff4796";
const BLACK = "#0d0b0c";
const RX = 150;
const RY = 40;
const THICK = 90;
const FLOOR = 592;

interface Ratio {
  readonly value: number;
  readonly incomeYear: number;
}

function italyRatio(): Ratio {
  const figures = must(ratioFigures(readSnapshot("inequality.json", isInequalitySnapshot)), "rapporto S80/S20");
  // I redditi sono dell'anno prima dell'indagine, come nel titolo della pagina.
  return { value: figures.italy.value, incomeYear: figures.year - 1 };
}

// Una moneta vista di tre quarti: fianco alto `height`, zigrinato, e faccia superiore.
function coin(cx: number, base: number, height: number): string {
  const top = base - height;
  const ridges = Array.from({ length: 17 }, (_, index) => {
    const angle = ((index + 1) * Math.PI) / 18;
    const x = (cx - RX * Math.cos(angle)).toFixed(1);
    const drop = RY * Math.sin(angle);
    return `M${x} ${(top + drop).toFixed(1)}V${(base + drop).toFixed(1)}`;
  }).join("");
  return `<path d="M${cx - RX} ${top}V${base}A${RX} ${RY} 0 0 0 ${cx + RX} ${base}V${top}Z" fill="${BLACK}" stroke="${PINK}" stroke-width="10" paint-order="stroke"/>
<path d="${ridges}" stroke="${PINK}" stroke-width="2.5" opacity="0.55"/>
<ellipse cx="${cx}" cy="${top}" rx="${RX}" ry="${RY}" fill="${BLACK}" stroke="${PINK}" stroke-width="4"/>`;
}

// Le monete intere e, in cima, quella tagliata allo spessore che resta. Il simbolo sta sulla faccia più alta.
function tower(cx: number, value: number): string {
  const whole = Math.floor(value);
  const rest = value - whole;
  const heights = [...Array.from({ length: whole }, () => THICK), ...(rest > 0 ? [rest * THICK] : [])];
  let base = FLOOR - RY;
  const coins = heights.map(height => {
    const drawn = coin(cx, base, height);
    base -= height;
    return drawn;
  });
  return `${coins.join("")}
<ellipse cx="${cx}" cy="${base}" rx="${RX - 20}" ry="${RY - 9}" fill="none" stroke="${PINK}" stroke-width="4"/>
<text transform="translate(${cx} ${base}) scale(1.25 0.56)" y="30" text-anchor="middle" font-family="Archivo Black" font-size="84" fill="${PINK}">€</text>`;
}

function body(context: CardContext): string {
  const { value, incomeYear } = italyRatio();
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${PINK}"/>
${tower(198, 1)}
${tower(592, value)}
</svg>
<p class="poor">${pick(context, "Per ogni euro<br>di reddito<br>del 20%<br>più povero,", "For each euro<br>of income<br>of the<br>poorest 20%,")}</p>
<div class="rich">
<p class="year">${pick(context, `Italia ${incomeYear}`, `Italy ${incomeYear}`)}</p>
<p class="who">${pick(context, "il 20%<br>più ricco<br>ne ha", "the richest<br>20%<br>have")}</p>
<p class="sum">${figure(context, value, 2)}</p>
<p class="site">${SITE_DOMAIN}</p>
</div>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { value, incomeYear } = italyRatio();
    const shown = figure(context, value, 2);
    return pick(
      context,
      `Una moneta accanto a una torre di ${shown} monete: nel ${incomeYear} in Italia, per ogni euro di reddito del 20% più povero, il 20% più ricco ne ha ${shown}.`,
      `One coin beside a tower of ${shown} coins: in ${incomeYear} in Italy, for every euro of income of the poorest 20%, the richest 20% have ${shown}.`
    );
  },
  css: `
body { color: ${BLACK}; }
p, .rich { position: absolute; white-space: nowrap; }
.rich p { position: static; }
.poor { left: 48px; top: 48px; font-family: "Archivo Black"; font-size: 49px; line-height: 1.12; }
.rich { left: 768px; top: 48px; }
.year { font-family: "Space Mono"; font-weight: 700; font-size: 32px; line-height: 1; text-transform: uppercase; }
.who { font-family: "Archivo Black"; font-size: 58px; line-height: 1.05; margin-top: 16px; }
.sum { font-family: "Anton"; font-size: 228px; line-height: 1; margin-top: -10px; }
.rich .site { position: absolute; left: 0; top: 486px; font-family: "Space Mono"; font-weight: 700; font-size: 30px; line-height: 1; }
`,
  body
};
