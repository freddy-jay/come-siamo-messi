import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEADS, LEAD_HEIGHTS, LEAD_WIDTHS, leadContext, withLeads } from "../scripts/build-leads.ts";
import { debtHoldersFigure, moneyFormatters } from "../src/site/leads.ts";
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
  assert.ok(Object.keys(LEAD_WIDTHS).length >= 10, "le barre del waterfall del viaggio e delle pagine A2");
  for (const name of Object.keys(LEAD_WIDTHS)) {
    const pages = sitePages().filter(page => readPage(page).includes(`data-lead-width="${name}" style="width:`));
    assert.ok(
      pages.some(page => pageLanguage(page) === "it") && pages.some(page => pageLanguage(page) === "en"),
      `data-lead-width="${name}" deve stare sia nella pagina italiana sia nel clone inglese`
    );
  }
});

// Le altezze che sono un dato (i tasselli in colonna di /pensioni) seguono la stessa strada delle
// larghezze: scritte dallo script, confrontate dal primo test, e uno stile mancante ferma lo script.
void test("ogni altezza dichiarata in LEAD_HEIGHTS è usata nelle due lingue, e una scritta a mano viene riscritta", () => {
  assert.ok(Object.keys(LEAD_HEIGHTS).length >= 4, "i tasselli in colonna di /pensioni");
  for (const name of Object.keys(LEAD_HEIGHTS)) {
    const pages = sitePages().filter(page => readPage(page).includes(`data-lead-height="${name}" style="height:`));
    assert.ok(
      pages.some(page => pageLanguage(page) === "it") && pages.some(page => pageLanguage(page) === "en"),
      `data-lead-height="${name}" deve stare sia nella pagina italiana sia nel clone inglese`
    );
  }
  for (const page of ["pensioni.html", "en/pensioni.html"]) {
    const html = readPage(page);
    const lang = pageLanguage(page);
    const height = /data-lead-height="pens-mix-side-1" style="height:([\d.]+)%"/.exec(html)?.[1];
    assert.ok(height, `${page}: l'altezza del primo tassello della colonna`);
    const written = `data-lead-height="pens-mix-side-1" style="height:${height}%"`;
    assert.equal(
      withLeads(html.replace(written, 'data-lead-height="pens-mix-side-1" style="height:1%"'), lang),
      html,
      `${page}: l'altezza torna quella dello snapshot`
    );
    assert.throws(() => withLeads(html.replace(written, 'data-lead-height="pens-mix-side-1"'), lang), /data-lead-height senza style/);
    assert.throws(() => withLeads(html.replace('data-lead-height="pens-mix-side-1"', 'data-lead-height="senza-voce"'), lang), /senza voce in LEAD_HEIGHTS/);
  }
});

void test("una larghezza scritta a mano viene riscritta dallo snapshot, e un data-lead-width senza stile ferma lo script", () => {
  for (const page of ["viaggio-di-un-euro.html", "en/viaggio-di-un-euro.html"]) {
    const html = readPage(page);
    const lang = pageLanguage(page);
    // Il waterfall: la barra dei contributi del datore è larga quanto la sua cifra, e il vuoto a
    // sinistra quanto resta dopo di lei.
    const bar = /data-lead-width="journey-bar-employer" style="width:(\d+)%"/.exec(html)?.[1];
    const gap = /data-lead-width="journey-gap-employer" style="width:(\d+)%"/.exec(html)?.[1];
    assert.ok(bar !== undefined && Number(bar) > 0 && Number(bar) < 50, `${page}: la barra dei contributi del datore ha la sua larghezza nell'HTML`);
    assert.equal(Number(gap) + Number(bar), 100, `${page}: la prima uscita parte da 100`);
    assert.match(html, new RegExp(`data-lead="journey-step-employer">−€?${bar}`), `${page}: la barra è larga quanto la sua cifra`);
    const stale = html.replace(`data-lead-width="journey-bar-employer" style="width:${bar}%"`, 'data-lead-width="journey-bar-employer" style="width:1%"');
    assert.notEqual(stale, html);
    assert.equal(withLeads(stale, lang), html, `${page}: la larghezza torna quella dello snapshot`);
    const bare = html.replace(`data-lead-width="journey-bar-employer" style="width:${bar}%"`, 'data-lead-width="journey-bar-employer"');
    assert.throws(() => withLeads(bare, lang), /data-lead-width senza style/);
    const unknown = html.replace('data-lead-width="journey-bar-employer"', 'data-lead-width="senza-voce"');
    assert.throws(() => withLeads(unknown, lang), /senza voce in LEAD_WIDTHS/);
  }
});

void test("la frase non resta vuota nell'HTML", () => {
  for (const page of ["pensioni.html", "en/pensioni.html"]) {
    const text = /data-lead="pens-lead">([^<]*)</.exec(readPage(page))?.[1] ?? "";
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

void test("la pressione fiscale e l’IRPEF hanno risposte d’apertura distinte anche prima del JavaScript", () => {
  const taxBurden = readPage("pressione-fiscale.html");
  const incomeTax = readPage("le-mie-tasse.html");
  const burdenAnswer = /id="pressione-fiscale-intro-answer"[^>]*>([^<]*)</.exec(taxBurden)?.[1] ?? "";
  const incomeAnswer = /id="tasse-intro-answer"[^>]*>([^<]*)</.exec(incomeTax)?.[1] ?? "";
  assert.match(burdenAnswer, /tasse e contributi erano/);
  assert.match(burdenAnswer, /ogni 100\u00a0euro che il paese produce in un anno \(il PIL\)/);
  assert.match(incomeAnswer, /di reddito dichiarato, .* sono di imposta sul reddito \(IRPEF\)/);
  assert.notEqual(burdenAnswer, incomeAnswer);
});
