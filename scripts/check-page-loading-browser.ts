import assert from "node:assert/strict";
import { chromium } from "playwright";

// Verify the actual browser dependency graph, including transitive imports. A page must
// not fetch another page's renderer merely to bind navigation or display a price note.
const cases = [
  { route: "", modules: ["home", "analyses", "questions"] },
  { route: "pensioni", modules: ["pensions"] },
  { route: "debito-pubblico", modules: ["debt"] },
  { route: "ricchezza", modules: ["wealth"] },
  { route: "le-mie-tasse", modules: ["tax-receipt"] },
  { route: "redditi", modules: [] },
  { route: "regioni", modules: [] },
  { route: "europa", modules: [] },
  { route: "lavoro", modules: [] },
  { route: "crescita", modules: [] },
  { route: "pressione-fiscale", modules: [] },
  { route: "previsto-e-speso", modules: ["analyses", "execution"] },
  { route: "catalogo", modules: ["catalog"] },
  { route: "analisi", modules: ["home", "analyses"] }
] as const;
const pageModules: readonly string[] = ["home", "analyses", "questions", "pensions", "debt", "wealth", "tax-receipt", "execution", "catalog"];
const browser = await chromium.launch({ headless: true });
const origin = process.env["DESIGN_ORIGIN"] ?? "http://127.0.0.1:4184";
try {
  for (const { route, modules } of cases) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/${route}`, { waitUntil: "networkidle" });
    const requests = await page.evaluate(() => performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname));
    const loaded = pageModules.filter(name => requests.includes(`/app/${name}.js`));
    assert.deepEqual(loaded.sort(), [...modules].sort(), `${route || "home"}: only this page's modules`);
    assert.deepEqual(errors, [], `${route || "home"}: no runtime errors`);
    await page.locator(".nav-toggle").click();
    assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "false");
    const theme = await page.locator("html").getAttribute("data-theme");
    await page.locator(".nav-toggle").click();
    await page.locator("[data-theme-toggle]:visible").first().click();
    assert.notEqual(await page.locator("html").getAttribute("data-theme"), theme);
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, [], `${route || "home"}: navigation and theme do not break the page`);
    console.log(`PASS ${route || "home"}: ${loaded.join(", ") || "standalone page"}`);
    await page.close();
  }
  // Shared controls remain available even when a page's data request is still pending
  // or fails. A rejected data request must not prevent navigation to another question.
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let release: () => void = () => {
    throw new Error("Request not intercepted");
  };
  const pending = new Promise<void>(resolve => {
    release = resolve;
  });
  await page.route("**/data/state-account.json", async route => {
    await pending;
    await route.fulfill({ status: 503, body: "Unavailable" });
  });
  await page.goto(`${origin}/le-mie-tasse`, { waitUntil: "domcontentloaded" });
  await page.locator(".nav-toggle").click();
  assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "true", "Navigation works before the snapshot arrives");
  await page.keyboard.press("Escape");
  release();
  await page.locator("#error-toast").waitFor({ state: "visible" });
  await page.locator(".nav-toggle").click();
  assert.equal(await page.locator(".nav-toggle").getAttribute("aria-expanded"), "true", "Navigation works after a data failure");
  await page.close();
  console.log("PASS navigation during loading and after data failure");
} finally {
  await browser.close();
}
