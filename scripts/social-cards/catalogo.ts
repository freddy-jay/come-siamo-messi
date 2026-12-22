import { must } from "../../src/site/errors.ts";
import { SOURCE_FAMILIES, sourceFamily } from "../../src/site/sources-model.ts";
import { isDebtSnapshot } from "../../src/site/types.ts";
import { type CardContext, type SocialCard, figure, pick, readSnapshot } from "./card.ts";

// Una sfida a controllare: la lente su una cifra grossa mostra da quale fonte esce, e la stessa fonte
// è evidenziata nell'elenco delle fonti di dati del portale, le stesse di /catalogo.
interface Facts {
  readonly year: number;
  readonly billions: string;
  readonly from: string;
  readonly sources: readonly string[];
}

function facts(context: CardContext): Facts {
  const debt = readSnapshot("debt.json", isDebtSnapshot);
  const last = must(debt.stock.at(-1), "anno del debito");
  const sources = SOURCE_FAMILIES.map(family => sourceFamily(context.t, family))
    .filter(info => info.data)
    .map(info => info.short);
  const from = sourceFamily(context.t, "eurostat").short;
  return { year: last.year, billions: figure(context, last.euro / 1_000_000_000), from, sources };
}

const CX = 950;
const CY = 300;
const R = 214;

// Il manico parte dal bordo della ghiera, a 45 gradi, ed esce dall'immagine.
function lens(): string {
  const rim = (R + 24) * Math.SQRT1_2;
  return `<svg viewBox="0 0 1200 630" width="1200" height="630">
<path d="M${CX + rim} ${CY + rim}L1260 ${CY + 1260 - CX}" stroke="#17100d" stroke-width="80"/>
<path d="M${CX + rim} ${CY + rim}l30 30" stroke="#c9bfae" stroke-width="50"/>
<circle cx="${CX}" cy="${CY}" r="${R + 12}" fill="none" stroke="#17100d" stroke-width="28"/>
<circle cx="${CX}" cy="${CY}" r="${R - 4}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="5"/>
</svg>`;
}

function body(context: CardContext): string {
  const { year, billions, from, sources } = facts(context);
  const head = pick(context, "<span>Non fidarti.</span><b>Controlla.</b>", "<span>Don’t trust it.</span><b>Check it.</b>");
  const count = figure(context, sources.length);
  const items = sources.map(name => (name === from ? `<li class="on">${name}</li>` : `<li>${name}</li>`));
  return `<main class="${context.lang}">
<h1>${head}</h1>
<h2>${pick(context, `${count} fonti ufficiali`, `${count} official sources`)}</h2>
<ul>${items.join("")}</ul>
<div class="sign">comesiamomessi.it</div>
<div class="glass">
<div class="value">${billions}</div>
<div class="unit">${pick(context, "miliardi", "billion euros")}</div>
<div class="what">${pick(context, "debito pubblico", "public debt")}, ${year}</div>
<div class="from">${pick(context, "fonte", "source")}: ${from}</div>
</div>
${lens()}
</main>`;
}

const css = `
body{margin:0}
main{position:relative;width:1200px;height:630px;overflow:hidden;background:#ff4d1f;color:#17100d;font-family:"Bricolage Grotesque",sans-serif}
svg{position:absolute;inset:0}
h1{position:absolute;left:48px;top:14px;margin:0;font:400 138px/1.22 "Anton";text-transform:uppercase;white-space:nowrap}
h1 span,h1 b{display:block;font-weight:400}
h1 b{color:#fff6e6;font-size:152px;line-height:1.12}
.en h1 span{font-size:122px;line-height:1.38}
.en h1 b{font-size:158px;line-height:1.08}
h2{position:absolute;left:48px;top:370px;margin:0;font:400 54px/1.2 "Anton";text-transform:uppercase;color:#fff6e6}
ul{position:absolute;left:48px;top:448px;width:670px;margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:4px 24px}
li{font-size:30px;line-height:36px;font-weight:700;white-space:nowrap}
li.on{background:#e6ff3a;box-shadow:0 0 0 2px #e6ff3a,8px 0 0 2px #e6ff3a,-6px 0 0 2px #e6ff3a}
li::before{content:"";display:inline-block;width:9px;height:18px;margin:0 12px 2px 3px;border:solid #fff6e6;border-width:0 5px 5px 0;transform:rotate(45deg)}
li.on::before{border-color:#17100d}
.sign{position:absolute;left:48px;bottom:24px;font:700 30px/1 "Space Mono"}
.glass{position:absolute;left:${CX - R}px;top:${CY - R}px;width:${R * 2}px;height:${R * 2}px;border-radius:50%;overflow:hidden;text-align:center;background:#fff6e6}
.glass>div{position:absolute;left:0;right:0;white-space:nowrap;line-height:1}
.value{top:66px;font:400 142px/1 "Anton"}
.unit{top:218px;font-size:48px;font-weight:800}
.what{top:270px;font-size:30px;font-weight:700}
.from{top:314px;padding:15px 0 19px;background:#e6ff3a;border-block:5px solid #17100d;font-size:38px;font-weight:800}
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, billions, from, sources } = facts(context);
    const count = figure(context, sources.length);
    return pick(
      context,
      `«Non fidarti. Controlla.»: una lente sul debito pubblico del ${year}, ${billions} miliardi di euro, ne mostra la fonte, ${from}; accanto i nomi di ${count} fonti ufficiali.`,
      `“Don’t trust it. Check it.”: a magnifying glass over the ${year} public debt, ${billions} billion euros, shows its source, ${from}; next to it the names of ${count} official sources.`
    );
  },
  css,
  body
};
