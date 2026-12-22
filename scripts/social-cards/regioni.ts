// L'anteprima di /regioni: la domanda e una bilancia di colonne. La trave è lo zero, i tondi sono i
// territori, le colonne il residuo per abitante (su: più entrate; giù: più spese), lunghezze
// calcolate dallo snapshot sulla stessa scala. Due colori senza giudizio, sfondo e colonne a graniglia.
import { must } from "../../src/site/errors.ts";
import { euroFigure, latestYear, rankPerHead, shortName, type PerHeadRow } from "../../src/site/regioni-model.ts";
import { escapeHtml } from "../../src/site/text.ts";
import { isTerritorialAccountsSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const PAPER = "#f4ecdf";
const INK = "#191714";
const OVER = "#2438d6";
const UNDER = "#f2542d";

const LEFT = 48;
const SPAN = 1104;
const GAP = 7;
const TOP = 52;
const BOTTOM = 566;
const BEAM = 26;

interface Data {
  readonly year: number;
  readonly rows: readonly PerHeadRow[];
  readonly above: number;
  readonly below: number;
}

function data(): Data {
  const accounts = readSnapshot("territorial-accounts.json", isTerritorialAccountsSnapshot);
  const year = must(latestYear(accounts), "anno della classifica");
  const rows = rankPerHead(accounts, year);
  const above = rows.filter(row => row.residual > 0).length;
  return { year, rows, above, below: rows.filter(row => row.residual < 0).length };
}

// Generatore con seme fisso: la graniglia è sempre la stessa.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function chips(random: () => number, x: number, y: number, width: number, height: number, count: number, size: number, colours: readonly string[]): string {
  return Array.from({ length: count }, (_, index) => {
    const cx = x + random() * width;
    const cy = y + random() * height;
    const radius = size * (0.4 + random() * 0.8);
    const turn = random() * Math.PI;
    const points = [0, 1.4, 3, 4.6]
      .map(angle => {
        const reach = radius * (0.55 + random() * 0.6);
        return `${(cx + Math.cos(turn + angle) * reach).toFixed(1)},${(cy + Math.sin(turn + angle) * reach).toFixed(1)}`;
      })
      .join(" ");
    return `<polygon points="${points}" fill="${must(colours[index % colours.length], "colore della graniglia")}"/>`;
  }).join("");
}

function drawing(rows: readonly PerHeadRow[], above: number): string {
  const highest = Math.max(...rows.map(row => row.residual));
  const lowest = Math.min(...rows.map(row => row.residual));
  const unit = (BOTTOM - TOP - BEAM) / (highest - lowest);
  const zero = TOP + highest * unit;
  const under = zero + BEAM;
  const width = (SPAN - GAP * (rows.length - 1)) / rows.length;
  const random = seeded(7);
  const bars = rows
    .map((row, index) => {
      const x = LEFT + index * (width + GAP);
      const up = row.residual > 0;
      const height = Math.abs(row.residual) * unit;
      const y = up ? zero - height : under;
      const shape = `x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}"`;
      const grain = chips(random, x, y, width, height, Math.round(height / 9), 5.5, up ? ["#8fa0ff", "#f4ecdf", "#101f8f"] : ["#ffc0a8", "#f4ecdf", "#a52a10"]);
      return `<clipPath id="c${String(index)}"><rect ${shape}/></clipPath><rect ${shape} fill="${up ? OVER : UNDER}"/><g clip-path="url(#c${String(index)})">${grain}</g>`;
    })
    .join("");
  const studs = rows
    .map((row, index) => {
      const x = LEFT + index * (width + GAP) + width / 2;
      return `<circle cx="${x.toFixed(2)}" cy="${(zero + BEAM / 2).toFixed(2)}" r="9" fill="${row.residual > 0 ? "#5a6dff" : UNDER}"/>`;
    })
    .join("");
  // Il fulcro sta dove i territori sopra lo zero finiscono e cominciano quelli sotto.
  const pivot = LEFT + above * (width + GAP) - GAP / 2;
  const ground = chips(seeded(31), 0, 0, 1200, 630, 300, 7, ["#d8c9b0", "#c9cdea", "#f0c3b2", "#cfc3ad"]);
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
${ground}
${bars}
<path d="M ${pivot.toFixed(1)} ${(under - 2).toFixed(1)} l 34 62 h -68 z" fill="${INK}"/>
<rect x="26" y="${zero.toFixed(2)}" width="1148" height="${String(BEAM)}" rx="${String(BEAM / 2)}" fill="${INK}"/>
${studs}
</svg>`;
}

function body(context: CardContext): string {
  const { year, rows, above, below } = data();
  const first = must(rows[0], "primo territorio");
  const last = must(rows.at(-1), "ultimo territorio");
  const end = (row: PerHeadRow): string =>
    `<span>${escapeHtml(shortName(context.t, row.name))}</span> <b>${euroFigure(context.t, context.locale, row.residual)}</b>`;
  return `${drawing(rows, above)}
<h1 class="${context.lang}">${pick(context, "Dove le entrate<br>superano le spese?", "Where is revenue<br>above spending?")}</h1>
<div class="end first">${end(first)}</div>
<p class="side up ${context.lang}"><b>${figure(context, above)}</b> ${pick(context, "con più entrate", "with more revenue")}</p>
<p class="side down ${context.lang}"><b>${figure(context, below)}</b> ${pick(context, "con più spese", "with more spending")}</p>
<p class="note">${pick(
    context,
    `entrate meno spese pubbliche<br>euro a testa, ${String(year)}, senza interessi sul debito<br>${String(above + below - 2)} regioni più Trento e Bolzano`,
    `public revenue minus spending<br>euros per resident, ${String(year)}, debt interest excluded<br>${String(above + below - 2)} regions plus Trento and Bolzano`
  )}</p>
<div class="end last">${end(last)}</div>
<p class="sign">${SITE_DOMAIN}</p>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { year, above, below } = data();
    const up = figure(context, above);
    const down = figure(context, below);
    return pick(
      context,
      `Dove le entrate pubbliche superano le spese? Colonne per regioni e province autonome nel ${String(year)}: in ${up} sono più alte le entrate, in ${down} le spese, interessi sul debito esclusi.`,
      `Where does public revenue exceed spending? Columns for regions and autonomous provinces in ${String(year)}: revenue is higher in ${up}, spending in ${down}, debt interest excluded.`
    );
  },
  css: `
body { background: ${PAPER}; color: ${INK}; }
svg { position: absolute; inset: 0; }
h1, p, .end { position: absolute; margin: 0; white-space: nowrap; line-height: 1; }
h1 { right: 46px; top: 34px; text-align: right; font-family: "Dela Gothic One"; font-weight: 400; font-size: 74px; line-height: 1.12; letter-spacing: -0.025em; }
h1.en { font-size: 70px; }
.end { font-family: "Bricolage Grotesque"; font-size: 34px; font-weight: 600; }
.end b { font-weight: 800; }
.first { left: 114px; top: 56px; }
.first b { color: ${OVER}; }
.last { right: 106px; top: 532px; }
.last b { color: #b42f10; }
.side { font-family: "Bricolage Grotesque"; font-weight: 800; font-size: 50px; letter-spacing: -0.01em; }
.side b { font-family: "Dela Gothic One"; font-weight: 400; font-size: 76px; letter-spacing: -0.03em; margin-right: 4px; }
.up { left: 48px; top: 392px; color: ${OVER}; }
.down { right: 48px; top: 260px; color: #c23512; }
.note { left: 48px; top: 484px; font-family: "Bricolage Grotesque"; font-weight: 500; font-size: 32px; line-height: 1.15; }
.sign { left: 614px; bottom: 16px; font-family: "Space Mono"; font-weight: 700; font-size: 30px; }
`,
  body
};
