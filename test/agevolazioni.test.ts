// /agevolazioni: le regole curate a mano (scripts/sync-agevolazioni.ts), la verifica dei requisiti
// (src/site/agevolazioni-model.ts) e le schede scritte nell'HTML (scripts/build-agevolazioni.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { benefitsPagePath, readBenefitsSnapshot, withBenefitPage } from "../scripts/build-agevolazioni.ts";
import { buildSnapshot, officialBenefitUrl, RULES_YEAR, validateBenefitsSnapshot } from "../scripts/sync-agevolazioni.ts";
import { OfficialHostError } from "../scripts/errors.ts";
import {
  BENEFIT_ANCHORS,
  evaluateMeasure,
  NO_ANSWERS,
  requirementStatus,
  resultMarkup,
  rulesOutdated,
  type BenefitAnswers
} from "../src/site/agevolazioni-model.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { must } from "../src/site/errors.ts";
import type { BenefitId, BenefitMeasure } from "../src/site/types.ts";

const data = readBenefitsSnapshot();
const t = translator({});

function measure(id: BenefitId): BenefitMeasure {
  return must(
    data.measures.find(item => item.id === id),
    `misura ${id}`
  );
}

function answers(partial: Partial<BenefitAnswers>): BenefitAnswers {
  return { ...NO_ANSWERS, ...partial };
}

void test("lo snapshot pubblicato è quello che scrive lo script, e passa la sua validazione", () => {
  assert.deepEqual(data, buildSnapshot(), "public/data/agevolazioni.json non è aggiornato: npm run sync:agevolazioni");
  validateBenefitsSnapshot(data);
});

// Il promemoria annuale: dal 1° gennaio dell'anno dopo, le regole vanno rilette sui testi nuovi (legge di
// bilancio, modello 730) prima di tutto il resto. La pagina intanto lo dice al lettore (rulesOutdated).
void test("le regole delle agevolazioni sono state rilette per l'anno in corso", () => {
  const year = new Date().getFullYear();
  assert.ok(
    RULES_YEAR >= year,
    `Le regole valgono per le spese del ${String(RULES_YEAR)}: rileggile per il ${String(year)} (istruzioni in testa a scripts/sync-agevolazioni.ts)`
  );
});

void test("rulesOutdated scatta dal 1° gennaio dell'anno dopo", () => {
  assert.equal(rulesOutdated(data, new Date(Date.UTC(data.rulesYear, 11, 31, 12))), false);
  assert.equal(rulesOutdated(data, new Date(Date.UTC(data.rulesYear + 1, 0, 1, 12))), true);
});

void test("ogni fonte citata sta su un host ufficiale, e un host diverso si ferma", () => {
  const urls = [
    data.report.source.url,
    data.report.mirror.url,
    ...data.commonRules.flatMap(rule => rule.sources.map(item => item.url)),
    ...data.measures.flatMap(item => [item.law.url, item.guide.url, ...item.requirements.flatMap(requirement => requirement.sources.map(source => source.url))])
  ];
  for (const url of urls) officialBenefitUrl(url);
  assert.throws(() => officialBenefitUrl("https://www.esempio.it/guida"), OfficialHostError);
  assert.throws(() => officialBenefitUrl("http://www.normattiva.it/"), OfficialHostError);
});

void test("un requisito senza risposta resta da verificare, mai soddisfatto", () => {
  for (const item of data.measures) {
    const result = evaluateMeasure(item, NO_ANSWERS);
    assert.equal(result.status, "check", item.id);
    assert.ok(
      result.requirements.every(requirement => requirement.status === "check"),
      item.id
    );
  }
});

void test("i limiti di legge includono l'estremo: 15.493,71 € rientra, un centesimo in più no", () => {
  const young = measure("youngRent");
  const income = must(
    young.requirements.find(item => item.id === "income"),
    "requisito di reddito"
  );
  assert.equal(requirementStatus(income.check, answers({ income: 15493.71 })), "met");
  assert.equal(requirementStatus(income.check, answers({ income: 15493.72 })), "unmet");
  const age = must(
    young.requirements.find(item => item.id === "age"),
    "requisito d'età"
  );
  assert.equal(requirementStatus(age.check, answers({ age: 30 })), "met");
  assert.equal(requirementStatus(age.check, answers({ age: 31 })), "unmet");
});

void test("superare il limite sul lavoro dipendente non esclude dal forfetario: resta da verificare (rapporto cessato)", () => {
  const flat = measure("flatRate");
  const employment = must(
    flat.requirements.find(item => item.id === "employment"),
    "requisito sul lavoro dipendente"
  );
  assert.equal(requirementStatus(employment.check, answers({ employment: 40000 })), "check");
  assert.equal(evaluateMeasure(flat, answers({ work: "selfEmployed", revenue: 90000 })).status, "unmet");
});

void test("una risposta che esclude dà «non rientri»; tutte soddisfatte danno «compatibile»", () => {
  assert.equal(evaluateMeasure(measure("rent"), answers({ home: "owned" })).status, "unmet");
  assert.equal(evaluateMeasure(measure("rent"), answers({ home: "rented", income: 20000 })).status, "compatible");
  assert.equal(evaluateMeasure(measure("health"), answers({ health: "yes" })).status, "check");
});

void test("l'esito non dice mai «ti spetta», e chi non rientra vede solo il motivo", () => {
  const html = resultMarkup(t, "it-IT", data, answers({ home: "owned", income: 20000, health: "yes" }), false);
  assert.doesNotMatch(html, /ti spetta|hai diritto/i);
  const english = resultMarkup(translator(EN), "en-GB", data, answers({ home: "owned" }), false);
  assert.doesNotMatch(english, /you are entitled/i);
  // Affitto, casa di proprietà: un solo requisito mostrato, quello del contratto.
  const rent = must(
    /<li class="benefit-result is-unmet">(?:(?!<\/li><\/ul>)[\s\S])*?Detrazione per chi paga l’affitto[\s\S]*?<\/ul>/.exec(html)?.[0],
    "esito dell'affitto"
  );
  assert.equal((rent.match(/class="benefit-check /g) ?? []).length, 1);
});

void test("le schede e i dati strutturati nell'HTML sono quelli dello snapshot, in italiano e in inglese", () => {
  for (const lang of ["it", "en"] as const) {
    const html = readFileSync(benefitsPagePath(lang), "utf8");
    assert.equal(html, withBenefitPage(lang, html, data), `public/${lang === "en" ? "en/" : ""}agevolazioni.html: npm run build:leads`);
    for (const anchor of Object.values(BENEFIT_ANCHORS)) assert.match(html, new RegExp(`id="${anchor}"`), `${lang}: manca l'ancora #${anchor}`);
    const block = must(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1], "JSON-LD");
    const parsed: unknown = JSON.parse(block);
    assert.ok(typeof parsed === "object" && parsed !== null && "dateModified" in parsed && parsed.dateModified === data.checkedOn, `${lang}: dateModified`);
  }
});

void test("il titolo della pagina è la domanda del menu, parola per parola", () => {
  const question = "Quali agevolazioni fiscali puoi chiedere?";
  assert.match(readFileSync(benefitsPagePath("it"), "utf8"), new RegExp(`<h1 id="benefits-title">${question.replace("?", "\\?")}</h1>`));
  const english = must(EN[question], "traduzione della domanda");
  assert.match(readFileSync(benefitsPagePath("en"), "utf8"), new RegExp(`<h1 id="benefits-title">${english.replace("?", "\\?")}</h1>`));
});
