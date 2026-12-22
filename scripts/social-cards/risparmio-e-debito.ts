// /risparmio-e-debito, idea «pagherò»: un foglietto scritto a mano, conteso da due mani, con quanto famiglie
// e imprese hanno prestato in un anno e le due righe della firma coperte. A chi, lo dice la pagina.
import { must } from "../../src/site/errors.ts";
import { isSavingsDebtSnapshot } from "../../src/site/types.ts";
import { SnapshotShapeError } from "../errors.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const DESK = "#2b1246";
const PAPER = "#fff6cf";
const PEN = "#15277a";
const RED = "#e0321f";

// Il saldo di famiglie e imprese (B9) nell'ultimo anno, in miliardi: lo stesso conto di /risparmio-e-debito.
function numbers(): { readonly year: number; readonly billions: number } {
  const snapshot = readSnapshot("savings-debt.json", isSavingsDebtSnapshot);
  const italy = must(snapshot.balances.italy.at(-1), "ultimo anno dell'Italia");
  const lent = italy.households + italy.corporations;
  // Il foglietto dice «hanno prestato» e ha due debitori: enti pubblici ed estero.
  if (lent <= 0 || italy.government >= 0 || italy.restOfWorld >= 0)
    throw new SnapshotShapeError("savings-debt.json", "i prestiti del privato non vanno più a enti pubblici ed estero");
  return { year: italy.year, billions: lent / 1000 };
}

function alt(context: CardContext): string {
  const { year, billions } = numbers();
  const amount = figure(context, billions, 1);
  return pick(
    context,
    `Due mani si contendono un pagherò scritto a mano: in Italia nel ${year} famiglie e imprese hanno prestato ${amount} miliardi di euro. A chi? Le firme sono coperte.`,
    `Two hands tug at a handwritten IOU: in Italy in ${year} households and firms lent €${amount} billion. To whom? The signatures are blotted out.`
  );
}

// Una mano vista da sopra: manica fuori campo, palmo sotto il foglio, pollice sopra. Punta verso destra.
function thumb(skin: string, shade: string, sleeve: string): string {
  return `<path d="M-300 -44 L-70 -50 L-58 108 L-300 150 Z" fill="${sleeve}"/>
<path d="M-70 -46 C-34 -58 -6 -44 14 -28 C34 -16 62 -22 96 -20 C140 -18 142 36 104 46 C74 52 48 40 26 56 C6 98 -30 112 -60 104 Z" fill="${skin}" stroke="${shade}" stroke-width="5" stroke-linejoin="round"/>
<path d="M14 -28 C-6 -12 -18 8 -20 30" fill="none" stroke="${shade}" stroke-width="4" stroke-linecap="round"/>
<path d="M82 -9 C110 -12 126 0 124 13 C122 29 104 33 80 30 C70 18 70 0 82 -9 Z" fill="#ffe3d3" stroke="${shade}" stroke-width="3"/>
<path d="M-72 -53 L-59 111" stroke="#fff" stroke-width="16" fill="none"/>`;
}

// Uno scarabocchio d'inchiostro che cancella la firma: tre passate, irregolari ma sempre uguali.
function blot(x: number, y: number): string {
  const passes = [0, 1, 2].map(pass => {
    let path = `M${x + pass * 7} ${y + pass * 4 - 4}`;
    for (let step = 1; step <= 12; step++) {
      const up = (step % 2 === 0 ? 1 : -1) * (14 + 12 * Math.abs(Math.sin(step * 2.3 + pass * 1.7)));
      path += ` L${x + pass * 7 + step * 15 + 10 * Math.sin(step * 3.1 + pass)} ${y + up}`;
    }
    return path;
  });
  return `<path d="${passes.join(" ")}" fill="none" stroke="${PEN}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function body(context: CardContext): string {
  const { year, billions } = numbers();
  const amount = figure(context, billions, 1);
  const rules = [166, 250, 334, 418, 502].map(y => `<path d="M136 ${y}H1064" stroke="#9fc0e6" stroke-width="3"/>`).join("");
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${DESK}"/>
<g transform="rotate(-1.8 600 315)">
<path d="M150 46 L1078 46 L1078 620 L150 620 Z" fill="#12061f" opacity=".55"/>
<path d="M132 24 H1068 V598 L1030 590 990 602 944 588 900 600 850 589 800 601 752 590 700 603 652 589 600 600 548 588 500 602 450 590 398 601 350 589 300 600 252 588 204 601 168 591 132 598 Z" fill="${PAPER}"/>
${rules}
<path d="M214 24V590" stroke="#f08a7e" stroke-width="3"/>
<text x="250" y="102" class="note">${pick(context, `Italia, ${year}`, `Italy, ${year}`)}</text>
<g transform="rotate(5 920 90)"><rect x="${pick(context, "772", "842")}" y="54" width="${pick(context, "262", "146")}" height="80" rx="8" fill="none" stroke="${RED}" stroke-width="6"/>
<text x="${pick(context, "903", "915")}" y="115" class="stamp">${pick(context, "PAGHERÒ", "IOU")}</text></g>
<text x="600" y="208" class="line">${pick(context, "Famiglie e imprese hanno prestato", "Households and firms lent")}</text>
<text x="600" y="385" class="amount" textLength="740" lengthAdjust="spacingAndGlyphs">${pick(context, `${amount} miliardi €`, `€${amount} billion`)}</text>
<text x="250" y="512" class="who">${pick(context, "A chi?", "To whom?")}</text>
<path d="M610 522H820M850 522H1045" stroke="${PEN}" stroke-width="4"/>
${blot(620, 492)}
${blot(848, 492)}
<text x="600" y="570" class="sign">${SITE_DOMAIN}</text>
</g>
<g transform="translate(112 500) rotate(-32)">${thumb("#f2b491", "#b9704f", "#19a7a0")}</g>
<g transform="translate(1112 252) rotate(-24) scale(-1 1)">${thumb("#8d5537", "#5c321d", "#ff5a36")}</g>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt,
  css: `body{margin:0;background:${DESK}}
svg{display:block;font-family:"Caveat Brush";fill:${PEN}}
.note{font-size:54px}
.stamp{font-family:"Archivo Black";font-size:44px;text-anchor:middle;fill:${RED}}
.line{font-size:68px;text-anchor:middle}
.amount{font-size:178px;text-anchor:middle}
.who{font-size:100px;fill:${RED}}
.sign{font-family:"Bricolage Grotesque";font-size:31px;font-weight:700;text-anchor:middle}`,
  body
};
