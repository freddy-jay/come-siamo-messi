// /redditi: la sagoma dei redditi dichiarati, stampata a due inchiostri come un risograph (corallo e blu), con
// un posto vuoto a forma di persona a cavallo della soglia della risposta.
import { must } from "../../src/site/errors.ts";
import { distributionFigures, type DistributionFigures } from "../../src/site/income-model.ts";
import { INCOME_RANGES } from "../../src/site/income-classes.ts";
import { isIncomeSnapshot, type IncomeSnapshot } from "../../src/site/types.ts";
import { SnapshotShapeError } from "../errors.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const CORAL = "#ff5349";
const NAVY = "#1d2a6b";
const PAPER = "#f6f0e2";
// Il blu diluito: la parte oltre la soglia resta sullo sfondo.
const PALE = "#c6c5d3";

// L'asse orizzontale va da 0 a 80.000 euro su tutta la larghezza: la coda continua oltre il bordo.
const WIDTH = 1200;
const AXIS_END = 80_000;
const BASE = 548;
const TALLEST = 420;
// Gli estremi dei gradini: tutti limiti di classi MEF, così nessuna classe viene tagliata.
const EDGES = [0, 5_000, 10_000, 15_000, 20_000, 26_000, 29_000, 35_000, 40_000, 50_000, 60_000, 70_000, 80_000] as const;

interface Figures {
  readonly income: IncomeSnapshot;
  readonly distribution: DistributionFigures;
  readonly share: number;
  readonly threshold: number;
}

function read(): Figures {
  const income = readSnapshot("income.json", isIncomeSnapshot);
  const distribution = must(distributionFigures(income), "fasce di reddito");
  const share = must(distribution.rows[0], "prima fascia").share[0];
  const threshold = must(INCOME_RANGES[0]?.upper, "soglia della prima fascia");
  return { income, distribution, share, threshold };
}

const x = (value: number): number => (value / AXIS_END) * WIDTH;

// Un gradino per intervallo: l'altezza è contribuenti per euro, quindi l'area è il numero di contribuenti.
// Il primo gradino raccoglie anche i redditi nulli e negativi.
function steps(income: IncomeSnapshot): readonly (readonly [number, number, number])[] {
  const raw = EDGES.slice(1).map((end, index) => {
    const start = must(EDGES[index], "estremo");
    let count = 0;
    income.bands.forEach((band, i) => {
      const upper = band.upper;
      if (upper === null || upper > end || (index > 0 && upper <= start)) return;
      if (index > 0 && (band.lower === null || band.lower < start)) throw new SnapshotShapeError("income.json", `classe tagliata a ${String(start)}`);
      count += income.groups.reduce((sum, group) => sum + (group.counts[i] ?? 0), 0);
    });
    return [start, end, count / (end - start)] as const;
  });
  const top = Math.max(...raw.map(([, , density]) => density));
  return raw.map(([start, end, density]) => [start, end, (density / top) * TALLEST] as const);
}

// Il profilo superiore dei gradini.
function profile(parts: readonly (readonly [number, number, number])[]): string {
  const tops = parts.map(([start, end, height]) => `L${x(start).toFixed(1)} ${(BASE - height).toFixed(1)}H${x(end).toFixed(1)}`).join("");
  return `M${tops.slice(1)}`;
}

// La persona che manca: testa e busto ritagliati nella sagoma.
const PERSON =
  "M0 -108a36 36 0 1 1 -.1 0Z M-34 -28H34C56 -28 70 -14 70 6V70C70 85 50 85 50 70V16H34V150C34 170 9 170 9 150V84H-9V150C-9 170 -34 170 -34 150V16H-50V70C-50 85 -70 85 -70 70V6C-70 -14 -56 -28 -34 -28Z";

function body(context: CardContext): string {
  const { income, distribution, share, threshold } = read();
  const parts = steps(income);
  const top = profile(parts);
  const shape = `M0 ${String(BASE)}L${top.slice(1)}V${String(BASE)}Z`;
  const cut = x(threshold);
  const money = (value: number): string => pick(context, `${figure(context, value)} €`, `€${figure(context, value)}`);
  const year = String(distribution.taxYear);
  const ticks = [0, 2, 4, 6]
    .map(step => step * 10_000)
    .map(value => {
      const answer = value === threshold;
      const anchor = value === 0 ? "start" : "middle";
      const label = value === 0 ? "0" : money(value);
      return `<text x="${String(value === 0 ? 48 : x(value))}" y="598" text-anchor="${anchor}" class="tick${answer ? " answer" : ""}">${label}</text>
<rect x="${String(x(value) - 2)}" y="${String(BASE)}" width="4" height="14" fill="${NAVY}"/>`;
    })
    .join("");
  return `<svg width="1200" height="630" viewBox="0 0 1200 630">
<defs>
  <clipPath id="below"><rect x="0" y="0" width="${String(cut)}" height="${String(BASE)}"/></clipPath>
  <clipPath id="above"><rect x="${String(cut)}" y="0" width="${String(WIDTH - cut)}" height="${String(BASE)}"/></clipPath>
</defs>
<rect width="1200" height="630" fill="${PAPER}"/>
<path d="${shape}" fill="${CORAL}" clip-path="url(#below)"/>
<path d="${shape}" fill="${PALE}" clip-path="url(#above)"/>
<g transform="translate(${String(cut)} 354) scale(1.13)">
  <path d="${PERSON}" fill="${PAPER}"/>
  <path d="${PERSON}" fill="none" stroke="${NAVY}" stroke-width="6" stroke-dasharray="15 9"/>
  <text x="3" y="62" text-anchor="middle" class="who">?</text>
</g>
<rect x="0" y="${String(BASE - 2)}" width="1200" height="5" fill="${NAVY}"/>
${ticks}
<text x="48" y="80" class="site">${SITE_DOMAIN}</text>
</svg>
<div class="head">
  <div class="hero"><b>${figure(context, share, 1)}</b><span>${pick(context, "su 100", "in 100")}</span></div>
  <p>${pick(context, "contribuenti hanno dichiarato", "taxpayers declared")}<br><em>${pick(context, `fino a ${money(threshold)}`, `up to ${money(threshold)}`)}</em> ${pick(context, "nel", "in")} ${year}</p>
</div>
<div class="ask ${pick(context, "it", "en")}">${pick(context, "E tu dove sei?", "Where are you?")}</div>
<svg class="arrow" width="1200" height="630"><path d="M${pick(context, "622 452", "600 456")}C540 472 476 462 412 430" /><path d="M448 424L408 428L433 460"/></svg>`;
}

const css = `
body { background: ${PAPER}; color: ${NAVY}; }
svg { display: block; }
.site { font: 700 30px "Space Mono", monospace; fill: ${NAVY}; }
.tick { font: 700 32px "Space Mono", monospace; fill: ${NAVY}; }
.tick.answer { fill: ${CORAL}; font-size: 38px; }
.who { font: 400 92px "Anton", sans-serif; fill: ${CORAL}; }
.head { position: absolute; right: 48px; top: 22px; width: 600px; }
.hero { display: flex; justify-content: flex-end; align-items: flex-end; gap: 22px; font-family: "Anton", sans-serif; line-height: 1; }
.hero b { font-weight: 400; font-size: 250px; letter-spacing: -2px; text-shadow: 9px -7px 0 ${CORAL}; }
.hero span { font-size: 66px; line-height: 1.05; padding-bottom: 27px; width: 100px; text-transform: uppercase; }
.head p { font: 700 40px/1.2 "Bricolage Grotesque", sans-serif; margin-top: 0; text-align: right; }
.head em { font-style: normal; background: ${CORAL}; color: ${NAVY}; padding: 0 8px; margin-left: -8px; }
.ask { position: absolute; right: 62px; top: 382px; font: 400 102px/1 "Caveat Brush", cursive; color: ${CORAL}; transform: rotate(-4deg); white-space: nowrap; }
.ask.en { font-size: 94px; top: 386px; }
.arrow { position: absolute; left: 0; top: 0; fill: none; stroke: ${NAVY}; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { share, threshold, distribution } = read();
    const value = figure(context, share, 1);
    const limit = figure(context, threshold);
    const year = String(distribution.taxYear);
    return pick(
      context,
      `La sagoma dei redditi dichiarati, con un posto vuoto a forma di persona: nel ${year}, ${value} contribuenti su 100 hanno dichiarato fino a ${limit} €.`,
      `The shape of declared incomes, with a person-shaped gap: in ${year}, ${value} taxpayers in 100 declared up to €${limit}.`
    );
  },
  css,
  body
};
