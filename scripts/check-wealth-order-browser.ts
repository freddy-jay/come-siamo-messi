import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { isWealthSnapshot } from "../src/site/types.ts";

const width = Number(process.env["DESIGN_WIDTH"] ?? 390);
const colorScheme = process.env["DESIGN_THEME"] === "dark" ? "dark" : "light";
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
const browser = await chromium.launch({ headless: true });
try {
  const height = width === 390 ? 844 : width === 820 ? 1180 : 900;
  const page = await browser.newPage({ viewport: { width, height }, colorScheme });
  const errors: string[] = [];
  page.on("pageerror", error => {
    errors.push(error.message);
  });
  await page.goto(origin + "/ricchezza", { waitUntil: "networkidle" });
  const primary = page.locator("#wealth-playground [data-playground-answer]");
  const answer = await primary.innerText();
  const rect = await primary.boundingBox();
  assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height, "The median answers the page question in the first screen");
  assert.equal(await page.locator("#ricchezza .analysis-playground:visible").count(), 4);
  assert.equal(await page.locator("#wealth-more .analysis-playground").count(), 3);
  assert.equal(await page.locator("#wealth-more svg").count(), 0, "Closed questions must not initialize charts");
  assert.equal(
    await page.evaluate(() => {
      const chart = document.getElementById("wealth-playground");
      const calculator = document.getElementById("wealth-form");
      return !!chart && !!calculator && !!(chart.compareDocumentPosition(calculator) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
    true
  );
  const input = page.locator("#wealth-amount");
  await input.fill("40000");
  await page.waitForFunction(() => document.getElementById("wealth-placement-headline")?.textContent.includes("40.000"));
  const placement = await page.locator("#wealth-placement").innerText();
  assert.match(await page.locator("#wealth-estimate-method").innerText(), /stimata dal portale/);
  const distribution = page.locator("#wealth-distribuzione [data-playground-answer]");
  const publishedShare = /\d+,\d+%/.exec(await distribution.innerText())?.[0];
  assert.ok(publishedShare, "The distribution answer includes the published share");
  assert.ok(
    (await page.locator('#wealth-distribuzione .bar-list-legend [aria-pressed="true"]').innerText()).endsWith(publishedShare),
    "The legend preserves the published share even when rounded groups do not sum to 100%"
  );
  assert.ok(
    (await page.locator("#wealth-distribuzione svg text").allTextContents()).some(text => text.endsWith(publishedShare)),
    "The chart label uses the same national denominator as the answer"
  );
  const distributionHtml = await distribution.innerHTML();
  await distribution.evaluate(node => {
    node.setAttribute("data-observed-mutations", "0");
    new MutationObserver(records => {
      node.setAttribute("data-observed-mutations", String(Number(node.getAttribute("data-observed-mutations")) + records.length));
    }).observe(node, { childList: true, characterData: true, subtree: true });
  });
  const slider = page.locator('#wealth-playground [role="slider"]');
  await slider.focus();
  await slider.press("ArrowLeft");
  assert.equal(await distribution.innerHTML(), distributionHtml);
  assert.equal(await distribution.getAttribute("data-observed-mutations"), "0", "Changing the primary year does not redraw another answer");
  assert.equal(await input.inputValue(), "40000");
  assert.equal(await page.locator("#wealth-placement").innerText(), placement);
  await page.goto(origin + "/ricchezza?scene=conti&anno=2020&modo=d10#wealth-playground", { waitUntil: "networkidle" });
  assert.equal(await page.locator("#wealth-more").getAttribute("open"), "");
  const deposits = page.locator("#wealth-conti");
  const depositsBox = await deposits.boundingBox();
  assert.ok(depositsBox && depositsBox.y >= 0 && depositsBox.y < 160, `Legacy links reach their expanded question: ${JSON.stringify(depositsBox)}`);
  assert.match(await deposits.locator("[data-playground-answer]").innerText(), /2020/);
  assert.equal(await deposits.locator('[data-mode="d10"]').getAttribute("aria-pressed"), "true");
  assert.equal(await primary.innerText(), answer);
  await deposits.locator("[data-compare-start]").click();
  await deposits.locator("[data-compare-from]").selectOption("2010");
  await deposits.locator("[data-compare-to]").selectOption("2020");
  assert.equal(new URL(page.url()).searchParams.get("da.wealth-playground-stage.conti"), "2010", "Comparison keeps the legacy chart key");
  await page.locator('.lang-toggle a[lang="en"]').click();
  await page.waitForLoadState("networkidle");
  assert.equal(await deposits.isVisible(), true);
  assert.match(await deposits.locator("[data-playground-answer]").innerText(), /2020/);
  assert.equal(await deposits.locator("[data-compare-from]").inputValue(), "2010");
  assert.equal(await deposits.locator("[data-compare-to]").inputValue(), "2020");
  await page.goto(origin + "/ricchezza?scene=scenario&variazione=30#wealth-playground", { waitUntil: "networkidle" });
  assert.equal(await page.locator('#wealth-scenario [data-control="pct"]').inputValue(), "30");
  await page.goto(origin + "/ricchezza#wealth-gradino", { waitUntil: "networkidle" });
  assert.equal(await page.locator("#wealth-gradino svg").count(), 1);
  await page.locator('.lang-toggle a[lang="en"]').click();
  await page.waitForLoadState("networkidle");
  assert.equal(
    new URL(page.url()).searchParams.get("scene"),
    "gradino",
    "A direct section anchor also survives language change without interacting with the chart"
  );
  assert.equal(await page.locator("#wealth-gradino").isVisible(), true);
  const snapshot: unknown = JSON.parse(await readFile(new URL("../public/data/wealth.json", import.meta.url), "utf8"));
  if (!isWealthSnapshot(snapshot)) throw new Error("Invalid wealth fixture");
  await page.route("**/data/wealth.json", route => route.fulfill({ json: { ...snapshot, groups: [] } }));
  await page.goto(origin + "/ricchezza", { waitUntil: "networkidle" });
  assert.equal(await primary.innerText(), answer, "A missing group breakdown does not remove the published median");
  assert.equal(await page.locator("#wealth-placement-group").isVisible(), false);
  assert.equal(
    await page.locator("#wealth-estimate-method").isVisible(),
    true,
    "The estimate still needs its source and method when group averages are missing"
  );
  assert.match((await page.locator("#wealth-locator-boundary").textContent()) ?? "", /soglie.*Banca d’Italia/);
  for (const missingGroup of ["d10", "d7"]) {
    await page.unroute("**/data/wealth.json");
    await page.route("**/data/wealth.json", route =>
      route.fulfill({ json: { ...snapshot, groups: snapshot.groups.filter(group => group.key !== missingGroup) } })
    );
    await page.goto(origin + "/ricchezza?scene=distribuzione", { waitUntil: "networkidle" });
    assert.equal(await page.locator("#wealth-distribuzione svg").count(), 0, "An incomplete breakdown must not normalize the remaining groups to 100%");
    assert.match(await page.locator("#wealth-distribuzione").innerText(), /incompleta/);
    assert.equal(await page.locator("#wealth-scenario .scenario-board").count(), 0, "A simulation requires every wealth group");
  }
  await page.unroute("**/data/wealth.json");
  await page.route("**/data/wealth.json", route =>
    route.fulfill({
      json: {
        ...snapshot,
        groups: snapshot.groups.map(group => (group.key === "d10" ? { ...group, years: group.years.filter(row => row.year !== 2020) } : group))
      }
    })
  );
  await page.goto(origin + "/ricchezza?scene=composizione&anno=2020&fascia=d10", { waitUntil: "networkidle" });
  assert.equal(await page.locator("#wealth-composizione svg").count(), 0, "National totals must not replace an unavailable group average");
  assert.match(await page.locator("#wealth-composizione").innerText(), /non pubblica.*2020/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log(`PASS ${width}/${colorScheme}: median first, four questions plus three, calculator, independent charts, legacy links and language`);
} finally {
  await browser.close();
}
