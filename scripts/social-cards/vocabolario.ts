// /vocabolario: dieci famiglie in fila, una per ogni decimo, ognuna con la sua pila di monete (ricchezza media
// del gruppo, Banca d’Italia). La linea tratteggiata è la media; la mediana è chi sta a metà fila.
import { must } from "../../src/site/errors.ts";
import { GLOSSARY_IDS } from "../../src/site/glossary.ts";
import { isWealthSnapshot } from "../../src/site/types.ts";
import { wealthPeriodLabel } from "../../src/site/leads.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const PAPER = "#cbb5ff";
const INK = "#1b1408";
const BLUE = "#1b1fb8";

const FLOOR = 450;
const TALLEST = 402;
const PITCH = 100;
const LEFT = 62;
const TOWER = 72;

interface Numbers {
  // Un valore per ciascuno dei dieci decimi: la metà meno ricca ha una sola media.
  readonly tenths: readonly number[];
  readonly mean: number;
  readonly median: number;
  readonly period: string;
}

function numbers(context: CardContext): Numbers {
  const snapshot = readSnapshot("wealth.json", isWealthSnapshot);
  const last = must(snapshot.series.at(-1), "ultimo anno");
  const tenths = snapshot.groups.flatMap(group => {
    const year = must(
      group.years.find(row => row.year === last.year),
      "anno del gruppo"
    );
    const size = Math.round((group.toPercentile - group.fromPercentile) / 10);
    return Array.from({ length: size }, () => must(year.perHousehold.netWealth, "ricchezza del gruppo"));
  });
  return {
    tenths,
    mean: must(last.meanWealth, "media"),
    median: must(last.medianWealth, "mediana"),
    period: wealthPeriodLabel(context.t, snapshot.coverage, last.year)
  };
}

function money(context: CardContext, value: number): string {
  return context.lang === "en" ? `€${figure(context, value)}` : `${figure(context, value)} €`;
}

const center = (index: number): number => LEFT + index * PITCH + TOWER / 2 + (index === 9 ? 70 : 0);

// Una pila: alta in proporzione al valore, a fette come monete. La metà meno ricca ha una sola media
// pubblicata: le sue cinque pile sono uguali, e la cifra sopra lo dice.
function tower(value: number, index: number, top: number): string {
  const height = (value / top) * TALLEST;
  const x = center(index) - TOWER / 2;
  const slices: string[] = [];
  for (let y = FLOOR - 9; y > FLOOR - height + 3; y -= 9) {
    slices.push(`<path d="M${String(x)} ${y.toFixed(1)}q${String(TOWER / 2)} 7 ${String(TOWER)} 0" stroke="${PAPER}" stroke-width="2.5" fill="none"/>`);
  }
  return `<rect x="${String(x)}" y="${(FLOOR - height).toFixed(1)}" width="${String(TOWER)}" height="${height.toFixed(1)}" rx="3" fill="${INK}"/>${slices.join("")}`;
}

// Una famiglia: due adulti e un bambino, uguali per tutte.
function family(index: number): string {
  const x = center(index);
  const person = (dx: number, head: number, r: number, w: number): string =>
    `<circle cx="${String(x + dx)}" cy="${String(head)}" r="${String(r)}"/><path d="M${String(x + dx - w / 2)} 530V${String(head + r + w / 2 + 2)}a${String(w / 2)} ${String(w / 2)} 0 0 1 ${String(w)} 0V530Z"/>`;
  const colour = index === 4 || index === 5 ? BLUE : INK;
  return `<g fill="${colour}">${person(-18, 474, 10, 24)}${person(19, 479, 9, 22)}<g stroke="${PAPER}" stroke-width="3">${person(1, 500, 8, 17)}</g></g>`;
}

function body(context: CardContext): string {
  const { tenths, mean, median, period } = numbers(context);
  const top = Math.max(...tenths);
  const half = must(tenths[0], "metà meno ricca");
  const meanY = FLOOR - (mean / top) * TALLEST;
  const middle = (center(4) + center(5)) / 2;
  const words = figure(context, GLOSSARY_IDS.length);
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
  ${tenths.map((value, index) => tower(value, index, top) + family(index)).join("")}
  <path d="M48 532H1152" stroke="${INK}" stroke-width="4"/>
  <path d="M48 ${meanY.toFixed(1)}H1152" stroke="${BLUE}" stroke-width="7" stroke-dasharray="18 11"/>
  <path d="M${String(middle)} 462V548" stroke="${BLUE}" stroke-width="7"/>
  <path d="M${String(middle - 15)} 478L${String(middle)} 458L${String(middle + 15)} 478" stroke="${BLUE}" stroke-width="7" fill="none"/>
</svg>
<h1 class="${context.lang}">${pick(context, "Quanto ha una<br>famiglia normale?", "How much does a<br>normal family have?")}</h1>
<p class="words">${pick(context, `<b>Media o mediana?</b><br>Glossario: ${words} parole`, `<b>Average or median?</b><br>Glossary: ${words} words`)}<br><span>${SITE_DOMAIN}</span></p>
<p class="mean ${context.lang}"><b>${money(context, mean)}</b> ${pick(context, "la media", "the average")}</p>
<p class="median ${context.lang}" style="left:${String(middle - 250)}px"><b>${money(context, median)}</b> ${pick(context, "la mediana: a metà fila", "the median: middle of the line")}</p>
<p class="half">${pick(context, `prime 5: ${money(context, half)} in media`, `first 5: ${money(context, half)} on average`)}</p>
<p class="note">${pick(context, `Casa e risparmi, meno i debiti · Italia, ${period}<br>10 famiglie in fila, dalla meno ricca alla più ricca`, `Homes and savings, minus debts · Italy, ${period}<br>10 families in line, from the least to the most wealthy`)}</p>`;
}

const css = `
body { background: ${PAPER}; color: ${INK}; }
svg { position: absolute; left: 0; top: 0; display: block; }
p, h1 { margin: 0; position: absolute; white-space: nowrap; }
h1 { left: 48px; top: 44px; font: 800 76px/0.98 "Bricolage Grotesque", sans-serif; letter-spacing: -0.02em; }
h1.en { font-size: 68px; line-height: 1.08; }
.words { left: 690px; top: 54px; font: 600 33px/1.25 "Bricolage Grotesque", sans-serif; }
.words b { letter-spacing: -0.02em; }
.words span { display: inline-block; margin-top: 16px; font: 700 30px/1 "Space Mono", monospace; }
.mean { left: 48px; bottom: ${String(630 - 378)}px; font: 600 46px/1 "Bricolage Grotesque", sans-serif; color: ${BLUE}; }
.mean b { font: 400 76px/1 "Anton", sans-serif; }
.median { top: 542px; font: 600 36px/1 "Bricolage Grotesque", sans-serif; color: ${BLUE}; }
.median b { font: 400 60px/1 "Anton", sans-serif; }
.half { left: 62px; top: 398px; font: 600 30px/1 "Bricolage Grotesque", sans-serif; }
.note { left: 50px; top: 207px; font: 600 30px/1.25 "Bricolage Grotesque", sans-serif; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { mean, median, period } = numbers(context);
    const count = figure(context, GLOSSARY_IDS.length);
    return pick(
      context,
      `Dieci famiglie in fila con le loro pile di monete, una altissima: la media è ${money(context, mean)}, la mediana ${money(context, median)} (ricchezza netta, ${period}). Due delle ${count} parole spiegate.`,
      `Ten families in a queue with their coin stacks, one far taller: the average is ${money(context, mean)}, the median ${money(context, median)} (net wealth, ${period}). Two of the ${count} words explained.`
    );
  },
  css,
  body
};
