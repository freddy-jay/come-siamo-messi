import test from "node:test";
import assert from "node:assert/strict";
import { ScriptError } from "../scripts/errors.ts";
import { extractKeys } from "../scripts/i18n-keys.ts";

// La chiave estratta deve essere il valore "cotto" che t() riceve a runtime, carattere per
// carattere: il confronto è con quello che JavaScript stesso produce dallo stesso template.
// Un tag che restituisce strings[0] è proprio quel valore.
const cooked = (strings: TemplateStringsArray): string => strings[0] ?? "";

void test("extractKeys cuoce gli escape come JavaScript", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["t`A\\x41`", cooked`A\x41`],
    ["t`\\x7e fine`", cooked`\x7e fine`],
    ["t`324\\u00a0mila`", `324${String.fromCharCode(0xa0)}mila`],
    ["t`\\u{1F600} e \\u{41}`", cooked`\u{1F600} e \u{41}`],
    ["t`\\u{00000041}`", cooked`\u{00000041}`],
    [
      "t`riga \\\ncontinuata`",
      cooked`riga \
continuata`
    ],
    ["t`riga \\\r\ncontinuata`", "riga continuata"],
    ["t`a\\nb\\tc\\rd\\be\\ff\\vg`", cooked`a\nb\tc\rd\be\ff\vg`],
    ["t`zero \\0 fine`", cooked`zero \0 fine`],
    ["t`\\` \\$ \\\\ \\' \\\" \\q`", cooked`\` \$ \\ \' \" \q`]
  ];
  for (const [source, expected] of cases) assert.deepEqual(extractKeys(source), [expected], source);
});

void test("un a capo scritto nel template diventa \\n anche se il file ha \\r\\n", () => {
  assert.deepEqual(extractKeys("t`prima\r\ndopo`"), ["prima\ndopo"]);
  assert.deepEqual(extractKeys("t`prima\rdopo`"), ["prima\ndopo"]);
});

void test("gli escape che un template non sa cuocere fermano l'estrazione", () => {
  for (const source of ["t`\\x4`", "t`\\xZZ`", "t`\\u12`", "t`\\u{110000}`", "t`\\1`", "t`\\01`"]) {
    assert.throws(() => extractKeys(source), ScriptError, source);
  }
});
