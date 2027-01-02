// /autovelox: un cartello stradale del limite di velocità al posto del limite c'è quanti autovelox su 100 sono
// in regola; accanto, cento lampeggianti, accesi quelli in regola e spenti gli altri.
import { approvedShare } from "../../src/site/speed-cameras-model.ts";
import { isSpeedCamerasSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

const COLUMNS = 10;
const STEP = 42;

interface Figures {
  readonly share: number;
  readonly approved: string;
  readonly off: string;
}

function figures(context: CardContext): Figures {
  const data = readSnapshot("speed-cameras.json", isSpeedCamerasSnapshot);
  return { share: approvedShare(data), approved: figure(context, data.census.approved), off: figure(context, data.census.off) };
}

function lamps(share: number): string {
  return Array.from({ length: 100 }, (_, index) => {
    const x = 712 + (index % COLUMNS) * STEP;
    const y = 74 + Math.floor(index / COLUMNS) * STEP;
    return index < share
      ? `<circle cx="${String(x)}" cy="${String(y)}" r="15" fill="#ffd23f"/>`
      : `<circle cx="${String(x)}" cy="${String(y)}" r="14" fill="none" stroke="#7f95ab" stroke-width="3"/>`;
  }).join("");
}

function body(context: CardContext): string {
  const { share, approved, off } = figures(context);
  return `<svg viewBox="0 0 1200 630" width="1200" height="630" aria-hidden="true">
<rect x="316" y="380" width="28" height="250" fill="#8fa3b7"/>
<circle cx="330" cy="236" r="206" fill="#fff"/><circle cx="330" cy="236" r="178" fill="none" stroke="#d8232a" stroke-width="46"/>
${lamps(share)}</svg>
<p class="share">${String(share)}</p>
<p class="what"><b>${approved}</b> ${pick(context, "autovelox in regola", "legal speed cameras")}<br><i>${off} ${pick(context, "spenti", "switched off")}</i></p>
<p class="foot">${SITE_DOMAIN}</p>`;
}

const CSS = `
body { background: #16324f; color: #fff; }
svg { position: absolute; inset: 0; }
.share { position: absolute; left: 130px; top: 128px; width: 400px; text-align: center; font: 400 212px/1 "Anton"; color: #111; }
.what { position: absolute; left: 696px; top: 494px; font: 800 36px/1.3 "Bricolage Grotesque"; white-space: nowrap; }
.what b { color: #ffd23f; }
.what i { font-style: normal; color: #b5c4d3; }
.foot { position: absolute; left: 48px; top: 568px; font: 800 26px/1 "Bricolage Grotesque"; }
`;

export const card: Readonly<SocialCard> = {
  alt: context => {
    const { share, approved, off } = figures(context);
    return pick(
      context,
      `Un cartello stradale con il numero ${String(share)} e cento luci, ${String(share)} accese: ${approved} autovelox in regola e ${off} spenti.`,
      `A speed limit sign with the number ${String(share)} and a hundred lights, ${String(share)} of them on: ${approved} legal speed cameras and ${off} switched off.`
    );
  },
  css: CSS,
  body
};
