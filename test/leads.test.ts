import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEADS, withLeads } from "../scripts/build-leads.ts";
import { pageLanguage, sitePages } from "../scripts/build-preloads.ts";

// Le frasi d'apertura scritte nell'HTML da scripts/build-leads.ts devono dire quello che dicono gli
// snapshot di public/data/: dopo un npm run sync che cambia i numeri, questo test resta rosso
// finché le pagine non sono riscritte (npm run build:leads) e committate.
const readPage = (page: string): string => readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");

void test("ogni frase d'apertura nell'HTML è quella che si ricava dallo snapshot", () => {
  let written = 0;
  for (const page of sitePages()) {
    const html = readPage(page);
    if (!html.includes("data-lead=")) continue;
    written += 1;
    assert.equal(html, withLeads(html, pageLanguage(page)), `${page}: frase d'apertura non aggiornata, esegui npm run build:leads`);
  }
  // Almeno /pensioni e /en/pensioni: un controllo che non trova nessuna pagina non controlla niente.
  assert.ok(written >= 2, "nessuna pagina con data-lead trovata");
});

void test("ogni frase dichiarata in LEADS è usata in italiano e in inglese", () => {
  for (const name of Object.keys(LEADS)) {
    const pages = sitePages().filter(page => readPage(page).includes(`data-lead="${name}"`));
    assert.ok(
      pages.some(page => pageLanguage(page) === "it") && pages.some(page => pageLanguage(page) === "en"),
      `data-lead="${name}" deve stare sia nella pagina italiana sia nel clone inglese`
    );
  }
});

void test("la frase non resta vuota nell'HTML", () => {
  for (const page of ["pensioni.html", "en/pensioni.html"]) {
    const text = /data-lead="pensions">([^<]*)</.exec(readPage(page))?.[1] ?? "";
    assert.match(text, /\d/, `${page}: la risposta in cima deve avere la cifra già nell'HTML`);
  }
});
