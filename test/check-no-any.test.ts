import test from "node:test";
import assert from "node:assert/strict";
import { scanForEscapes } from "../scripts/check-no-any.ts";

void test("scanForEscapes trova @ts-ignore, any esplicito, doppio cast e any nei JSDoc", () => {
  const source = [
    "// @ts-ignore",
    "const a: any = 1;",
    "const b = c as unknown as string;",
    "/** @param {any} x */",
    "/** @type {*} */",
    "const ok = value as const;"
  ].join("\n");
  assert.deepEqual(
    scanForEscapes(source).map(hit => [hit.line, hit.rule]),
    [
      [1, "@ts-ignore"],
      [2, "any esplicito"],
      [3, "doppio cast as unknown as"],
      [4, "any in JSDoc"],
      [5, "any in JSDoc"]
    ]
  );
});

void test("@ts-expect-error passa solo con il motivo dopo ' -- '", () => {
  assert.deepEqual(scanForEscapes("// @ts-expect-error -- la libreria dichiara il tipo sbagliato").length, 0);
  assert.equal(scanForEscapes("// @ts-expect-error")[0]?.rule, "@ts-expect-error senza motivo (' -- perché')");
});

void test("un metodo che si chiama any, come AbortSignal.any, non è un tipo; any come tipo si trova comunque", () => {
  assert.deepEqual(scanForEscapes("const signal = AbortSignal.any([a, b]);"), []);
  assert.deepEqual(scanForEscapes("const signal = stop?.any([a, b]);"), []);
  assert.deepEqual(
    scanForEscapes(["const a: Array<any> = [];", "function f(x: any) {}", "const b = AbortSignal.any([a]) as any;"].join("\n")).map(hit => [
      hit.line,
      hit.rule
    ]),
    [
      [1, "any esplicito"],
      [2, "any esplicito"],
      [3, "any esplicito"]
    ]
  );
});

void test("la parola any dentro una stringa non e' un tipo", () => {
  assert.deepEqual(scanForEscapes('const label = t`Any year`; const s = "any";'), []);
});
