import test from "node:test";
import assert from "node:assert/strict";
import { csvDownloadMarkup, inertCsvText, serializeCsv } from "../src/site/csv.ts";
import { csvRows } from "./csv-helpers.ts";

void test("CSV: virgole, virgolette e a capo non spostano le colonne; zero resta zero e null resta vuoto", () => {
  const data = {
    filename: "confronto.csv",
    head: ["Voce", "EUR", "Mancante"],
    rows: [
      ['Nome, con "virgolette"\ne a capo', 0, null],
      ["Altra voce", -16456118115.849915, 0]
    ]
  };
  const text = serializeCsv(data);
  assert.equal(text, 'Voce,EUR,Mancante\r\n"Nome, con ""virgolette""\ne a capo",0,\r\nAltra voce,-16456118115.849915,0\r\n');
  assert.deepEqual(csvRows(text), [data.head, [data.rows[0]?.[0], "0", ""], ["Altra voce", "-16456118115.849915", "0"]]);
});

void test("il link CSV conserva Unicode e caratteri HTML nel file, senza inserirli nel markup", () => {
  const data = { filename: 'nome".csv', head: ["Voce"], rows: [["L’Italia & <UE>"]] };
  const html = csvDownloadMarkup(data, "Scarica <CSV>");
  assert.match(html, /download="nome&quot;\.csv"/);
  assert.match(html, />Scarica &lt;CSV&gt;<\/a>/);
  const href = /href="([^"]+)"/.exec(html)?.[1] ?? "";
  assert.match(href, /^data:text\/csv;charset=utf-8,/);
  assert.deepEqual(csvRows(decodeURIComponent(href.slice(href.indexOf(",") + 1))), [["Voce"], ["L’Italia & <UE>"]]);
});

void test("CSV: un testo che un foglio di calcolo leggerebbe come formula resta testo, i numeri restano numeri", () => {
  for (const formula of ['=HYPERLINK("https://example.com")', "+SUM(A1)", "-2+3 voce", "@cmd", "\tvoce"]) assert.equal(inertCsvText(formula), `'${formula}`);
  for (const plain of ["Lazio", "−1.441", "-1.441", "+3,5", ""]) assert.equal(inertCsvText(plain), plain);
  const text = serializeCsv({ filename: "x.csv", head: ["Voce", "EUR"], rows: [["=1+1", -5]] });
  assert.equal(text, "Voce,EUR\r\n'=1+1,-5\r\n");
});
