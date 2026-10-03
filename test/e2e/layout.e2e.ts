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

// Il link con cui l'anteprima mostrava il difetto: la scheda del finanziamento con i contributi scelti.
for (const width of [390, 1280, 1440] as const) {
  check(
    run,
    "SITO-75",
    `/pensioni?scene=funding&voce=contributions a ${width} px apre la scheda con i contributi scelti, senza difetti di impaginazione`,
    async ({ open }) => {
      const page = await open("/pensioni?scene=funding&voce=contributions", { width, height: HEIGHTS[width] });
      const card = page.locator("#pensions-funding");
      assert.equal(
        await card.locator('[data-stage-value="contributions"]').first().getAttribute("aria-pressed"),
        "true",
        "la voce dell'indirizzo è quella scelta"
      );
      const top = await card.evaluate(element => element.getBoundingClientRect().top);
      assert.ok(top >= 0 && top < HEIGHTS[width] / 2, `la scheda è in vista dopo l'apertura (bordo superiore a ${Math.round(top)} px)`);
      const overflow = await horizontalOverflow(page, { openAllDetails: true });
      assert.equal(overflow.overflows, false, `scorrimento orizzontale: ${overflow.offenders.join("; ")}`);
      const broken = (await deadSpace(page, { cardSelector: "#pensions-funding" })).filter(item => !item.ok);
      const repeated = await repeatedFigures(page, { cardSelector: "#pensions-funding" });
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
