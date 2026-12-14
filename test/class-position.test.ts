import test from "node:test";
import assert from "node:assert/strict";
import { classPosition, classPositionMarkup } from "../src/site/class-position.ts";
import { translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";

// Il risultato della ricerca di /redditi e /le-mie-tasse: una classe fra 100 contribuenti, fatta di
// classi intere. Su conteggi finti: cinque classi di 10, 20, 30, 25 e 15 contribuenti, la fascia è
// fatta delle classi 1 e 2.
const people: readonly number[] = [10, 20, 30, 25, 15];
const sum = (indices: readonly number[]): number => indices.reduce((total, index) => total + (people[index] ?? 0), 0);
const t = translator({});
const labels = { title: "100 contribuenti", band: "Fascia <prova>", description: "La classe 2" } as const;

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
  assert.match(html, /<li class="is-answer"><i><\/i><b>25,0–30,0<\/b><span>in questa classe<\/span><\/li>/);
  assert.match(html, /class="class-place-in" style="width:25%"/);
  // Il nome della fascia è testo, non HTML; la barra ha un nome per chi non la vede.
  assert.match(html, /Fascia &lt;prova&gt;/);
  assert.match(html, /role="img" aria-label="La classe 2"/);
  assert.doesNotMatch(html, /percentil|meno di te/);
});
