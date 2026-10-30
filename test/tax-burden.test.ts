import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withLeads } from "../scripts/build-leads.ts";
import { roundedLimit, symmetricLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  EU,
  ITALY,
  SHOWN_COUNTRIES,
  corporateFigures,
  countryRanking,
  governmentChanges,
  historyFigures,
  lastCommon,
  lastObservedUntil,
  levelFigures,
  shownCountries,
  taxBurdenTexts,
  taxTables
} from "../src/site/tax-burden-model.ts";
import { CORPORATE_TAX_GEOS, isComeVaSnapshot, type ComeVaSnapshot } from "../src/site/types.ts";

// /pressione-fiscale sul modello A2 (consegna in docs/design/developer-handoff, «Pressione fiscale»): ogni
// cifra della pagina esce da src/site/tax-burden-model.ts sullo snapshot come-va.json. Qui i conti si
// rifanno a mano sullo snapshot, e i casi limite (anni mancanti, parità, scala) su serie finte.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<ComeVaSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(parsed), "come-va.json nella forma del tipo");
  return parsed;
}

const series = (data: ComeVaSnapshot, geo: string): readonly (number | null)[] => must(data.taxes.series[geo], `serie ${geo}`);

void test("Domanda 1: Italia e UE-27 sull'ultimo anno che hanno tutte e due", async () => {
  const data = await snapshot();
  const level = must(levelFigures(data), "livello");
  const italy = series(data, ITALY);
  const eu = series(data, EU);
  assert.equal(level.italy, italy[level.index]);
  assert.equal(level.eu, eu[level.index]);
  for (let index = level.index + 1; index < data.taxes.years.length; index += 1)
    assert.ok(italy[index] == null || eu[index] == null, "nessun anno comune dopo");
  assert.equal(
    lastCommon(
      [
        [1, 2, 3],
        [1, 2, null]
      ],
      3
    ),
    1
  );
  assert.equal(
    lastCommon(
      [
        [1, null],
        [null, 2]
      ],
      2
    ),
    -1,
    "nessun anno comune"
  );
  assert.equal(lastObservedUntil([1, null, 3, null], 3), 2);
  assert.equal(lastObservedUntil([null, null], 1), -1);
  // La scala da zero: 1, 2 o 5 per una potenza di dieci, che contiene il valore più alto.
  assert.equal(roundedLimit([45.4, 40]), 50);
  assert.equal(roundedLimit([3.2, 2.7]), 4);
  assert.equal(roundedLimit([]), 1);
  const texts = must(taxBurdenTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts["tax-burden-lead"], "frase"), new RegExp(`^Nel ${level.year} imposte e contributi sociali erano`));
  assert.match(must(texts["tax-burden-lead"], "frase"), /prodotto interno lordo \(PIL\)/);
  assert.match(must(texts["tax-burden-lead"], "frase"), /non le tasse pagate da ciascuno/);
});

void test("Domanda 2: gli anni sotto l'UE-27 si contano sui soli anni con tutti e due i dati, senza interpolare", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  const italy = series(data, ITALY);
  const eu = series(data, EU);
  let both = 0;
  let below = 0;
  italy.forEach((value, index) => {
    const other = eu[index];
    if (value == null || other == null) return;
    both += 1;
    if (value < other) below += 1;
  });
  assert.equal(history.total, both);
  assert.equal(history.below, below);
  // Gli anni con il solo dato italiano restano fuori dal conteggio, e la pagina li nomina: non sono zero.
  for (const index of history.italyOnly) assert.ok(italy[index] != null && eu[index] == null);
  const fake: ComeVaSnapshot = { ...data, taxes: { years: ["2000", "2001", "2002"], series: { IT: [40, 41, 42], EU27_2020: [40, 42, null] } } };
  const small = must(historyFigures(fake), "storia finta");
  assert.deepEqual([small.total, small.below, small.last, small.italyOnly], [2, 1, 1, [2]], "alla pari non è sotto, l'anno senza UE-27 non conta");
});

void test("Domanda 3: tutti i paesi nello stesso anno, l'UE-27 fuori classifica, otto nella prima vista con l'Italia", async () => {
  const data = await snapshot();
  const ranking = must(countryRanking(data), "classifica");
  assert.equal(ranking.rows.length, 27);
  assert.ok(!ranking.rows.some(row => row.geo === EU || row.geo === "EA21"), "nessun aggregato in classifica");
  for (const row of ranking.rows) assert.equal(row.value, series(data, row.geo)[ranking.index], `${row.geo} nello stesso anno`);
  for (let index = 1; index < ranking.rows.length; index += 1)
    assert.ok(must(ranking.rows[index - 1], "riga").value >= must(ranking.rows[index], "riga").value);
  assert.equal(ranking.higher, ranking.rows.filter(row => row.value > ranking.italy).length);
  const shown = shownCountries(ranking);
  assert.equal(shown.rows.length, SHOWN_COUNTRIES);
  assert.ok(
    shown.rows.some(row => row.geo === ITALY),
    "l'Italia è sempre nella prima vista"
  );
  // Se l'Italia non è fra gli otto più alti, i sette più alti e l'Italia.
  const low = { ...ranking, rows: [...ranking.rows.filter(row => row.geo !== ITALY), { geo: ITALY, value: 1 }] };
  const lowShown = shownCountries(low);
  assert.equal(lowShown.top, false);
  assert.equal(lowShown.rows.at(-1)?.geo, ITALY);
  const tables = must(taxTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.countries.rows.length, 27, "la tabella ha sempre tutti i paesi");
  assert.equal(tables.history.rows.length, data.taxes.years.length, "la tabella della storia ha tutti gli anni");
});

void test("Domanda 4: dodici periodi in ordine di tempo, anni non successivi alle date, durata distinta, ultimo parziale", async () => {
  const data = await snapshot();
  const changes = governmentChanges(data);
  assert.equal(changes.length, data.governments.length);
  const italy = series(data, ITALY);
  changes.forEach((item, index) => {
    assert.equal(item.government, data.governments[index], "in ordine di tempo");
    assert.ok(Number(data.taxes.years[item.from]) <= Number(item.government.start.slice(0, 4)), "il primo anno non viene dopo l'insediamento");
    if (item.government.end !== null)
      assert.ok(Number(data.taxes.years[item.to]) <= Number(item.government.end.slice(0, 4)), "l'ultimo anno non viene dopo la fine");
    assert.equal(item.partial, item.government.end === null);
    // Nessuna annualizzazione: la variazione è la differenza fra i due anni, in punti, a un decimale.
    if (item.change !== null) assert.equal(item.change, Math.round((must(italy[item.to], "fine") - must(italy[item.from], "inizio")) * 10) / 10);
  });
  const current = must(changes.at(-1), "governo in carica");
  assert.equal(current.to, lastObservedUntil(italy, italy.length - 1), "il governo in carica arriva all'ultimo anno italiano");
  assert.equal(must(changes[0], "primo governo").months, 46, "la durata viene dalle date: 11 giugno 2001 → 23 aprile 2005");
  const limit = symmetricLimit(changes.map(item => item.change ?? 0));
  for (const item of changes) assert.ok(Math.abs(item.change ?? 0) <= limit, "nessun valore fuori scala");
  const texts = must(taxBurdenTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts[`tax-gov-${String(changes.length)}-years`], "anni del governo in carica"), /periodo parziale$/);
});

void test("Domanda 5: le imposte societarie dei cinque paesi nello stesso anno, con i flag provvisori", async () => {
  const data = await snapshot();
  const corporate = must(corporateFigures(data), "imposte societarie");
  const block = data.corporateTaxes;
  const index = block.years.indexOf(corporate.year);
  assert.deepEqual(corporate.rows.map(row => row.geo).sort(), [...CORPORATE_TAX_GEOS].sort());
  for (const row of corporate.rows) {
    assert.equal(row.value, block.series[row.geo][index], `${row.geo} nello stesso anno`);
    assert.equal(row.flag, block.flags[row.geo][corporate.year] ?? "");
  }
  for (let next = index + 1; next < block.years.length; next += 1)
    assert.ok(
      CORPORATE_TAX_GEOS.some(geo => block.series[geo][next] == null),
      "nessun anno comune dopo"
    );
  const texts = must(taxBurdenTexts(italian, "it-IT", data), "scritte");
  assert.equal(texts["tax-corporate-label"], `Imposte sui redditi delle società in Italia, ${corporate.year}`);
  const provisional = corporate.rows.filter(row => row.flag.includes("p"));
  assert.match(must(texts["tax-corporate-flags"], "flag"), provisional.length ? /^Dato provvisorio secondo Eurostat/ : /^Nessuno dei/);
});

void test("le frasi non danno cause né classifiche dei governi e dicono che i conti sono del portale", async () => {
  const data = await snapshot();
  for (const [t, locale] of [
    [italian, "it-IT"],
    [english, "en-GB"]
  ] as const) {
    const all = Object.values(must(taxBurdenTexts(t, locale, data), `scritte ${locale}`)).join(" ");
    assert.doesNotMatch(all, /perché|per colpa|grazie a|covid|pandemi|\bcrisi\b|because|thanks to|crisis|migliore governo|best government/i);
    assert.doesNotMatch(all, /all’anno|per year|a year/i, "nessuna variazione annualizzata");
  }
  const tables = must(taxTables(italian, "it-IT", data), "tabelle");
  assert.match(tables.governments.caption, /calcolo del portale/);
  assert.match(tables.history.caption, /calcolo del portale/);
});

// La pagina: l'h1 è la domanda del menu, cinque domande numerate in ordine, una riga per ogni paese
// della prima vista e per ogni governo dello snapshot, i due limiti visibili senza aprire nulla.
void test("la pagina /pressione-fiscale apre con la risposta e ha le cinque domande in ordine", async () => {
  const data = await snapshot();
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const entry = nav.indexOf('href: "/pressione-fiscale",');
  const question = must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], "domanda di /pressione-fiscale");
  assert.equal(question, "Quanto pesano tasse e contributi sul PIL?");
  for (const [page, title, lang] of [
    ["../public/pressione-fiscale.html", question, "it"],
    ["../public/en/pressione-fiscale.html", must(EN[question], "traduzione della domanda"), "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: l'h1 è la domanda del menu`);
    assert.match(html, /<b id="pressione-fiscale-intro-answer" data-lead="tax-burden-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta già nell'HTML`);
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 5, `${page}: cinque domande numerate`);
    const order = ["pressione-fiscale-intro-answer", "livello", "storia", "paesi", "governi", "imprese"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1) && order.every((at, index) => index === 0 || at > (order[index - 1] ?? 0)), `${page}: domande in ordine`);
    assert.equal((html.match(/data-lead="tax-country-\d+-name"/g) ?? []).length, SHOWN_COUNTRIES, `${page}: otto paesi nella prima vista`);
    assert.equal((html.match(/data-lead="tax-gov-\d+-name"/g) ?? []).length, data.governments.length, `${page}: una scheda per governo`);
    assert.equal(
      (html.match(/data-lead="tax-corporate-\d+-name"/g) ?? []).length,
      CORPORATE_TAX_GEOS.length,
      `${page}: cinque righe per le imposte societarie`
    );
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura`);
    assert.equal((html.match(/<p class="card-callout">/g) ?? []).length, 2, `${page}: i due limiti si leggono senza aprire i dettagli`);
    for (const kind of ["history", "countries", "governments", "corporate"])
      assert.match(html, new RegExp(`data-tax-table="${kind}"`), `${page}: la tabella ${kind}`);
    assert.doesNotMatch(html, /data-come-va/, `${page}: la scheda per governo di prima non c'è più`);
    // Le classi delle barre seguono lo snapshot: una classe scritta a mano torna quella dello snapshot.
    const italyRow = must(shownCountries(must(countryRanking(data), "classifica")).rows.findIndex(row => row.geo === ITALY) + 1, "riga dell'Italia");
    const marked = `data-lead-class="tax-country-${String(italyRow)}" class="bar-row-bar is-answer"`;
    assert.ok(html.includes(marked), `${page}: l'Italia in primario`);
    const stale = html.replace(marked, `data-lead-class="tax-country-${String(italyRow)}" class="bar-row-bar is-context"`);
    assert.equal(withLeads(stale, lang), html);
  }
});
