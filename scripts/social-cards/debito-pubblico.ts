import { debtStock, YEAR_OF_GDP, type DebtPageData } from "../../src/site/debt-model.ts";
import { must } from "../../src/site/errors.ts";
import { numberFormat } from "../../src/site/text.ts";
import { isDebtSnapshot, isEuropeDebtSnapshot, isStateAccountSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

interface Numbers {
  readonly year: number;
  readonly billions: string;
  readonly ratio: number;
}

function numbers(context: CardContext): Numbers {
  const data: DebtPageData = {
    debt: readSnapshot("debt.json", isDebtSnapshot),
    europe: readSnapshot("europe-debt.json", isEuropeDebtSnapshot),
    account: readSnapshot("state-account.json", isStateAccountSnapshot)
  };
  const formatters = {
    decimal: numberFormat(context.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    integer: numberFormat(context.locale, { maximumFractionDigits: 0 })
  };
  const last = must(data.debt.stock.at(-1), "ultimo anno del debito");
  const stock = must(debtStock(context.t, formatters, data), "debito sul PIL");
  // Le due cifre devono essere dello stesso anno.
  must(stock.year === last.year ? stock : undefined, "debito e PIL dello stesso anno");
  return { year: last.year, billions: figure(context, last.euro / 1_000_000_000, 0), ratio: stock.italy };
}

const money = (context: CardContext, value: number, decimals: number): string =>
  pick(context, `${figure(context, value, decimals)}\u00a0€`, `€${figure(context, value, decimals)}`);

// Geometria dei due parallelepipedi: l'altezza del fronte è proporzionale al valore, stessa base e stesso zero.
const FLOOR = 562;
const UNIT = 3.5;
const DX = 54;
const DY = 32;
const WIDTH = 164;

function prism(x: number, from: number, to: number, front: string, side: string): string {
  const bottom = FLOOR - from * UNIT;
  const top = FLOOR - to * UNIT;
  const right = x + WIDTH;
  return `<path d="M${String(x)} ${String(top)}H${String(right)}V${String(bottom)}H${String(x)}Z" fill="${front}"/>
<path d="M${String(right)} ${String(top)}l${String(DX)} ${String(-DY)}V${String(bottom - DY)}L${String(right)} ${String(bottom)}Z" fill="${side}"/>`;
}

const lid = (x: number, value: number, fill: string): string =>
  `<path d="M${String(x)} ${String(FLOOR - value * UNIT)}l${String(DX)} ${String(-DY)}h${String(WIDTH)}l${String(-DX)} ${String(DY)}Z" fill="${fill}"/>`;

// Le righe ogni 10 euro, per dare la misura: stesse quote su tutti e due.
function courses(x: number, value: number): string {
  const right = x + WIDTH;
  return Array.from({ length: Math.floor((value - 0.1) / 10) }, (_, index) => {
    const y = FLOOR - (index + 1) * 10 * UNIT;
    return `<path d="M${String(x)} ${String(y)}H${String(right)}l${String(DX)} ${String(-DY)}" fill="none" stroke="#0a1650" stroke-opacity=".28" stroke-width="3"/>`;
  }).join("");
}

function scene(context: CardContext, ratio: number): string {
  const gdpX = 674;
  const debtX = 932;
  const mark = FLOOR - YEAR_OF_GDP * UNIT;
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1230a8"/><stop offset="1" stop-color="#0b1c6e"/></linearGradient>
<linearGradient id="shadow" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#030a35" stop-opacity=".85"/><stop offset="1" stop-color="#030a35" stop-opacity="0"/></linearGradient>
</defs>
<rect y="476" width="1200" height="154" fill="url(#floor)"/>
<path d="M${String(debtX)} ${String(FLOOR)}H${String(debtX + WIDTH)}L790 630H420Z" fill="url(#shadow)"/>
<path d="M${String(gdpX)} ${String(FLOOR)}H${String(gdpX + WIDTH)}L540 630H260Z" fill="url(#shadow)"/>
${prism(gdpX, 0, YEAR_OF_GDP, "#e9e4d6", "#aaa9b4")}${lid(gdpX, YEAR_OF_GDP, "#fffaf0")}${courses(gdpX, YEAR_OF_GDP)}
${prism(debtX, 0, YEAR_OF_GDP, "#ff6a13", "#c23d00")}${prism(debtX, YEAR_OF_GDP, ratio, "#ffb21c", "#e07800")}${lid(debtX, ratio, "#ffd873")}${courses(debtX, ratio)}
<path d="M${String(gdpX + WIDTH + DX)} ${String(mark - DY)}L${String(gdpX + WIDTH)} ${String(mark)}H${String(debtX + WIDTH)}l${String(DX)} ${String(-DY)}" fill="none" stroke="#fffaf0" stroke-width="4" stroke-dasharray="11 8"/>
<g font-family="Anton" fill="#0a1650" text-anchor="middle">
<text x="${String(gdpX + WIDTH / 2)}" y="${String(mark + 88)}" font-size="70">${money(context, YEAR_OF_GDP, 0)}</text>
<text x="${String(debtX + WIDTH / 2)}" y="${String(mark + 88)}" font-size="${context.lang === "en" ? "58" : "54"}">${money(context, ratio, 1)}</text>
</g>
<g font-family="Titillium Web" font-weight="700" font-size="31" fill="#0a1650" text-anchor="middle">
<text x="${String(gdpX + WIDTH / 2)}" y="${String(mark + 132)}">${pick(context, "prodotti", "produced")}</text>
<text x="${String(gdpX + WIDTH / 2)}" y="${String(mark + 167)}">${pick(context, "in un anno", "in a year")}</text>
<text x="${String(debtX + WIDTH / 2)}" y="${String(mark + 132)}">${pick(context, "debito", "debt")}</text>
</g>
<!-- L'omino: non è una misura, serve solo a far sentire il peso -->
<path d="M911 604L800 630L826 630L921 605Z" fill="#030a35" opacity=".75"/>
<g fill="#fffaf0" transform="translate(916 605) scale(1.15) translate(-894 -590)"><circle cx="894" cy="544" r="7"/><path d="M886 554q8-5 16 0l3 19h-5l-1-9v27h-4l-1-17-1 17h-4v-27l-1 9h-5Z"/></g>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { billions, ratio, year } = numbers(context);
    return pick(
      context,
      `Il debito pubblico italiano, ${billions} miliardi di euro a fine ${String(year)}, con una torre arancione di ${money(context, ratio, 1)} di debito accanto a un blocco più basso di ${money(context, YEAR_OF_GDP, 0)} prodotti in un anno (il PIL) e un omino minuscolo ai piedi.`,
      `Italy’s public debt, ${billions} billion euros at the end of ${String(year)}, with an orange tower of ${money(context, ratio, 1)} of debt next to a shorter block of ${money(context, YEAR_OF_GDP, 0)} produced in a year (GDP) and a tiny person at its foot.`
    );
  },
  css: `
body { background: radial-gradient(900px 620px at 82% 30%, #2450e6 0%, #1536b8 45%, #0c2285 100%); color: #fffaf0; }
svg { position: absolute; inset: 0; }
.copy { position: absolute; left: 56px; top: 44px; }
.hero { font: 400 288px/1.08 "Anton"; letter-spacing: -2px; margin-top: -18px; }
.unit { font: 400 70px/1.1 "Anton"; color: #ffb21c; text-transform: uppercase; }
.unit:lang(en) { font-size: 62px; }
.when { font: 700 34px/1.2 "Titillium Web"; margin-top: 2px; }
.ask { font: italic 400 78px/1 "Instrument Serif"; margin-top: 14px; white-space: nowrap; }
.sign { position: absolute; left: 56px; bottom: 36px; font: 700 30px/1 "Space Mono"; color: #fffaf0; }
`,
  body: context => {
    const { billions, ratio, year } = numbers(context);
    return `${scene(context, ratio)}
<div class="copy">
<div class="hero">${billions}</div>
<div class="unit">${pick(context, "miliardi di debito", "billion euros of debt")}</div>
<div class="when">${pick(context, `Italia, fine ${String(year)}`, `Italy, end of ${String(year)}`)}</div>
<div class="ask">${pick(context, "A chi li dobbiamo?", "Who do we owe it to?")}</div>
</div>
<div class="sign">${SITE_DOMAIN}</div>`;
  }
};
