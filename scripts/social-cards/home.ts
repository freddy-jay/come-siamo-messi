// La domanda del sito a tutto campo. Il foglio è largo 100 euro di spese autorizzate: il rosso arriva
// dove arrivano le entrate previste, la colonna chiara è la parte presa in prestito. La domanda resta
// intera: le parole nel rosso, il punto interrogativo gigante nella colonna.
import { must } from "../../src/site/errors.ts";
import { homeCoverage, homeRow } from "../../src/site/home-model.ts";
import { shareBar } from "../../src/site/scale-bars.ts";
import { isStateAccountSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { CARD_HEIGHT, CARD_WIDTH, figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const TOMATO = "#f0391c";
const PAPER = "#fbf3e4";
const INK = "#1f0d08";

interface Figures {
  readonly year: number;
  readonly share: number;
  readonly revenue: string;
  readonly rest: string;
}

function figures(context: CardContext): Figures {
  const row = must(homeRow(readSnapshot("state-account.json", isStateAccountSnapshot)), "ultimo anno del conto dello Stato");
  const coverage = must(homeCoverage(row), "copertura delle spese");
  const bar = must(shareBar(coverage.share), "barra delle entrate");
  return {
    year: coverage.year,
    share: coverage.share,
    revenue: figure(context, coverage.share, 1),
    rest: figure(context, bar.rest, 1)
  };
}

function euro(context: CardContext, value: string): string {
  return pick(context, `${value}\u00a0€`, `€${value}`);
}

// Una riga della domanda, stirata tra il margine e il confine.
function line(text: string, y: number, size: number, width: number): string {
  return `<text class="q" x="48" y="${y}" font-size="${size}" textLength="${width.toFixed(0)}" lengthAdjust="spacingAndGlyphs">${text}</text>`;
}

function body(context: CardContext): string {
  const data = figures(context);
  // Il confine: la quota delle entrate sulla larghezza del foglio.
  const cut = (data.share / 100) * CARD_WIDTH;
  // Il centro della colonna, un poco a sinistra per tenere il margine.
  const middle = (cut + 108).toFixed(1);
  const words = cut - 48 - 40;
  return `<svg width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${PAPER}"/>
<rect width="${cut.toFixed(1)}" height="${CARD_HEIGHT}" fill="${TOMATO}"/>
<g fill="${PAPER}">
${line(pick(context, "COME SIAMO", "HOW ARE"), 222, 204, words)}
${line(pick(context, "MESSI", "WE DOING"), 436, 232, words)}
<text class="big" x="48" y="576">${euro(context, data.revenue)}</text>
<text class="say" x="340" y="503">${pick(context, "di entrate previste", "of expected revenue")}</text>
<text class="say" x="340" y="542">${pick(context, `ogni ${euro(context, "100")} di spese`, `per ${euro(context, "100")} of spending`)}</text>
<text class="soft" x="340" y="578" fill="${INK}">${pick(context, `Bilancio dello Stato ${data.year}`, `Italy’s ${data.year} State budget`)}</text>
<text class="sign" x="${(cut - 24).toFixed(1)}" y="578" text-anchor="end">${SITE_DOMAIN}</text>
</g>
<g text-anchor="middle">
<text class="mark" x="${middle}" y="414" textLength="172" lengthAdjust="spacingAndGlyphs" fill="${TOMATO}">?</text>
<text class="mid" x="${middle}" y="516" fill="${TOMATO}">${euro(context, data.rest)}</text>
<text class="say" x="${middle}" y="556" fill="${INK}">${pick(context, "in prestito", "to borrow")}</text>
</g>
</svg>`;
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const data = figures(context);
    return pick(
      context,
      `La domanda «Come siamo messi?» su un campo rosso largo ${euro(context, data.revenue)} su 100: nel bilancio dello Stato ${data.year} tante sono le entrate previste ogni ${euro(context, "100")} di spese autorizzate, e ${euro(context, data.rest)}, la colonna chiara, sono da finanziare con prestiti.`,
      `The question "How are we doing?" on a red field ${euro(context, data.revenue)} wide out of 100: in Italy’s ${data.year} State budget that is the expected revenue per ${euro(context, "100")} of authorised spending, and ${euro(context, data.rest)}, the pale column, is to be borrowed.`
    );
  },
  css: `
svg { display: block; }
.q { font-family: "Anton"; }
.mark { font-family: "Anton"; font-size: 425px; }
.big { font-family: "Anton"; font-size: 118px; }
.mid { font-family: "Anton"; font-size: 74px; }
.say { font-weight: 700; font-size: 36px; }
.soft { font-weight: 600; font-size: 30px; }
.sign { font-family: "Anton"; font-size: 30px; letter-spacing: 0.3px; }
`,
  body
};
