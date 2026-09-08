// Il metro dei contrasti del sito, in Node: legge i due fogli di stile veri
// (public/vendor/tokens-italia.css e public/styles.css), risolve le catene di var() fino
// al colore vero e calcola il rapporto con la formula WCAG 2.1.
//
// Perche' esiste: fino a ieri i rapporti stavano scritti nei commenti del blocco :root,
// misurati una volta e mai piu'. Un commento non fallisce quando qualcuno cambia un passo.
// Da qui in poi le coppie dichiarate sono un test (test/contrast.test.ts), e valgono per
// tutti e due i temi: il tema chiaro (:root) e quello scuro (:root[data-theme="dark"]).
//
// Come CLI stampa una tabella, cosi' si puo' scegliere un passo misurandolo invece che a
// occhio:
//   node scripts/contrast.ts dark --ink --card --muted --paper
//   node scripts/contrast.ts light --primary --card
// Con --tokens stampa il valore risolto di ogni variabile chiesta, senza coppie.

import { readFile } from "node:fs/promises";
import { ScriptError } from "./errors.ts";

// Un tema del sito: il blocco :root e la sua deroga scura.
export type ThemeName = "light" | "dark";

// Una tinta piena, nei tre canali 0-255. Le tinte trasparenti (rgba) non entrano qui: un
// rapporto di contrasto ha senso solo fra due colori pieni, e il fondo dietro un rgba
// dipende da che cosa gli sta sotto.
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

// Una variabile che non si risolve in una tinta piena: manca, oppure vale un rgba, una
// dimensione, un carattere. Il messaggio dice il nome, non solo "non trovata".
export class ColorResolutionError extends ScriptError {
  readonly variable: string;

  constructor(variable: string, message: string) {
    super(message);
    this.name = "ColorResolutionError";
    this.variable = variable;
  }
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const VAR_REFERENCE = /^var\((--[\w-]+)\)$/;

// Le dichiarazioni di un blocco CSS, nella forma nome -> valore. Il valore e' quello
// scritto, commento tolto: puo' essere un esadecimale, un var(), un rgba, altro.
export type Declarations = ReadonlyMap<string, string>;

// Toglie i commenti e legge le dichiarazioni --nome: valore; di un blocco.
function declarationsOf(block: string): Declarations {
  const clean = block.replace(/\/\*[\s\S]*?\*\//g, "");
  const found = new Map<string, string>();
  for (const match of clean.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)[;}]/g)) {
    const name = match[1];
    const value = match[2];
    if (name === undefined || value === undefined) continue;
    found.set(name, value.trim());
  }
  return found;
}

// Ritaglia il blocco che comincia con selector e finisce alla prima graffa chiusa. I
// blocchi dei colori non hanno graffe annidate: se un giorno ne avessero, questo taglio va
// rifatto, e il test se ne accorge perche' le variabili in fondo spariscono.
function blockAfter(css: string, selector: string, path: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new ScriptError(`${path} non contiene il blocco ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  if (open < 0 || close < 0) throw new ScriptError(`${path}: il blocco ${selector} non e' chiuso`);
  return css.slice(open + 1, close);
}

// Le due mappe di un tema: i token ufficiali del design system e i ruoli del portale.
// Nel tema scuro i ruoli sono quelli chiari con sopra le deroghe del blocco scuro, cosi'
// una variabile non ridefinita resta quella di prima, esattamente come fa il browser.
export interface ThemeDeclarations {
  readonly tokens: Declarations;
  readonly roles: Declarations;
}

const ROOT_URL = new URL("../", import.meta.url);
const TOKENS_PATH = "public/vendor/tokens-italia.css";
const STYLES_PATH = "public/styles.css";
export const DARK_SELECTOR = ':root[data-theme="dark"]';

export async function readThemeDeclarations(theme: ThemeName): Promise<ThemeDeclarations> {
  const [tokensCss, stylesCss] = await Promise.all([readFile(new URL(TOKENS_PATH, ROOT_URL), "utf8"), readFile(new URL(STYLES_PATH, ROOT_URL), "utf8")]);
  const tokens = declarationsOf(blockAfter(tokensCss, ":root", TOKENS_PATH));
  const light = declarationsOf(blockAfter(stylesCss, ":root {", STYLES_PATH));
  if (theme === "light") return { tokens, roles: light };
  const dark = declarationsOf(blockAfter(stylesCss, DARK_SELECTOR, STYLES_PATH));
  return { tokens, roles: new Map([...light, ...dark]) };
}

function parseHex(hex: string): Rgb {
  const value = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  return {
    r: Number.parseInt(value.slice(1, 3), 16),
    g: Number.parseInt(value.slice(3, 5), 16),
    b: Number.parseInt(value.slice(5, 7), 16)
  };
}

// Segue la catena --ruolo -> var(--altro-ruolo) -> var(--it-color-…) -> #rrggbb. Il limite
// di passaggi non e' una precauzione generica: e' l'unico modo di fermare un anello
// (--a: var(--b); --b: var(--a)) dicendo da dove e' partito.
export function resolveColor(name: string, declarations: ThemeDeclarations): Rgb {
  // Un esadecimale scritto per esteso vale per se': serve alla riga di comando, per
  // misurare un candidato prima di scriverlo nel foglio di stile.
  if (HEX_COLOR.test(name)) return parseHex(name);
  let current = name;
  for (let step = 0; step < 16; step += 1) {
    const value = declarations.roles.get(current) ?? declarations.tokens.get(current);
    if (value === undefined) {
      throw new ColorResolutionError(name, `la variabile ${current} non e' dichiarata (catena partita da ${name})`);
    }
    if (HEX_COLOR.test(value)) return parseHex(value);
    const reference = VAR_REFERENCE.exec(value);
    if (!reference?.[1]) {
      throw new ColorResolutionError(name, `la variabile ${current} vale "${value}", che non e' una tinta piena (catena partita da ${name})`);
    }
    current = reference[1];
  }
  throw new ColorResolutionError(name, `la catena di var() partita da ${name} non finisce: probabile anello`);
}

// Luminanza relativa, WCAG 2.1 (le costanti sono quelle della specifica).
export function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (value: number): number => {
    const scaled = value / 255;
    return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(first: Rgb, second: Rgb): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  const [light, dark] = a >= b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

// Il rapporto fra due variabili, risolte nel tema chiesto.
export function ratioBetween(foreground: string, background: string, declarations: ThemeDeclarations): number {
  return contrastRatio(resolveColor(foreground, declarations), resolveColor(background, declarations));
}

// Il numero come lo scrive il sito: virgola decimale, due cifre.
export function formatRatio(ratio: number): string {
  return ratio.toFixed(2).replace(".", ",");
}

function toHex({ r, g, b }: Rgb): string {
  const pair = (value: number): string => value.toString(16).padStart(2, "0");
  return `#${pair(r)}${pair(g)}${pair(b)}`;
}

// ---------------------------------------------------------------------------
// Separazione fra due tinte di serie, anche per chi non distingue certi colori
// ---------------------------------------------------------------------------
// Il contrasto WCAG risponde a "questo testo si legge?"; non risponde a "queste due linee
// si distinguono?". Per le tavolozze categoriali (i quattro paesi, la terna di /lavoro)
// serve l'altra domanda, e serve porla anche in visione anomala: circa un uomo su dodici
// non separa il rosso dal verde.
//
// Simulazione: Viénot, Brettel e Mollon 1999, la stessa che usano i simulatori diffusi.
// Distanza: CIE76 in Lab, bianco di riferimento D65. CIE76 e' piu' grossolana di CIEDE2000
// ma non ha zone in cui inganna, e qui serve una soglia, non una misura fine.

export type Vision = "normale" | "deuteranopia" | "protanopia" | "tritanopia";

const linear = (value: number): number => {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
};
const encode = (value: number): number => {
  const clamped = Math.min(1, Math.max(0, value));
  const scaled = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(scaled * 255);
};

// Le tre matrici di Viénot 1999, applicate sui canali lineari.
// Una riga della matrice: i tre pesi con cui un canale si ricostruisce dagli altri.
type VisionRow = readonly [number, number, number];
type VisionMatrix = readonly [VisionRow, VisionRow, VisionRow];

const VISION_MATRICES: Readonly<Record<Exclude<Vision, "normale">, VisionMatrix>> = {
  deuteranopia: [
    [0.625, 0.375, 0.0],
    [0.7, 0.3, 0.0],
    [0.0, 0.3, 0.7]
  ],
  protanopia: [
    [0.1115, 0.8885, 0.0],
    [0.1115, 0.8885, 0.0],
    [0.004, 0.0, 0.996]
  ],
  tritanopia: [
    [1.0, 0.1, -0.1],
    [0.0, 1.0, 0.0],
    [0.0, 0.7, 0.3]
  ]
};

export function simulateVision(color: Rgb, vision: Vision): Rgb {
  if (vision === "normale") return color;
  const matrix = VISION_MATRICES[vision];
  const [r, g, b] = [linear(color.r), linear(color.g), linear(color.b)];
  const apply = (row: VisionRow): number => row[0] * r + row[1] * g + row[2] * b;
  return { r: encode(apply(matrix[0])), g: encode(apply(matrix[1])), b: encode(apply(matrix[2])) };
}

interface Lab {
  readonly l: number;
  readonly a: number;
  readonly b: number;
}

function toLab(color: Rgb): Lab {
  const [r, g, b] = [linear(color.r), linear(color.g), linear(color.b)];
  // sRGB -> XYZ (D65), poi XYZ -> Lab con il bianco D65.
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (value: number): number => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116);
  return { l: 116 * f(y) - 16, a: 500 * (f(x) - f(y)), b: 200 * (f(y) - f(z)) };
}

// La distanza fra due tinte come la vede un occhio dato. Sotto 10 due serie adiacenti
// cominciano a confondersi; il portale chiede almeno 10 in visione normale e almeno 8 in
// ciascuna delle tre visioni anomale, le stesse soglie con cui e' stata scelta la
// tavolozza chiara.
export function colorDistance(first: Rgb, second: Rgb, vision: Vision): number {
  const a = toLab(simulateVision(first, vision));
  const b = toLab(simulateVision(second, vision));
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
}

const VISIONS: readonly Vision[] = ["normale", "deuteranopia", "protanopia", "tritanopia"];

async function main(argv: readonly string[]): Promise<void> {
  const theme: ThemeName = argv[0] === "dark" ? "dark" : "light";
  const rest = argv.slice(argv[0] === "dark" || argv[0] === "light" ? 1 : 0);
  const onlyTokens = rest.includes("--tokens");
  const separation = rest.includes("--separazione");
  const names = rest.filter(name => name !== "--tokens" && name !== "--separazione");
  if (names.length === 0) throw new ScriptError("uso: node scripts/contrast.ts <light|dark> [--tokens|--separazione] <nome o #rrggbb> …");
  const declarations = await readThemeDeclarations(theme);
  if (onlyTokens) {
    for (const name of names) process.stdout.write(`${name} ${toHex(resolveColor(name, declarations))}\n`);
    return;
  }
  for (const first of names) {
    for (const second of names) {
      if (first >= second) continue;
      if (separation) {
        const distances = VISIONS.map(
          vision => `${vision} ${colorDistance(resolveColor(first, declarations), resolveColor(second, declarations), vision).toFixed(1)}`
        );
        process.stdout.write(`${first} / ${second}: ${distances.join("  ")}\n`);
        continue;
      }
      process.stdout.write(`${first} su ${second}: ${formatRatio(ratioBetween(first, second, declarations))}\n`);
    }
  }
}

// Eseguito come script stampa la tabella; importato da un test non fa nulla.
if (process.argv[1]?.split(String.fromCharCode(92)).join("/").endsWith("scripts/contrast.ts")) {
  await main(process.argv.slice(2));
}
