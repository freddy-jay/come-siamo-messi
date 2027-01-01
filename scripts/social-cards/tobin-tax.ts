// /tobin-tax: un certificato azionario d'epoca con la cedola da staccare: la tassa su un acquisto di 10.000
// euro nell'anno in corso, e quella dell'anno prima. Le due cedole sono alte quanto le due cifre.
import { must } from "../../src/site/errors.ts";
import { PURCHASE, taxOn, transactionTaxTexts } from "../../src/site/transaction-tax-model.ts";
import { isTransactionTaxSnapshot } from "../../src/site/types.ts";
import { numberFormat } from "../../src/site/text.ts";
import { SITE_DOMAIN } from "../site.ts";
import { pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

interface Figures {
  readonly year: number;
  readonly before: number;
  readonly tax: string;
  readonly taxBefore: string;
  readonly purchase: string;
  // la tassa di prima / quella di oggi
  readonly ratio: number;
}

function figures({ t, locale }: CardContext): Figures {
  const data = readSnapshot("transaction-tax.json", isTransactionTaxSnapshot);
  const laws = data.rates.filter(rate => rate.status === "law");
  const now = must(laws.at(-1), "l'aliquota in vigore");
  const before = must(laws.at(-2), "l'aliquota di prima");
  const whole = numberFormat(locale, { maximumFractionDigits: 0, useGrouping: "always" });
  return {
    year: now.year,
    before: before.year,
    tax: must(transactionTaxTexts(t, locale, data)["tobin-phone-value"], "la tassa di oggi"),
    taxBefore: t`${whole.format(taxOn(PURCHASE, before.onExchange))}\u00a0€`,
    purchase: t`${whole.format(PURCHASE)}\u00a0€`,
    ratio: before.onExchange / now.onExchange
  };
}

const TALL = 330;

function body(context: CardContext): string {
  const { year, before, tax, taxBefore, purchase, ratio } = figures(context);
  const rays = Array.from({ length: 36 }, (_, index) => `<path d="M0 0 V-300" transform="rotate(${String(index * 10)})"/>`).join("");
  return `<svg class="art" viewBox="0 0 1200 630" width="1200" height="630" aria-hidden="true">
<g fill="none" stroke="#1f4d3a">
<rect x="26" y="26" width="1148" height="578" stroke-width="8"/><rect x="42" y="42" width="1116" height="546" stroke-width="2"/>
<g transform="translate(330 315) scale(.88)" stroke-width="2" opacity=".16">${rays}<circle r="300"/><circle r="230"/><circle r="160"/></g>
</g></svg>
<h1>${pick(context, `Tobin tax su ${purchase}<br>di azioni italiane`, `Tobin tax on ${purchase}<br>of Italian shares`)}</h1>
<p class="sub">${pick(context, "Comprate in Borsa, grandi società", "Bought on the exchange, large companies")}</p>
<div class="stub old" style="height:${String(Math.round(TALL * ratio))}px"><b>${taxBefore}</b></div><span class="year y1">${String(before)}</span>
<div class="stub now" style="height:${String(TALL)}px"><b>${tax}</b></div><span class="year y2">${String(year)}</span>
<p class="foot">${SITE_DOMAIN}</p>`;
}

const CSS = `
body { background: #f3e6c4; color: #1f4d3a; }
.art { position: absolute; inset: 0; }
h1 { position: absolute; left: 74px; top: 84px; font: 400 52px/1.2 "Dela Gothic One"; white-space: nowrap; }
.sub { position: absolute; left: 74px; top: 228px; font: 600 30px/1.2 "Bricolage Grotesque"; }
.stub { position: absolute; bottom: 118px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border: 6px dashed #f3e6c4; outline: 6px solid; }
.old { left: 560px; width: 210px; background: #1f4d3a; color: #f3e6c4; outline-color: #1f4d3a; }
.now { left: 850px; width: 250px; background: #c8321f; color: #fff7e6; outline-color: #c8321f; }
.stub b { font: 400 92px/1 "Anton"; white-space: nowrap; }
.now b { font-size: 112px; }
.year { position: absolute; top: 528px; font: 800 38px/1 "Bricolage Grotesque"; text-align: center; }
.y1 { left: 560px; width: 210px; }
.y2 { left: 850px; width: 250px; color: #c8321f; }
.foot { position: absolute; left: 74px; top: 530px; font: 800 30px/1 "Bricolage Grotesque"; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, before, tax, taxBefore, purchase } = figures(context);
    return pick(
      context,
      `Tobin tax su ${purchase} di azioni di grandi società italiane comprate in Borsa: ${taxBefore} nel ${String(before)}, ${tax} nel ${String(year)}.`,
      `Tobin tax on ${purchase} of shares in large Italian companies bought on the exchange: ${taxBefore} in ${String(before)}, ${tax} in ${String(year)}.`
    );
  },
  css: CSS,
  body
};
