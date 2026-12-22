import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEADS, LEAD_CONTENTS, LEAD_HEIGHTS, LEAD_WIDTHS, leadContext, withLeads } from "../scripts/build-leads.ts";
import { debtHoldersFigure, moneyFormatters } from "../src/site/leads.ts";
import { isPensionsSnapshot } from "../src/site/types.ts";
import { pageLanguage, sitePages } from "../scripts/build-preloads.ts";

// Le frasi d'apertura scritte nell'HTML da scripts/build-leads.ts devono dire quello che dicono gli
// snapshot di public/data/: dopo un npm run sync che cambia i numeri, questo test resta rosso
// finché le pagine non sono riscritte (npm run build:leads) e committate.
const readPage = (page: string): string => readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");

void test("lavoro: il numero di occupati usa l’ultimo anno italiano, anche se mancano i pensionati, e rimanda al CSV della stessa serie", () => {
  const data: unknown = JSON.parse(readPage("data/pensions.json"));
  assert.ok(isPensionsSnapshot(data));
  const series = data.source.datasets.find(dataset => dataset.id === "employed");
  assert.ok(series);
  const last = data.countries.filter(row => row.geo === "IT" && row.employed !== null).sort((a, b) => b.year - a.year)[0];
  assert.ok(last && last.employed !== null);
  for (const page of ["lavoro.html", "en/lavoro.html"]) {
    const html = readPage(page);
    const count = last.employed.toLocaleString(leadContext(pageLanguage(page)).locale);
    assert.ok(html.includes(`data-lead="labour-annual-count">${count}<`), page);
    assert.ok(html.includes(`data-lead="labour-annual-year">${last.year}<`), page);
    assert.ok(html.includes(`href="${series.apiUrl}"`), page);
  }
});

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
  assert.ok(Object.keys(LEAD_WIDTHS).length >= 10, "i quadratini del viaggio e le barre delle pagine A2");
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
  for (const page of ["debito-pubblico.html", "en/debito-pubblico.html"]) {
    const html = readPage(page);
    const lang = pageLanguage(page);
    const height = /data-lead-height="debt-pile-2" style="height:(calc\([\d.]+ \* var\(--coin\)\))"/.exec(html)?.[1];
    assert.ok(height, `${page}: l'altezza della seconda pila`);
    const written = `data-lead-height="debt-pile-2" style="height:${height}"`;
    assert.equal(
      withLeads(html.replace(written, 'data-lead-height="debt-pile-2" style="height:1%"'), lang),
      html,
      `${page}: l'altezza torna quella dello snapshot`
    );
    assert.throws(() => withLeads(html.replace(written, 'data-lead-height="debt-pile-2"'), lang), /data-lead-height senza style/);
    assert.throws(() => withLeads(html.replace('data-lead-height="debt-pile-2"', 'data-lead-height="senza-voce"'), lang), /senza voce in LEAD_HEIGHTS/);
  }
});

void test("una larghezza scritta a mano viene riscritta dallo snapshot, e un data-lead-width senza stile ferma lo script", () => {
  for (const page of ["viaggio-di-un-euro.html", "en/viaggio-di-un-euro.html"]) {
    const html = readPage(page);
    const lang = pageLanguage(page);
    // Il viaggio dei 100 euro: quello che resta nello stipendio netto è largo quanto dice lo snapshot.
    const key = 'data-lead-width="journey-stage-3-keep"';
    const row = new RegExp(`${key} style="width:(\\d+)%"`).exec(html)?.[1];
    assert.ok(row !== undefined && Number(row) > 0 && Number(row) < 100, `${page}: lo stipendio netto ha la sua larghezza nell'HTML`);
    const stale = html.replace(`${key} style="width:${row}%"`, `${key} style="width:1%"`);
    assert.notEqual(stale, html);
    assert.equal(withLeads(stale, lang), html, `${page}: la larghezza torna quella dello snapshot`);
    const bare = html.replace(`${key} style="width:${row}%"`, key);
    assert.throws(() => withLeads(bare, lang), /data-lead-width senza style/);
    const unknown = html.replace(key, 'data-lead-width="senza-voce"');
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

// Il risultato di ricerca (titolo e meta description) delle pagine più cercate porta la cifra dello
// snapshot: lo scrive lo stesso script, e il primo test di questo file lo confronta come le frasi.
void test("titolo e descrizione per la ricerca vengono dallo snapshot, in italiano e in inglese", () => {
  assert.ok(Object.keys(LEAD_CONTENTS).length >= 6, "titolo e descrizione di debito, ricchezza e lavoro");
  for (const name of Object.keys(LEAD_CONTENTS)) {
    const pages = sitePages().filter(page => readPage(page).includes(`data-lead-content="${name}"`));
    assert.ok(
      pages.some(page => pageLanguage(page) === "it") && pages.some(page => pageLanguage(page) === "en"),
      `data-lead-content="${name}" deve stare sia nella pagina italiana sia nel clone inglese`
    );
  }
  for (const page of ["debito-pubblico.html", "en/debito-pubblico.html", "ricchezza.html", "en/ricchezza.html", "lavoro.html", "en/lavoro.html"]) {
    const html = readPage(page);
    const title = /<title data-lead="[\w-]+-head-title">([^<]+)<\/title>/.exec(html)?.[1];
    const ogTitle = /<meta property="og:title" content="([^"]+)" data-lead-content="[\w-]+-head-title">/.exec(html)?.[1];
    const description = /<meta name="description" content="([^"]+)" data-lead-content="([\w-]+-head-description)">/.exec(html);
    const ogDescription = /<meta property="og:description" content="([^"]+)" data-lead-content="[\w-]+-head-description">/.exec(html)?.[1];
    assert.ok(title !== undefined && /\d/.test(title), `${page}: il titolo porta una cifra dello snapshot`);
    assert.equal(ogTitle, title, `${page}: og:title uguale al titolo`);
    assert.ok(description !== null, `${page}: la meta description si scrive dallo snapshot`);
    assert.equal(ogDescription, description[1], `${page}: og:description uguale alla meta description`);
  }
  const html = readPage("debito-pubblico.html");
  const stale = html.replace(/(<meta name="description" content=")[^"]*(")/, "$1vecchia$2");
  assert.notEqual(withLeads(stale, "it"), stale, "una descrizione scritta a mano viene riscritta");
  assert.throws(() => withLeads(html.replace('data-lead-content="debt-head-description"', 'data-lead-content="nessuna"'), "it"), /LEAD_CONTENTS/);
});
