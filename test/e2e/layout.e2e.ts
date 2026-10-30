// L'impaginazione delle schede (docs/comportamento-atteso.md, «Impaginazione delle schede»): nessuna
// fascia vuota (SITO-73) e nessuna cifra ripetuta più di due volte (SITO-74) su tutte le pagine, più
// un indirizzo profondo (SITO-75). Nato dall'anteprima del 1° ottobre 2026, in cui su /pensioni,
// /debito-pubblico, /ricchezza e /regioni la colonna del grafico restava vuota per metà scheda.
import assert from "node:assert/strict";
import { HEIGHTS, SITE_PAGES, check, deadSpace, horizontalOverflow, repeatedFigures, startE2E } from "./harness.ts";

const run = await startE2E();

const LAYOUT_WIDTHS = [390, 820, 1280, 1440] as const;

for (const width of LAYOUT_WIDTHS) {
  for (const entry of SITE_PAGES) {
    check(run, ["SITO-73", "SITO-74"], `${entry.path} a ${width} px: nessuna fascia vuota o cifra ripetuta oltre i limiti`, async ({ open }) => {
      const page = await open(entry.path, { width, height: HEIGHTS[width] });
      const broken = (await deadSpace(page)).filter(card => !card.ok);
      assert.deepEqual(
        broken.map(card => `${card.card} ${card.width}×${card.height}: ${card.emptyPx} px vuoti (${card.emptyPct}%), ${card.where}`),
        []
      );
      const repeated = await repeatedFigures(page);
      assert.deepEqual(
        repeated.map(item => `${item.card}: «${item.figure}» ×${item.count}`),
        []
      );
    });
  }
}

// Il link con cui l'anteprima mostrava il difetto era la scheda del finanziamento di /pensioni con i
// contributi scelti. Dal modello A2 nessuna pagina pubblicata ha più schede con ?scene= e voci da scegliere
// (/ricchezza è stata l'ultima, 29 ottobre 2026): lo stesso indirizzo profondo, con una scelta del lettore e
// l'ancora, si prova sulla seconda domanda di /ricchezza con il 2015 scelto.
for (const width of [390, 1280, 1440] as const) {
  check(run, "SITO-75", `/ricchezza?anno=2015#storia a ${width} px apre la domanda con l'anno scelto, senza difetti di impaginazione`, async ({ open }) => {
    const page = await open("/ricchezza?anno=2015#storia", { width, height: HEIGHTS[width] });
    const card = page.locator("#storia");
    assert.equal(await card.locator('[role="slider"]').first().getAttribute("aria-valuenow"), "2015", "l'anno dell'indirizzo è quello scelto");
    const top = await card.evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top >= -10 && top < HEIGHTS[width] / 2, `la domanda è in vista dopo l'apertura (bordo superiore a ${Math.round(top)} px)`);
    const overflow = await horizontalOverflow(page, { openAllDetails: true });
    assert.equal(overflow.overflows, false, `scorrimento orizzontale: ${overflow.offenders.join("; ")}`);
    const broken = (await deadSpace(page, { cardSelector: "#storia > .analysis-card" })).filter(item => !item.ok);
    const repeated = await repeatedFigures(page, { cardSelector: "#storia > .analysis-card" });
    assert.deepEqual(
      [
        ...broken.map(item => `fascia vuota: ${item.emptyPx} px (${item.emptyPct}%), ${item.where}`),
        ...repeated.map(item => `cifra ripetuta: «${item.figure}» ×${item.count}`)
      ],
      []
    );
  });
}

check(run, "SITO-74", "i limiti ripetuti delle categorie non sono cifre-risposta ripetute", async ({ open }) => {
  const page = await open("/le-mie-tasse");
  await page.evaluate(() => {
    const fixture = document.createElement("article");
    fixture.id = "repeat-fixture";
    fixture.innerHTML =
      "<span data-category-label>Fino a 100.000 €</span><span data-category-label>Oltre 100.000 €</span><span data-category-label>Fino a 100.000 €</span><span data-category-label>Oltre 100.000 €</span><p>42,5 €</p><p>42,5 €</p><p>42,5 €</p>";
    document.querySelector("main")?.append(fixture);
  });
  const repeats = await repeatedFigures(page, { cardSelector: "#repeat-fixture" });
  assert.deepEqual(
    repeats.map(({ figure, count }) => ({ figure, count })),
    [{ figure: "42,5 €", count: 3 }]
  );
});
