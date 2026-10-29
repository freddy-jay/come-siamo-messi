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
    check(run, "SITO-73", `${entry.path} a ${width} px: nessuna fascia vuota oltre il 20% della scheda o 200 px`, async ({ open }) => {
      const page = await open(entry.path, { width, height: HEIGHTS[width] });
      const broken = (await deadSpace(page)).filter(card => !card.ok);
      assert.deepEqual(
        broken.map(card => `${card.card} ${card.width}×${card.height}: ${card.emptyPx} px vuoti (${card.emptyPct}%), ${card.where}`),
        []
      );
    });
    check(run, "SITO-74", `${entry.path} a ${width} px: nessuna cifra compare più di due volte nella stessa scheda`, async ({ open }) => {
      const page = await open(entry.path, { width, height: HEIGHTS[width] });
      const repeated = await repeatedFigures(page);
      assert.deepEqual(
        repeated.map(item => `${item.card}: «${item.figure}» ×${item.count}`),
        []
      );
    });
  }
}

// Il link con cui l'anteprima mostrava il difetto era la scheda del finanziamento di /pensioni con i
// contributi scelti; /pensioni sul modello A2 (29 ottobre 2026) non ha più schede con le voci da scegliere,
// e lo stesso indirizzo profondo si prova sulla distribuzione di /ricchezza con il 10% più ricco scelto.
for (const width of [390, 1280, 1440] as const) {
  check(
    run,
    "SITO-75",
    `/ricchezza?scene=distribuzione&voce=d10 a ${width} px apre la scheda con la fascia scelta, senza difetti di impaginazione`,
    async ({ open }) => {
      const page = await open("/ricchezza?scene=distribuzione&voce=d10", { width, height: HEIGHTS[width] });
      const card = page.locator("#wealth-distribuzione");
      assert.equal(await card.locator('[data-stage-value="d10"]').first().getAttribute("aria-pressed"), "true", "la voce dell'indirizzo è quella scelta");
      const top = await card.evaluate(element => element.getBoundingClientRect().top);
      assert.ok(top >= 0 && top < HEIGHTS[width] / 2, `la scheda è in vista dopo l'apertura (bordo superiore a ${Math.round(top)} px)`);
      const overflow = await horizontalOverflow(page, { openAllDetails: true });
      assert.equal(overflow.overflows, false, `scorrimento orizzontale: ${overflow.offenders.join("; ")}`);
      const broken = (await deadSpace(page, { cardSelector: "#wealth-distribuzione" })).filter(item => !item.ok);
      const repeated = await repeatedFigures(page, { cardSelector: "#wealth-distribuzione" });
      assert.deepEqual(
        [
          ...broken.map(item => `fascia vuota: ${item.emptyPx} px (${item.emptyPct}%), ${item.where}`),
          ...repeated.map(item => `cifra ripetuta: «${item.figure}» ×${item.count}`)
        ],
        []
      );
    }
  );
}
