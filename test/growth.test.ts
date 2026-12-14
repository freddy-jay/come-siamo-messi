import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEAD_CLASSES, withLeads } from "../scripts/build-leads.ts";
import {
  EU,
  ITALY,
  RECOVERY_BASE,
  change,
  commonRange,
  countryRanking,
  governmentChanges,
  growthTables,
  growthWidths,
  growthClasses,
  growthTexts,
  pairGrowth,
  quarterBefore,
  recovery,
  recoveryFigures,
  recoveryRuns,
  recoveryScale,
  recoverySeries
} from "../src/site/growth-model.ts";
import { rankPlace, roundedLimit } from "../src/site/answer-bars.ts";
import { rankBarClass, rankBars } from "../src/site/rank-bars.ts";
import { scaleBarWidth } from "../src/site/scale-bars.ts";
import { quarterPeriod } from "../src/site/come-va-model.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isComeVaSnapshot, type ComeVaSnapshot } from "../src/site/types.ts";

// /crescita su «Il dato parla da sé» (13 dicembre 2026): ogni cifra, larghezza e classe della pagina esce
// da src/site/growth-model.ts sullo snapshot come-va.json. Qui i conti si rifanno a mano sullo snapshot, e
// i casi limite (serie che non torna, valori nulli, un calo, nessuna eccezione fra i governi) su serie finte.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<ComeVaSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(parsed), "come-va.json nella forma del tipo");
  return parsed;
}

const series = (data: ComeVaSnapshot, geo: string): readonly (number | null)[] => must(data.gdp.series[geo], `serie ${geo}`);

// Lo snapshot con una serie del PIL sostituita.
const withSeries = (data: ComeVaSnapshot, replaced: Readonly<Record<string, readonly (number | null)[]>>): ComeVaSnapshot => ({
  ...data,
  gdp: { ...data.gdp, series: { ...data.gdp.series, ...replaced } }
});

const lowerThanEu = (item: { readonly italy: number | null; readonly eu: number | null }): boolean =>
  item.italy !== null && item.eu !== null && item.italy < item.eu;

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

void test("Domanda 1: due barre da zero sulla stessa scala, lunghe quanto le due crescite", async () => {
  const data = await snapshot();
  const pair = must(pairGrowth(data), "confronto");
  const widths = must(growthWidths(data), "larghezze");
  const classes = must(growthClasses(data), "classi");
  const texts = must(growthTexts(italian, "it-IT", data), "testi");
  // La scala va da zero alla cifra tonda che contiene la crescita più alta, scritta in fondo con la sua metà.
  const limit = roundedLimit([pair.italy, pair.eu]);
  assert.equal(texts["growth-pair-scale-high"], `${String(limit)}%`);
  assert.equal(texts["growth-pair-scale-mid"], String(limit / 2).replace(".", ","));
  assert.equal(widths["growth-pair-1-fill"], scaleBarWidth(pair.italy, limit));
  assert.equal(widths["growth-pair-2-fill"], scaleBarWidth(pair.eu, limit));
  assert.deepEqual([classes["growth-pair-1-block"], classes["growth-pair-2-block"]], ["scale-bar is-answer", "scale-bar"]);
  assert.equal(texts["growth-pair-missing"], "");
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

void test("Domanda 2: due strisce piene fino al trimestre del ritorno, con la durata e una scala di anni", async () => {
  const data = await snapshot();
  const figures = must(recoveryFigures(data), "ritorno al 2008");
  const versus = must(recoverySeries(data), "serie rispetto al 2008");
  const widths = must(growthWidths(data), "larghezze");
  const classes = must(growthClasses(data), "classi");
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  const total = versus.quarters.length;
  assert.equal(versus.quarters[0], RECOVERY_BASE, "la striscia comincia dal trimestre di confronto");
  assert.equal(versus.italy[0], 0, "nel trimestre di confronto la differenza è zero");
  const percent = (part: number): string => `${String(Math.round((part / total) * 10000) / 100)}%`;
  for (const [key, found] of [
    ["it", figures.italy],
    ["eu", figures.eu]
  ] as const) {
    assert.equal(found.kind, "recovered", `${key}: con lo snapshot di oggi è tornata sopra`);
    const quarters = found.index - figures.base;
    assert.equal(widths[`growth-recovery-${key}-fill`], percent(quarters), `${key}: piena fino al trimestre del ritorno`);
    const end = quarters > total / 2;
    assert.equal(widths[`growth-recovery-${key}-mark-offset`], percent(end ? total - quarters : quarters));
    assert.equal(classes[`growth-recovery-${key}-mark`], `time-strip-mark${end ? " is-end" : ""}`, "la data non esce dalla scheda");
    // La durata è la distanza fra i due trimestri, in anni e mesi interi.
    const years = Math.floor(quarters / 4);
    const months = (quarters % 4) * 3;
    const written = must(texts[`growth-recovery-${key}-span`], "durata");
    assert.ok(written.startsWith(`${String(years)}\u00a0ann`), written);
    if (months > 0) assert.ok(written.endsWith(` e ${String(months)}\u00a0mesi`), written);
  }
  // I tratti sotto e sopra, su una serie finta: un trimestre senza dato non è «sotto».
  assert.deepEqual(recoveryRuns([0, -1, -2, null, 1, -1]), [
    { below: false, quarters: 1 },
    { below: true, quarters: 2 },
    { below: false, quarters: 2 },
    { below: true, quarters: 1 }
  ]);
  // Una serie che non è ancora tornata: tutta la striscia piena, nessuna data sotto, e la scheda lo dice.
  const level = must(series(data, ITALY)[figures.base], "livello base");
  const low = withSeries(data, { IT: series(data, ITALY).map((value, index) => (index > figures.base && value !== null ? level - 1 : value)) });
  assert.equal(growthWidths(low)?.["growth-recovery-it-fill"], "100%");
  assert.ok(must(growthClasses(low)?.["growth-recovery-it-mark"], "classe").endsWith(" is-empty"));
  assert.equal(growthTexts(italian, "it-IT", low)?.["growth-recovery-value"], "Non ancora tornata");
  assert.equal(growthTexts(italian, "it-IT", low)?.["growth-recovery-it-span"], "");
});

void test("Domanda 2: la scala sotto le strisce ha tre anni dove cominciano e l'anno dell'ultimo trimestre", async () => {
  const data = await snapshot();
  const versus = must(recoverySeries(data), "serie rispetto al 2008");
  const widths = must(growthWidths(data), "larghezze");
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  const total = versus.quarters.length;
  const percent = (part: number): string => `${String(Math.round((part / total) * 10000) / 100)}%`;
  const scale = must(recoveryScale(versus.quarters), "scala");
  const [first, second, third] = scale.ticks;
  assert.ok(first !== undefined && second !== undefined && third !== undefined && scale.ticks.length === 3);
  assert.equal(first.year, RECOVERY_BASE.slice(0, 4));
  for (const tick of scale.ticks) assert.equal(versus.quarters[tick.at], `${tick.year}-Q1`, "ogni anno sta dove comincia");
  assert.equal(second.at - first.at, third.at - second.at, "a passo uguale");
  assert.equal(scale.end, must(versus.quarters.at(-1), "ultimo trimestre").slice(0, 4));
  assert.equal(texts["growth-recovery-tick-1-label"], first.year);
  assert.equal(texts["growth-recovery-tick-3-label"], third.year);
  assert.equal(texts["growth-recovery-end"], scale.end);
  assert.equal(widths["growth-recovery-tick-1"], percent(second.at));
  assert.equal(widths["growth-recovery-tick-2"], percent(third.at - second.at));
  const fake = ["2008", "2009", "2010", "2011"].flatMap(year => ["Q1", "Q2", "Q3", "Q4"].map(quarter => `${year}-${quarter}`)).slice(0, 14);
  assert.deepEqual(recoveryScale(fake), {
    ticks: [
      { year: "2008", at: 0 },
      { year: "2009", at: 4 },
      { year: "2010", at: 8 }
    ],
    end: "2011",
    total: 14
  });
  assert.equal(recoveryScale(fake.slice(0, 6)), null, "troppi pochi anni per una scala");
});

void test("Domanda 3: i 27 paesi sugli stessi trimestri, l'UE-27 fuori classifica, una riga con il nome per paese", async () => {
  const data = await snapshot();
  const ranking = must(countryRanking(data), "classifica dei paesi");
  assert.equal(ranking.rows.length, 27);
  assert.ok(!ranking.rows.some(row => row.geo === EU || row.geo === "EA21"), "nessun aggregato in classifica");
  for (let index = 1; index < ranking.rows.length; index += 1)
    assert.ok(must(ranking.rows[index - 1], "riga").value >= must(ranking.rows[index], "riga").value, "dalla crescita più alta");
  assert.equal(must(ranking.rows[ranking.italyRank - 1], "riga dell'Italia").geo, ITALY);
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  const classes = must(growthClasses(data), "classi");
  const widths = must(growthWidths(data), "larghezze");
  assert.equal(texts["growth-rank-value"], `${String(ranking.italyRank)}º su 27`);
  const bars = must(rankBars(ranking.rows.map(row => row.value)), "barre");
  ranking.rows.forEach((row, index) => {
    const n = String(index + 1);
    assert.equal(classes[`growth-rank-row-${n}`], rankBarClass(row.value, row.geo === ITALY), "solo l'Italia in primario");
    assert.ok(must(texts[`growth-rank-name-${n}`], "nome").length > 0, "ogni paese ha il suo nome");
    assert.equal(texts[`growth-rank-value-${n}`]?.endsWith("%"), true, "ogni paese ha la sua cifra");
    assert.equal(widths[`growth-rank-bar-${n}`], `${String(must(bars.rows[index], "barra").width)}%`, "barre sulla stessa scala, da zero");
  });
  assert.equal(widths["growth-rank-zero"], "0%", "con crescite tutte positive lo zero è il bordo sinistro");
  const reference = Number.parseFloat(must(widths["growth-rank-ref"], "linea dell'UE"));
  assert.ok(reference > 0 && reference < 100, "la linea dell'UE dentro la scala dei paesi");
  const tables = must(growthTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.countries.rows.length, 27, "la tabella ha sempre tutti i paesi");
  assert.equal(
    tables.recovery.rows.length,
    data.gdp.quarters.length - data.gdp.quarters.indexOf(RECOVERY_BASE),
    "la tabella delle strisce parte dal trimestre di confronto"
  );
});

void test("Domanda 4: i periodi in ordine di tempo, durata dalle date, trimestri conclusi", async () => {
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
});

void test("Domanda 4: un quadratino per periodo, in primario dove l'Italia è cresciuta meno dell'UE", async () => {
  const data = await snapshot();
  const changes = governmentChanges(data);
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  const classes = must(growthClasses(data), "classi");
  const widths = must(growthWidths(data), "larghezze");
  const lower = changes.filter(lowerThanEu);
  const others = changes.flatMap((item, index) => (lowerThanEu(item) ? [] : [index]));
  assert.equal(texts["growth-gov-value"], `${String(lower.length)} su ${String(changes.length)}`, "il numero grande conta i quadratini in primario");
  changes.forEach((item, index) => {
    const picked = others[0] === index ? " is-pick" : "";
    assert.equal(classes[`growth-gov-cell-${String(index + 1)}`], `rank-cell${lowerThanEu(item) ? " is-answer" : ""}${picked}`, item.government.name);
  });
  assert.equal(texts["growth-gov-first-name"], must(changes[0], "primo").government.name);
  assert.equal(texts["growth-gov-last-name"], must(changes.at(-1), "ultimo").government.name);
  assert.ok(must(texts["growth-gov-last-years"], "anni").endsWith(", governo attuale"), "il periodo in corso è detto");
  // Con lo snapshot di oggi l'eccezione è una sola e ha il suo nome sotto il suo quadratino.
  assert.equal(others.length, 1);
  const pick = must(others[0], "eccezione");
  const place = rankPlace(pick, changes.length);
  assert.equal(texts["growth-gov-pick-name"], must(changes[pick], "eccezione").government.name);
  assert.equal(widths["growth-gov-pick-offset"], `${String(place.offset)}%`);
  assert.equal(classes["growth-gov-pick"], `rank-strip-pick${place.end ? " is-end" : ""}`);
  // Nessuna eccezione (l'Italia perde il 2% a trimestre): nessun nome sotto la fila, e la nota lo dice.
  const eu = series(data, EU);
  const steep = withSeries(data, { IT: series(data, ITALY).map((value, index) => (value === null ? null : value * 0.98 ** index)) });
  assert.ok(must(growthClasses(steep)?.["growth-gov-pick"], "classe").endsWith(" is-empty"));
  assert.equal(growthTexts(italian, "it-IT", steep)?.["growth-gov-value"], `${String(changes.length)} su ${String(changes.length)}`);
  assert.equal(growthTexts(italian, "it-IT", steep)?.["growth-gov-note"], "In tutti i periodi l’Italia è cresciuta meno.");
  // Un dato che manca non è né meno né più: quadratino tratteggiato, fuori dal conto.
  const from = must(changes[0], "primo").from;
  const holed = withSeries(data, { EU27_2020: eu.map((value, index) => (index === from ? null : value)) });
  const missing = governmentChanges(holed).findIndex(item => item.eu === null);
  assert.ok(missing >= 0, "il periodo che parte dal trimestre tolto resta senza dato");
  assert.match(must(growthClasses(holed)?.[`growth-gov-cell-${String(missing + 1)}`], "classe"), /^rank-cell is-missing/);
  assert.equal(growthTexts(italian, "it-IT", holed)?.["growth-gov-value"]?.endsWith(` su ${String(changes.length - 1)}`), true);
});

void test("le frasi non danno cause, non annualizzano e dicono il PIL con parole di tutti i giorni", async () => {
  const data = await snapshot();
  for (const [t, locale] of [
    [italian, "it-IT"],
    [english, "en-GB"]
  ] as const) {
    const texts = must(growthTexts(t, locale, data), `scritte ${locale}`);
    const all = Object.values(texts).join(" ");
    assert.doesNotMatch(all, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(all, /annualizzat|all’anno|in media|annualis|per year|on average/i, "nessuna variazione annualizzata");
  }
  const texts = must(growthTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts["growth-lead"], "frase"), /quello che l’Italia produce in un anno \(il PIL\)/);
  assert.match(must(texts["growth-lead"], "frase"), /tolti gli aumenti dei prezzi/);
});

// La pagina: l'h1 è la domanda del menu, quattro domande numerate, un quadratino per ogni paese e per
// ogni governo dello snapshot (un governo nuovo nella cronologia vuol dire un quadratino nuovo nell'HTML).
void test("la pagina /crescita apre con la risposta e ha una riga per ogni paese e un quadratino per ogni governo", async () => {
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
    assert.equal(
      (html.match(/data-lead-class="growth-rank-row-\d+"/g) ?? []).length,
      must(countryRanking(data), "classifica").rows.length,
      `${page}: una riga con il nome per paese`
    );
    assert.equal((html.match(/data-lead-class="growth-gov-cell-\d+"/g) ?? []).length, data.governments.length, `${page}: un quadratino per periodo di governo`);
    assert.equal((html.match(/class="time-strip(?: is-answer)?"/g) ?? []).length, 2, `${page}: due strisce, Italia e UE`);
    assert.equal((html.match(/ data-reveal/g) ?? []).length, 4, `${page}: un disegno per domanda, che entra allo scorrere`);
    assert.doesNotMatch(
      html,
      /data-growth-chart|class="bar-row|class="callout/,
      `${page}: nessun grafico ECharts, nessuna riga a barre, nessun riquadro sotto i disegni`
    );
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura (nessun salto della serie in primo piano)`);
    for (const kind of ["recovery", "countries", "governments"]) assert.match(html, new RegExp(`data-growth-table="${kind}"`), `${page}: la tabella ${kind}`);
  }
});

// Le classi che vengono dai dati (il quadratino dell'Italia, quelli dei governi, da che parte sta un
// nome): lo script le scrive come le larghezze, e una classe scritta a mano torna quella dello snapshot.
void test("le classi dei quadratini seguono lo snapshot, in italiano e in inglese", async () => {
  const data = await snapshot();
  const expected = must(growthClasses(data), "classi");
  for (const name of Object.keys(expected)) assert.ok(name in LEAD_CLASSES, `${name} in LEAD_CLASSES`);
  const right = `data-lead-class="growth-gov-cell-1" class="${must(expected["growth-gov-cell-1"], "primo governo")}"`;
  for (const [page, lang] of [
    ["../public/crescita.html", "it"],
    ["../public/en/crescita.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    for (const name of Object.keys(LEAD_CLASSES).filter(key => key.startsWith("growth-")))
      assert.ok(html.includes(`data-lead-class="${name}" class="${must(expected[name], name)}"`), `${page}: ${name}`);
    const stale = html.replace(right, 'data-lead-class="growth-gov-cell-1" class="rank-cell is-missing"');
    assert.notEqual(stale, html);
    assert.equal(withLeads(stale, lang), html);
    assert.throws(() => withLeads(html.replace('data-lead-class="growth-gov-cell-1"', 'data-lead-class="senza-voce"'), lang), /senza voce in LEAD_CLASSES/);
  }
});

void test("crescita: un calo non diventa una barra né uno zero, e una variazione nulla resta zero", async () => {
  const data = await snapshot();
  const range = must(pairGrowth(data), "periodo").range;
  const changing = (end: number): readonly (number | null)[] =>
    series(data, ITALY).map((value, index) => (index === range.start ? 100 : index === range.end ? end : value));
  const mixed = withSeries(data, { IT: changing(80), EU27_2020: changing(120) });
  const widths = must(growthWidths(mixed), "larghezze");
  // Dopo un calo del 20% l'Italia non ha barra (una barra da zero non lo sa disegnare): la riga esce dal
  // disegno, la cifra resta scritta nella risposta e i dettagli lo dicono. L'UE tiene la sua barra.
  assert.equal(must(growthClasses(mixed), "classi")["growth-pair-1-block"], "scale-bar is-missing-row");
  assert.equal(widths["growth-pair-1-fill"], "0%");
  assert.equal(widths["growth-pair-2-fill"], "100%", "+20% sulla scala da 0 a 20");
  const texts = must(growthTexts(italian, "it-IT", mixed), "testi");
  assert.equal(texts["growth-pair-value"], undefined, "la risposta è nella frase d'apertura, non in un riquadro");
  assert.equal(texts["growth-pair-1-value"], "−20,0%");
  assert.equal(texts["growth-pair-2-value"], "+20,0%");
  assert.equal(texts["growth-pair-scale-high"], "20%");
  assert.match(must(texts["growth-pair-missing"], "nota"), /^Un calo non si può disegnare come una barra che parte da zero/);
  const zero = withSeries(data, { IT: changing(100), EU27_2020: changing(100) });
  assert.equal(growthWidths(zero)?.["growth-pair-1-fill"], "0%");
  assert.equal(growthClasses(zero)?.["growth-pair-1-block"], "scale-bar is-answer", "zero non è un calo: la riga resta");
  assert.equal(growthTexts(italian, "it-IT", zero)?.["growth-pair-missing"], "");
});
