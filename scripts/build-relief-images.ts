// Le immagini dei due rilievi, chiare e scure: quello che /mappa-italia e /italiani-nel-mondo mostrano prima
// che arrivi la griglia, senza JavaScript e nelle ricerche per immagini. I pixel li fa la stessa funzione del
// browser (src/site/population-relief.ts), con i colori letti dal foglio di stile; Chromium serve solo a
// rimpicciolire e a scrivere in WebP. Da rifare se cambiano la griglia, i dati, il disegno o i colori:
//
//   npm run build:relief

import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { abroadScene } from "../src/site/abroad-model.ts";
import { FIRST_TENTHS, tenthsThreshold } from "../src/site/map-model.ts";
import { decodeGrid, fitView, paintRelief, type ReliefGrid, reliefPalette } from "../src/site/population-relief.ts";
import { countryGrid, heightsOf, WORLD_FRAME, WORLD_TURN } from "../src/site/world-relief.ts";
import { readItaliansAbroad, readWorld } from "./build-abroad.ts";
import { readPopulationGrid } from "./build-map.ts";
import { readThemeDeclarations, resolveColor, type ThemeName } from "./contrast.ts";

const DRAWN_WIDTH = 2200;
const IMAGE_WIDTH = 1400;
const QUALITY = 0.82;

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
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { files, grid, threshold, ratio, turn } of drawings)
    for (const theme of ["light", "dark"] as const) {
      const declarations = await readThemeDeclarations(theme);
      const color = (name: string): string => {
        const { r, g, b } = resolveColor(name, declarations);
        return `#${[r, g, b].map(value => value.toString(16).padStart(2, "0")).join("")}`;
      };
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
        {
          raw: Buffer.from(pixels.buffer).toString("base64"),
          from: { width: DRAWN_WIDTH, height },
          to: { width: IMAGE_WIDTH, height: Math.round(IMAGE_WIDTH * ratio) },
          quality: QUALITY
        }
      );
      const image = Buffer.from(encoded, "base64");
      await writeFile(new URL(`../public/${files[theme]}`, import.meta.url), image);
      console.log(`${files[theme]}: ${String(Math.round(image.length / 1024))} KB`);
    }
} finally {
  await browser.close();
}
