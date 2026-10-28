import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  buildSnapshot,
  validateSnapshot,
  parseSdmxCsv,
  readSdmxCsv,
  isoUpdated,
  officialEurostatUrl,
  queryUrl,
  SOURCE_DATASETS,
  GEOS,
  type CsvByDataset
} from "../scripts/sync-come-va.ts";
import { GOVERNMENTS, GOVERNMENT_SOURCES } from "../scripts/sync-analyses.ts";
import {
  comeVaWords,
  gdpChange,
  governmentFor,
  governmentSpan,
  growthCaption,
  growthFigures,
  lastObservedIndex,
  quarterPeriod,
  sharedEnd,
  taxComparisonEnd,
  taxFigures,
  taxLead,
  yearPeriod
} from "../src/site/come-va-model.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { isComeVaSnapshot, isAnalysesSnapshot, type ComeVaSnapshot, type AnalysesSnapshot, type Translate } from "../src/site/types.ts";

const COME_VA_PATH = fileURLToPath(new URL("../public/data/come-va.json", import.meta.url));
const ANALYSES_PATH = fileURLToPath(new URL("../public/data/analyses.json", import.meta.url));

async function comeVaSnapshot(): Promise<ComeVaSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(COME_VA_PATH, "utf8"));
  if (!isComeVaSnapshot(parsed)) throw new SnapshotShapeError(COME_VA_PATH, "Snapshot come-va.json non nella forma attesa");
  return parsed;
}

async function analysesSnapshot(): Promise<AnalysesSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(ANALYSES_PATH, "utf8"));
  if (!isAnalysesSnapshot(parsed)) throw new SnapshotShapeError(ANALYSES_PATH, "Snapshot analyses.json non nella forma attesa");
  return parsed;
}

void test("parseSdmxCsv legge geo, periodo, valore e data di aggiornamento e scarta i valori mancanti", () => {
  const csv = [
    "DATAFLOW,LAST UPDATE,freq,unit,s_adj,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q1,99.536,,",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q2,,,",
    "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,DE,2000-Q1,83.654,p,"
  ].join("\n");
  const rows = parseSdmxCsv(csv);
  assert.deepEqual(
    rows.map(row => [row.geo, row.period, row.value, row.flag]),
    [
      ["IT", "2000-Q1", 99.536, ""],
      ["DE", "2000-Q1", 83.654, "p"]
    ]
  );
  assert.equal(isoUpdated(must(rows[0], "prima osservazione").updated), "2026-09-07");
  assert.throws(() => parseSdmxCsv("DATAFLOW,geo\nx,IT"), /TIME_PERIOD/);
});

void test("una riga incompleta viene saltata e contata, non ferma la lettura del CSV", () => {
  const header = "DATAFLOW,LAST UPDATE,freq,unit,s_adj,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
  const good = "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q1,99.536,,";
  // Ultima riga troncata: prima faceva fallire tutta la sincronizzazione e il sito restava
  // sullo snapshot vecchio. Ora si salta e si conta.
  const parsed = readSdmxCsv([header, good, "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q"].join("\n"));
  assert.equal(parsed.skipped, 1);
  assert.deepEqual(
    parsed.rows.map(row => [row.geo, row.period, row.value]),
    [["IT", "2000-Q1", 99.536]]
  );
  // Una cella vuota resta un dato non pubblicato, non una riga rotta: niente conteggio.
  const empty = readSdmxCsv([header, good, "ESTAT:NAMQ_10_GDP(1.0),07/09/26 11:00:00,Q,CLV_I15,SCA,B1GQ,IT,2000-Q2,,,"].join("\n"));
  assert.equal(empty.skipped, 0);
  assert.equal(empty.rows.length, 1);
  // Il feed davvero rotto resta un errore: CSV vuoto o colonna mancante fermano la lettura.
  assert.throws(() => readSdmxCsv("DATAFLOW,geo\nx,IT"), /TIME_PERIOD/);
  assert.throws(() => readSdmxCsv(header), /vuoto/);
});

void test("solo l'API SDMX ufficiale di Eurostat è accettata come fonte", () => {
  for (const spec of SOURCE_DATASETS) assert.ok(officialEurostatUrl(queryUrl(spec)).hostname === "ec.europa.eu");
  assert.throws(() => officialEurostatUrl("https://example.org/eurostat/api/dissemination/sdmx/2.1/data/x"), /non ufficiale/);
  assert.throws(() => officialEurostatUrl("http://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/x"), /non ufficiale/);
  assert.throws(() => officialEurostatUrl("https://ec.europa.eu/other/path"), /non ufficiale/);
});

void test("buildSnapshot rifiuta serie tronche e valida quella pubblicata", async () => {
  const snapshot = await comeVaSnapshot();
  assert.doesNotThrow(() => {
    validateSnapshot(snapshot);
  });
  // Lo snapshot rotto viene ricostruito con gli spread, non con una mutazione sul posto: gli
  // array dello snapshot valido sono readonly, e la sola forma "rotta" che serve qui è un
  // buco nella serie employed. isComeVaSnapshot resta un controllo superficiale (chiavi e
  // array presenti), quindi lo restringe di nuovo senza nasconderne la forma con un cast.
  const broken: unknown = {
    ...snapshot,
    labour: { ...snapshot.labour, employed: snapshot.labour.employed.map((value, index) => (index === 3 ? null : value)) }
  };
  if (!isComeVaSnapshot(broken)) throw new SnapshotShapeError(COME_VA_PATH, "Fixture rotta non nella forma attesa");
  assert.throws(() => {
    validateSnapshot(broken);
  }, /employed/);
  const shifted: unknown = {
    ...snapshot,
    governments: snapshot.governments.map((government, index) => (index === 2 ? { ...government, end: "2008-05-09" } : government))
  };
  if (!isComeVaSnapshot(shifted)) throw new SnapshotShapeError(COME_VA_PATH, "Fixture rotta non nella forma attesa");
  assert.throws(() => {
    validateSnapshot(shifted);
  }, /diversa da sync-analyses/);
  const csv: CsvByDataset = Object.fromEntries(
    SOURCE_DATASETS.map((spec): [string, string] => [spec.id, "DATAFLOW,LAST UPDATE,geo,TIME_PERIOD,OBS_VALUE\nx,07/09/26 11:00:00,IT,2009-Q1,1"])
  );
  assert.throws(() => buildSnapshot(csv), /Copertura|Trimestri|Serie/);
});

void test("lo snapshot dichiara Eurostat come fonte, con la stessa cronologia dei governi di analyses.json", async () => {
  const snapshot = await comeVaSnapshot();
  const analyses = await analysesSnapshot();
  assert.match(snapshot.source.label, /Eurostat/);
  assert.deepEqual(snapshot.governments, GOVERNMENTS);
  assert.deepEqual(snapshot.governments, analyses.governments);
  assert.deepEqual(snapshot.source.governments, GOVERNMENT_SOURCES);
  assert.deepEqual(snapshot.source.governments, analyses.source.governments);
  assert.equal(must(snapshot.governments.at(-1), "ultimo governo").end, null, "l'ultimo governo è quello in carica");
  for (const dataset of snapshot.source.datasets) assert.equal(officialEurostatUrl(dataset.apiUrl).hostname, "ec.europa.eu");
  assert.deepEqual(snapshot.geographies, GEOS);
  // Le tre serie del lavoro condividono gli stessi trimestri: il grafico li allinea per indice.
  assert.equal(snapshot.labour.employed.length, snapshot.labour.quarters.length);
  assert.equal(snapshot.labour.unemployed.length, snapshot.labour.quarters.length);
  assert.equal(snapshot.labour.inactive.length, snapshot.labour.quarters.length);
  assert.ok(
    must(snapshot.gdp.series["IT"], "serie del PIL per l'Italia").every(Number.isFinite) &&
      must(snapshot.taxes.series["IT"], "serie fiscale per l'Italia").every(Number.isFinite),
    "l'Italia non ha buchi"
  );
});

// Le regole del portale per attribuire i periodi ai governi: un periodo va al governo in carica
// per più giorni, il punto zero è il periodo precedente al primo attribuito. Meloni si insedia il
// 22 ottobre 2022: il 2022 resta a Draghi (base annuale = 2022), il T4 2022 è suo (base = T3 2022).
void test("governmentSpan: punto zero = ultimo periodo concluso prima dell'insediamento, per anni e trimestri", async () => {
  const snapshot = await comeVaSnapshot();
  const meloni = GOVERNMENTS.find(item => item.id === "meloni"),
    draghi = GOVERNMENTS.find(item => item.id === "draghi");
  const years = snapshot.taxes.years.map(yearPeriod),
    quarters = snapshot.labour.quarters.map(quarterPeriod);
  assert.equal(governmentFor(GOVERNMENTS, yearPeriod(2022)), draghi);
  assert.equal(governmentFor(GOVERNMENTS, quarterPeriod("2022-Q4")), meloni);
  const annual = must(governmentSpan(GOVERNMENTS, years, meloni), "tratto annuale del governo Meloni");
  assert.equal(must(years[annual.base], "periodo base annuale").key, "2022");
  assert.equal(must(years[annual.end], "periodo finale annuale").key, snapshot.taxes.years.at(-1));
  const quarterly = must(governmentSpan(GOVERNMENTS, quarters, meloni), "tratto trimestrale del governo Meloni");
  assert.equal(must(quarters[quarterly.base], "periodo base trimestrale").key, "2022-Q3");
  assert.equal(quarterly.truncated, false);
  // Governi interamente prima della serie non hanno un tratto; il primo coperto parte dal primo dato.
  assert.equal(
    governmentSpan(
      GOVERNMENTS,
      quarters,
      GOVERNMENTS.find(item => item.id === "berlusconi-ii")
    ),
    null
  );
  const first = must(
    governmentSpan(
      GOVERNMENTS,
      quarters,
      GOVERNMENTS.find(item => item.id === "berlusconi-iv")
    ),
    "tratto del governo Berlusconi IV"
  );
  assert.deepEqual([first.base, first.truncated], [0, true]);
});

// Ogni linea del grafico arriva al suo ultimo dato pubblicato, non all'ultimo anno che hanno tutti:
// l'Italia ha già il 2025 anche se la UE-27 si ferma al 2024. Il confronto fra le due cifre invece
// si fa sugli stessi anni (test qui sotto).
void test("lastObservedIndex: ogni serie arriva al suo ultimo dato, e l'Italia all'ultimo anno pubblicato", async () => {
  assert.equal(lastObservedIndex([100, 101, null, null], 3), 1);
  assert.equal(lastObservedIndex([100, null, 102, null], 3), 2, "un buco in mezzo non ferma la serie prima del suo ultimo dato");
  assert.equal(lastObservedIndex([null, null], 1), -1, "una serie senza dati non ha un ultimo periodo");
  const snapshot = await comeVaSnapshot();
  const years = snapshot.taxes.years.map(yearPeriod);
  const span = must(
    governmentSpan(
      GOVERNMENTS,
      years,
      GOVERNMENTS.find(item => item.id === "meloni")
    ),
    "tratto annuale del governo Meloni"
  );
  const italy = must(snapshot.taxes.series["IT"], "pressione fiscale dell'Italia");
  const europe = must(snapshot.taxes.series["EU27_2020"], "pressione fiscale della UE-27");
  assert.equal(must(years[lastObservedIndex(italy, span.end)], "ultimo anno dell'Italia").key, snapshot.taxes.years.at(-1));
  const europeEnd = lastObservedIndex(europe, span.end);
  assert.ok(europeEnd >= span.base, "la UE-27 ha almeno un dato nel tratto del governo");
  assert.ok(
    europe.slice(europeEnd + 1, span.end + 1).every(value => value === null),
    "la UE-27 si ferma dove si ferma il suo dato, senza riempire gli anni che mancano"
  );
});

// L'italiano è la sorgente: t restituisce il testo così com'è.
const italian: Translate = (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "");

// /pressione-fiscale (D38): Italia e UE-27 si confrontano sugli stessi anni, l'ultimo che hanno tutti
// e due. Prima l'Italia arrivava al 2025 e la UE-27 al 2024, e l'anno in più cambiava il divario.
void test("pressione fiscale: Italia e UE-27 confrontate sugli stessi anni, e la frase lo dice", async () => {
  assert.equal(
    sharedEnd(
      [
        [1, 2, 3],
        [1, 2, null]
      ],
      2
    ),
    1
  );
  assert.equal(
    sharedEnd(
      [
        [1, null],
        [null, null]
      ],
      1
    ),
    -1,
    "una serie senza dati non ha un anno in comune"
  );
  const snapshot = await comeVaSnapshot();
  const years = snapshot.taxes.years.map(yearPeriod);
  for (const government of GOVERNMENTS) {
    const span = governmentSpan(GOVERNMENTS, years, government);
    if (!span) continue;
    const figures = taxFigures(italian, "it-IT", snapshot, government.id);
    const eu = figures.readout[0];
    if (!figures.answer || !eu) continue;
    const end = must(years[taxComparisonEnd(snapshot, span)], "ultimo anno del confronto").year;
    assert.ok(figures.answer.label.endsWith(`al ${end}`), `${government.id}: la risposta arriva al ${end} (${figures.answer.label})`);
    assert.ok(eu.label.endsWith(`al ${end}`), `${government.id}: la UE-27 arriva allo stesso anno (${eu.label})`);
  }
  const lead = must(taxLead(italian, "it-IT", snapshot, "meloni"), "frase del governo Meloni");
  const italy = must(snapshot.taxes.series["IT"], "pressione fiscale dell'Italia");
  const europe = must(snapshot.taxes.series["EU27_2020"], "pressione fiscale della UE-27");
  const common = must(years[sharedEnd([italy, europe], years.length - 1)], "ultimo anno comune").year;
  assert.ok(lead.answer.includes(`del ${common}`), `la frase sull'Italia si ferma al ${common}: ${lead.answer}`);
  assert.ok(lead.more.includes(`il ${common} è l’ultimo anno con i dati di tutti e due`), `la frase lo dice: ${lead.more}`);
});

// /crescita (D38): ogni linea riparte da 100 all'inizio del governo scelto, quindi 102,6 vuol dire
// +2,6%: la risposta della scheda e l'indice ricalcolato escono dallo stesso numero.
void test("crescita: la risposta è l'indice ricalcolato a 100 sul punto zero del governo, meno 100", async () => {
  const snapshot = await comeVaSnapshot();
  const periods = snapshot.gdp.quarters.map(quarterPeriod);
  const government = must(
    GOVERNMENTS.find(item => item.id === "meloni"),
    "governo Meloni"
  );
  const span = must(governmentSpan(GOVERNMENTS, periods, government), "tratto trimestrale del governo Meloni");
  const italy = must(snapshot.gdp.series["IT"], "PIL dell'Italia");
  const change = must(gdpChange(snapshot, "IT", span), "variazione del PIL italiano");
  const rebased = (must(italy[change.end], "ultimo PIL") / must(italy[span.base], "PIL al punto zero")) * 100;
  assert.ok(Math.abs(rebased - 100 - change.value) < 1e-9);
  const answer = must(growthFigures(italian, "it-IT", snapshot, "meloni").answer, "risposta della scheda");
  assert.equal(answer.value, `+${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(rebased - 100)}%`);
  // La didascalia spiega l'indice con un esempio fisso: la cifra vera sta già nella risposta e in
  // fondo alla linea, e una terza volta nella stessa scheda era troppo (SITO-74).
  const caption = must(growthCaption(italian, snapshot, "meloni"), "didascalia della scheda");
  assert.ok(caption.includes("105 vuol dire +5%"), caption);
  assert.ok(!caption.includes(answer.value), `la didascalia non ripete la risposta: ${caption}`);
});

// La domanda di una pagina in NAV_LINKS, letta dal sorgente del menu.
function navQuestion(nav: string, href: string): string {
  const entry = nav.indexOf(`href: "${href}",`);
  assert.ok(entry >= 0, `${href} in NAV_LINKS`);
  return must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], `domanda di ${href} in NAV_LINKS`);
}

// Il testo del titolo della pagina. Dove va a capo lo decide la copia, a volte con un <br>: le
// parole restano quelle della domanda.
function pageHeading(html: string): string | undefined {
  return /<h1[^>]*>((?:[^<]|<br>)*)<\/h1>/.exec(html)?.[1]?.replaceAll("<br>", " ");
}

// Il titolo di ogni pagina è la domanda del menu, parola per parola, in tutte e due le lingue: chi
// arriva dal menu ritrova la domanda che ha scelto. Il titolo della scheda dice invece che cosa
// mostra il grafico, e non ripete la domanda della pagina.
void test("il titolo di /lavoro, /crescita e /pressione-fiscale è la domanda del menu, in italiano e in inglese", async () => {
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const module = await readFile(new URL("../src/site/come-va.ts", import.meta.url), "utf8");
  for (const page of ["lavoro", "crescita", "pressione-fiscale"]) {
    const question = navQuestion(nav, `/${page}`);
    const italian = await readFile(new URL(`../public/${page}.html`, import.meta.url), "utf8");
    const english = await readFile(new URL(`../public/en/${page}.html`, import.meta.url), "utf8");
    assert.equal(pageHeading(italian), question, `public/${page}.html: il titolo è la domanda del menu`);
    assert.equal(pageHeading(english), EN[question], `public/en/${page}.html: il titolo è la traduzione della domanda del menu`);
    // L'apertura del sito (D9, PageOpener): l'occhiello nella forma unica, il trattino e «fonte ·
    // ambito», subito sopra la domanda; poi la risposta, con la parte che risponde in grassetto.
    // Nessun occhiello dentro la scheda.
    for (const [file, html] of [
      [`public/${page}.html`, italian],
      [`public/en/${page}.html`, english]
    ] as const) {
      assert.match(
        html,
        /<p class="eyebrow"><span><\/span> Eurostat · [^<]+<\/p>\s*<h1>/,
        `${file}: l'occhiello è il trattino con «fonte · ambito», sopra la domanda`
      );
      assert.equal((html.match(/class="eyebrow"/g) ?? []).length, 1, `${file}: un occhiello solo, nell'apertura`);
      // D9: in grassetto solo la risposta; il governo e il periodo stanno prima, in tondo.
      assert.match(
        html,
        /<p data-come-va-lead><span data-lead="[a-z]+-intro">[^<]+<\/span> <b data-lead="[a-z]+">[^<]+<\/b>/,
        `${file}: in testa il governo e il periodo in tondo, poi la risposta in grassetto, scritte nell'HTML da build-leads`
      );
    }
    assert.ok(!module.includes(`class="analysis-number"`), "src/site/come-va.ts: nessun occhiello dentro la scheda");
    assert.ok(!module.includes(`title: t\`${question}\``), `src/site/come-va.ts: la scheda di /${page} non ripete la domanda della pagina`);
  }
});

// L'articolo segue il numero come è scritto, a un decimale: 0,96 si scrive «1,0» e si legge «uno».
void test("l'articolo davanti a una percentuale guarda la cifra arrotondata, non quella grezza", () => {
  const words = comeVaWords(italian, "it-IT");
  assert.equal(words.fromPercent(0.96), "dall’1,0%");
  assert.equal(words.toPercent(7.97), "all’8,0%");
  assert.equal(words.fromPercent(0.94), "dallo 0,9%");
  assert.equal(words.toPercent(41.7), "al 41,7%");
});
