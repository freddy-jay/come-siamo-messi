import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { budgetPathPagePath, staticBudgetPath, withBudgetContinuations } from "../scripts/build-budget-path.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { BUDGET_PATH_END, BUDGET_PATH_PAGES, BUDGET_PATH_START, budgetPath, budgetStepHref } from "../src/site/budget-path.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";

// Il bilancio in 4 domande (src/site/budget-path.ts): quattro pagine che esistono già, in ordine
// entrate, spese, da finanziare, debito. Questi controlli tengono insieme il registro, le domande
// del menu, la copia nell'HTML e i link al capitolo successivo.

const LANGS = ["it", "en"] as const;
const tFor = (lang: "it" | "en"): ReturnType<typeof translator> => translator(lang === "en" ? EN : {});

// NAV_LINKS letto dal sorgente, come in test/static-nav.test.ts: app/nav.ts in Node non si carica.
function navQuestions(): ReadonlyMap<string, string> {
  const block = must(/export const NAV_LINKS = \[([\s\S]*?)\] as const/.exec(siteSource())?.[1], "NAV_LINKS nel sorgente");
  const entries = [...block.matchAll(/href: "([^"]+)",\s*group: "[^"]+",\s*label: t`[^`]+`,\s*question: t`([^`]+)`/g)];
  return new Map(entries.map(match => [must(match[1], "href"), must(match[2], "domanda")]));
}

function between(html: string): string {
  const from = html.indexOf(BUDGET_PATH_START);
  const to = html.indexOf(BUDGET_PATH_END);
  assert.ok(from >= 0 && to > from, "segnaposto del percorso mancanti");
  return html.slice(from + BUDGET_PATH_START.length, to);
}

void test("il percorso ha quattro passi, nell'ordine entrate, spese, da finanziare, debito", () => {
  assert.deepEqual(
    budgetPath(tFor("it")).map(step => step.id),
    ["revenue", "spending", "gap", "debt"]
  );
});

void test("Entrate raggiunge la composizione delle entrate, distinta dalla risposta da finanziare", async () => {
  const steps = budgetPath(tFor("it"));
  const revenue = must(
    steps.find(step => step.id === "revenue"),
    "passo entrate"
  );
  const gap = must(
    steps.find(step => step.id === "gap"),
    "passo da finanziare"
  );
  assert.equal(revenue.path, "/#da-dove-arrivano");
  assert.equal(gap.path, "/#da-finanziare");
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    const revenueAnswer = must(/<li class="thread-step" id="da-dove-arrivano">([\s\S]*?)<\/article>/.exec(html)?.[1], "risposta sulle entrate");
    const gapAnswer = must(/<article[^>]+id="da-finanziare"[^>]*>([\s\S]*?)<\/article>/.exec(html)?.[1], "risposta da finanziare");
    assert.match(revenueAnswer, /data-lead="home-taxes-value">[^<]*\d/);
    assert.match(gapAnswer, /data-lead="home-gap-value">[^<]*\d/);
  }
});

void test("le due risposte della home offrono il prossimo capitolo del percorso, senza un'altra lista di domande", async () => {
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    for (const [current, path] of [
      ["revenue", "/previsto-e-speso"],
      ["gap", "/debito-pubblico"]
    ] as const) {
      const continuation = must(
        new RegExp(`<p class="step-card-link" data-budget-continue="${current}">([\\s\\S]*?)<\\/p>`).exec(html)?.[1],
        `${lang}: prossimo capitolo dopo ${current}`
      );
      assert.match(continuation, /Percorso sul bilancio|Budget guide/);
      assert.ok(continuation.includes(`href="${budgetStepHref(path, lang)}"`));
    }
  }
});

void test("i rimandi statici della home seguono i passi e le traduzioni del percorso", async () => {
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    assert.equal(withBudgetContinuations(html, lang), html, `${lang}/index: esegui node scripts/build-budget-path.ts`);
  }
});

void test("le domande dei passi nel menu sono quelle di NAV_LINKS, parola per parola", () => {
  const questions = navQuestions();
  assert.ok(questions.size >= 10, `voci di NAV_LINKS lette: ${questions.size}`);
  const steps = budgetPath(tFor("it"));
  const inMenu = steps.filter(step => questions.has(step.path));
  assert.deepEqual(
    inMenu.map(step => step.id),
    ["spending", "debt"]
  );
  for (const step of inMenu) assert.equal(step.question, questions.get(step.path), `${step.id}: la domanda non è quella del menu`);
  // In inglese la stessa chiave dà la stessa traduzione del menu.
  for (const step of budgetPath(tFor("en")).filter(item => questions.has(item.path)))
    assert.equal(step.question, EN[must(questions.get(step.path), step.path)], `${step.id}: la domanda inglese non è quella del menu`);
});

void test("i capitoli 1 e 3 portano alle domande della home, che esistono in tutte e due le lingue", async () => {
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    for (const step of budgetPath(tFor(lang)).filter(item => item.id === "revenue" || item.id === "gap")) {
      const anchor = must(/#([\w-]+)$/.exec(step.path)?.[1], `ancora del passo ${step.id}: ${step.path}`);
      assert.ok(html.includes(`id="${anchor}"`), `${lang}: la home non ha l'elemento #${anchor} del passo ${step.id}`);
    }
  }
  const gap = must(
    budgetPath(tFor("it")).find(step => step.id === "gap"),
    "passo gap"
  );
  assert.ok(!/deficit/i.test(gap.question), "il sito dice «da finanziare», non «deficit»");
});

void test("dopo «Continua:» la domanda può ripartire minuscola: comincia con una parola comune", () => {
  for (const lang of LANGS)
    for (const step of budgetPath(tFor(lang))) assert.match(step.question, /^(Da|Quanto|Le|Where|How|Does) /, `${lang} ${step.id}: «${step.question}»`);
});

void test("in inglese gli indirizzi sono quelli che il server risponde senza redirect", () => {
  assert.equal(budgetStepHref("/#da-dove-arrivano", "en"), "/en#da-dove-arrivano");
  assert.equal(budgetStepHref("/#conti", "en"), "/en#conti");
  assert.equal(budgetStepHref("/?detail=financingGap", "en"), "/en?detail=financingGap");
  assert.equal(budgetStepHref("/debito-pubblico", "en"), "/en/debito-pubblico");
  assert.equal(budgetStepHref("/debito-pubblico", "it"), "/debito-pubblico");
});

void test("la striscia nell'HTML è quella che scrive scripts/build-budget-path.ts, in tutte e due le lingue", async () => {
  for (const { page, current } of BUDGET_PATH_PAGES)
    for (const lang of LANGS) {
      const html = await readFile(budgetPathPagePath(page, lang), "utf8");
      assert.equal(between(html), staticBudgetPath(lang, current), `${lang}/${page}: esegui node scripts/build-budget-path.ts`);
    }
});

void test("ogni capitolo segna sé stesso e porta al capitolo successivo; l'ultimo non ha un passo dopo", async () => {
  for (const lang of LANGS) {
    const steps = budgetPath(tFor(lang));
    for (const { page, current } of BUDGET_PATH_PAGES) {
      const strip = between(await readFile(budgetPathPagePath(page, lang), "utf8"));
      const index = steps.findIndex(step => step.id === current);
      const marked = [...strip.matchAll(/<a href="([^"]+)" aria-current="step">/g)].map(match => match[1]);
      assert.deepEqual(marked, [budgetStepHref(must(steps[index], current).path, lang)], `${lang}/${page}: passo segnato`);
      assert.equal([...strip.matchAll(/<li>/g)].length, 4, `${lang}/${page}: quattro passi`);
      const t = tFor(lang);
      const here = must(steps[index], current);
      assert.ok(
        strip.includes(`<p class="budget-path-head">${t`Capitolo ${index + 1} di ${4}`} · ${here.question}</p>`),
        `${lang}/${page}: «Capitolo N di 4 · domanda»`
      );
      const next = steps[index + 1];
      const continueHref = /<p class="next-chapter"><a href="([^"]+)">/.exec(strip)?.[1];
      assert.equal(continueHref, next ? budgetStepHref(next.path, lang) : undefined, `${lang}/${page}: capitolo successivo`);
    }
  }
});

void test("previsto-e-speso ha un solo capitolo successivo, ed è il passo «da finanziare»", async () => {
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("previsto-e-speso", lang), "utf8");
    const links = [...html.matchAll(/<p class="next-chapter"><a href="([^"]+)">/g)].map(match => match[1]);
    assert.deepEqual(links, [budgetStepHref("/#da-finanziare", lang)], `${lang}: capitoli successivi di previsto-e-speso`);
  }
});

// La home è il racconto in quattro domande (modello A2): non porta la striscia né il rimando che la apriva.
void test("la home non porta la striscia del percorso", async () => {
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    assert.ok(!html.includes('class="budget-path'), `${lang}: la home non ha la striscia «Il bilancio in 4 domande»`);
  }
});
