// Le due immagini del rilievo di /mappa-italia, chiara e scura: quello che la pagina mostra prima che
// arrivi la griglia, senza JavaScript e nelle ricerche per immagini. I pixel li fa la stessa funzione del
// browser (src/site/population-relief.ts), con i colori letti dal foglio di stile; Chromium serve solo a
// rimpicciolire e a scrivere in WebP. Da rifare se cambiano la griglia, il disegno o i colori:
//
//   npm run build:relief

import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { focusThreshold } from "../src/site/map-model.ts";
import { decodeGrid, fitView, paintRelief, reliefPalette } from "../src/site/population-relief.ts";
import { readPopulationGrid } from "./build-map.ts";
import { readThemeDeclarations, resolveColor, type ThemeName } from "./contrast.ts";

const DRAWN_SIDE = 2200;
const IMAGE_SIDE = 1400;
const QUALITY = 0.82;
const FILES: Readonly<Record<ThemeName, string>> = { light: "mappa-italia.webp", dark: "mappa-italia-scuro.webp" };

const data = readPopulationGrid();
const grid = decodeGrid(data);
const view = fitView(grid, 0, DRAWN_SIDE, DRAWN_SIDE);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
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
    const pixels = new Uint32Array(DRAWN_SIDE * DRAWN_SIDE);
    paintRelief(grid, view, { palette, threshold: focusThreshold(data, "half"), touched: null }, pixels);
    const encoded = await page.evaluate(
      async ({ raw, drawn, side, quality }) => {
        const bytes = new Uint8ClampedArray(await (await fetch(`data:application/octet-stream;base64,${raw}`)).arrayBuffer());
        const from = new OffscreenCanvas(drawn, drawn);
        from.getContext("2d")?.putImageData(new ImageData(bytes, drawn, drawn), 0, 0);
        const canvas = document.createElement("canvas");
        canvas.width = side;
        canvas.height = side;
        const context = canvas.getContext("2d");
        if (context !== null) {
          context.imageSmoothingQuality = "high";
          context.drawImage(from, 0, 0, side, side);
        }
        return canvas.toDataURL("image/webp", quality).split(",")[1] ?? "";
      },
      { raw: Buffer.from(pixels.buffer).toString("base64"), drawn: DRAWN_SIDE, side: IMAGE_SIDE, quality: QUALITY }
    );
    const image = Buffer.from(encoded, "base64");
    await writeFile(new URL(`../public/${FILES[theme]}`, import.meta.url), image);
    console.log(`${FILES[theme]}: ${String(Math.round(image.length / 1024))} KB`);
  }
} finally {
  await browser.close();
}
