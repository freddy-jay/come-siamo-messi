import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEADS, LEAD_WIDTHS, leadContext, withLeads } from "../scripts/build-leads.ts";
import { debtCardAnswer, debtHoldersFigure, moneyFormatters } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";
import { isDebtSnapshot, type DebtSnapshot } from "../src/site/types.ts";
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

// Le barre disegnate in HTML hanno la larghezza nello stile: la scrive lo stesso script, dallo
// stesso snapshot, e il primo test di questo file la confronta come confronta le frasi.
void test("ogni larghezza dichiarata in LEAD_WIDTHS è usata in italiano e in inglese", () => {
  assert.ok(Object.keys(LEAD_WIDTHS).length >= 4, "le quattro tappe della scala del viaggio");
  for (const name of Object.keys(LEAD_WIDTHS)) {
    const pages = sitePages().filter(page => readPage(page).includes(`data-lead-width="${name}" style="width:`));
    assert.ok(
      pages.some(page => pageLanguage(page) === "it") && pages.some(page => pageLanguage(page) === "en"),
      `data-lead-width="${name}" deve stare sia nella pagina italiana sia nel clone inglese`
    );
  }
});

void test("una larghezza scritta a mano viene riscritta dallo snapshot, e un data-lead-width senza stile ferma lo script", () => {
  for (const page of ["viaggio-di-un-euro.html", "en/viaggio-di-un-euro.html"]) {
    const html = readPage(page);
    const lang = pageLanguage(page);
    const gross = /data-lead-width="coins-bar-gross" style="width:(\d+)%"/.exec(html)?.[1];
    assert.ok(gross !== undefined && Number(gross) > 50 && Number(gross) < 100, `${page}: la barra del lordo ha la sua larghezza nell'HTML`);
    assert.equal(/data-lead="coins-mile-gross">(\d+)</.exec(html)?.[1], gross, `${page}: la barra del lordo è larga quanto la sua cifra`);
    const stale = html.replace(`data-lead-width="coins-bar-gross" style="width:${gross}%"`, 'data-lead-width="coins-bar-gross" style="width:1%"');
    assert.notEqual(stale, html);
    assert.equal(withLeads(stale, lang), html, `${page}: la larghezza torna quella dello snapshot`);
    const bare = html.replace(`data-lead-width="coins-bar-gross" style="width:${gross}%"`, 'data-lead-width="coins-bar-gross"');
    assert.throws(() => withLeads(bare, lang), /data-lead-width senza style/);
    const unknown = html.replace('data-lead-width="coins-bar-gross"', 'data-lead-width="senza-voce"');
    assert.throws(() => withLeads(unknown, lang), /senza voce in LEAD_WIDTHS/);
  }
});

void test("la frase non resta vuota nell'HTML", () => {
  for (const page of ["pensioni.html", "en/pensioni.html"]) {
    const text = /data-lead="pensions">([^<]*)</.exec(readPage(page))?.[1] ?? "";
    assert.match(text, /\d/, `${page}: la risposta in cima deve avere la cifra già nell'HTML`);
  }
});

// Il cacciatore di difetti (22 ottobre 2026): «italian banks» in inglese, «il 8%» in italiano.
void test("la risposta sui detentori del debito tiene la maiuscola in inglese e la toglie in italiano", () => {
  const row = { year: 2024, centralBank: 1, otherBanks: 9, otherFinancial: 1, householdsOther: 1, nonFinancialCorp: 1, restOfWorld: 1 };
  const it = leadContext("it");
  const en = leadContext("en");
  assert.match(debtHoldersFigure(it.t, moneyFormatters(it.locale), "it", row).label, /^2024, banche italiane/);
  assert.match(debtHoldersFigure(en.t, moneyFormatters(en.locale), "en", row).label, /^2024, Italian banks/);
  // «foreign investors» resta minuscolo anche in inglese: la maiuscola è dell'aggettivo «Italian».
  const foreign = { ...row, otherBanks: 1, restOfWorld: 9 };
  assert.match(debtHoldersFigure(en.t, moneyFormatters(en.locale), "en", foreign).label, /^2024, foreign investors/);
  assert.match(debtHoldersFigure(it.t, moneyFormatters(it.locale), "it", foreign).label, /^2024, investitori esteri/);
});

void test("la risposta sul debito sceglie l'articolo dalla cifra: «l’80%», «il 135%»", () => {
  const it = leadContext("it");
  const parsed: unknown = JSON.parse(readFileSync(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  assert.ok(isDebtSnapshot(parsed));
  const snapshotDebt = parsed;
  const debt = (gdpShare: number): DebtSnapshot => ({ ...snapshotDebt, stock: [{ year: 2025, euro: 3e12, gdpShare }] });
  assert.match(must(debtCardAnswer(it.t, moneyFormatters(it.locale), "it", debt(80.2)), "risposta").sentence, /: l’80% di quello/);
  assert.match(must(debtCardAnswer(it.t, moneyFormatters(it.locale), "it", debt(135)), "risposta").sentence, /: il 135% di quello/);
});
