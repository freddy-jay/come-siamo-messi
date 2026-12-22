import assert from "node:assert/strict";
import { translator } from "../../src/site/leads.ts";
import { readingLinks } from "../../src/site/reading-links.ts";
import { LANGS, check, startE2E } from "./harness.ts";

const run = await startE2E();

for (const lang of LANGS) {
  for (const [path, hash] of [
    ["/ricchezza", "#soglie"],
    ["/le-mie-tasse", "#fascia"],
    ["/redditi", "#posizione"]
  ] as const) {
    check(run, "SITO-99", `${path} (${lang}): dalla risposta agli esempi senza mettere la cifra nell’indirizzo`, async ({ open }) => {
      const page = await open(path, { lang, width: 390 });
      await page.locator(".reading-links a").first().click();
      const url = page.url();
      assert.equal(new URL(url).hash, hash);
      const input = page.locator(".income-search input");
      const examples = page.locator(".amount-examples button");
      const output = page.locator(".income-search-result");
      const initial = await output.innerText();
      assert.equal(await input.inputValue(), "");
      await examples.first().click();
      assert.equal(await input.inputValue(), (await examples.first().innerText()).replace("€", "").trim());
      assert.match(await input.inputValue(), lang === "it" ? /^\d+\.\d{3}$/ : /^\d+,\d{3}$/);
      const first = await output.innerText();
      assert.notEqual(first, initial);
      await examples.nth(1).click();
      const second = await output.innerText();
      assert.notEqual(second, first);
      assert.notEqual(second, initial);
      assert.equal(page.url(), url);
      await examples.last().click();
      assert.equal(await input.inputValue(), "");
      assert.equal(await output.innerText(), initial);
      assert.equal(page.url(), url);
    });
  }
}

for (const lang of LANGS) {
  for (const slug of Object.keys(readingLinks(translator({})))) {
    const path = slug === "index" ? "/" : `/${slug}`;
    check(run, lang === "it" ? "SITO-01" : "SITO-02", `${path} (${lang}): domanda, risposta, disegno e un solo invito prima dei dettagli`, async ({ open }) => {
      // /risparmio-e-debito non è nel registro della suite. La sua scelta si abilita all’arrivo dei dati.
      const comparison = path === "/risparmio-e-debito";
      // /italia-in-numeri è tutta nell'HTML: non chiede dati, quindi non sta nel registro.
      const page = await open(path, { lang, width: 390, height: 844, waitForData: !comparison && path !== "/italia-in-numeri" });
      if (comparison) await page.locator("#sd-compare:enabled").waitFor();
      const long = page.locator(".home-lead");
      const answer = page.locator(".phone-answer");
      const chart = page.locator(".thread-card .chart-panel").first();
      const link = page.locator(".reading-links a").first();
      const more = page.locator(".reading-links a").last();
      const title = await page.locator("main h1").boundingBox();
      const fact = await answer.boundingBox();
      const drawing = await chart.boundingBox();
      const first = await page.locator(".thread-card .journey-picker, .thread-card .chart-panel").first().boundingBox();
      const action = await link.boundingBox();
      const other = await more.boundingBox();
      assert.equal(await page.locator("main h1:first-child").count(), 1);
      const isTool = ["ricchezza", "le-mie-tasse", "redditi", "regioni", "comuni"].includes(slug);
      assert.equal(await link.evaluate(element => getComputedStyle(element).backgroundColor !== "rgba(0, 0, 0, 0)"), isTool);
      if (path === "/debito-pubblico") {
        const share = page.locator('[data-lead="debt-owner-share"]');
        assert.match(await share.innerText(), /\d[,.]\d%/);
        const position = await share.boundingBox();
        assert.ok(position && drawing && position.y + position.height < drawing.y);
      }
      assert.ok(title && fact && drawing && action && other);
      assert.ok(title.y + title.height <= fact.y && first && fact.y + fact.height <= first.y && first.y < 500 && drawing.y < 650);
      assert.ok(drawing.y + drawing.height <= action.y + 1 && action.height >= 44 && action.width >= 300);
      assert.ok(other.y > action.y + action.height);
      assert.equal(await long.isVisible(), false);
      assert.match(await answer.innerText(), /\d{4}/);
      if (path === "/ricchezza") {
        assert.equal(await answer.locator("strong").textContent(), await page.locator('[data-lead="wealth-median-value"]').textContent());
        assert.ok(action.y + action.height < 844);
        assert.equal(await page.locator(".rank-strip-mid").isVisible(), false);
      }
      if (slug === "index" || slug === "previsto-e-speso" || comparison) {
        const amounts = chart.locator(".scale-bars.is-cover .scale-bar-amount:visible");
        assert.equal(await amounts.count(), 2);
        for (const width of [820, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          assert.equal(await amounts.count(), slug === "index" ? 0 : 2, `${path} a ${width} px`);
        }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      assert.equal(await long.isVisible(), true);
      assert.equal(await answer.isVisible(), false);
    });
  }
}
