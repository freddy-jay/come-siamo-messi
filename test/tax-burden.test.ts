import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withLeads } from "../scripts/build-leads.ts";
import { dotStrip, gdpLimit, roundedLimit, symmetricLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  EU,
  ITALY,
  corporateFigures,
  countryRanking,
  governmentChanges,
  historyFigures,
  lastCommon,
  lastObservedUntil,
  levelFigures,
  historyGaps,
  taxBurdenClasses,
  taxBurdenTexts,
  taxBurdenWidths,
  taxTables
} from "../src/site/tax-burden-model.ts";
import { CORPORATE_TAX_GEOS, isComeVaSnapshot, type ComeVaSnapshot } from "../src/site/types.ts";

// /pressione-fiscale sul modello A2, su «Il dato parla da sé» (13 dicembre 2026): ogni cifra della
// pagina esce da src/site/tax-burden-model.ts sullo snapshot come-va.json. Qui i conti si rifanno a
// mano sullo snapshot, e i casi limite (anni mancanti, parità, scala, posto del nome) su serie finte.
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
  // La frase dice la percentuale pubblicata in euro ogni 100 euro prodotti, con il PIL nominato; l'UE per esteso.
  const lead = must(texts["tax-burden-lead"], "frase");
  assert.match(
    lead,
    new RegExp(`^Nel ${level.year} in Italia tasse e contributi erano ${level.italy.toFixed(1).replace(".", ",")}\u00a0euro ogni 100\u00a0euro`)
  );
  assert.match(lead, /\(il PIL\)/);
  assert.match(lead, new RegExp(`Nell’Unione europea \\(UE\\) ${level.eu.toFixed(1).replace(".", ",")}\u00a0euro\\.$`));
  assert.doesNotMatch(lead, /%|punti/, "né percentuali né punti nella frase");
  // Due barre sulla stessa scala da zero: quella dell'UE intera, quella dell'Italia fatta della parte in
  // comune e della distanza, che è la differenza fra i due valori pubblicati.
  const widths = must(taxBurdenWidths(data), "larghezze");
  // Il binario delle quote del PIL va da 0 a 100 euro, lo stesso di /pensioni e /europa.
  assert.equal(gdpLimit([level.italy, level.eu]), 100);
  assert.equal(texts["tax-level-scale-high"], "100\u00a0€");
  const strip = dotStrip(level.italy, level.eu, gdpLimit([level.italy, level.eu]));
  assert.equal(widths["tax-level-it"], undefined, "la barra dell'Italia non ha una larghezza sua: è parte comune più distanza");
  assert.equal(widths["tax-level-eu"], `${String(strip.reference)}%`);
  assert.equal(widths["tax-level-gap-start"], `${String(strip.gapStart)}%`);
  assert.equal(widths["tax-level-gap"], `${String(strip.gap)}%`);
  const gap = Math.round((level.italy - level.eu) * 10) / 10;
  // La distanza è detta a parole, mai con il solo segno accanto al valore dell'UE.
  const distance = `${Math.abs(gap).toFixed(1).replace(".", ",")}\u00a0€`;
  assert.equal(texts["tax-level-gap-value"], gap === 0 ? "" : gap > 0 ? `${distance} in più dell’UE` : `${distance} in meno dell’UE`);
  assert.equal(must(taxBurdenClasses(data), "classi")["tax-level-strip"], level.italy < level.eu ? "scale-bars is-pair is-below" : "scale-bars is-pair");
  assert.equal(texts["tax-level-scale-high"], `${String(gdpLimit([level.italy, level.eu]))}\u00a0€`);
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
  // Le colonne anno per anno: Italia meno UE sui soli anni con tutti e due i dati, dal primo all'ultimo;
  // l'anno con il solo dato italiano non ha colonna e non diventa uno zero.
  assert.deepEqual(historyGaps(fake), [
    { year: "2000", gap: 0 },
    { year: "2001", gap: -1 }
  ]);
  const gaps = historyGaps(data);
  assert.equal(gaps.filter(item => item.gap !== null).length, both, "una colonna per ogni anno con tutti e due i dati");
  assert.equal(gaps.filter(item => item.gap !== null && item.gap < 0).length <= below, true, "sotto lo zero solo anni in cui l'Italia è sotto");
  const texts = must(taxBurdenTexts(italian, "it-IT", data), "scritte");
  const lastGap = must(must(gaps.at(-1), "ultimo anno").gap, "ultima distanza");
  const size = `${Math.abs(lastGap).toFixed(1).replace(".", ",")}\u00a0€`;
  const lastYear = must(gaps.at(-1), "ultimo anno").year;
  assert.equal(
    texts["tax-history-last-gap"],
    `${lastYear}: ${lastGap === 0 ? "come l’UE" : lastGap > 0 ? `${size} in più dell’UE` : `${size} in meno dell’UE`}`,
    "il capo dice il suo anno"
  );
  assert.deepEqual([small.total, small.below, small.last, small.italyOnly], [2, 1, 1, [2]], "alla pari non è sotto, l'anno senza UE-27 non conta");
  assert.equal(small.aboveSince, null, "nell'ultimo anno comune l'Italia è sotto: nessun «sempre sopra»");
  // «Dal … è sempre sopra»: il primo degli ultimi anni di fila strettamente sopra; alla pari interrompe.
  const since = history.aboveSince;
  if (since !== null) {
    for (let index = since; index <= history.last; index += 1) {
      const a = italy[index];
      const b = eu[index];
      if (a != null && b != null) assert.ok(a > b, `${data.taxes.years[index] ?? ""}: sopra`);
    }
    if (since > history.first) assert.ok(!(must(italy[since - 1], "anno prima") > must(eu[since - 1], "anno prima")), "l'anno prima non era sopra");
  }
  const level: ComeVaSnapshot = { ...data, taxes: { years: ["2000", "2001", "2002"], series: { IT: [41, 42, 43], EU27_2020: [40, 42, 42] } } };
  assert.equal(must(historyFigures(level), "alla pari").aboveSince, 2, "alla pari non è sopra");
  // La risposta: «Sopra l’UE dal …» con, prima, in quanti anni era sotto; «Sempre sopra» se lo è in
  // ogni anno; il solo conto degli anni sotto se nell'ultimo anno comune non è sopra.
  const year = (index: number): string => data.taxes.years[index] ?? "";
  if (since !== null && since > history.first) {
    const before = data.taxes.years.map((_, index) => index).filter(index => index < since && italy[index] != null && eu[index] != null);
    assert.equal(texts["tax-history-value"], `Sopra l’UE dal ${year(since)}`);
    assert.equal(
      texts["tax-history-note"],
      `Dal ${year(history.first)} al ${year(must(before.at(-1), "ultimo anno prima"))} era sotto in ${String(history.below)} anni su ${String(before.length)}.`
    );
    assert.ok(history.below <= before.length, "gli anni sotto stanno tutti prima");
  }
  const fakeTexts = (it: readonly number[], union: readonly (number | null)[]): Readonly<Record<string, string>> =>
    must(
      taxBurdenTexts(italian, "it-IT", {
        ...data,
        taxes: { years: ["2000", "2001", "2002"], series: { ...data.taxes.series, IT: [...it], EU27_2020: [...union] } }
      }),
      "scritte finte"
    );
  assert.equal(fakeTexts([41, 42, 43], [40, 41, 42])["tax-history-value"], "Sempre sopra l’UE");
  const lower = fakeTexts([41, 42, 41], [40, 41, 42]);
  assert.deepEqual([lower["tax-history-value"], lower["tax-history-note"]], ["1 su 3", ""], "nell'ultimo anno sotto: resta il conto degli anni");
  const late = fakeTexts([39, 42, 43], [40, 42, 42]);
  assert.deepEqual([late["tax-history-value"], late["tax-history-note"]], ["Sopra l’UE dal 2002", "Dal 2000 al 2001 era sotto in 1\u00a0anno su 2."]);
});

void test("Domanda 3: tutti i paesi nello stesso anno, l'UE-27 fuori classifica, una colonna per paese con l'Italia colorata", async () => {
  const data = await snapshot();
  const ranking = must(countryRanking(data), "classifica");
  assert.equal(ranking.rows.length, 27);
  assert.ok(!ranking.rows.some(row => row.geo === EU || row.geo === "EA21"), "nessun aggregato in classifica");
  for (const row of ranking.rows) assert.equal(row.value, series(data, row.geo)[ranking.index], `${row.geo} nello stesso anno`);
  for (let index = 1; index < ranking.rows.length; index += 1)
    assert.ok(must(ranking.rows[index - 1], "riga").value >= must(ranking.rows[index], "riga").value);
  assert.equal(ranking.higher, ranking.rows.filter(row => row.value > ranking.italy).length);
  // Una riga per paese, nell'ordine della classifica, con il nome e la cifra; solo quella dell'Italia è la risposta.
  const classes = must(taxBurdenClasses(data), "classi");
  ranking.rows.forEach((row, index) => {
    assert.equal(classes[`tax-rank-row-${String(index + 1)}`], row.geo === ITALY ? "rank-bar is-answer" : "rank-bar");
  });
  const texts = must(taxBurdenTexts(italian, "it-IT", data), "scritte");
  // Il posto dell'Italia è uno più dei paesi con un valore più alto, sui 27: lo stesso numero che si conta sulle righe.
  assert.equal(texts["tax-countries-value"], `${String(ranking.higher + 1)}º su 27`);
  // Le barre partono da zero: ognuna è lunga quanto il suo valore sul più alto fra i paesi e l'UE, e la
  // linea dell'UE sta sulla stessa scala, con il suo valore scritto.
  const widths = must(taxBurdenWidths(data), "larghezze");
  const eu = must(ranking.eu, "valore dell'UE nell'anno della classifica");
  const top = Math.max(eu, ...ranking.rows.map(row => row.value));
  const share = (value: number): string => `${String(Math.round((value / top) * 1000) / 10)}%`;
  const names = new Intl.DisplayNames(["it-IT"], { type: "region" });
  ranking.rows.forEach((row, index) => {
    const at = String(index + 1);
    assert.equal(widths[`tax-rank-bar-${at}`], share(row.value), `${row.geo}: lunghezza sul valore`);
    assert.equal(widths[`tax-rank-offset-${at}`], "0%");
    assert.equal(texts[`tax-rank-name-${at}`], names.of(row.geo === "EL" ? "GR" : row.geo));
    assert.equal(texts[`tax-rank-value-${at}`], `${row.value.toFixed(1).replace(".", ",")}\u00a0€`);
  });
  assert.equal(widths["tax-rank-ref"], share(eu));
  assert.equal(texts["tax-rank-eu-label"], `UE ${eu.toFixed(1).replace(".", ",")}\u00a0€`);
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
  // Ogni riga: il nome, gli anni confrontati e il cambio con il segno, in euro ogni 100 prodotti; mai «punti».
  changes.forEach((item, index) => {
    const key = `tax-gov-${String(index + 1)}`;
    assert.equal(texts[`${key}-name`], item.government.name);
    if (item.change === null) return;
    assert.equal(texts[`${key}-years`], `${data.taxes.years[item.from] ?? ""}-${data.taxes.years[item.to] ?? ""}`);
    const figure = `${Math.abs(item.change).toFixed(1).replace(".", ",")}\u00a0€`;
    assert.equal(texts[`${key}-value`], item.change === 0 ? "nessun cambio" : `${item.change > 0 ? "+" : "−"}${figure}`);
  });
  assert.match(must(texts["tax-gov-label"], "governo in carica"), new RegExp(`^Governo ${current.government.name}, in carica`));
  if (current.start !== null && current.end !== null)
    assert.equal(texts["tax-gov-value"], `Da ${current.start.toFixed(1).replace(".", ",")} a ${current.end.toFixed(1).replace(".", ",")}\u00a0€`);
  const classes = must(taxBurdenClasses(data), "classi");
  changes.forEach((item, index) => {
    assert.equal(classes[`tax-gov-${String(index + 1)}-row`], item.change === null ? "gap-row is-missing-row" : "gap-row");
  });
});

void test("Domanda 5: le imposte societarie nello stesso anno per i cinque, Italia e UE nel disegno, i flag provvisori detti", async () => {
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
  assert.equal(texts["tax-corporate-label"], `Italia, ${corporate.year}: tasse sugli utili delle società ogni 100\u00a0euro prodotti`);
  assert.equal(texts["tax-corporate-value"], `${corporate.italy.toFixed(1).replace(".", ",")}\u00a0€`);
  assert.equal(texts["tax-corporate-eu-value"], `${corporate.eu.toFixed(1).replace(".", ",")}\u00a0€`);
  // La scala cambia: la riga sopra le barre lo dice, e dice che queste tasse sono una parte del totale della
  // prima domanda, con la sua cifra quando l'anno è lo stesso.
  const level = must(levelFigures(data), "livello");
  const limit = roundedLimit([corporate.italy, corporate.eu]);
  assert.match(must(texts["tax-corporate-key"], "scala"), new RegExp(`^Scala nuova, da 0 a ${String(limit)}\u00a0€[.] Sono una parte de`));
  if (level.year === corporate.year)
    assert.match(
      must(texts["tax-corporate-key"], "scala"),
      new RegExp(`${level.italy.toFixed(1).replace(".", ",")}\u00a0€ di tasse e contributi della prima domanda[.]$`)
    );
  const provisional = corporate.rows.filter(row => row.flag.includes("p"));
  assert.match(must(texts["tax-corporate-flags"], "flag"), provisional.length ? /^Per Eurostat il dato può ancora cambiare/ : /^$/);
  // Germania, Francia e Spagna restano nella tabella dei dettagli, con il loro flag.
  const tables = must(taxTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.corporate.rows.length, CORPORATE_TAX_GEOS.length);
});

void test("le frasi non danno cause né classifiche dei governi e dicono che i conti sono del portale", async () => {
  const data = await snapshot();
  for (const [t, locale] of [
    [italian, "it-IT"],
    [english, "en-GB"]
  ] as const) {
    const all = Object.values(must(taxBurdenTexts(t, locale, data), `scritte ${locale}`)).join(" ");
    assert.doesNotMatch(all, /perché|per colpa|grazie a|covid|pandemi|\bcrisi\b|because|thanks to|crisis|migliore governo|best government/i);
    assert.doesNotMatch(all, /all’anno|per year|annuali[sz]/i, "nessuna variazione annualizzata");
    assert.doesNotMatch(all, /\bpunti\b|\bpoints\b|% del PIL|% of GDP/, "nei disegni né punti né percentuali del PIL: euro ogni 100 prodotti");
  }
  const tables = must(taxTables(italian, "it-IT", data), "tabelle");
  assert.match(tables.governments.caption, /calcolo del portale/);
  assert.match(tables.history.caption, /calcolo del portale/);
});

// La pagina: l'h1 è la domanda del menu, cinque domande numerate in ordine, ognuna con la sua forma (due
// barre da zero, colonne della differenza anno per anno, colonne dei paesi in ordine, righe attorno allo
// zero, due barre da zero), nessun riquadro di avvertenza sotto un disegno: i limiti stanno nei dettagli.
void test("la pagina /pressione-fiscale apre con la risposta e ha le cinque domande in ordine, ognuna con la sua forma", async () => {
  const data = await snapshot();
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const entry = nav.indexOf('href: "/pressione-fiscale",');
  const question = must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], "domanda di /pressione-fiscale");
  assert.equal(question, "Quanto pesano tasse e contributi sul PIL?");
  const ranking = must(countryRanking(data), "classifica");
  for (const [page, title, lang] of [
    ["../public/pressione-fiscale.html", question, "it"],
    ["../public/en/pressione-fiscale.html", must(EN[question], "traduzione della domanda"), "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: l'h1 è la domanda del menu`);
    assert.match(html, /<b id="pressione-fiscale-intro-answer" data-lead="tax-burden-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta già nell'HTML`);
    assert.equal((main.match(/class="thread-question"/g) ?? []).length, 5, `${page}: cinque domande numerate`);
    const order = ["pressione-fiscale-intro-answer", "livello", "storia", "paesi", "governi", "imprese"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1) && order.every((at, index) => index === 0 || at > (order[index - 1] ?? 0)), `${page}: domande in ordine`);
    // Le forme: due coppie di barre da zero (domande 1 e 5), le colonne della differenza anno per anno, 27
    // colonne in ordine con la linea dell'UE, una riga per governo. Nessun grafico ECharts e nessun punto.
    assert.equal((main.match(/class="scale-bars is-pair[ "]/g) ?? []).length, 2, `${page}: due coppie di barre`);
    assert.equal((main.match(/class="dot-strip[ "]/g) ?? []).length, 0, `${page}: nessuna striscia a punti`);
    assert.equal((main.match(/class="stage-echart/g) ?? []).length, 0, `${page}: nessun grafico a linee`);
    assert.equal((main.match(/<div class="rank-columns has-years" id="tax-history-chart" role="img"/g) ?? []).length, 1, `${page}: le colonne anno per anno`);
    assert.equal((main.match(/data-lead-class="tax-rank-row-\d+"/g) ?? []).length, ranking.rows.length, `${page}: una riga per paese`);
    assert.equal((main.match(/data-lead-width="tax-rank-bar-\d+"/g) ?? []).length, ranking.rows.length, `${page}: ogni riga con la sua barra`);
    assert.equal((main.match(/data-lead-width="tax-rank-ref"/g) ?? []).length, 1, `${page}: la linea dell'UE`);
    assert.equal((main.match(/class="gap-rows gap-rows-named has-zero-line"/g) ?? []).length, 1, `${page}: lo zero attraversa le righe dei governi`);
    assert.equal((main.match(/data-lead="tax-gov-\d+-name"/g) ?? []).length, data.governments.length, `${page}: una riga per governo`);
    assert.doesNotMatch(
      main,
      /class="bar-rows|government-period|card-callout|card-caption/,
      `${page}: né barre né schede dei governi né riquadri sotto i disegni`
    );
    assert.equal((main.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura`);
    // I limiti restano scritti, nei dettagli: il rapporto è del paese, le variazioni non dicono cause, la voce societaria non è un'aliquota.
    assert.match(main, lang === "it" ? /Non è quanto paga ciascuno/ : /It is not what each person pays/, `${page}: non è quanto paga ciascuno`);
    assert.match(main, lang === "it" ? /non quanto dipenda dal governo/ : /not how much was caused by the government/, `${page}: nessuna causa`);
    assert.match(main, lang === "it" ? /non è l’aliquota/ : /it is not the statutory or effective rate/, `${page}: non è un'aliquota`);
    assert.match(
      main,
      lang === "it" ? /Primo vuol dire rapporto più alto, non migliore/ : /First means the highest ratio, not better/,
      `${page}: primo non è migliore`
    );
    for (const kind of ["history", "countries", "governments", "corporate"])
      assert.match(html, new RegExp(`data-tax-table="${kind}"`), `${page}: la tabella ${kind}`);
    assert.doesNotMatch(html, /data-come-va/, `${page}: la scheda per governo di prima non c'è più`);
    // Le classi seguono lo snapshot: una classe scritta a mano torna quella dello snapshot.
    const italyCell = ranking.rows.findIndex(row => row.geo === ITALY) + 1;
    const marked = `data-lead-class="tax-rank-row-${String(italyCell)}" class="rank-bar is-answer"`;
    assert.ok(html.includes(marked), `${page}: la riga dell'Italia in primario`);
    const stale = html.replace(marked, `data-lead-class="tax-rank-row-${String(italyCell)}" class="rank-bar"`);
    assert.equal(withLeads(stale, lang), html);
  }
});
