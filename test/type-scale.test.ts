import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { cssRules, selectorList } from "../scripts/css-rules.ts";

// Le cifre delle schede hanno due ruoli soli: la risposta alla domanda della scheda, e le cifre
// di contorno che la spiegano. Prima ogni componente si scriveva il suo clamp() a mano, e i
// numeri finivano scollegati: su /debito-pubblico la risposta usciva a 38,4px sotto una domanda
// da 44,8px, mentre su /pensioni due cifre affiancate uscivano tutt'e due alla stessa misura,
// così il lettore non sapeva quale delle due fosse la risposta. Qui la scala sta in :root e
// questo file la tiene: chi aggiunge una scheda sceglie il ruolo, non i pixel.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

const ANSWER = "--type-answer";
const FIGURE = "--type-figure";

// I componenti che portano una cifra: nessuno di loro può scriversi la misura da sé.
const NUMBER_RULES = [".playground-answer b", ".playground-readout b", ".analysis-card-value b"] as const;

const rootBlock = (css: string): string => {
  const start = css.indexOf(":root {");
  assert.ok(start >= 0, "public/styles.css deve avere un blocco :root");
  return css.slice(start, css.indexOf("}", start) + 1);
};

// clamp(min, preferito, max) -> [min, max] in pixel. Serve solo per confrontare due scale
// dichiarate nello stesso modo, non per interpretare un clamp qualunque.
const clampBounds = (value: string): readonly [number, number] => {
  const match = /clamp\(\s*([\d.]+)px\s*,[^,]+,\s*([\d.]+)px\s*\)/.exec(value);
  assert.ok(match, `la scala "${value}" non è un clamp(<px>, …, <px>): il confronto fra i ruoli non saprebbe leggerla`);
  return [Number(must(match[1], "minimo del clamp")), Number(must(match[2], "massimo del clamp"))];
};

const declaration = (block: string, name: string): string => {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(block);
  assert.ok(match, `il blocco :root di public/styles.css deve definire ${name}`);
  return must(match[1], `valore di ${name}`).trim();
};

void test("la risposta non è mai più piccola delle cifre di contorno", async () => {
  const block = rootBlock(await readText("public/styles.css"));
  const [answerMin, answerMax] = clampBounds(declaration(block, ANSWER));
  const [figureMin, figureMax] = clampBounds(declaration(block, FIGURE));
  assert.ok(
    answerMin >= figureMin,
    `${ANSWER} parte da ${answerMin}px e ${FIGURE} da ${figureMin}px: sullo schermo stretto la risposta uscirebbe più piccola delle cifre che deve guidare`
  );
  assert.ok(
    answerMax >= figureMax,
    `${ANSWER} arriva a ${answerMax}px e ${FIGURE} a ${figureMax}px: sullo schermo largo la risposta uscirebbe più piccola delle cifre che deve guidare`
  );
});

void test("i componenti che portano una cifra prendono la misura dalla scala, non a mano", async () => {
  const css = await readText("public/styles.css");
  for (const selector of NUMBER_RULES) {
    // La regola base del componente: quella che dichiara font-family e font-size insieme.
    const rule = new RegExp(`\\n${selector.replace(/[.*+?^$()|[\\]\\\\]/g, "\\\\$&")}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(rule, `public/styles.css non ha una regola per ${selector}`);
    const body = must(rule[1], `corpo della regola ${selector}`);
    const size = /font-size\s*:\s*([^;]+);/.exec(body);
    assert.ok(size, `${selector} non dichiara font-size`);
    const value = must(size[1], `font-size di ${selector}`).trim();
    assert.ok(
      value === `var(${ANSWER})` || value === `var(${FIGURE})`,
      `${selector} scrive "font-size: ${value}": le cifre prendono la misura da var(${ANSWER}) o var(${FIGURE}), altrimenti la scala torna a essere tre numeri scollegati`
    );
  }
});

// ---------------------------------------------------------------------------
// I titoli per ruolo
// ---------------------------------------------------------------------------

// Cinque ruoli di titolo e la frase-risposta, dal più grande al più piccolo. Il titolo della
// pagina è un clamp (48-56px) sullo schermo largo, gli altri misure fisse.
const HEADING_ROLES = ["--type-display", "--type-title-1", "--type-title-2", "--type-title-3", "--type-title-4", "--type-lead"] as const;

// Il blocco :root dentro la media query del telefono, dove ogni ruolo scende di un gradino.
const phoneRootBlock = (css: string): string => {
  const media = css.indexOf("@media (max-width: 767px) {\n  :root {");
  assert.ok(media >= 0, "public/styles.css deve riscrivere i ruoli dei titoli per il telefono in @media (max-width: 767px) { :root { … } }");
  const start = css.indexOf(":root {", media);
  return css.slice(start, css.indexOf("}", start) + 1);
};

// La misura più grande di un valore: il massimo di un clamp, o il valore in pixel.
const largest = (value: string): number => (value.startsWith("clamp(") ? clampBounds(value)[1] : Number(/^([\d.]+)px$/.exec(value)?.[1] ?? NaN));

void test("i titoli hanno cinque ruoli, e la scala scende sempre, sul computer e sul telefono", async () => {
  const css = await readText("public/styles.css");
  for (const [where, block] of [
    ["sullo schermo largo", rootBlock(css)],
    ["sotto i 768px", phoneRootBlock(css)]
  ] as const) {
    const sizes = HEADING_ROLES.map(name => largest(declaration(block, name)));
    sizes.forEach((size, index) => {
      assert.ok(Number.isFinite(size), `${HEADING_ROLES[index]} ${where} non è una misura in pixel`);
      const next = sizes[index + 1];
      if (next !== undefined)
        assert.ok(
          size > next,
          `${where} ${HEADING_ROLES[index]} (${size}px) non è più grande di ${HEADING_ROLES[index + 1]} (${next}px): la gerarchia si capovolge`
        );
    });
  }
});

// Un selettore colpisce un titolo quando l'ultimo pezzo (dopo l'ultimo spazio o >, fuori dalle
// parentesi) è un h1-h4, anche dentro :is(): ".playground-head :is(h2, h3)" sì, ".x h3 strong" no.
const targetsHeading = (selector: string): boolean => {
  let depth = 0;
  let cut = 0;
  for (let index = 0; index < selector.length; index += 1) {
    const char = selector.charAt(index);
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (depth === 0 && (char === " " || char === ">" || char === "+" || char === "~")) cut = index + 1;
  }
  return /^(?::is\([^)]*\bh[1-4]\b[^)]*\)|h[1-4]\b)/.test(selector.slice(cut).trim());
};

void test("i titoli prendono carattere e misura solo dalla tabella dei ruoli", async () => {
  const found: string[] = [];
  let roles = 0;
  for (const { selector, body } of cssRules(await readText("public/styles.css"))) {
    const headings = selectorList(selector).filter(targetsHeading);
    if (!headings.length) continue;
    if (/\bfont\s*:[^;]*var\(--type-(display|title-[1-4])\)/.test(body)) {
      roles += 1;
      if (!/letter-spacing\s*:\s*var\(--tracking-/.test(body)) found.push(`${selector}: il ruolo deve dire anche il tracking (var(--tracking-…))`);
      // Con le misure dei ruoli molti titoli lasciavano una parola sola sull'ultima riga. Il ruolo
      // display resta fuori: dove va a capo il titolo della pagina lo decide la copia (a volte un <br>).
      const balanced = /text-wrap\s*:\s*balance/.test(body);
      if (/var\(--type-title-[1-4]\)/.test(body) && !balanced) found.push(`${selector}: il ruolo va a capo bilanciato (text-wrap: balance)`);
      if (body.includes("var(--type-display)") && balanced)
        found.push(`${selector}: il titolo della pagina va a capo dove dice la copia, senza text-wrap: balance`);
      continue;
    }
    for (const property of ["font", "font-size", "font-family", "line-height", "letter-spacing"]) {
      const value = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim();
      if (value !== undefined && value !== "inherit") found.push(`${headings.join(", ")} { ${property}: ${value} }`);
    }
  }
  assert.ok(roles >= 5, `le righe della tabella dei ruoli sono ${roles}: ne servono cinque, una per ruolo`);
  assert.deepEqual(found, [], `questi titoli si disegnano da soli invece di prendere un ruolo in "titoli per ruolo" (public/styles.css):\n${found.join("\n")}`);
});

void test("la frase-risposta accanto al titolo della pagina ha la misura del suo ruolo", async () => {
  const lead = cssRules(await readText("public/styles.css")).find(
    ({ selector, body }) => selectorList(selector).includes(".section-heading > p") && body.includes("font-size")
  );
  assert.ok(lead, "nessuna regola dà una misura a .section-heading > p");
  assert.match(lead.body, /font-size\s*:\s*var\(--type-lead\)/, ".section-heading > p prende la misura da var(--type-lead)");
  assert.match(lead.body, /text-wrap\s*:\s*pretty/, ".section-heading > p non lascia una parola sola sull'ultima riga (text-wrap: pretty)");
});

void test("ogni pagina ha un h1 solo, il suo titolo", async () => {
  const pages = [
    ...(await readdir(new URL("public/", root))).filter(name => name.endsWith(".html")),
    ...(await readdir(new URL("public/en/", root))).filter(name => name.endsWith(".html")).map(name => `en/${name}`)
  ];
  assert.ok(pages.length >= 20, `le pagine lette sono ${pages.length}`);
  for (const page of pages) {
    const count = ((await readText(`public/${page}`)).match(/<h1[\s>]/g) ?? []).length;
    assert.equal(count, 1, `public/${page} ha ${count} h1: il titolo della pagina è uno, ed è un h1`);
  }
});

// Il link al capitolo successivo prende il ruolo --type-title-4 (18px sul telefono, 20px oltre):
// a quella misura, a 390px, la freccia finale andava a capo da sola ("… Confronta la spesa in
// Europa" e sotto, da sola, "→"). Lo spazio prima della freccia non va a capo (&nbsp;), così la
// freccia resta sulla riga dell'ultima parola a ogni larghezza.
void test("la freccia del capitolo successivo resta attaccata all'ultima parola", async () => {
  const pages = [
    ...(await readdir(new URL("public/", root))).filter(name => name.endsWith(".html")),
    ...(await readdir(new URL("public/en/", root))).filter(name => name.endsWith(".html")).map(name => `en/${name}`)
  ];
  const links: string[] = [];
  for (const page of pages)
    for (const match of (await readText(`public/${page}`)).matchAll(/<p class="next-chapter"><a [^>]*>([^<]*)<\/a><\/p>/g))
      links.push(`public/${page}: ${must(match[1], "testo del link")}`);
  assert.ok(links.length >= 18, `i link al capitolo successivo letti sono ${links.length}`);
  const loose = links.filter(link => !/&nbsp;[→↓]$/.test(link));
  assert.deepEqual(loose, [], `freccia finale staccata dall'ultima parola (scrivi "&nbsp;→"):\n${loose.join("\n")}`);
});

// Il numero più grande del sito è il titolo-cifra (--type-hero-figure, 48px): la risposta del
// carosello, il risultato di /redditi, il totale di una scena. Solo il titolo della pagina, che è
// testo, sale fino a 56px. Prima il risultato di /redditi arrivava a 72px e due totali a 56px.
const HERO_FIGURE = 48;

void test("nessuna cifra supera il titolo-cifra da 48px", async () => {
  const css = await readText("public/styles.css");
  assert.equal(declaration(rootBlock(css), "--type-hero-figure"), `${HERO_FIGURE}px`);
  const found: string[] = [];
  for (const { selector, body } of cssRules(css)) {
    if (selector.startsWith("@") || selector === ":root") continue;
    for (const match of body.matchAll(/(?:^|;)\s*(font-size|font)\s*:\s*([^;]+)/g)) {
      const value = must(match[2], "valore della misura").trim();
      const sizes = [...value.matchAll(/([\d.]+)(px|rem)\b/g)].map(size => Number(size[1]) * (size[2] === "rem" ? 16 : 1));
      if (sizes.some(size => size > HERO_FIGURE)) found.push(`${selector} { ${must(match[1], "proprietà")}: ${value} }`);
    }
  }
  assert.deepEqual(found, [], `misure sopra i ${HERO_FIGURE}px fuori dal titolo della pagina (usa var(--type-hero-figure)):\n${found.join("\n")}`);
});
