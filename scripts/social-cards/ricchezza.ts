// /ricchezza: una pizza da osteria tagliata in tre fette esatte, quante famiglie su 10 per ciascuna.
import { wealthPeriodLabel } from "../../src/site/leads.ts";
import { isWealthSnapshot } from "../../src/site/types.ts";
import { latestConcentration } from "../../src/site/wealth-model.ts";
import { must } from "../../src/site/errors.ts";
import { SITE_DOMAIN } from "../site.ts";
import { type CardContext, figure, pick, readSnapshot, type SocialCard } from "./card.ts";

// Famiglie su 10 di ogni gruppo: le definizioni di top10Share, del 40% in mezzo e di bottom50Share.
const HOUSES = { top: 1, middle: 4, bottom: 5 } as const;

// Centro e raggio della pizza, in pixel della scheda.
const CX = 718;
const CY = 318;
const R = 290;
// Quanto si stacca la fetta grande dal resto della pizza.
const PULL = 80;

// Zone lasciate senza condimento perché ci stanno le cifre (x, y, larghezza, altezza, sulla pizza intera).
const CLEAR = [
  [718, 150, 300, 340],
  [446, 170, 240, 210]
] as const;

function isClear(x: number, y: number, size: number): boolean {
  return CLEAR.every(([left, top, width, height]) => x + size < left || x - size > left + width || y + size < top || y - size > top + height);
}

function data(context: CardContext): { top: string; middle: string; bottom: string; period: string; shares: readonly [number, number, number] } {
  const snapshot = readSnapshot("wealth.json", isWealthSnapshot);
  const row = must(latestConcentration(snapshot), "quote del patrimonio");
  const percent = (value: number): string => `${figure(context, value, 1)}%`;
  return {
    top: percent(row.top10),
    middle: percent(row.middle40),
    bottom: percent(row.bottom50),
    period: wealthPeriodLabel(context.t, snapshot.coverage, row.year),
    shares: [row.top10, row.middle40, row.bottom50]
  };
}

// Un punto sul cerchio: gradi in senso orario da mezzogiorno.
function point(degrees: number, radius: number): readonly [number, number] {
  const angle = (degrees * Math.PI) / 180;
  return [CX + radius * Math.sin(angle), CY - radius * Math.cos(angle)];
}

const xy = (p: readonly [number, number]): string => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;

function sector(from: number, to: number, radius: number): string {
  const large = to - from > 180 ? 1 : 0;
  return `M${CX} ${CY}L${xy(point(from, radius))}A${radius} ${radius} 0 ${large} 1 ${xy(point(to, radius))}Z`;
}

// Foglia di basilico, con la sua nervatura.
function basil(x: number, y: number, turn: number, size: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">
  <path d="M-46 0C-30 -34 18 -34 48 0C18 34 -30 34 -46 0Z" fill="#2f7a2b"/>
  <path d="M-46 0C-30 -34 18 -34 48 0C10 -6 -20 -4 -46 0Z" fill="#4a9a35"/>
  <path d="M-52 2Q0 -6 40 0M-20 -2L-2 -17M-4 -3L16 -15M-18 0L0 15M2 -1L20 13" stroke="#a7d36a" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
}

// La pizza intera, disegnata una volta: le fette ne sono tre ritagli. Condimento decorativo, posizioni fisse.
function wholePizza(): string {
  const mozzarella = [
    [6, 225, 40],
    [28, 212, 36],
    [50, 228, 30],
    [138, 222, 38],
    [162, 205, 42],
    [190, 150, 36],
    [205, 232, 30],
    [222, 125, 40],
    [248, 225, 38],
    [268, 232, 34],
    [296, 222, 42],
    [322, 200, 38],
    [340, 100, 44],
    [200, 60, 34],
    [128, 90, 34]
  ]
    .map(([deg = 0, far = 0, size = 0], i) => {
      const [x, y] = point(deg, far);
      if (!isClear(x, y, size * 0.7)) {
        return "";
      }
      return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${i * 47})">
      <path d="M${-size} 4C${-size} ${-size * 0.7} ${-size * 0.2} ${-size} ${size * 0.4} ${-size * 0.75}S${size * 1.15} ${-size * 0.1} ${size * 0.8} ${size * 0.5}S${-size * 0.1} ${size * 0.95} ${-size * 0.45} ${size * 0.7}S${-size} ${size * 0.45} ${-size} 4Z" fill="#fff3cf"/>
      <ellipse cx="${-size * 0.15}" cy="${-size * 0.2}" rx="${size * 0.45}" ry="${size * 0.3}" fill="#fffdf2"/></g>`;
    })
    .join("");
  const char = Array.from({ length: 34 }, (_, i) => {
    const deg = i * 10.6 + ((i * 7) % 5);
    const [x, y] = point(deg, R - 14 - ((i * 13) % 11));
    return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${5 + ((i * 5) % 9)}" ry="${4 + (i % 4)}" transform="rotate(${deg} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#8a3d12" opacity="${i % 3 === 0 ? 0.85 : 0.5}"/>`;
  }).join("");
  const leaves = (
    [
      [32, 232, 20, 1],
      [166, 222, -20, 1],
      [152, 150, -35, 0.95],
      [232, 215, 62, 0.85],
      [318, 120, 8, 0.9],
      [260, 205, -60, 0.8],
      [172, 85, 35, 0.8]
    ] as const
  )
    .map(([deg, far, turn, size]) => {
      const [x, y] = point(deg, far);
      return isClear(x, y, 40 * size) ? basil(Math.round(x), Math.round(y), turn, size) : "";
    })
    .join("");
  return `<circle cx="${CX}" cy="${CY}" r="${R}" fill="#e9a33f"/>
  <circle cx="${CX}" cy="${CY}" r="${R - 9}" fill="#f4bd59"/>
  ${char}
  <circle cx="${CX}" cy="${CY}" r="${R - 34}" fill="#b92813"/>
  <circle cx="${CX}" cy="${CY}" r="${R - 44}" fill="#d9381e"/>
  ${mozzarella}${leaves}`;
}

function pizza(shares: readonly [number, number, number]): string {
  const [top, middle, bottom] = shares;
  // La fetta grande guarda a destra ed è staccata dal resto: poi le 5 meno ricche e le 4 in mezzo.
  const start = 90 - top * 1.8;
  const end = start + top * 3.6;
  const cuts = [
    { from: start, to: end, dx: PULL, out: 0 },
    { from: end, to: end + bottom * 3.6, dx: 0, out: 30 },
    { from: end + bottom * 3.6, to: start + 360, dx: 0, out: 6 }
  ];
  must(Math.abs(top + middle + bottom - 100) < 0.05 ? true : null, "tre quote che fanno 100");
  const slices = cuts.map((cut, i) => {
    const [x, y] = point((cut.from + cut.to) / 2, cut.out);
    const move = `translate(${(x - CX + cut.dx).toFixed(2)} ${(y - CY).toFixed(2)})`;
    const path = sector(cut.from, cut.to, R);
    return {
      shadow: `<path transform="translate(10 18) ${move}" d="${path}" fill="#4a0d05" opacity="0.32"/>`,
      body: `<g transform="${move}"><clipPath id="cut${i}"><path d="${path}"/></clipPath>
      <g clip-path="url(#cut${i})"><use href="#pizza"/></g>
      <path d="${path}" fill="none" stroke="#7c2a0c" stroke-width="4" stroke-linejoin="round"/></g>`
    };
  });
  // Il filo che porta la cifra piccola sulla sua fetta.
  const [px, py] = point(end + bottom * 1.8, 214);
  const lead = `M352 ${py.toFixed(1)}H${px.toFixed(1)}`;
  const leader = `<path d="${lead}" stroke="#fff8e7" stroke-width="16" stroke-linecap="round"/><path d="${lead}" stroke="#2a120c" stroke-width="7" stroke-linecap="round"/>
  <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="13" fill="#2a120c" stroke="#fff8e7" stroke-width="5"/>`;
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
  <defs><g id="pizza">${wholePizza()}</g></defs>
  ${slices.map(s => s.shadow).join("")}${slices.map(s => s.body).join("")}${leader}
  </svg>`;
}

// Dieci case, piene quelle del gruppo.
function houses(count: number): string {
  const house = (full: boolean): string =>
    `<svg width="25" height="26" viewBox="-2 -2 34 33"><path d="M15 1L30 14H26V29H4V14H0Z" fill="${full ? "currentColor" : "none"}" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>`;
  return `<div class="houses">${Array.from({ length: 10 }, (_, i) => house(i < count)).join("")}</div>`;
}

const css = `
body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;color:#2a120c;
  background-color:#fbf1dc;
  background-image:linear-gradient(90deg,rgba(204,36,22,.55) 50%,transparent 0),linear-gradient(rgba(204,36,22,.55) 50%,transparent 0);
  background-size:90px 90px;}
svg{display:block}
.art{position:absolute;inset:0}
.paper{position:absolute;background:#fff8e7;box-shadow:8px 12px 0 rgba(74,13,5,.32);box-sizing:border-box;text-align:center}
.menu{left:48px;top:48px;width:364px;padding:30px 16px 26px;transform:rotate(-1.6deg)}
.menu::before{content:"";position:absolute;inset:10px;border:4px solid #23663a}
.title{font:italic 800 50px/1.02 "Fraunces";color:#23663a}
.when{font:700 30px/1.2 "Bricolage Grotesque";margin-top:14px;color:#6b4a3c}
.site{font:800 30px/1 "Bricolage Grotesque";color:#23663a;margin-top:12px}
.few{left:48px;top:392px;width:308px;padding:10px 8px 16px;transform:rotate(1.5deg)}
.share{font:400 80px/1.05 "Anton";white-space:nowrap}
.who{font:800 34px/1.1 "Bricolage Grotesque";white-space:nowrap}
.houses{display:flex;justify-content:center;gap:3px;margin-top:8px}
.few .houses{color:#23663a}
.on{position:absolute;text-align:center;color:#fff8e7;text-shadow:0 5px 0 #6d1206}
.on .houses{filter:drop-shadow(0 4px 0 #6d1206)}
.top{left:778px;top:144px;width:290px}
.top .share{font-size:100px}
.top .who{font-size:44px;line-height:1.08}
.top .houses svg{width:26px;height:27px}
.mid{left:448px;top:166px;width:230px}
.mid .share{font-size:76px}
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const d = data(context);
    return pick(
      context,
      `Una pizza in tre fette: il ${d.top} della ricchezza netta a 1 famiglia italiana su 10, la più ricca; il ${d.middle} a 4 in mezzo, il ${d.bottom} alle 5 meno ricche (${d.period}).`,
      `A pizza cut in three: ${d.top} of net wealth belongs to the richest 1 in 10 Italian households, ${d.middle} to the 4 in the middle, ${d.bottom} to the bottom 5 (${d.period}).`
    );
  },
  css,
  body: context => {
    const d = data(context);
    return `<div class="art">${pizza(d.shares)}</div>
<div class="paper menu">
  <div class="title">${pick(context, "La ricchezza<br>a fette", "Wealth,<br>sliced")}</div>
  <div class="when">${pick(context, "Italia, ", "Italy, ")}${d.period}</div>
  <div class="site">${SITE_DOMAIN}</div>
</div>
<div class="on top"><div class="share">${d.top}</div><div class="who">${pick(context, "a 1 famiglia<br>su 10,<br>la più ricca", "to the richest<br>1 family<br>in 10")}</div>${houses(HOUSES.top)}</div>
<div class="on mid"><div class="share">${d.middle}</div><div class="who">${pick(context, "a 4 su 10,<br>in mezzo", "to the middle<br>4 in 10")}</div>${houses(HOUSES.middle)}</div>
<div class="paper few"><div class="share">${d.bottom}</div><div class="who">${pick(context, "alle 5 su 10<br>meno ricche", "to the bottom<br>5 in 10")}</div>${houses(HOUSES.bottom)}</div>`;
  }
};
