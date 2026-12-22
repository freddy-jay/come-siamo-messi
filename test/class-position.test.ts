import test from "node:test";
import assert from "node:assert/strict";
import { classPosition, classPositionMarkup, placeShare } from "../src/site/class-position.ts";
import { translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";

// Il risultato della ricerca di /redditi e /le-mie-tasse: una classe fra 100 contribuenti, fatta di
// classi intere. Su conteggi finti: cinque classi di 10, 20, 30, 25 e 15 contribuenti, la fascia è
// fatta delle classi 1 e 2.
const people: readonly number[] = [10, 20, 30, 25, 15];
const sum = (indices: readonly number[]): number => indices.reduce((total, index) => total + (people[index] ?? 0), 0);
const t = translator({});
const labels = { title: "100 contribuenti", band: "Fascia <prova>", official: "Classe ufficiale «da 10 a 20»", description: "La classe 2" } as const;

void test("le tre parti sono classi intere e la fascia contiene la classe", () => {
  const position = must(classPosition(5, 2, [1, 2], 100, { bounds: indices => [sum(indices), sum(indices)], known: sum }), "posizione");
  assert.deepEqual(position.below, { low: 30, high: 30, drawn: 30 });
  assert.deepEqual(position.inside, { low: 30, high: 30, drawn: 30 });
  assert.deepEqual(position.above, { low: 40, high: 40, drawn: 40 });
  assert.equal(position.bandStart, 10);
  assert.equal(position.bandWidth, 50);
  // Una classe fuori dalla fascia, o un totale non positivo, non si disegna.
  assert.equal(classPosition(5, 3, [1, 2], 100, { bounds: () => [0, 0], known: () => 0 }), null);
  assert.equal(classPosition(5, 2, [1, 2], 0, { bounds: () => [0, 0], known: () => 0 }), null);
});

void test("con celle nascoste la chiave dice l'intervallo e il disegno usa i soli conteggi pubblicati", () => {
  // La classe 2 ha 5 contribuenti nascosti: il conteggio è fra 25 e 30, il disegno ne usa 25.
  const position = must(
    classPosition(5, 2, [1, 2], 100, {
      bounds: indices => (indices.includes(2) ? [sum(indices) - 5, sum(indices)] : [sum(indices), sum(indices)]),
      known: indices => sum(indices) - (indices.includes(2) ? 5 : 0)
    }),
    "posizione"
  );
  assert.equal(position.inside.drawn, 25);
  const html = classPositionMarkup(t, "it-IT", position, labels);
  assert.match(html, /<li class="class-place-in is-answer"><i><\/i><b>25,0–30,0<\/b><span>in questa classe<\/span><\/li>/);
  assert.match(html, /class="class-place-in" style="width:25%"/);
  // Il nome della fascia è testo, non HTML; la barra ha un nome per chi non la vede.
  assert.match(html, /Fascia &lt;prova&gt;/);
  assert.match(html, /role="img" aria-label="La classe 2"/);
  assert.doesNotMatch(html, /percentil|meno di te/);
});

void test("la chiave ha gli stessi tre colori della barra, e la classe ha una freccia fuori dalla barra con il suo nome", () => {
  const position = must(classPosition(5, 2, [1, 2], 100, { bounds: indices => [sum(indices), sum(indices)], known: sum }), "posizione");
  const html = classPositionMarkup(t, "it-IT", position, labels);
  // Ogni tratto e il suo segno nella chiave portano la stessa classe, che dà il colore a tutti e due.
  for (const part of ["below", "in", "above"]) {
    assert.match(html, new RegExp(`<span class="class-place-${part}" style="width:`), part);
    assert.match(html, new RegExp(`<li class="class-place-${part}[ "]`), part);
  }
  // La freccia sta al centro della classe (30 + 30/2 = 45): sotto la metà, il nome parte dalla freccia.
  assert.match(html, /<p class="class-place-mark is-start" aria-hidden="true"><span style="width:45%"><\/span><b>Classe ufficiale «da 10 a 20»<\/b><\/p>/);
  // La fascia e la classe hanno due nomi diversi.
  assert.match(html, /Fascia &lt;prova&gt;/);
});

void test("una classe al bordo resta larga quanto i suoi contribuenti: la freccia la indica da fuori", () => {
  // 1 contribuente su 100.000 nella prima classe, il resto in quelle sopra.
  const counts: readonly number[] = [1, 99_999];
  const total = (indices: readonly number[]): number => indices.reduce((sum, index) => sum + (counts[index] ?? 0), 0);
  const first = must(classPosition(2, 0, [0, 1], 100_000, { bounds: indices => [total(indices), total(indices)], known: total }), "prima");
  const html = classPositionMarkup(t, "it-IT", first, labels);
  assert.match(html, /<span class="class-place-in" style="width:0%"><\/span>/, "nessuna larghezza minima: il tratto è vero");
  assert.match(html, /<p class="class-place-mark is-start" aria-hidden="true"><span style="width:0%"><\/span>/);
  assert.match(html, /<li class="class-place-in is-answer"><i><\/i><b>meno di 0,1<\/b>/, "una parte che c'è non si scrive 0,0");
  assert.match(html, /<li class="class-place-below"><i><\/i><b>0,0<\/b>/, "una parte vuota resta zero");
  const last = must(classPosition(2, 1, [0, 1], 100_000, { bounds: indices => [total(indices), total(indices)], known: total }), "ultima");
  assert.match(
    classPositionMarkup(t, "it-IT", last, labels),
    /<p class="class-place-mark is-end" aria-hidden="true"><b>[^<]+<\/b><span style="width:50%"><\/span><\/p>/
  );
});

void test("le quote della chiave: «meno di 0,1» per una parte che arrotonda a zero, gli intervalli restano", () => {
  assert.equal(placeShare(t, "it-IT", { low: 0, high: 0 }), "0,0");
  assert.equal(placeShare(t, "it-IT", { low: 0.004, high: 0.004 }), "meno di 0,1");
  assert.equal(placeShare(t, "it-IT", { low: 0.05, high: 0.05 }), "0,1");
  assert.equal(placeShare(t, "it-IT", { low: 25, high: 30 }), "25,0–30,0");
  assert.equal(placeShare(t, "it-IT", { low: 0.01, high: 2.3 }), "da meno di 0,1 a 2,3");
  assert.equal(placeShare(t, "it-IT", { low: 0.01, high: 0.02 }), "meno di 0,1");
});
