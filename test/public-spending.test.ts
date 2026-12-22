import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildPublicSpending, syncPublicSpending, validatePublicSpending } from "../scripts/sync-public-spending.ts";
import { must } from "../src/site/errors.ts";
import { translator } from "../src/site/leads.ts";
import { spendingSplit, spendingTexts, spendingWidths } from "../src/site/public-spending-model.ts";
import { isPublicSpendingSnapshot, type PublicSpendingSnapshot, type SpendingSeries } from "../src/site/types.ts";

const HEADER = "DATAFLOW,LAST UPDATE,freq,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const EU = "EU27_2020";
// Un valore per l'Italia e uno per l'UE nel 2024; gli interessi hanno già anche il 2025.
const csv = (italy: number, eu: number, extra: readonly string[] = []): string =>
  [
    HEADER,
    `ESTAT:X(1.0),21/10/26 11:00:00,A,MIO_EUR,IT,2024,${String(italy)},,`,
    `ESTAT:X(1.0),21/10/26 11:00:00,A,MIO_EUR,${EU},2024,${String(eu)},,`,
    ...extra
  ].join("\n");
const input = (changes: Partial<Record<SpendingSeries, string>> = {}): Record<SpendingSeries, string> => ({
  total: csv(1000, 5000),
  oldAge: csv(300, 1000),
  survivors: csv(33, 100),
  health: csv(130, 750),
  school: csv(80, 480),
  interest: csv(77, 190, ["ESTAT:X(1.0),21/10/26 11:00:00,A,MIO_EUR,IT,2025,80,,"]),
  ...changes
});

function published(): PublicSpendingSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/public-spending.json", import.meta.url), "utf8"));
  assert.ok(isPublicSpendingSnapshot(payload));
  return payload;
}

void test("spesa pubblica: l'ultimo anno che hanno tutte le voci, e le parti stampate sommano a 100", () => {
  const split = must(spendingSplit(buildPublicSpending(input(), "2026-12-22T00:00:00.000Z")), "la spesa per voce");
  assert.equal(split.year, 2024);
  assert.deepEqual(split.italy, { pensions: 33.3, health: 13, school: 8, interest: 7.7, rest: 38 });
  assert.deepEqual(split.eu, { pensions: 22, health: 15, school: 9.6, interest: 3.8, rest: 49.6 });
  const texts = spendingTexts(translator({}), "it-IT", split, 1000);
  assert.equal(texts["italy-split-value"], "33,3\u00a0€");
  assert.equal(texts["italy-split-context"], "Gli interessi sul debito sono 7,7\u00a0€ su 100: 0,1\u00a0miliardi\u00a0€, cioè 77.000\u00a0€ per abitante.");
  assert.equal(spendingWidths(split)["italy-split-rest-eu"], "99.2%");
});

void test("spesa pubblica: voci oltre il totale, valori non positivi o nessun anno comune fermano lo snapshot", () => {
  const build = (changes: Partial<Record<SpendingSeries, string>>) => () => buildPublicSpending(input(changes), "2026-12-22T00:00:00.000Z");
  assert.throws(build({ total: csv(600, 5000) }), /superano il totale/);
  assert.throws(build({ health: csv(0, 750) }), /non positivo/);
  assert.throws(build({ school: [HEADER, "ESTAT:X(1.0),21/10/26 11:00:00,A,MIO_EUR,IT,2023,80,,"].join("\n") }), /Nessun anno/);
});

void test("spesa pubblica: la sincronizzazione chiede solo l'API di Eurostat e una risposta non valida non scrive", async () => {
  const hosts: string[] = [];
  const fetchImpl: typeof fetch = request => {
    hosts.push(new URL(request instanceof Request ? request.url : request).hostname);
    return Promise.resolve(new Response(HEADER));
  };
  await assert.rejects(syncPublicSpending(fetchImpl, "/nonexistent/public-spending.json"));
  assert.deepEqual(new Set(hosts), new Set(["ec.europa.eu"]));
});

void test("spesa pubblica: lo snapshot pubblicato è valido", () => {
  const data = published();
  validatePublicSpending(data);
  for (const { apiUrl } of data.source.datasets) assert.equal(new URL(apiUrl).hostname, "ec.europa.eu");
});
