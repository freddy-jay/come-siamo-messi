// L'anteprima di /comuni: il cartello bianco all'ingresso di un paese, con al posto del nome la cifra per
// residente di tutti i comuni insieme, e sotto la freccia blu che chiede del comune di chi guarda. Dietro, il
// profilo di un paese: tetti, campanile e municipio, solo sagome.
import { isComuniSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const SUN = "#ffc916";
const INK = "#15130f";
const TOWN = "#e09a00";
const FIELD = "#1d5b3a";
const BLUE = "#0b4ea2";

interface Data {
  readonly year: number;
  // Euro pagati da tutti i comuni (titoli 1 e 2) divisi per i residenti: la stessa cifra dell'apertura.
  readonly perResident: number;
}

function data(): Data {
  const snapshot = readSnapshot("comuni.json", isComuniSnapshot);
  return { year: snapshot.year, perResident: snapshot.core / snapshot.residents };
}

function money(context: CardContext, value: number): string {
  return pick(context, `${figure(context, value)}&nbsp;€`, `€${figure(context, value)}`);
}

// Una casa del paese: muro, tetto a due falde e finestre del colore del cielo.
function house(x: number, base: number, width: number, height: number): string {
  const top = base - height;
  const windows = [0.25, 0.62]
    .flatMap(across =>
      [0.2, 0.55].map(down => `<rect x="${String(x + width * across)}" y="${String(top + height * down)}" width="13" height="20" fill="${SUN}"/>`)
    )
    .join("");
  return `<path d="M${String(x - 8)} ${String(top)} L${String(x + width / 2)} ${String(top - 38)} L${String(x + width + 8)} ${String(top)} H${String(x + width)} V${String(base)} H${String(x)} V${String(top)} Z" fill="${TOWN}"/>${windows}`;
}

const SCENE = `<svg width="1200" height="630" viewBox="0 0 1200 630" aria-hidden="true">
${house(20, 540, 92, 120)}${house(122, 540, 80, 165)}${house(300, 540, 104, 112)}
<path d="M218 540 V290 L250 214 L282 290 V540 Z" fill="${TOWN}"/><rect x="240" y="306" width="20" height="36" rx="10" fill="${SUN}"/>
${house(1010, 540, 84, 150)}${house(1108, 540, 100, 104)}
<path d="M0 520 C220 470 420 500 640 516 S1040 470 1200 508 V630 H0 Z" fill="${FIELD}"/>
<rect x="538" y="250" width="20" height="380" fill="${INK}"/><rect x="982" y="250" width="20" height="380" fill="${INK}"/>
</svg>`;

function body(context: CardContext): string {
  const { year, perResident } = data();
  return `${SCENE}
<h1 class="${context.lang}">${pick(context, "Quanto spende<br>il mio comune?", "How much does my<br>municipality spend?")}</h1>
<div class="sign"><div><p>${pick(context, `I comuni italiani, ${String(year)}`, `Italy’s municipalities, ${String(year)}`)}</p><b>${money(context, perResident)}</b><p>${pick(context, "pagati per ogni residente", "paid per resident")}</p></div></div>
<div class="arrow"><span>${pick(context, "E il tuo?", "And yours?")}</span></div>
<p class="site">${SITE_DOMAIN}</p>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, perResident } = data();
    return pick(
      context,
      `Il cartello all’ingresso di un paese: nel ${String(year)} i comuni italiani hanno pagato ${figure(context, perResident)} € per ogni residente. Una freccia chiede: e il tuo?`,
      `The road sign at the entrance to a town: in ${String(year)} Italy’s municipalities paid €${figure(context, perResident)} per resident. An arrow asks: and yours?`
    );
  },
  css: `
body { background: ${SUN}; color: ${INK}; }
svg { position: absolute; inset: 0; }
h1, .site, .sign, .arrow { position: absolute; }
p, h1 { white-space: nowrap; }
h1 { left: 48px; top: 34px; font-family: "Bricolage Grotesque"; font-weight: 800; font-size: 66px; line-height: 1; letter-spacing: -0.03em; }
h1.en { font-size: 58px; }
.sign { left: 440px; top: 166px; width: 660px; height: 292px; padding: 9px; border-radius: 22px; background: #fff; box-shadow: 0 10px 0 rgb(21 19 15 / 22%); }
.sign > div { height: 100%; padding-top: 18px; border: 8px solid ${INK}; border-radius: 15px; text-align: center; }
.sign p { font-size: 36px; font-weight: 700; line-height: 1; }
.sign b { display: block; margin: 10px 0 14px; font-family: "Titillium Web"; font-weight: 700; font-size: 148px; line-height: 0.9; letter-spacing: -0.02em; }
.arrow { left: 500px; top: 478px; width: 560px; height: 104px; padding: 7px 0 7px 7px; background: #fff; clip-path: polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%); }
.arrow span { display: block; height: 90px; width: 543px; padding-left: 34px; background: ${BLUE}; color: #fff; font-size: 62px; font-weight: 700; line-height: 86px; clip-path: polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%); }
.site { left: 48px; bottom: 26px; font-family: "Space Mono"; font-weight: 700; font-size: 30px; color: #fff; }
`,
  body
};
