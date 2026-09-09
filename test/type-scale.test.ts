import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";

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
