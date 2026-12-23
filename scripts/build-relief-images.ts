// Le immagini dei due rilievi e delle carte piatte, chiare e scure: quello che /mappa-italia e /italiani-nel-mondo mostrano prima
// che arrivi la griglia, senza JavaScript e nelle ricerche per immagini. I pixel li fa la stessa funzione del
// browser (src/site/population-relief.ts), con i colori letti dal foglio di stile; Chromium serve solo a
// rimpicciolire e a scrivere in WebP. Da rifare se cambiano la griglia, i dati, il disegno o i colori:
//
//   npm run build:relief
//   npm run build:relief -- comuni   (solo la mappa delle fonti di /comuni)

import { writeFile } from "node:fs/promises";
import { chromium, type Page } from "playwright";
import { abroadScene } from "../src/site/abroad-model.ts";
import { FIRST_TENTHS, tenthsThreshold } from "../src/site/map-model.ts";
import { decodeGrid, fitView, OUTSIDE, paintRelief, type ReliefGrid, reliefPalette } from "../src/site/population-relief.ts";
import { countryGrid, heightsOf, WORLD_FRAME, WORLD_TURN } from "../src/site/world-relief.ts";
import { readItaliansAbroad, readWorld } from "./build-abroad.ts";
import type { TopSource } from "../src/site/comuni-size.ts";
import type { TransferBand } from "../src/site/types.ts";
import { bandSquares, sourceSquares, type ComuniSquares } from "./build-comuni-map.ts";
import { readPopulationGrid } from "./build-map.ts";
import { readThemeDeclarations, resolveColor, type ThemeName } from "./contrast.ts";

const DRAWN_WIDTH = 2200;
const IMAGE_WIDTH = 1400;
const QUALITY = 0.82;
// La carta piatta di dove non abita nessuno: un pixel per chilometro quadrato, senza rimpicciolire. Il vuoto è
// arancione: in blu si leggeva al contrario del rilievo, e con il blu su chi c'è la carta sembrava quasi tutta
// abitata (letture alla cieca del 22 dicembre 2026).
const EMPTY_FILES: Readonly<Record<ThemeName, string>> = { light: "mappa-vuota.webp", dark: "mappa-vuota-scuro.webp" };

interface Drawing {
  readonly files: Readonly<Record<ThemeName, string>>;
  readonly grid: ReliefGrid;
  readonly threshold: number | null;
  // Altezza su larghezza.
  readonly ratio: number;
  readonly turn: number;
}

const residents = readPopulationGrid();
const scene = abroadScene("it-IT", readItaliansAbroad(), null, "world");
const drawings: readonly Drawing[] = [
  {
    files: { light: "mappa-italia.webp", dark: "mappa-italia-scuro.webp" },
    grid: decodeGrid(residents),
    threshold: tenthsThreshold(residents, FIRST_TENTHS),
    ratio: 1,
    turn: 0
  },
  {
    files: { light: "italiani-nel-mondo.webp", dark: "italiani-nel-mondo-scuro.webp" },
    grid: countryGrid(readWorld(), heightsOf(scene.people), scene.highest, scene.top),
    threshold: null,
    ratio: WORLD_FRAME.height / WORLD_FRAME.width,
    turn: WORLD_TURN
  }
];
async function themeColor(theme: ThemeName): Promise<(name: string) => string> {
  const declarations = await readThemeDeclarations(theme);
  return name => {
    const { r, g, b } = resolveColor(name, declarations);
    return `#${[r, g, b].map(value => value.toString(16).padStart(2, "0")).join("")}`;
  };
}

// Un pixel per chilometro quadrato: di un colore dove non abita nessuno e di un altro dove abita almeno una
// persona. Fuori dall'Italia è trasparente. I byte vanno in ordine alfa, blu, verde, rosso.
function paintEmpty(grid: ReliefGrid, colors: { readonly empty: string; readonly lived: string }): Uint32Array<ArrayBuffer> {
  const pixel = (color: string): number => Number.parseInt(`ff${color.slice(5, 7)}${color.slice(3, 5)}${color.slice(1, 3)}`, 16) >>> 0;
  const empty = pixel(colors.empty);
  const lived = pixel(colors.lived);
  return Uint32Array.from(grid.cells, residents => (residents === OUTSIDE ? 0 : residents === 0 ? empty : lived));
}

// La mappa delle fonti di /comuni: ogni quadrato del colore della fonte più alta del suo comune, gli stessi colori
// delle pile di monete quando le tasse locali sono la prima.
const SOURCE_FILES: Readonly<Record<ThemeName, string>> = { light: "comuni-fonti.webp", dark: "comuni-fonti-scuro.webp" };
const SOURCE_COLORS = { taxes: "--primary", state: "--part-1", regions: "--part-3", other: "--aggregate-grey" } as const;

function paintSources({ values, edges }: ComuniSquares<TopSource>, color: (name: string) => string): Uint32Array<ArrayBuffer> {
  const pixel = (value: string): number => Number.parseInt(`ff${value.slice(5, 7)}${value.slice(3, 5)}${value.slice(1, 3)}`, 16) >>> 0;
  const card = pixel(color("--card"));
  const unknown = pixel(color("--line"));
  const fills = {
    taxes: pixel(color(SOURCE_COLORS.taxes)),
    state: pixel(color(SOURCE_COLORS.state)),
    regions: pixel(color(SOURCE_COLORS.regions)),
    other: pixel(color(SOURCE_COLORS.other))
  };
  return Uint32Array.from(values, (source, index) => (source === undefined ? 0 : edges.has(index) ? card : source === null ? unknown : fills[source]));
}

const BAND_FILES: Readonly<Record<ThemeName, string>> = { light: "comuni-enti.webp", dark: "comuni-enti-scuro.webp" };

// I quattro passi della legenda (.band-key in styles.css): due grigi sotto la metà, due blu sopra.
function paintBands({ values, edges }: ComuniSquares<TransferBand>, color: (name: string) => string): Uint32Array<ArrayBuffer> {
  const pixel = (value: string): number => Number.parseInt(`ff${value.slice(5, 7)}${value.slice(3, 5)}${value.slice(1, 3)}`, 16) >>> 0;
  const card = pixel(color("--card"));
  const fills = { 1: pixel(color("--band-1")), 2: pixel(color("--band-2")), 3: pixel(color("--band-3")), 4: pixel(color("--band-4")) };
  return Uint32Array.from(values, (band, index) => (band === undefined ? 0 : edges.has(index) || band === null ? card : fills[band]));
}

interface Size {
  readonly width: number;
  readonly height: number;
}

async function writeImage(page: Page, file: string, pixels: Uint32Array<ArrayBuffer>, from: Size, to: Size): Promise<void> {
  const encoded = await page.evaluate(
    async ({ raw, from, to, quality }) => {
      const bytes = new Uint8ClampedArray(await (await fetch(`data:application/octet-stream;base64,${raw}`)).arrayBuffer());
      const drawn = new OffscreenCanvas(from.width, from.height);
      drawn.getContext("2d")?.putImageData(new ImageData(bytes, from.width, from.height), 0, 0);
      const canvas = document.createElement("canvas");
      canvas.width = to.width;
      canvas.height = to.height;
      const context = canvas.getContext("2d");
      if (context !== null) {
        context.imageSmoothingQuality = "high";
        context.drawImage(drawn, 0, 0, to.width, to.height);
      }
      return canvas.toDataURL("image/webp", quality).split(",")[1] ?? "";
    },
    { raw: Buffer.from(pixels.buffer).toString("base64"), from, to, quality: QUALITY }
  );
  const image = Buffer.from(encoded, "base64");
  await writeFile(new URL(`../public/${file}`, import.meta.url), image);
  console.log(`${file}: ${String(Math.round(image.length / 1024))} KB`);
}

const onlyComuni = process.argv.includes("comuni");
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { files, grid, threshold, ratio, turn } of onlyComuni ? [] : drawings)
    for (const theme of ["light", "dark"] as const) {
      const color = await themeColor(theme);
      const palette = reliefPalette({
        card: color("--card"),
        line: color("--line"),
        rest: color("--aggregate-grey"),
        pick: color("--primary"),
        touched: color("--selected")
      });
      const height = Math.round(DRAWN_WIDTH * ratio);
      const pixels = new Uint32Array(DRAWN_WIDTH * height);
      paintRelief(grid, fitView(grid, turn, DRAWN_WIDTH, height), { palette, threshold, touched: null }, pixels);
      const to = { width: IMAGE_WIDTH, height: Math.round(IMAGE_WIDTH * ratio) };
      await writeImage(page, files[theme], pixels, { width: DRAWN_WIDTH, height }, to);
    }
  const flat = decodeGrid(residents);
  const squares = sourceSquares(flat);
  const bands = bandSquares(flat);
  for (const theme of ["light", "dark"] as const) {
    const color = await themeColor(theme);
    const size = { width: flat.width, height: flat.height };
    const colors = { empty: color("--part-1"), lived: color("--line") };
    if (!onlyComuni) await writeImage(page, EMPTY_FILES[theme], paintEmpty(flat, colors), size, size);
    await writeImage(page, SOURCE_FILES[theme], paintSources(squares, color), size, size);
    await writeImage(page, BAND_FILES[theme], paintBands(bands, color), size, size);
  }
} finally {
  await browser.close();
}
