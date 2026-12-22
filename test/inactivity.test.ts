import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { OfficialHostError, SourceUnavailableError } from "../scripts/errors.ts";
import { buildInactivity, officialIstatUrl, RATE_URL, readReasons, REASONS_URL, syncInactivity, validateInactivity } from "../scripts/sync-inactivity.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { inactivityFigures, inactivityTexts, inactivityWidths } from "../src/site/inactivity-model.ts";
import { latestCommon } from "../src/site/labour-model.ts";
import { translator } from "../src/site/leads.ts";
import { INACTIVITY_REASONS, isComeVaSnapshot, isInactivitySnapshot, type ComeVaSnapshot, type InactivitySnapshot } from "../src/site/types.ts";

const read = (file: string): unknown => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf8"));

function published(): InactivitySnapshot {
  const payload = read("inactivity.json");
  assert.ok(isInactivitySnapshot(payload));
  return payload;
}

function labour(): ComeVaSnapshot["labour"] {
  const payload = read("come-va.json");
  assert.ok(isComeVaSnapshot(payload));
  return payload.labour;
}

const CODES = ["TRAIN", "FAM_RESP", "RET", "SEEK", "AVAIL", "OTH_REAS"] as const;
// Donne 10, 20… 60 e uomini 1, 2… 6: il totale è 231.
function reasonsCsv(total = 231, skip = ""): string {
  const row = (sex: string, reason: string, value: number): string => `F,Q,${sex},${reason},2021-Q1,${String(value)}`;
  return [
    "DATAFLOW,FREQ,SEX,INACTIVITY_REASON,TIME_PERIOD,OBS_VALUE",
    ...CODES.flatMap((code, index) => (code === skip ? [] : [row("2", code, (index + 1) * 10), row("1", code, index + 1)])),
    row("9", "ALL", total)
  ].join("\n");
}
const RATE_CSV = "DATAFLOW,LAST UPDATE,freq,sex,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG\nX,10/12/26 23:00:00,Q,T,IT,2021-Q1,10.1,";

void test("inattivi: i motivi si leggono per nome, e fanno il totale pubblicato", () => {
  const data = buildInactivity(reasonsCsv(), RATE_CSV, "2026-12-22T00:00:00.000Z");
  const [first] = data.quarters;
  assert.deepEqual(first?.women, { study: 10, family: 20, retired: 30, waiting: 40, discouraged: 50, other: 60 });
  assert.equal(first.men.other, 6);
  assert.deepEqual(data.unemployment, { "2021-Q1": 10.1 });
  assert.throws(() => readReasons(reasonsCsv(300)), /non fanno il totale/);
  assert.throws(() => readReasons(reasonsCsv(231, "RET")), /Manca RET/);
});

void test("inattivi: solo host ufficiali, e una fonte che non risponde ferma lo script", async () => {
  assert.equal(officialIstatUrl(REASONS_URL).hostname, "esploradati.istat.it");
  assert.equal(new URL(RATE_URL).hostname, "ec.europa.eu");
  assert.throws(() => officialIstatUrl("https://esploradati.istat.it.example.com/SDMXWS/rest/data/x"), OfficialHostError);
  assert.throws(() => officialIstatUrl("http://esploradati.istat.it/SDMXWS/rest/data/x"), OfficialHostError);
  let calls = 0;
  const fetchImpl: typeof fetch = () => {
    calls += 1;
    return Promise.resolve(new Response("errore", { status: 500 }));
  };
  await assert.rejects(syncInactivity({ fetchImpl, retryMs: 0, output: "/nonexistent/inactivity.json" }), SourceUnavailableError);
  assert.ok(calls >= 3, "riprova prima di arrendersi");
});

void test("inattivi: lo snapshot pubblicato è valido e la pagina ne dice le quote giuste", () => {
  const data = published();
  validateInactivity(data);
  const work = labour();
  const figures = must(inactivityFigures(work, data), "cifre");
  const pageQuarter = must(work.quarters[latestCommon(work)], "trimestre");
  assert.ok(figures.quarter <= pageQuarter);
  const row = must(
    data.quarters.find(item => item.quarter === figures.quarter),
    "riga"
  );
  const total = INACTIVITY_REASONS.reduce((sum, reason) => sum + row.women[reason] + row.men[reason], 0);
  for (const item of figures.reasons) assert.ok(Math.abs(item.all - ((row.women[item.reason] + row.men[item.reason]) / total) * 100) < 1e-9, item.reason);
  assert.equal(figures.reasons.at(-1)?.reason, "other");
  const ranked = figures.reasons.slice(0, -1).map(item => item.all);
  assert.deepEqual(
    ranked,
    [...ranked].sort((a, b) => b - a)
  );
  const widths = must(inactivityWidths(work, data), "larghezze");
  assert.equal(widths["labour-reason-bar-1"], "100%");
  for (const [t, locale] of [
    [translator({}), "it-IT"],
    [translator(EN), "en-GB"]
  ] as const) {
    const texts = must(inactivityTexts(t, locale, work, data), "scritte");
    assert.equal(texts["labour-reason-value-1"], new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ranked[0] ?? 0));
    assert.match(must(texts["labour-groups-rate-note"], "tasso"), /conta solo chi lavora o cerca lavoro|counts only people working or seeking work/);
  }
});

void test("inattivi: senza il tasso del trimestre la nota non ne inventa uno, e i trimestri più nuovi della pagina non si usano", () => {
  const data = published();
  const work = labour();
  const texts = must(inactivityTexts(translator({}), "it-IT", work, { ...data, unemployment: {} }), "scritte");
  assert.equal(texts["labour-groups-rate-note"], "Il tasso di disoccupazione è un altro numero: conta solo chi lavora o cerca lavoro.");
  const [first] = data.quarters;
  const older = must(inactivityFigures(work, { ...data, quarters: [must(first, "primo trimestre")] }), "cifre");
  assert.equal(older.quarter, "2021-Q1");
  assert.equal(inactivityFigures(work, { ...data, quarters: [{ ...must(first, "primo trimestre"), quarter: "2099-Q1" }] }), null);
});
