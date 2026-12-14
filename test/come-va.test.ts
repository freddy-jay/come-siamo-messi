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
  LABOUR_GEOS,
  LABOUR_SEXES,
  corporateTaxBlock,
  type CsvByDataset
} from "../scripts/sync-come-va.ts";
import { GOVERNMENTS, GOVERNMENT_SOURCES } from "../scripts/sync-analyses.ts";
import { comeVaWords } from "../src/site/come-va-model.ts";
import { must } from "../src/site/errors.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { CORPORATE_TAX_GEOS, isComeVaSnapshot, isAnalysesSnapshot, type ComeVaSnapshot, type AnalysesSnapshot, type Translate } from "../src/site/types.ts";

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
  // array dello snapshot valido sono readonly. Un buco nel tasso di occupazione italiano non passa
  // (l'Italia non ha trimestri mancanti), e nemmeno occupati sopra le forze di lavoro.
  // isComeVaSnapshot resta un controllo superficiale, quindi lo restringe di nuovo senza cast.
  const italyEmployment = snapshot.labour.employment.IT;
  const broken: unknown = {
    ...snapshot,
    labour: {
      ...snapshot.labour,
      employment: {
        ...snapshot.labour.employment,
        IT: { ...italyEmployment, T: { ...italyEmployment.T, values: italyEmployment.T.values.map((value, index) => (index === 3 ? null : value)) } }
      }
    }
  };
  if (!isComeVaSnapshot(broken)) throw new SnapshotShapeError(COME_VA_PATH, "Fixture rotta non nella forma attesa");
  assert.throws(() => {
    validateSnapshot(broken);
  }, /employment IT T/);
  const above: unknown = {
    ...snapshot,
    labour: {
      ...snapshot.labour,
      employment: {
        ...snapshot.labour.employment,
        IT: { ...italyEmployment, T: { ...italyEmployment.T, values: italyEmployment.T.values.map(value => (value === null ? null : 99)) } }
      }
    }
  };
  if (!isComeVaSnapshot(above)) throw new SnapshotShapeError(COME_VA_PATH, "Fixture rotta non nella forma attesa");
  assert.throws(() => {
    validateSnapshot(above);
  }, /Occupati sopra le forze di lavoro/);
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
  assert.throws(() => buildSnapshot(csv), /Copertura|Trimestri|Serie|mancanti/);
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
  // I tassi del lavoro condividono gli stessi trimestri: i grafici li allineano per indice.
  for (const indicator of ["employment", "activity"] as const)
    for (const geo of LABOUR_GEOS)
      for (const sex of LABOUR_SEXES) assert.equal(snapshot.labour[indicator][geo][sex].values.length, snapshot.labour.quarters.length);
  assert.ok(
    must(snapshot.gdp.series["IT"], "serie del PIL per l'Italia").every(Number.isFinite) &&
      must(snapshot.taxes.series["IT"], "serie fiscale per l'Italia").every(Number.isFinite),
    "l'Italia non ha buchi"
  );
});

// /pressione-fiscale, «Quanto pesano le imposte sui redditi delle società?»: la voce D51B_C2, settore
// S13, in % del PIL, per i cinque paesi della domanda, con i flag della fonte. La chiave è stata
// verificata sull'API SDMX-CSV di Eurostat e sul file di riscontro della consegna
// (mockups/arena-a2/evidence/social/gov_10a_taxag-d51bc2-2024.csv, nella storia git al commit 7c437415).
void test("le imposte societarie: D51B_C2, S13, PC_GDP per Italia, Germania, Francia, Spagna e UE-27, con i flag", async () => {
  const spec = must(
    SOURCE_DATASETS.find(item => item.id === "corporateTaxes"),
    "serie delle imposte societarie"
  );
  assert.equal(spec.code, "gov_10a_taxag");
  assert.equal(spec.key, "A.PC_GDP.S13.D51B_C2.IT+DE+FR+ES+EU27_2020");
  const csv = [
    "DATAFLOW,LAST UPDATE,freq,unit,sector,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,DE,2024,2.9,p,",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,ES,2024,3.0,,",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,EU27_2020,2024,3.1,,",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,FR,2024,2.9,,",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,IT,2023,2.7,,",
    "ESTAT:GOV_10A_TAXAG(1.0),28/10/26 11:00:00,A,PC_GDP,S13,D51B_C2,IT,2024,2.7,,"
  ].join("\n");
  const block = corporateTaxBlock(parseSdmxCsv(csv));
  assert.deepEqual(block.years, ["2023", "2024"]);
  assert.deepEqual(block.series.IT, [2.7, 2.7]);
  assert.deepEqual(block.series.DE, [null, 2.9], "un anno che manca è null, non zero");
  assert.deepEqual(block.flags.DE, { "2024": "p" });
  assert.deepEqual(block.flags.IT, {});
  // Lo snapshot pubblicato: la stessa forma, gli anni dal 1995, almeno un anno comune ai cinque.
  const snapshot = await comeVaSnapshot();
  const published = snapshot.corporateTaxes;
  assert.equal(published.years[0], "1995");
  for (const geo of CORPORATE_TAX_GEOS) assert.equal(published.series[geo].length, published.years.length, geo);
  assert.ok(published.years.some((_year, index) => CORPORATE_TAX_GEOS.every(geo => published.series[geo][index] != null)));
  const dataset = must(
    snapshot.source.datasets.find(item => item.id === "corporateTaxes"),
    "fonte delle imposte societarie"
  );
  assert.equal(officialEurostatUrl(dataset.apiUrl).href, queryUrl(spec));
  // Una voce fuori scala (un'altra unità, un'altra voce) non passa.
  const wrong: unknown = {
    ...snapshot,
    corporateTaxes: { ...published, series: { ...published.series, IT: published.series.IT.map(value => (value === null ? null : value * 100)) } }
  };
  if (!isComeVaSnapshot(wrong)) throw new SnapshotShapeError(COME_VA_PATH, "Fixture rotta non nella forma attesa");
  assert.throws(() => {
    validateSnapshot(wrong);
  }, /Imposte societarie non valide per IT/);
});

// L'italiano è la sorgente: t restituisce il testo così com'è.
const italian: Translate = (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "");

// L'articolo segue il numero come è scritto, a un decimale: 0,96 si scrive «1,0» e si legge «uno».
void test("l'articolo davanti a una percentuale guarda la cifra arrotondata, non quella grezza", () => {
  const words = comeVaWords(italian, "it-IT");
  assert.equal(words.fromPercent(0.96), "dall’1,0%");
  assert.equal(words.toPercent(7.97), "all’8,0%");
  assert.equal(words.fromPercent(0.94), "dallo 0,9%");
  assert.equal(words.toPercent(41.7), "al 41,7%");
});
