// Controlli della pagina /agevolazioni (AGE in docs/comportamento-atteso.md): apertura, verifica dei
// requisiti, schede e ancore, in italiano e in inglese.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { benefitsTexts } from "../../src/site/agevolazioni-model.ts";
import { must } from "../../src/site/errors.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { translator } from "../../src/site/leads.ts";
import { isBenefitsSnapshot, type BenefitsSnapshot, type Translate } from "../../src/site/types.ts";
import { check, firstScreen, normalizeText, settle, startE2E } from "./harness.ts";
import type { Lang } from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", "agevolazioni.json"), "utf8"));
if (!isBenefitsSnapshot(parsed)) throw new E2EError("public/data/agevolazioni.json non ha la forma di BenefitsSnapshot");
const data: BenefitsSnapshot = parsed;

const PATH = "/agevolazioni";
const LANG_LIST = ["it", "en"] as const satisfies readonly Lang[];
const TRANSLATE: Readonly<Record<Lang, Translate>> = { it: translator({}), en: translator(EN) };
const LOCALE: Readonly<Record<Lang, string>> = { it: "it-IT", en: "en-GB" };
const QUESTION: Readonly<Record<Lang, string>> = {
  it: "Quali agevolazioni fiscali puoi chiedere?",
  en: must(EN["Quali agevolazioni fiscali puoi chiedere?"], "traduzione della domanda")
};

async function servedText(page: Page, selector: string): Promise<string> {
  return page.evaluate(async (target: string) => {
    const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
    return new DOMParser().parseFromString(html, "text/html").querySelector(target)?.textContent.replace(/\s+/g, " ").trim() ?? "";
  }, selector);
}

async function fillProfile(page: Page, lang: Lang): Promise<void> {
  await page.fill("#benefits-income", lang === "it" ? "14.000" : "14,000");
  await page.fill("#benefits-age", "25");
  await page.selectOption("#benefits-home", "rented");
  await page.selectOption("#benefits-health", "yes");
  await page.selectOption("#benefits-works", "no");
  await page.selectOption("#benefits-work", "employee");
  await page.locator("#benefits-work").dispatchEvent("change");
  await page.waitForSelector(".benefit-result");
  await settle(page);
}

for (const lang of LANG_LIST) {
  check(run, "AGE-01", `/agevolazioni (${lang}): l'h1 è la domanda del menu e sta già nell'HTML servito`, async ({ open }) => {
    const page = await open(PATH, { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, QUESTION[lang]);
    assert.equal(screen.menuQuestion, QUESTION[lang], "e il menu la dice uguale");
    assert.equal(await servedText(page, "main h1"), QUESTION[lang], "nell'HTML servito, prima di ogni script");
  });

  check(run, "AGE-02", `/agevolazioni (${lang}): la prima frase è quella dello snapshot, già nell'HTML`, async ({ open }) => {
    const page = await open(PATH, { lang });
    const expected = must(benefitsTexts(TRANSLATE[lang], LOCALE[lang], data)["benefits-lead"], "frase d'apertura");
    assert.equal(normalizeText(await page.locator("#agevolazioni-intro-answer").innerText()), normalizeText(expected));
    assert.equal(normalizeText(await servedText(page, "#agevolazioni-intro-answer")), normalizeText(expected), "nell'HTML servito");
    assert.match(expected, new RegExp(String(data.report.inForce)));
  });

  check(run, "AGE-03", `/agevolazioni (${lang}): tre domande in ordine, senza scheda scura, «Continua» verso /le-mie-tasse`, async ({ open }) => {
    const page = await open(PATH, { lang, width: 1280, height: 900 });
    const tops = await page.evaluate(() =>
      ["#costo", "#verifica", "#schede"].map(selector => document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN)
    );
    assert.ok(tops.every(Number.isFinite), "le tre domande ci sono");
    assert.ok(must(tops[0], "costo") < must(tops[1], "verifica") && must(tops[1], "verifica") < must(tops[2], "schede"), "nell'ordine");
    assert.equal(await page.locator(".analysis-card-dark").count(), 0);
    const next = must(await page.locator(".next-chapter a").getAttribute("href"), "link Continua");
    assert.equal(next, lang === "it" ? "/le-mie-tasse" : "/en/le-mie-tasse");
  });
}

check(run, "AGE-04", "/agevolazioni: cinque barre del costo dalla più lunga, una per riga del Rapporto", async ({ open }) => {
  const page = await open(PATH);
  const widths = await page.$$eval("#costo [data-lead-width]", nodes =>
    nodes.map(node => (node instanceof HTMLElement ? Number.parseFloat(node.style.width) : 0))
  );
  assert.equal(widths.length, 5);
  assert.ok(
    widths.every((width, index) => index === 0 || width <= must(widths[index - 1], "barra")),
    `dalla più lunga: ${widths.join(", ")}`
  );
  assert.equal(await page.locator("#costo .bar-row-bar.is-answer").count(), 1, "una sola barra in primario");
  assert.match(await page.locator("#costo").innerText(), /non si sommano/);
});

for (const lang of LANG_LIST) {
  check(
    run,
    "AGE-05",
    `/agevolazioni (${lang}): la verifica dà tre esiti, mostra solo il motivo a chi non rientra, non tocca l'indirizzo`,
    async ({ open }) => {
      const page = await open(PATH, { lang });
      assert.equal(await page.locator(".benefit-result").count(), 0, "senza risposte nessun esito");
      const before = page.url();
      await fillProfile(page, lang);
      const statuses = await page.$$eval(".benefit-result", nodes => nodes.map(node => (node.getAttribute("class") ?? "").replace("benefit-result ", "")));
      assert.deepEqual(statuses, ["is-compatible", "is-check", "is-check", "is-unmet", "is-unmet", "is-unmet"]);
      const unmetRows = await page.$$eval(".benefit-result.is-unmet", nodes => nodes.map(node => node.querySelectorAll(".benefit-check").length));
      assert.ok(
        unmetRows.every(count => count >= 1 && count <= 2),
        `solo il motivo: ${unmetRows.join(", ")}`
      );
      assert.equal(await page.locator(".benefit-result.is-compatible .benefit-note").count(), 1, "l'affitto ha la nota con l'importo di legge");
      assert.equal(page.url(), before, "le risposte non entrano nell'indirizzo");
      await page.fill("#benefits-age", "venti");
      await page.locator("#benefits-age").dispatchEvent("change");
      await settle(page);
      assert.equal(await page.getAttribute("#benefits-age", "aria-invalid"), "true");
      assert.equal(await page.locator("#benefits-result .is-invalid").count(), 1);
    }
  );
}

check(run, "AGE-06", "/agevolazioni: sei schede chiuse più le regole comuni; l'esito e l'ancora aprono la scheda", async ({ open }) => {
  const page = await open(PATH);
  assert.equal(await page.locator("#schede details.benefit-card").count(), data.measures.length + 1);
  assert.equal(await page.locator("#schede details.benefit-card[open]").count(), 0, "chiuse all'apertura");
  for (const card of await page.locator("#schede details.benefit-card:not(#regole-comuni)").all()) {
    const text = await card.textContent();
    assert.match(text ?? "", /Chi può averla[\s\S]*Quanto vale[\s\S]*Come si chiede[\s\S]*Quanto costa allo Stato/);
  }
  await fillProfile(page, "it");
  await page.locator(".benefit-result.is-compatible a[data-open-card]").click();
  await settle(page);
  assert.equal(await page.locator("#affitto").getAttribute("open"), "", "il link dell'esito apre la sua scheda");
  const anchored = await open(`${PATH}#regime-forfetario`);
  await settle(anchored);
  assert.equal(await anchored.locator("#regime-forfetario").getAttribute("open"), "", "l'ancora apre la scheda");
});

for (const lang of LANG_LIST) {
  check(run, "AGE-07", `/agevolazioni (${lang}): mai «ti spetta», ogni requisito con la sua fonte ufficiale`, async ({ open }) => {
    const page = await open(PATH, { lang });
    await fillProfile(page, lang);
    const text = await page.locator("main").textContent();
    assert.doesNotMatch(text ?? "", /ti spetta(?!»)|hai diritto|you are entitled(?!»)/i);
    // «Chi può averla» è il primo elenco di ogni scheda: ogni requisito porta almeno un link alla fonte.
    const missing = await page.$$eval(
      "#schede details.benefit-card:not(#regole-comuni) .card-details-body > ul:first-of-type > li",
      items => items.filter(item => item.querySelector(".benefit-source a") === null).length
    );
    assert.equal(missing, 0, "ogni requisito porta la sua fonte");
    const hosts = await page.$$eval("#schede .benefit-source a", links => [...new Set(links.map(link => new URL(link.getAttribute("href") ?? "").hostname))]);
    for (const host of hosts) assert.match(host, /^www\.(normattiva\.it|gazzettaufficiale\.it|agenziaentrate\.gov\.it|mef\.gov\.it|rgs\.mef\.gov\.it)$/);
  });
}
