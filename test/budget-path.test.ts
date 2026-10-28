import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { budgetPathPagePath, staticBudgetPath } from "../scripts/build-budget-path.ts";
import { readSiteModule, siteSource } from "../scripts/site-modules.ts";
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

void test("le domande dei passi nel menu sono quelle di NAV_LINKS, parola per parola", () => {
  const questions = navQuestions();
  assert.ok(questions.size >= 10, `voci di NAV_LINKS lette: ${questions.size}`);
  const steps = budgetPath(tFor("it"));
  const inMenu = steps.filter(step => questions.has(step.path));
  assert.deepEqual(
    inMenu.map(step => step.id),
    ["revenue", "spending", "debt"]
  );
  for (const step of inMenu) assert.equal(step.question, questions.get(step.path), `${step.id}: la domanda non è quella del menu`);
  // In inglese la stessa chiave dà la stessa traduzione del menu.
  for (const step of budgetPath(tFor("en")).filter(item => questions.has(item.path)))
    assert.equal(step.question, EN[must(questions.get(step.path), step.path)], `${step.id}: la domanda inglese non è quella del menu`);
});

void test("il passo «da finanziare» apre una voce che la scheda dei conti conosce davvero", () => {
  const gap = must(
    budgetPath(tFor("it")).find(step => step.id === "gap"),
    "passo gap"
  );
  const detail = must(/^\/\?detail=(\w+)$/.exec(gap.path)?.[1], `indirizzo del passo 3: ${gap.path}`);
  const home = readSiteModule("app/home.ts");
  assert.ok(new RegExp(`\\n  ${detail}: \\{\\n    label: t\`Da finanziare\``).test(home), `ACCOUNT_DETAIL_CONFIG non ha la voce ${detail}`);
  assert.ok(!/deficit/i.test(gap.question), "il sito dice «da finanziare», non «deficit»");
});

void test("dopo «Continua:» la domanda può ripartire minuscola: comincia con una parola comune", () => {
  for (const lang of LANGS)
    for (const step of budgetPath(tFor(lang))) assert.match(step.question, /^(Da|Quanto|Lo|Where|How|Does) /, `${lang} ${step.id}: «${step.question}»`);
});

void test("in inglese gli indirizzi sono quelli che il server risponde senza redirect", () => {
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
    assert.deepEqual(links, [budgetStepHref("/?detail=financingGap", lang)], `${lang}: capitoli successivi di previsto-e-speso`);
  }
});

// Nell'HTML la voce viene dopo il carosello, dentro l'intestazione: sopra spingeva i puntini fuori
// dalla prima schermata a 390×844. Da 992px il CSS la porta accanto alla riga delle fonti.
void test("la home apre il percorso dall'intestazione, subito dopo il carosello", async () => {
  const titles = { it: "Il bilancio in 4 domande", en: "The budget in 4 questions" } as const;
  for (const lang of LANGS) {
    const html = await readFile(budgetPathPagePath("index", lang), "utf8");
    assert.equal(tFor(lang)`Il bilancio in 4 domande`, titles[lang]);
    const entry = html.indexOf(`<p class="budget-path-entry"><a href="#conti">${titles[lang]}&nbsp;→</a></p>`);
    assert.ok(entry > html.indexOf("data-question-dots"), `${lang}: la voce del percorso sta dopo il carosello`);
    assert.ok(entry < html.indexOf('<section class="accounts-section" id="conti">'), `${lang}: la voce del percorso sta nell'intestazione, prima dei conti`);
  }
});
