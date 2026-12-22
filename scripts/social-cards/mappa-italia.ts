// Anteprima di /mappa-italia: l'Italia di notte. Il rilievo del censimento (un quadrato di 1 km, una colonna
// alta quanto i suoi abitanti) ridisegnato con una tavolozza propria: accesi solo i quadrati più abitati, dove
// vive metà della popolazione; il resto resta in penombra.
import { crc32, deflateSync } from "node:zlib";
import { FIRST_TENTHS, mapTexts, tenthsThreshold } from "../../src/site/map-model.ts";
import { decodeGrid, fitView, paintRelief, type ReliefPalette, type ReliefView } from "../../src/site/population-relief.ts";
import { isPopulationGridSnapshot, type PopulationGridSnapshot } from "../../src/site/types.ts";
import { SITE_DOMAIN } from "../site.ts";
import { CARD_HEIGHT, CARD_WIDTH, figure, pick, readSnapshot, type CardContext, type SocialCard } from "./card.ts";

// La carta è quasi come sugli atlanti (nord in alto, appena girata): lo stivale, la Sicilia e la Sardegna si
// riconoscono subito. Il riquadro in cui deve stare tutta, a destra delle parole.
const TURN = 6;
const BOX = { left: 508, top: 10, width: 690, height: 604 } as const;
// L'altezza della colonna più alta, in chilometri della carta: lineare e da zero.
const PEAK = 240;

// Un pixel come lo vuole ImageData: alfa, blu, verde, rosso.
const ink = (red: number, green: number, blue: number): number => ((255 << 24) | (blue << 16) | (green << 8) | red) >>> 0;

const PALETTE: Readonly<ReliefPalette> = {
  slab: ink(20, 28, 58),
  empty: ink(40, 53, 94),
  ground: ink(40, 53, 94),
  restLit: ink(66, 83, 136),
  restShade: ink(40, 53, 94),
  restTop: ink(66, 83, 136),
  pickLit: ink(255, 178, 48),
  pickShade: ink(232, 120, 28),
  pickTop: ink(255, 240, 196),
  touched: ink(255, 255, 255),
  border: ink(0, 0, 0)
};
const GLOWING: ReadonlySet<number> = new Set([PALETTE.pickLit, PALETTE.pickShade, PALETTE.pickTop]);

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, check]);
}

// I pixel come PNG dentro un indirizzo data:, per metterli nel <body>.
function png(pixels: Uint32Array, width: number, height: number): string {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  pixels.forEach((value, at) => raw.writeUInt32LE(value, at * 4 + Math.floor(at / width) + 1));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]);
  return `data:image/png;base64,${file.toString("base64")}`;
}

function relief(data: PopulationGridSnapshot): { readonly map: string; readonly glow: string } {
  const grid = { ...decodeGrid(data), peak: PEAK };
  const fit = fitView(grid, TURN, BOX.width, BOX.height);
  const view: ReliefView = { ...fit, left: fit.left + BOX.left, top: fit.top + BOX.top, width: CARD_WIDTH, height: CARD_HEIGHT };
  const pixels = new Uint32Array(view.width * view.height);
  paintRelief(grid, view, { palette: PALETTE, threshold: tenthsThreshold(data, FIRST_TENTHS), touched: null }, pixels);
  const lights = pixels.map(value => (GLOWING.has(value) ? value : 0));
  return { map: png(pixels, view.width, view.height), glow: png(lights, view.width, view.height) };
}

const grid = (): PopulationGridSnapshot => readSnapshot("population-grid.json", isPopulationGridSnapshot);
const share = (context: CardContext, data: PopulationGridSnapshot): string => mapTexts(context.t, context.locale, data)["map-phone-value"] ?? "";

export const card: Readonly<SocialCard> = {
  alt: context => {
    const data = grid();
    const value = share(context, data);
    return pick(
      context,
      `L’Italia intera di notte, Sicilia e Sardegna comprese, una colonna per ogni chilometro quadrato: in oro quelli dove vive metà della popolazione, ${value} del territorio (censimento ${String(data.year)}).`,
      `The whole of Italy at night, Sicily and Sardinia included, one column per square kilometre: in gold the squares where half the population lives, ${value} of the land (${String(data.year)} census).`
    );
  },
  css: `
body { background: #04060f; color: #f4f1e8; font-family: "Instrument Serif", serif; }
.layer { position: absolute; left: 0; top: 0; width: ${String(CARD_WIDTH)}px; height: ${String(CARD_HEIGHT)}px; }
.near { filter: blur(5px); opacity: .55; mix-blend-mode: screen; }
p { position: absolute; left: 56px; line-height: 1; white-space: nowrap; text-shadow: 0 0 14px #04060f, 0 0 28px #04060f; }
.head { top: 52px; font-size: 63px; line-height: 1.02; }
.head i { display: block; color: #ffc45c; }
.share { left: 48px; top: 232px; font-size: 250px; line-height: .9; color: #ffc45c; font-style: italic; letter-spacing: -0.01em; }
.of { top: 462px; font-size: 62px; }
.foot { bottom: 50px; font-size: 32px; color: #a9b4d6; }
`,
  body: context => {
    const data = grid();
    const { map, glow } = relief(data);
    const year = figure(context, data.year).replace(/\D/g, "");
    return `
<img class="layer" src="${map}" alt="">
<img class="layer near" src="${glow}" alt="">
<p class="head">${pick(context, "Metà degli italiani", "Half of all Italians")}<i>${pick(context, "vive nelle luci d’oro", "live in the gold lights")}</i></p>
<p class="share">${share(context, data)}</p>
<p class="of">${pick(context, "del territorio", "of the land")}</p>
<p class="foot">${SITE_DOMAIN} · ${pick(context, `censimento ${year}`, `${year} census`)}</p>`;
  }
};
