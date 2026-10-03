// Tre controlli veri di docs/comportamento-atteso.md che mettono alla prova la base della suite:
// apertura, attesa dei dati, misure, console, cambio di lingua. I controlli delle pagine stanno nei
// loro file (test/e2e/<pagina>.e2e.ts).
import assert from "node:assert/strict";
import { check, consoleErrors, firstScreen, horizontalOverflow, startE2E, waitForData } from "./harness.ts";

const run = await startE2E();

check(run, "SITO-05", "la home a 390 px non scorre di lato, al caricamento e con tutti i details aperti", async ({ open }) => {
  const page = await open("/", { width: 390, height: 844 });
  const atLoad = await horizontalOverflow(page);
  assert.equal(atLoad.overflows, false, `al caricamento ${atLoad.scrollWidth} > ${atLoad.clientWidth}: ${atLoad.offenders.join("; ")}`);
  const allOpen = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(allOpen.overflows, false, `con i details aperti ${allOpen.scrollWidth} > ${allOpen.clientWidth}: ${allOpen.offenders.join("; ")}`);
});

check(run, "SITO-06", "/pensioni a 390 px non scrive errori in console", async ({ open }) => {
  const page = await open("/pensioni");
  assert.deepEqual(await consoleErrors(page), []);
});

check(run, "SITO-16", "da /pensioni EN porta alla gemella inglese e IT riporta indietro, senza parametri e in cima", async ({ open }) => {
  const page = await open("/pensioni");
  const italian = await firstScreen(page);
  assert.equal(italian.h1, italian.menuQuestion);

  await page.locator('.lang-toggle a[hreflang="en"]').click();
  await page.waitForURL(url => url.pathname === "/en/pensioni");
  await waitForData(page);
  const english = new URL(page.url());
  assert.equal(english.search, "", "nessun parametro ? dopo EN");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina inglese si apre in cima");
  const englishScreen = await firstScreen(page);
  assert.equal(englishScreen.h1, englishScreen.menuQuestion, "l'h1 inglese è la domanda inglese del menu");
  assert.notEqual(englishScreen.h1, italian.h1);

  await page.locator('.lang-toggle a[hreflang="it"]').click();
  await page.waitForURL(url => url.pathname === "/pensioni");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "", "nessun parametro ? dopo IT");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la pagina italiana si riapre in cima");
  assert.equal((await firstScreen(page)).h1, italian.h1);
});
