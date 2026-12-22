// L'anteprima di /lavoro: una folla di 100 persone geometriche. In arancione quante lavorano, in azzurro
// le altre, che sono la domanda. Le figure sono quelle della griglia della pagina (groupFigures).
import { comeVaWords, quarterMonths, quarterPeriod } from "../../src/site/come-va-model.ts";
import { must } from "../../src/site/errors.ts";
import { groupFigures, labourFigures } from "../../src/site/labour-model.ts";
import { isComeVaSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const PEOPLE = 100;
const ROWS = 5;
const CELL_WIDTH = 55.2;
const CELL_HEIGHT = 56;
// La sagoma è disegnata 48×62 e stampata più piccola.
const SCALE = 0.84;
const HOT = "#ff8a1c";
const PALE = "#c4e0f2";

interface Figures {
  readonly rate: string;
  readonly working: number;
  readonly when: string;
}

function figures(context: CardContext): Figures {
  const snapshot = readSnapshot("come-va.json", isComeVaSnapshot);
  const data = must(labourFigures(snapshot), "cifre del lavoro");
  const quarter = must(snapshot.labour.quarters[data.last], "ultimo trimestre");
  return {
    // «63,2% su 100» sarebbe doppio: la stessa cifra della pagina, senza il segno.
    rate: comeVaWords(context.t, context.locale).percent(data.italy).replace("%", ""),
    working: must(groupFigures(data.composition.IT)?.[0], "figure di chi lavora"),
    when: quarterMonths(context.t, quarterPeriod(quarter))
  };
}

// Quattro sagome con lo stesso ingombro (48×62): variano il disegno, non il conto.
const BODIES: readonly string[] = ["M2 62V47a22 22 0 0 1 44 0v15z", "M24 24L48 62H0z", "M5 30a6 6 0 0 1 6-6h26a6 6 0 0 1 6 6v32H5z", "M0 25h48L37 62H11z"];

// Le persone si riempiono per colonne: chi lavora è un blocco a sinistra, contato esattamente.
function crowd(working: number): string {
  return Array.from({ length: PEOPLE }, (_, index) => {
    const column = Math.floor(index / ROWS);
    const row = index % ROWS;
    const x = column * CELL_WIDTH + (CELL_WIDTH - 48 * SCALE) / 2;
    const y = row * CELL_HEIGHT;
    const body = BODIES[(column * 3 + row * 5 + (column % 3) * row) % BODIES.length] ?? "";
    const round = (column + row * 2) % 5 !== 0;
    const head = round ? `<circle cx="24" cy="12" r="12"/>` : `<rect x="13" y="1" width="22" height="22" rx="4"/>`;
    return `<g transform="translate(${x.toFixed(1)} ${y}) scale(${SCALE})" fill="${index < working ? HOT : PALE}">${head}<path d="${body}"/></g>`;
  }).join("");
}

export const card: Readonly<SocialCard> = {
  alt: context => {
    const data = figures(context);
    return pick(
      context,
      `Una folla di 100 persone, ${data.working} in arancione: in Italia lavorano ${data.rate} persone su 100 fra 15 e 64 anni (${data.when}). E gli altri?`,
      `A crowd of 100 people, ${data.working} in orange: in Italy ${data.rate} in every 100 people aged 15 to 64 work (${data.when}). And the rest?`
    );
  },
  css: `
body { background: #7d2615; color: ${PALE}; }
.kicker { position: absolute; left: 48px; top: 26px; font: 800 62px/1 "Bricolage Grotesque", sans-serif; color: ${HOT}; white-space: nowrap; }
.head { position: absolute; left: 48px; top: 92px; height: 164px; display: flex; align-items: center; gap: 30px; white-space: nowrap; }
.rate { font: 400 196px/1 "Anton", sans-serif; color: ${HOT}; margin-left: -4px; }
.who { font: 800 60px/1.12 "Bricolage Grotesque", sans-serif; letter-spacing: -0.01em; color: ${HOT}; }
.rest { position: absolute; right: 48px; top: 36px; text-align: right; font: 800 116px/1.02 "Bricolage Grotesque", sans-serif; letter-spacing: -0.025em; color: ${PALE}; white-space: nowrap; }
.en .rest { font-size: 104px; }
svg { position: absolute; left: 48px; top: 286px; }
.note { position: absolute; left: 48px; top: 576px; font: 600 30px/1.2 "Titillium Web", sans-serif; white-space: nowrap; }
`,
  body: context => {
    const data = figures(context);
    const kicker = pick(context, "In Italia lavorano", "In Italy, at work:");
    const unit = pick(context, "persone su 100", "in every 100");
    const ages = pick(context, "fra 15 e 64 anni", "aged 15 to 64");
    const rest = pick(context, "E gli<br>altri?", "And the<br>rest?");
    return `<div class="${context.lang}"><div class="kicker">${kicker}</div>
<div class="head"><div class="rate">${data.rate}</div><div class="who">${unit}<br>${ages}</div></div>
<div class="rest">${rest}</div>
<svg width="1104" height="${ROWS * CELL_HEIGHT}" viewBox="0 0 1104 ${ROWS * CELL_HEIGHT}">${crowd(data.working)}</svg>
<div class="note">${data.when} · ${SITE_DOMAIN}</div></div>`;
  }
};
