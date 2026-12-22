import { must } from "../../src/site/errors.ts";
import { SOURCE_FAMILIES, sourceFamily } from "../../src/site/sources-model.ts";
import { isDebtSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { type CardContext, type SocialCard, figure, pick, readSnapshot } from "./card.ts";

// Il tovagliolo del bar: la cifra scritta a pennarello, la fonte «mio cugino» cancellata e quella vera
// scritta a mano. La bustina di zucchero dice quante fonti di dati elenca /catalogo.
interface Facts {
  readonly year: number;
  readonly billions: string;
  readonly source: string;
  readonly count: string;
}

function facts(context: CardContext): Facts {
  const debt = readSnapshot("debt.json", isDebtSnapshot);
  const last = must(debt.stock.at(-1), "anno del debito");
  const data = SOURCE_FAMILIES.map(family => sourceFamily(context.t, family)).filter(info => info.data);
  return {
    year: last.year,
    billions: figure(context, last.euro / 1_000_000_000),
    source: sourceFamily(context.t, "eurostat").short,
    count: figure(context, data.length)
  };
}

// Le venature del bancone: curve ripetute con una formula fissa, solo decorazione.
function wood(): string {
  const grain = Array.from({ length: 34 }, (_, i) => {
    const y = i * 20 + ((i * 37) % 11) - 8;
    const bend = ((i * 53) % 29) - 14;
    const width = 1 + ((i * 7) % 5);
    const tone = i % 3 === 0 ? "#6b3a20" : "#26120a";
    return `<path d="M-20 ${y}C300 ${y + bend} 700 ${y - bend} 1220 ${y + bend / 2}" stroke="${tone}" stroke-width="${width}" fill="none" opacity=".75"/>`;
  }).join("");
  return `<svg class="wood" viewBox="0 0 1200 630">${grain}</svg>`;
}

// Tazzina vista dall'alto, con piattino, cucchiaino e il segno lasciato sul bancone.
function cup(): string {
  return `<svg class="cup" viewBox="0 0 360 360">
<ellipse cx="192" cy="200" rx="150" ry="148" fill="#000" opacity=".35"/>
<circle cx="178" cy="178" r="150" fill="#f4eee2"/>
<circle cx="178" cy="178" r="124" fill="none" stroke="#1f6f55" stroke-width="10"/>
<circle cx="182" cy="184" r="96" fill="#000" opacity=".18"/>
<path d="M248 122q66 -34 72 6t-58 58" fill="none" stroke="#fffaf0" stroke-width="30" stroke-linecap="round"/>
<circle cx="172" cy="170" r="100" fill="#fffaf0"/>
<circle cx="172" cy="170" r="80" fill="#a8622a"/>
<circle cx="172" cy="170" r="66" fill="#4a2211"/>
<path d="M126 150q22 -38 66 -34" fill="none" stroke="#d9a066" stroke-width="12" stroke-linecap="round"/>
<circle cx="208" cy="204" r="9" fill="#d9a066"/>
<g transform="rotate(-42 178 178)"><path d="M96 298h120" stroke="#8f979b" stroke-width="13" stroke-linecap="round"/><ellipse cx="236" cy="298" rx="30" ry="19" fill="#c9ced0" stroke="#8f979b" stroke-width="4"/></g>
</svg>`;
}

// La cancellatura a pennarello, stirata sulla parola che copre.
const STRIKE = `<svg viewBox="0 0 300 60" preserveAspectRatio="none"><path d="M4 40C80 34 190 30 296 24"/></svg>`;

function body(context: CardContext): string {
  const { year, billions, source, count } = facts(context);
  return `<main class="${context.lang}">
${wood()}
<h1>${pick(context, "Da dove vengono i numeri?", "Where do the numbers come from?")}</h1>
<div class="napkin"><div class="paper">
<div class="what">${pick(context, "Debito pubblico", "Public debt")} ${year}</div>
<div class="value"><b>${billions}</b> <span>${pick(context, "miliardi €", "billion €")}</span></div>
<div class="from">${pick(context, "fonte", "source")}: <s>${pick(context, "mio cugino", "my cousin")}${STRIKE}</s></div>
<div class="real">${source}<svg viewBox="0 0 400 140" preserveAspectRatio="none"><path d="M70 18C190 -4 390 14 392 66S270 134 160 130S6 108 10 74S60 22 230 10"/></svg></div>
<div class="sign">${SITE_DOMAIN}</div>
</div></div>
<svg class="stain" viewBox="0 0 160 160"><path d="M38 34C70 6 128 18 142 68S118 146 70 142S10 96 24 56" stroke-width="10"/><path d="M30 44C58 14 112 10 138 50M146 88C134 132 90 154 50 134" stroke-width="3"/><path d="M140 140h1M154 122h1" stroke-width="9"/></svg>
${cup()}
<div class="sugar"><b>${count}</b><span>${pick(context, "fonti<br>ufficiali", "official<br>sources")}</span></div>
</main>`;
}

const css = `
body{margin:0}
main{position:relative;width:1200px;height:630px;overflow:hidden;background:#43210f;color:#17130f;font-family:"Bricolage Grotesque",sans-serif}
.wood{position:absolute;inset:0;width:1200px;height:630px}
h1{position:absolute;left:48px;right:48px;top:30px;margin:0;font:800 80px/1.1 "Bricolage Grotesque";letter-spacing:-.01em;color:#fff3da;white-space:nowrap;text-align:center}
.en h1{font-size:68px}
.napkin{position:absolute;left:44px;top:148px;width:850px;height:448px;transform:rotate(-1.8deg);filter:drop-shadow(10px 16px 10px rgba(0,0,0,.45))}
.paper{position:relative;width:100%;height:100%;background:linear-gradient(90deg,transparent 66%,rgba(120,90,50,.13) 66.4%,transparent 72%),#fffdf6;font-family:"Caveat Brush";line-height:1;white-space:nowrap}
.paper::before{content:"";position:absolute;inset:8px;border:12px dotted #e4dac4}
.paper::after{content:"";position:absolute;inset:28px;border:2px solid #e4dac4}
.paper>div{position:absolute;z-index:1}
.what{left:50px;top:32px;font-size:64px}
.value{left:46px;top:86px}
.value b{font-weight:400;font-size:200px;line-height:1}
.value span{font-size:72px;margin-left:6px}
.en .value span{font-size:76px}
.from{left:50px;top:262px;font-size:70px}
s{position:relative;text-decoration:none;display:inline-block;margin-left:8px}
s svg{position:absolute;left:-10px;top:8px;width:calc(100% + 20px);height:60px;fill:none;stroke:#d8261c;stroke-width:8;opacity:.9;stroke-linecap:round}
s svg path{vector-effect:non-scaling-stroke}
.real{left:128px;top:335px;font-size:88px;color:#1735b8;padding:6px 30px 10px;transform:rotate(-4deg)}
.real svg{position:absolute;left:-6px;top:-2px;width:calc(100% + 12px);height:calc(100% + 6px);fill:none;stroke:#1735b8;stroke-width:6;stroke-linecap:round}
.real svg path{vector-effect:non-scaling-stroke}
.sign{right:40px;bottom:42px;font:700 30px/1 "Space Mono";color:#1f6f55}
.stain{position:absolute;z-index:1;left:676px;top:162px;width:160px;height:160px;fill:none;stroke:#9a5a26;stroke-linecap:round;opacity:.38}
.cup{position:absolute;left:862px;top:138px;width:340px;height:340px}
.sugar{position:absolute;left:898px;top:462px;width:250px;height:108px;transform:rotate(5deg);filter:drop-shadow(5px 9px 7px rgba(0,0,0,.4));color:#fff3da;display:flex;align-items:center;justify-content:center;gap:16px}
.sugar::before{content:"";position:absolute;inset:0;background:#1f6f55;clip-path:polygon(0 0,100% 0,95% 10%,100% 20%,95% 30%,100% 40%,95% 50%,100% 60%,95% 70%,100% 80%,95% 90%,100% 100%,0 100%,5% 90%,0 80%,5% 70%,0 60%,5% 50%,0 40%,5% 30%,0 20%,5% 10%)}
.sugar b,.sugar span{position:relative}
.sugar b{font:400 92px/1 "Anton"}
.sugar span{font-size:32px;font-weight:800;line-height:1.05}
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, billions, source, count } = facts(context);
    return pick(
      context,
      `Da dove vengono i numeri? Un tovagliolo da bar con il debito pubblico del ${year}, ${billions} miliardi di euro: la fonte «mio cugino» è cancellata e a mano c'è scritto ${source}. Una bustina di zucchero dice ${count} fonti ufficiali.`,
      `Where do the numbers come from? A bar napkin with the ${year} public debt, ${billions} billion euros: the source “my cousin” is struck out and ${source} is written by hand. A sugar packet says ${count} official sources.`
    );
  },
  css,
  body
};
