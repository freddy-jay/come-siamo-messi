// /italiani-nel-mondo: posta aerea. Un foglio di cento francobolli, uno per ogni cittadino su 100
// all'estero; rossi quelli nati fuori d'Italia. La cifra è quella della seconda domanda della pagina.
import { abroadTexts } from "../../src/site/abroad-steps.ts";
import { must } from "../../src/site/errors.ts";
import { isItaliansAbroadSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { type CardContext, pick, readSnapshot, type SocialCard } from "./card.ts";

const PAPER = "#f3e7cc";
const INK = "#152a52";
const RED = "#d3362b";
const BLUE = "#2456a6";
const SHEET = "#fffaf0";

interface Born {
  readonly abroad: number;
  readonly year: string;
}

function born(context: CardContext): Born {
  const data = readSnapshot("italians-abroad.json", isItaliansAbroadSnapshot);
  const texts = abroadTexts(context.t, context.locale, data);
  return { abroad: Number(must(texts["abroad-born-abroad"], "i nati all'estero su 100")), year: String(data.born.year) };
}

// Il passo di un francobollo, il suo lato e il margine del foglio.
const STEP = 51;
const SIDE = 46;
const PAD = 17;
const BOARD = STEP * 10 - (STEP - SIDE) + PAD * 2;

// La dentellatura: fori del colore del foglio lungo i quattro lati.
function holes(x: number, y: number): string {
  return [0, 1, 2, 3, 4]
    .map(index => 3 + index * 10)
    .flatMap(at => [
      [x + at, y],
      [x + at, y + SIDE],
      [x, y + at],
      [x + SIDE, y + at]
    ])
    .map(([cx, cy]) => `<circle cx="${String(cx)}" cy="${String(cy)}" r="3.1" fill="${SHEET}"/>`)
    .join("");
}

function stamp(index: number, away: boolean): string {
  const x = PAD + (index % 10) * STEP;
  const y = PAD + Math.floor(index / 10) * STEP;
  const figureColor = away ? SHEET : "#7f93b3";
  return `<rect x="${String(x)}" y="${String(y)}" width="${String(SIDE)}" height="${String(SIDE)}" fill="${away ? RED : "#d5dde9"}"/>
<g transform="translate(${String(x)} ${String(y)})" fill="${figureColor}"><rect x="6.5" y="6.5" width="33" height="33" fill="none" stroke="${figureColor}" stroke-width="1.6"/><circle cx="23" cy="18.5" r="6.5"/><path d="M12 39.5c0-8.500 4.500-12 11-12s11 3.500 11 12z"/></g>${holes(x, y)}`;
}

function sheet(away: number): string {
  const stamps = Array.from({ length: 100 }, (_item, index) => stamp(index, index < away)).join("");
  const size = String(BOARD);
  return `<svg class="sheet" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${SHEET}"/>${stamps}</svg>`;
}

// Il timbro postale, con le onde dell'annullo sotto.
function postmark(year: string): string {
  const waves = [0, 1, 2, 3].map(line => `<path d="M2 ${String(192 + line * 19)}q22 -13 44 0t44 0t44 0t44 0"/>`).join("");
  return `<svg class="postmark" width="180" height="262" viewBox="0 0 180 262" fill="none" stroke="${INK}">
<g stroke-width="4">${waves}</g>
<circle cx="90" cy="90" r="84" stroke-width="5"/><circle cx="90" cy="90" r="73" stroke-width="2"/>
<g stroke="none" fill="${INK}" text-anchor="middle"><text x="90" y="79" font-size="32" letter-spacing="3">ISTAT</text><text x="90" y="130" font-size="50" font-weight="700">${year}</text></g></svg>`;
}

const css = `
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{position:relative;font-family:"Fraunces",serif;color:${INK};
  background:repeating-linear-gradient(-45deg,${RED} 0 34px,${SHEET} 34px 52px,${BLUE} 52px 86px,${SHEET} 86px 104px)}
.paper{position:absolute;inset:26px;background:${PAPER}}
.of,.not,.big,.sign{position:absolute;left:68px;margin:0;font-style:italic}
.of{top:58px;width:500px;font-size:44px;line-height:1.08;font-weight:500}
.big{top:148px;left:58px;font-size:330px;line-height:1;font-weight:900;color:${RED};letter-spacing:-12px;
  text-shadow:6px 7px 0 ${INK};font-variation-settings:"opsz" 144}
.not{top:472px;font-size:47px;line-height:1;font-weight:800;white-space:nowrap}
.en .not{font-size:49px}
.sign{top:542px;font-family:"Space Mono",monospace;font-style:normal;font-size:30px;color:${BLUE}}
.sheet{position:absolute;left:606px;top:44px;transform:rotate(2.2deg);box-shadow:10px 12px 0 #dcc79c}
.postmark{position:absolute;left:434px;top:184px;transform:rotate(-8deg);font-family:"Space Mono",monospace;opacity:.86}
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { abroad, year } = born(context);
    return pick(
      context,
      `Cento francobolli, ${String(abroad)} rossi: su 100 cittadini italiani all’estero, ${String(abroad)} non sono nati in Italia (ISTAT ${year}).`,
      `One hundred postage stamps, ${String(abroad)} in red: of 100 Italian citizens abroad, ${String(abroad)} were not born in Italy (ISTAT ${year}).`
    );
  },
  css,
  body: context => {
    const { abroad, year } = born(context);
    return `<div class="paper"></div><div class="${context.lang}">
<p class="of">${pick(context, "Su 100 cittadini<br>italiani all’estero,", "Of 100 Italian<br>citizens abroad,")}</p>
<p class="big">${String(abroad)}</p>
<p class="not">${pick(context, "non sono nati in Italia", "weren’t born in Italy")}</p>
<p class="sign">${SITE_DOMAIN}</p>
</div>${sheet(abroad)}${postmark(year)}`;
  }
};
