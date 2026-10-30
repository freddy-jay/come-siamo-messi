import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEAD_CLASSES, withLeads } from "../scripts/build-leads.ts";
import {
  EU,
  ITALY,
  RECOVERY_BASE,
  SHOWN_COUNTRIES,
  change,
  commonRange,
  countryRanking,
  governmentChanges,
  growthTables,
  growthWidths,
  growthClasses,
  growthTexts,
  ordinal,
  pairGrowth,
  quarterBefore,
  recovery,
  recoveryFigures,
  shownCountries
} from "../src/site/growth-model.ts";
import { halfWidths, symmetricLimit } from "../src/site/answer-bars.ts";
import { quarterPeriod } from "../src/site/come-va-model.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isComeVaSnapshot, type ComeVaSnapshot } from "../src/site/types.ts";

// /crescita sul modello A2 (consegna in docs/design/developer-handoff, «Crescita»): ogni cifra della
// pagina esce da src/site/growth-model.ts sullo snapshot come-va.json. Qui i conti si rifanno a mano
// sullo snapshot, e i casi limite (serie che non torna, valori nulli, scala simmetrica) su serie finte.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<ComeVaSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(parsed), "come-va.json nella forma del tipo");
  return parsed;
}

const series = (data: ComeVaSnapshot, geo: string): readonly (number | null)[] => must(data.gdp.series[geo], `serie ${geo}`);

void test("Domanda 1: Italia e UE-27 sugli stessi trimestri, la variazione è ultimo diviso primo meno uno", async () => {
  const data = await snapshot();
  const pair = must(pairGrowth(data), "confronto Italia-UE-27");
  const italy = series(data, ITALY);
  const eu = series(data, EU);
  // Il tratto è quello che hanno tutti e due: nessun trimestre dell'uno senza l'altro.
  assert.ok(italy[pair.range.start] != null && eu[pair.range.start] != null);
  assert.ok(italy[pair.range.end] != null && eu[pair.range.end] != null);
  for (let index = pair.range.end + 1; index < data.gdp.quarters.length; index += 1) assert.ok(italy[index] == null || eu[index] == null);
  const manual = (must(italy[pair.range.end], "fine") / must(italy[pair.range.start], "inizio") - 1) * 100;
  assert.ok(Math.abs(pair.italy - manual) < 1e-9);
  assert.equal(change([null, 2], 0, 1), null, "un buco non diventa zero");
  assert.equal(change([0, 2], 0, 1), null, "nessuna variazione su una base non positiva");
  assert.deepEqual(commonRange({ ...data, gdp: { quarters: ["a", "b", "c"], series: { IT: [null, 1, 2], EU27_2020: [1, 2, null] } } }, [ITALY, EU]), null);
});

void test("Domanda 2: il ritorno al livello del T1 2008 viene dai punti veri, non da un'interpolazione", async () => {
  const data = await snapshot();
  const figures = must(recoveryFigures(data), "ritorno al 2008");
  const italy = series(data, ITALY);
  const base = data.gdp.quarters.indexOf(RECOVERY_BASE);
  assert.equal(figures.base, base);
  const back = figures.italy.kind === "recovered" ? figures.italy.index : -1;
  assert.ok(back > base, "con lo snapshot di oggi il PIL italiano è tornato sopra il livello del T1 2008");
  const level = must(italy[base], "livello base");
  assert.ok(must(italy[back], "trimestre del ritorno") > level, "il trimestre del ritorno è sopra il livello");
  // Dopo il T1 2008 la serie è scesa sotto, e nessun trimestre prima del ritorno era già tornato sopra.
  for (let index = base + 1; index < back; index += 1) assert.ok(must(italy[index], "trimestre") <= level);
  assert.ok(italy.slice(base + 1, back).some(value => value !== null && value < level));
  // Le tre forme del ritorno, su serie finte.
  assert.deepEqual(recovery([100, 90, 99, 101, 95], 0), { kind: "recovered", index: 3 });
  assert.deepEqual(recovery([100, 90, null, 99], 0), { kind: "below" });
  assert.deepEqual(recovery([100, 101, 102], 0), { kind: "neverBelow" });
});

void test("Domanda 3: i 27 paesi sugli stessi trimestri, l'UE-27 fuori classifica, otto nella prima vista", async () => {
  const data = await snapshot();
  const ranking = must(countryRanking(data), "classifica dei paesi");
  assert.equal(ranking.rows.length, 27);
  assert.ok(!ranking.rows.some(row => row.geo === EU || row.geo === "EA21"), "nessun aggregato in classifica");
  for (let index = 1; index < ranking.rows.length; index += 1)
    assert.ok(must(ranking.rows[index - 1], "riga").value >= must(ranking.rows[index], "riga").value, "dalla crescita più alta");
  assert.equal(must(ranking.rows[ranking.italyRank - 1], "riga dell'Italia").geo, ITALY);
  const shown = shownCountries(ranking);
  assert.equal(shown.rows.length, SHOWN_COUNTRIES);
  assert.ok(
    shown.rows.some(row => row.geo === ITALY),
    "l'Italia c'è sempre nella prima vista"
  );
  // Un'Italia in testa: la prima vista tiene i sette più bassi e l'Italia, e lo dice.
  const top = { ...ranking, rows: [...ranking.rows].sort((a, b) => (a.geo === ITALY ? -1 : b.geo === ITALY ? 1 : b.value - a.value)), italyRank: 1 };
  const moved = shownCountries(top);
  assert.equal(moved.bottom, false);
  assert.equal(moved.rows.at(-1)?.geo, ITALY);
  const tables = must(growthTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.countries.rows.length, 27, "la tabella ha sempre tutti i paesi");
  assert.equal(tables.recovery.rows.length, data.gdp.quarters.length, "la tabella del grafico ha tutti i trimestri");
});

void test("Domanda 4: dodici periodi in ordine di tempo, durata dalle date, trimestri conclusi, scala comune", async () => {
  const data = await snapshot();
  const changes = governmentChanges(data);
  assert.equal(changes.length, data.governments.length);
  const periods = data.gdp.quarters.map(quarterPeriod);
  changes.forEach((item, index) => {
    assert.equal(item.government, data.governments[index], "in ordine di tempo, come la cronologia");
    // Il trimestre di partenza è concluso prima dell'insediamento, e il successivo no.
    const start = Date.parse(`${item.government.start}T00:00:00Z`);
    assert.ok(must(periods[item.from], "trimestre di partenza").end <= start);
    assert.ok((periods[item.from + 1]?.end ?? Infinity) > start);
    assert.equal(item.partial, item.government.end === null);
  });
  const current = must(changes.at(-1), "governo in carica");
  assert.equal(current.partial, true);
  assert.equal(current.to, must(pairGrowth(data), "confronto").range.end, "il periodo in carica arriva all'ultimo trimestre comune");
  // Nessuna annualizzazione: la variazione è quella fra i due trimestri, qualunque sia la durata.
  for (const item of changes) {
    const manual = (must(series(data, ITALY)[item.to], "fine") / must(series(data, ITALY)[item.from], "inizio") - 1) * 100;
    assert.ok(Math.abs((item.italy ?? NaN) - manual) < 1e-9, item.government.name);
  }
  // La durata (date ufficiali) è distinta dal tratto statistico (trimestri): 2001-06-11 → 2005-04-23.
  assert.equal(quarterBefore(periods, Date.parse("2001-06-11T00:00:00Z")), data.gdp.quarters.indexOf("2001-Q1"));
  assert.equal(must(changes[0], "primo governo").months, 46);
  const limit = symmetricLimit(changes.flatMap(item => [item.italy ?? 0, item.eu ?? 0]));
  for (const item of changes) for (const value of [item.italy, item.eu]) assert.ok(Math.abs(value ?? 0) <= limit, "nessun valore fuori scala");
});

void test("la scala simmetrica e le mezze barre: passi 1, 2, 5, zero vero, null senza barra", () => {
  assert.equal(symmetricLimit([11.3, -6]), 15);
  assert.equal(symmetricLimit([2.4]), 3);
  assert.equal(symmetricLimit([0, 0]), 1);
  assert.deepEqual(halfWidths(-7.5, 15), { negative: 50, positive: 0 });
  assert.deepEqual(halfWidths(15, 15), { negative: 0, positive: 100 });
  assert.deepEqual(halfWidths(0, 15), { negative: 0, positive: 0 });
  assert.deepEqual(halfWidths(null, 15), { negative: 0, positive: 0 });
  assert.equal(ordinal("it-IT", 27), "27ª");
  assert.deepEqual(
    [1, 2, 3, 4, 11, 12, 13, 21, 22, 27].map(rank => ordinal("en-GB", rank)),
    ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "27th"]
  );
});

void test("le frasi non danno cause e chiamano calcolo del portale le variazioni", async () => {
  const data = await snapshot();
  for (const [t, locale] of [
    [italian, "it-IT"],
    [english, "en-GB"]
  ] as const) {
    const texts = must(growthTexts(t, locale, data), `scritte ${locale}`);
    const all = Object.values(texts).join(" ");
    assert.doesNotMatch(all, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(all, /annu[ao]|l’anno|per year|a year/i, "nessuna variazione annualizzata");
  }
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts["growth-pair-note"], "nota"), /calcolo del portale/);
  assert.match(must(texts["growth-lead"], "frase"), /prodotto interno lordo \(PIL\)/);
});

// La pagina: l'h1 è la domanda del menu, quattro domande numerate, una riga per ogni paese e per
// ogni governo dello snapshot (un governo nuovo nella cronologia vuol dire una scheda nuova nell'HTML).
void test("la pagina /crescita apre con la risposta e ha una riga per ogni paese e ogni governo", async () => {
  const data = await snapshot();
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const entry = nav.indexOf('href: "/crescita",');
  const question = must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], "domanda di /crescita");
  for (const [page, title] of [
    ["../public/crescita.html", question],
    ["../public/en/crescita.html", must(EN[question], "traduzione della domanda")]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>((?:[^<]|<br>)*)<\/h1>/.exec(html)?.[1]?.replaceAll("<br>", " "), title, `${page}: l'h1 è la domanda del menu`);
    assert.match(html, /<b id="crescita-intro-answer" data-lead="growth-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta già nell'HTML`);
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 4, `${page}: quattro domande numerate`);
    const order = ["crescita-intro-answer", "italia-ue", "recupero-2008", "paesi", "governi"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1) && order.every((at, index) => index === 0 || at > (order[index - 1] ?? 0)), `${page}: domande in ordine`);
    assert.equal((html.match(/data-lead="growth-low-\d+-name"/g) ?? []).length, SHOWN_COUNTRIES, `${page}: otto paesi nella prima vista`);
    assert.equal((html.match(/data-lead="growth-all-\d+-name"/g) ?? []).length, must(countryRanking(data), "classifica").rows.length, `${page}: tutti i paesi`);
    assert.equal((html.match(/data-lead="growth-gov-\d+-name"/g) ?? []).length, data.governments.length, `${page}: una scheda per governo`);
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura (nessun salto della serie in primo piano)`);
    for (const kind of ["recovery", "countries", "governments"]) assert.match(html, new RegExp(`data-growth-table="${kind}"`), `${page}: la tabella ${kind}`);
  }
});

// Le classi delle barre dei paesi: l'Italia in primario, ovunque stia in classifica. Lo script le
// scrive come le larghezze, e una classe scritta a mano torna quella dello snapshot.
void test("la classe della barra dell'Italia segue lo snapshot, in italiano e in inglese", async () => {
  assert.ok(Object.keys(LEAD_CLASSES).length >= SHOWN_COUNTRIES + 27);
  for (const [page, lang] of [
    ["../public/crescita.html", "it"],
    ["../public/en/crescita.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    for (const name of Object.keys(LEAD_CLASSES).filter(key => key.startsWith("growth-")))
      assert.ok(html.includes(`data-lead-class="${name}" class="`), `${page}: ${name}`);
    assert.match(html, /data-lead-class="growth-low-1" class="bar-row-bar is-answer"/, `${page}: l'Italia, la più bassa, in primario`);
    const stale = html.replace('data-lead-class="growth-low-1" class="bar-row-bar is-answer"', 'data-lead-class="growth-low-1" class="bar-row-bar is-context"');
    assert.notEqual(stale, html);
    assert.equal(withLeads(stale, lang), html);
    assert.throws(() => withLeads(html.replace('data-lead-class="growth-low-1"', 'data-lead-class="senza-voce"'), lang), /senza voce in LEAD_CLASSES/);
  }
});

void test("crescita: scale e barre mantengono variazioni negative, positive e nulle", async () => {
  const data = await snapshot();
  const range = must(pairGrowth(data), "periodo").range;
  const changing = (end: number): readonly (number | null)[] =>
    series(data, ITALY).map((value, index) => (index === range.start ? 100 : index === range.end ? end : value));
  const mixed = { ...data, gdp: { ...data.gdp, series: { ...data.gdp.series, IT: changing(80), EU27_2020: changing(120) } } };
  const widths = must(growthWidths(mixed), "larghezze");
  assert.equal(widths["growth-pair-1"], "50%", "il calo occupa metà scala, non zero");
  assert.equal(widths["growth-pair-1-offset"], "0%");
  assert.equal(widths["growth-pair-2"], "50%");
  assert.equal(widths["growth-pair-2-offset"], "50%", "la crescita parte dallo zero al centro");
  const texts = must(growthTexts(italian, "it-IT", mixed), "testi");
  assert.equal(texts["growth-pair-scale-low"], "−20%");
  assert.equal(texts["growth-pair-scale-high"], "20%");
  assert.match(must(growthClasses(mixed)?.["growth-pair-track"], "classe"), /signed-comparison-track/);
  for (const group of ["low", "all"]) {
    assert.ok(Number.parseFloat(must(widths[`growth-${group}-1`], "barra del calo")) > 0);
    assert.match(must(texts[`growth-${group}-scale-low`], "scala negativa"), /^−/);
  }
  const zero = { ...data, gdp: { ...data.gdp, series: { ...data.gdp.series, IT: changing(100), EU27_2020: changing(100) } } };
  assert.equal(growthWidths(zero)?.["growth-pair-1"], "0%");
  assert.equal(growthWidths(zero)?.["growth-pair-1-offset"], "0%");
  assert.equal(growthTexts(italian, "it-IT", zero)?.["growth-pair-scale-high"], "1%");
  assert.doesNotMatch(must(growthClasses(zero)?.["growth-pair-track"], "classe"), /signed-comparison-track/);
});
