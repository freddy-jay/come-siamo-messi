// Le anteprime social: un'immagine 1200×630 per ogni pagina che si condivide, in italiano e in inglese,
// disegnata dal suo file in scripts/social-cards/ con le cifre degli snapshot, e i meta og:image e
// twitter:image di ogni pagina. Da rifare quando cambia una cifra o un disegno (test/social-cards.test.ts
// lo dice: confronta l'impronta di ogni scheda con quella scritta in rendered.json).
//
//   npm run build:social
//   npm run build:social -- --changed   # ridisegna solo le schede con un'impronta nuova: un'altra macchina
//                                       # scrive gli stessi disegni con byte diversi, e ogni PNG peserebbe nel commit
//   node scripts/build-social-cards.ts --only pensioni --out /tmp/prova   # solo le immagini, senza toccare public/
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type BrowserContext } from "playwright";
import { must } from "../src/site/errors.ts";
import { escapeHtml } from "../src/site/text.ts";
import { leadContext } from "./build-leads.ts";
import { pageLanguage, sitePages, type PageLanguage } from "./build-preloads.ts";
import { ScriptError } from "./errors.ts";
import { isRecord } from "./guards.ts";
import { SITE_ORIGIN } from "./site.ts";
import { CARD_HEIGHT, CARD_WIDTH } from "./social-cards/card.ts";
import { SOCIAL_CARDS } from "./social-cards/registry.ts";

const PUBLIC = new URL("../public/", import.meta.url);
const RENDERED = new URL("./social-cards/rendered.json", import.meta.url);
// WhatsApp non mostra le immagini troppo pesanti: oltre i 300 KB non c'è garanzia.
export const MAX_BYTES = 300 * 1024;
// Quante schede si disegnano insieme.
const PARALLEL = 6;
// Un indirizzo che non esiste: ogni richiesta la serve page.route dal disco, nessuna esce in rete.
const LOCAL = "http://card.local";
const require = createRequire(import.meta.url);

// I caratteri a disposizione dei disegni, oltre a Titillium Web del sito. Tutti con licenza OFL, dai pacchetti
// @fontsource: servono solo qui, nessuna pagina li scarica.
const FONTS = [
  { family: "Anton", weight: "400", style: "normal", file: "@fontsource/anton/files/anton-latin-400-normal.woff2" },
  { family: "Archivo Black", weight: "400", style: "normal", file: "@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2" },
  { family: "Dela Gothic One", weight: "400", style: "normal", file: "@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2" },
  { family: "Caveat Brush", weight: "400", style: "normal", file: "@fontsource/caveat-brush/files/caveat-brush-latin-400-normal.woff2" },
  { family: "Instrument Serif", weight: "400", style: "normal", file: "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2" },
  { family: "Instrument Serif", weight: "400", style: "italic", file: "@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2" },
  { family: "Space Mono", weight: "400", style: "normal", file: "@fontsource/space-mono/files/space-mono-latin-400-normal.woff2" },
  { family: "Space Mono", weight: "700", style: "normal", file: "@fontsource/space-mono/files/space-mono-latin-700-normal.woff2" },
  {
    family: "Bricolage Grotesque",
    weight: "200 800",
    style: "normal",
    file: "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2"
  },
  { family: "Fraunces", weight: "100 900", style: "normal", file: "@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2" },
  { family: "Fraunces", weight: "100 900", style: "italic", file: "@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2" }
] as const;

export function pageOf(name: string, lang: PageLanguage): string {
  const file = name === "home" ? "index.html" : `${name}.html`;
  return lang === "en" ? `en/${file}` : file;
}

export function imageOf(name: string, lang: PageLanguage): string {
  return `social/${lang === "en" ? "en-" : ""}${name}.png`;
}

export async function cardHtml(name: string, lang: PageLanguage): Promise<{ readonly html: string; readonly alt: string }> {
  const { card } = await must(SOCIAL_CARDS[name], `anteprima ${name} in scripts/social-cards/registry.ts`)();
  const context = leadContext(lang);
  const fonts = FONTS.map(
    ({ family, weight, style, file }) =>
      `@font-face { font-family: "${family}"; font-weight: ${weight}; font-style: ${style}; src: url("/fontsource/${file}") format("woff2"); }`
  ).join("\n");
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<link rel="stylesheet" href="/vendor/tokens-italia.css">
<style>
@font-face { font-family: "Titillium Web"; font-weight: 400; src: url("/fonts/titillium-web-latin-400.woff2") format("woff2"); }
@font-face { font-family: "Titillium Web"; font-weight: 600; src: url("/fonts/titillium-web-latin-600.woff2") format("woff2"); }
@font-face { font-family: "Titillium Web"; font-weight: 700; src: url("/fonts/titillium-web-latin-700.woff2") format("woff2"); }
${fonts}
* { box-sizing: border-box; margin: 0; }
body { position: relative; width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; overflow: hidden; font-family: "Titillium Web", sans-serif; }
${card.css}
</style></head><body>${card.body(context)}</body></html>`;
  return { html, alt: card.alt(context) };
}

export function fingerprint(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

async function render(browser: BrowserContext, name: string, html: string): Promise<Buffer> {
  const page = await browser.newPage();
  const missing: string[] = [];
  await page.route("**/*", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    try {
      const path = pathname.startsWith("/fontsource/")
        ? require.resolve(pathname.slice("/fontsource/".length))
        : fileURLToPath(new URL(`.${pathname}`, PUBLIC));
      await route.fulfill({ path });
      return;
    } catch (error) {
      missing.push(`${pathname} (${String(error)})`);
      return route.abort();
    }
  });
  await page.goto(`${LOCAL}/`, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  if (missing.length > 0) throw new ScriptError(`${name}: file non trovati: ${missing.join(", ")}`);
  const image = await page.screenshot({ type: "png" });
  await page.close();
  return image;
}

// I meta dell'immagine di una pagina, riscritti per intero: og:* per tutti, twitter:* per X. Il ?d= cambia con
// il disegno, perché X e WhatsApp tengono in memoria l'immagine per indirizzo.
export function withSocialImage(html: string, image: { readonly url: string; readonly width: number; readonly height: number; readonly alt: string }): string {
  const bare = html
    .replace(/^ *<meta property="og:image(?::\w+)?" content="[^"]*">\n/gm, "")
    .replace(/^ *<meta name="twitter:(?:card|image)(?::\w+)?" content="[^"]*">\n/gm, "");
  const alt = escapeHtml(image.alt);
  const tags = [
    `<meta property="og:image" content="${image.url}">`,
    `<meta property="og:image:width" content="${image.width}">`,
    `<meta property="og:image:height" content="${image.height}">`,
    `<meta property="og:image:alt" content="${alt}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${image.url}">`,
    `<meta name="twitter:image:alt" content="${alt}">`
  ];
  return bare.replace(
    /^( *)(<meta property="og:url" content="[^"]*">\n)/m,
    (_match, indent: string, line: string) => `${indent}${line}${tags.map(tag => `${indent}${tag}\n`).join("")}`
  );
}

// L'impronta di ogni scheda all'ultimo disegno: percorso dell'immagine e impronta del suo HTML.
export function readRendered(): Readonly<Record<string, string>> {
  const value: unknown = JSON.parse(readFileSync(RENDERED, "utf8"));
  if (!isRecord(value)) throw new ScriptError("rendered.json deve essere un oggetto");
  return Object.fromEntries(Object.entries(value).map(([key, mark]) => [key, String(mark)]));
}

const FALLBACK_ALT: Readonly<Record<PageLanguage, string>> = {
  it: "Come siamo messi? Segui il denaro pubblico: i conti dello Stato con i dati del Ministero dell’Economia e delle Finanze (MEF), ISTAT, Eurostat e Banca d’Italia",
  en: "Come siamo messi? Follow the public money: the State accounts with data from the Ministero dell’Economia e delle Finanze (MEF), ISTAT, Eurostat and Banca d’Italia"
};

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { only: { type: "string" }, out: { type: "string" }, changed: { type: "boolean", default: false } } });
  if (values.only !== undefined && values.out === undefined) throw new ScriptError("--only vuole anche --out: public/ si riscrive solo tutta insieme");
  const names = values.only?.split(",") ?? Object.keys(SOCIAL_CARDS);
  const drawn = values.changed && values.out === undefined ? readRendered() : {};
  const marks = new Map<string, string>();
  const metas = new Map<string, { readonly url: string; readonly alt: string }>();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: CARD_WIDTH, height: CARD_HEIGHT }, deviceScaleFactor: 1 });
    const jobs = names.flatMap(name => (["it", "en"] as const).map(lang => ({ name, lang })));
    const draw = async ({ name, lang }: (typeof jobs)[number]): Promise<void> => {
      const { html, alt } = await cardHtml(name, lang);
      const file = imageOf(name, lang);
      const target = values.out === undefined ? fileURLToPath(new URL(file, PUBLIC)) : join(values.out, file.replace("social/", ""));
      if (drawn[file] !== fingerprint(html) || !existsSync(target)) {
        const image = await render(context, file, html);
        mkdirSync(join(target, ".."), { recursive: true });
        writeFileSync(target, image);
        process.stdout.write(`${target}: ${Math.round(image.length / 1024)} KB${image.length > MAX_BYTES ? ", TROPPO PESANTE (massimo 300 KB)" : ""}\n`);
      }
      marks.set(file, fingerprint(html));
      metas.set(pageOf(name, lang), { url: `${SITE_ORIGIN}/${file}?d=${fingerprint(html).slice(0, 8)}`, alt });
    };
    for (let start = 0; start < jobs.length; start += PARALLEL) await Promise.all(jobs.slice(start, start + PARALLEL).map(draw));
  } finally {
    await browser.close();
  }
  if (values.out !== undefined) return;
  writeFileSync(RENDERED, `${JSON.stringify(Object.fromEntries([...marks].sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
  for (const page of sitePages()) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    if (!html.includes('property="og:image"')) continue;
    const meta = metas.get(page) ?? { url: `${SITE_ORIGIN}/og-image.png`, alt: FALLBACK_ALT[pageLanguage(page)] };
    writeFileSync(url, withSocialImage(html, { ...meta, width: CARD_WIDTH, height: CARD_HEIGHT }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
