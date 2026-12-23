import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  addPaymentLine,
  addReceiptLine,
  addRunningLine,
  comparableName,
  looseName,
  emptyYear,
  GISCO_HOST,
  incomeSource,
  isClosedYear,
  ISTAT_HOST,
  lensView,
  matchEnti,
  median,
  parseChanges,
  parseLauBorders,
  SIOPE_HOST,
  topItems,
  type Receipts,
  type RegistryComune,
  type RunningReceipts,
  type SiopeEnte
} from "../scripts/sync-comuni.ts";
import { borderingShapes, shapeCentre, type Ring } from "../scripts/comune-borders.ts";
import {
  comuniClasses,
  comuniHeights,
  bySize,
  comuniOf,
  comuniTexts,
  comuniWidths,
  DEFAULT_VIEW,
  exampleChoice,
  findComune,
  incomeCsv,
  incomePiles,
  mapMark,
  neighboursOf,
  perHundred,
  place,
  ranking,
  realHistory,
  peerItems,
  receipt,
  suggestComuni,
  type ComuniData
} from "../src/site/comuni-model.ts";
import { transfersTexts } from "../src/site/regioni-transfers.ts";
import { INCOME_SOURCES, sizeIndex, TOP_SOURCES, topSource, transferBand } from "../src/site/comuni-size.ts";
import { compareNeighbours, nameLines, neighbourCsv, neighbourTexts, neighbourWheel, wheelList, type NeighbourSubject } from "../src/site/comuni-neighbours.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { COMUNI_REGIONS } from "../src/site/snapshots.ts";
import { numberFormat } from "../src/site/text.ts";
import {
  isComuniItemsSnapshot,
  isComuniTransfersSnapshot,
  isComuniListSnapshot,
  isComuniSnapshot,
  isInflationSnapshot,
  type ComuniItemsSnapshot,
  type ComuniListSnapshot,
  type ComuniSnapshot
} from "../src/site/types.ts";

// /comuni: gli snapshot SIOPE (Italia, elenco, voci per regione) e il modello che ne scrive la pagina.
const read = async (path: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../public/data/${path}`, import.meta.url), "utf8"));

async function data(): Promise<ComuniData & { data: ComuniSnapshot; list: ComuniListSnapshot }> {
  const [national, inflation, list] = await Promise.all([read("comuni.json"), read("inflation.json"), read("comuni-elenco.json")]);
  if (!isComuniSnapshot(national) || !isInflationSnapshot(inflation) || !isComuniListSnapshot(list)) throw new Error("snapshot non nella forma attesa");
  return { data: national, inflation, list };
}

async function regionItems(region: string): Promise<ComuniItemsSnapshot> {
  const value = await read(`comuni-voci-${region}.json`);
  if (!isComuniItemsSnapshot(value)) throw new Error(`comuni-voci-${region}.json non nella forma attesa`);
  return value;
}

const cents = (value: number): number => Math.round(value * 100);
const total = (values: readonly number[]): number => values.reduce((sum, value) => sum + cents(value), 0);
const it = translator({});
const en = translator(EN);

void test("ogni file viene da un dominio ufficiale: SIOPE, ISTAT, Eurostat", async () => {
  const { data: national } = await data();
  const hostOf = (url: string): string => new URL(url).hostname;
  for (const file of national.source.files) assert.match(hostOf(file.url), SIOPE_HOST, file.url);
  assert.match(hostOf(national.source.receipts.url), SIOPE_HOST);
  assert.match(hostOf(national.source.residents.url), ISTAT_HOST);
  assert.match(hostOf(national.source.registry.url), ISTAT_HOST);
  assert.match(hostOf(national.source.borders.url), GISCO_HOST);
  assert.equal(hostOf(national.source.nationalResidents.url), "ec.europa.eu");
  for (const file of [...national.source.files, national.source.residents, national.source.registry, national.source.borders])
    assert.ok(new URL(file.url).protocol === "https:", file.url);
});

void test("macroaggregati ed elenco dei comuni sommano al totale dei titoli 1 e 2, al centesimo", async () => {
  const { data: national, list } = await data();
  const core = cents(national.core);
  assert.equal(total(national.groups.map(group => group.euros)), core);
  assert.equal(total(list.rows.map(row => row[5])), core);
  assert.equal(total(national.excluded.map(title => title.euros)) + core, cents(national.all));
  assert.equal(list.year, national.year);
  assert.equal(list.rows.length, national.count);
});

void test("i residenti dei comuni tornano con quelli dell'Italia, e la mediana è quella dell'elenco", async () => {
  const { data: national, list } = await data();
  const residents = list.rows.reduce((sum, row) => sum + (row[4] ?? 0), 0);
  assert.ok(Math.abs(residents - national.residents) <= national.residents * 0.001, `${residents} contro ${national.residents}`);
  const perResident = list.rows.flatMap(row => (row[4] !== null && row[4] > 0 ? [row[5] / row[4]] : []));
  assert.ok(Math.abs(median(perResident) - national.median) < 0.01);
});

void test("la serie conta in ogni anno gli stessi comuni: le regioni che un anno manca sono tolte da tutti", async () => {
  const { data: national, list } = await data();
  const last = must(national.series.at(-1), "ultimo anno");
  assert.equal(last.year, national.year);
  const left = new Set(national.seriesWithout.map(item => item.region));
  for (const row of national.series) assert.ok(row.core > 0 && row.residents > 0 && row.residents < 61e6, String(row.year));
  // L'ultimo anno è il totale meno i comuni delle regioni tolte, al centesimo.
  const regionNames = new Map([["20", "Sardegna"]]);
  const leftCents = list.rows.reduce((total, row) => total + (left.has(regionNames.get(row[3]) ?? "") ? Math.round(row[5] * 100) : 0), 0);
  assert.equal(Math.round(last.core * 100), Math.round(national.core * 100) - leftCents);
  const sardegna = national.seriesWithout.find(item => item.region === "Sardegna");
  assert.ok(sardegna?.missingIn.includes(2023), "il 2023 non ha la Sardegna");
  assert.ok(last.residents < national.residents - 1e6, "i residenti della serie non contano la Sardegna");
});

void test("in ogni regione le voci di un comune più il resto fanno il suo totale", async () => {
  const { list } = await data();
  const totals = new Map(list.rows.map(row => [row[0], row[5]]));
  let seen = 0;
  for (const region of COMUNI_REGIONS) {
    const items = await regionItems(region);
    assert.equal(items.region, region);
    for (const [istat, comune] of Object.entries(items.comuni)) {
      const expected = must(totals.get(istat), `${istat} nell'elenco`);
      assert.equal(total([...comune.items.map(item => item[1]), comune.rest]), cents(expected), istat);
      assert.ok(comune.items.length <= 12);
      for (const [code] of comune.items) assert.ok(items.names[code] !== undefined, `${code} senza nome`);
      seen += 1;
    }
  }
  assert.equal(seen, list.rows.length);
});

void test("la pagina si scrive tutta, in italiano e in inglese, e le pile stampate fanno 100", async () => {
  const input = await data();
  for (const t of [it, en]) {
    const texts = must(comuniTexts(t, "it-IT", input, DEFAULT_VIEW), "testi");
    for (const key of ["comuni-lead", "comuni-phone-value", "comuni-pair-value", "comuni-receipt-value", "comuni-history-value", "comuni-rank-value"])
      assert.ok((texts[key] ?? "") !== "", key);
    for (const value of Object.values(texts)) assert.doesNotMatch(value, /NaN|undefined|Infinity/);
    const piles = [1, 2, 3, 4, 5].map(n => Number((/(\d+)[,.](\d)/.exec(texts[`comuni-coin-${n}-value`] ?? "") ?? []).slice(1, 3).join(".")));
    assert.equal(Math.round(piles.reduce((sum, value) => sum + value, 0) * 10), 1000);
  }
  assert.ok(comuniWidths(input) !== null);
  assert.ok(comuniHeights(input) !== null);
  assert.match(
    must(comuniTexts(it, "it-IT", input), "testi")["comuni-history-note"] ?? "",
    /^Sardegna esclusa: nel 2023 i suoi dati mancano\. Per questo il 2025 segna/
  );
});

void test("la linea degli anni ha tutti gli anni, nessuno stimato, e il titolo nomina le regioni tolte", async () => {
  const input = await data();
  const history = must(realHistory(input.data, input.inflation), "serie");
  assert.deepEqual(
    history.points.map(point => point.year),
    input.data.series.map(row => row.year)
  );
  const texts = must(comuniTexts(it, "it-IT", input), "testi");
  assert.match(texts["comuni-history-title"] ?? "", /Sardegna esclusa$/);
});

void test("lo scontrino del comune d'esempio torna: righe stampate più il resto fanno il totale", async () => {
  const { data: national } = await data();
  const choice = exampleChoice(national);
  const bill = must(receipt(it, choice), "scontrino");
  assert.ok(bill.lines.length <= 12);
  const residents = must(choice.residents, "residenti");
  const printed = bill.lines.reduce((sum, line) => sum + Math.round(line.perResident * 100), 0) + Math.round(bill.restPerResident * 100);
  assert.equal(printed, Math.round(bill.totalPerResident * 100));
  assert.equal(Math.round(bill.totalPerResident * 100), Math.round((choice.euros / residents) * 100));
});

void test("il posto: pari valore, pari posto; Roma si trova e ha un posto", async () => {
  const { list } = await data();
  const comuni = comuniOf(list);
  const roma = must(findComune(comuni, "Roma (RM)"), "Roma");
  const rank = ranking(comuni, "per");
  const where = must(place(rank, roma.istat), "posto di Roma");
  assert.equal(where.higher + 1, where.row.rank);
  assert.ok(where.higher + where.lower < where.count);
  const tied = ranking(
    [
      { istat: "1", name: "A", province: "AA", region: "01", residents: 10, euros: 100 },
      { istat: "2", name: "B", province: "BB", region: "01", residents: 10, euros: 100 },
      { istat: "3", name: "C", province: "CC", region: "01", residents: 10, euros: 50 }
    ],
    "per"
  );
  assert.deepEqual(
    tied.rows.map(row => row.rank),
    [1, 1, 3]
  );
});

void test("comuni su 100: mai 0,0 né 100,0 quando non è vero", () => {
  const one = numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  assert.equal(perHundred({ one }, it, 0, 7896), "0");
  assert.equal(perHundred({ one }, it, 7896, 7896), "100");
  assert.equal(perHundred({ one }, it, 1, 7896), "meno di 0,1");
  assert.equal(perHundred({ one }, it, 7895, 7896), "più di 99,9");
  assert.equal(perHundred({ one }, it, 1989, 7896), "25,2");
});

void test("sync: un anno è chiuso solo se il file è stato aggiornato dopo il 1° aprile dell'anno dopo", () => {
  assert.equal(isClosedYear(2025, "2026-12-19"), true);
  assert.equal(isClosedYear(2025, "2026-03-31"), false);
  assert.equal(isClosedYear(2026, "2026-12-19"), false);
});

void test("sync: i nomi si confrontano senza «Comune di», accenti e «Capitale»", () => {
  assert.equal(comparableName("COMUNE DI NOVI LIGURE"), comparableName("Novi Ligure"));
  assert.equal(comparableName("ROMA CAPITALE"), comparableName("Roma"));
  assert.equal(comparableName("COMUNE DI CANTU'"), comparableName("Cantù"));
  assert.equal(looseName("COMUNE DI POIANA MAGGIORE"), looseName("Pojana Maggiore"));
  assert.equal(looseName("COMUNE DI CASSANO ALLO IONIO"), looseName("Cassano all'Ionio"));
  assert.notEqual(looseName("COMUNE DI NOVI LIGURE"), looseName("Novara"));
});

void test("sync: un ente si collega per codice e nome, poi per nome nella regione", () => {
  const registry: RegistryComune[] = [
    { istat: "006114", name: "Novi Ligure", italianName: "Novi Ligure", province: "AL", region: "01", regionName: "Piemonte" },
    { istat: "006999", name: "Castelnuovo Bormida", italianName: "Castelnuovo Bormida", province: "AL", region: "01", regionName: "Piemonte" }
  ];
  const enti: SiopeEnte[] = [
    { code: "000024685", name: "COMUNE DI NOVI LIGURE", province: "006", comune: "114", active: true },
    { code: "000000001", name: "COMUNE DI CASTELNUOVO BORMIDA", province: "006", comune: "500", active: true },
    { code: "000000002", name: "COMUNE DI ALTROVE", province: "006", comune: "777", active: true }
  ];
  const matched = matchEnti(enti, registry, new Map([["006", "01"]]));
  assert.equal(matched.get("000024685"), "006114");
  assert.equal(matched.get("000000001"), "006999");
  assert.equal(matched.has("000000002"), false);
});

void test("sync: una riga di pagamento conta per titolo, mese e voce; un codice non armonizzato ferma tutto", () => {
  const year = emptyYear(2025, true);
  const comuni = new Set(["000024685"]);
  addPaymentLine(year, comuni, '"000024685","2025","03","1.03.02.15.004","12345"');
  addPaymentLine(year, comuni, '"000024685","2025","03","4.03.01.04.003","100"');
  addPaymentLine(year, comuni, '"999","2025","03","1.03.02.15.004","500"');
  assert.equal(year.core, 12345);
  assert.equal(year.byTitle.get("4"), 100);
  assert.equal(year.byEnte?.get("000024685")?.get("1.03.02.15.004"), 12345);
  assert.throws(() => {
    addPaymentLine(year, comuni, '"000024685","2025","03","1310","100"');
  });
});

void test("sync: le voci di un comune sono le dodici più alte, il resto sommato", () => {
  const items = new Map(Array.from({ length: 15 }, (_, index) => [`1.03.02.15.${String(index).padStart(3, "0")}`, (index + 1) * 100] as const));
  const top = topItems(items);
  assert.equal(top.items.length, 12);
  assert.equal(top.items[0]?.[1], 15);
  assert.equal(top.rest, 1 + 2 + 3);
});

void test("i suggerimenti della ricerca partono dai comuni con più residenti", async () => {
  const { list } = await data();
  const ordered = bySize(comuniOf(list));
  assert.equal(ordered[0]?.name, "Roma");
  const san = ordered.filter(comune => comune.name.startsWith("San"));
  for (let index = 1; index < san.length; index += 1) assert.ok((san[index - 1]?.residents ?? 0) >= (san[index]?.residents ?? 0));
  assert.deepEqual(suggestComuni(ordered, "mil", 2), ["Milano (MI)", "Milazzo (ME)"]);
  assert.deepEqual(suggestComuni(ordered, "bozen", 5), ["Bolzano/Bozen (BZ)"], "anche il secondo nome di un comune bilingue");
  assert.equal(suggestComuni(ordered, "samo", 5)[0], "Samo (RC)", "il nome esatto viene prima dei comuni più grandi");
  assert.deepEqual(suggestComuni(ordered, "xyzzy", 5), []);
});

void test("le classi di grandezza contano tutti i comuni e le mediane sono quelle dell'elenco", async () => {
  const { data: national, list } = await data();
  assert.equal(
    national.sizes.reduce((sum, size) => sum + size.count, 0),
    list.rows.filter(row => (row[4] ?? 0) > 0).length
  );
  national.sizes.forEach((size, index) => {
    const own = list.rows.flatMap(row => (row[4] !== null && row[4] > 0 && sizeIndex(row[4]) === index ? [row[5] / row[4]] : []));
    assert.equal(own.length, size.count);
    assert.ok(Math.abs(median(own) - size.median) < 0.01);
  });
});

void test("ogni voce di ogni comune ha la mediana della sua classe, e lo scontrino la scrive e la segna", async () => {
  const { data: national } = await data();
  for (const region of COMUNI_REGIONS) {
    const file = await regionItems(region);
    for (const code of Object.keys(file.names)) {
      const row = must(file.peers[code], `mediane di ${code}`);
      assert.equal(row.length, national.sizes.length, code);
      assert.ok(
        row.every(value => value >= 0),
        code
      );
    }
  }
  const example = exampleChoice(national);
  const lazio = await regionItems("12");
  assert.deepEqual(
    example.items.items.map(([code]) => peerItems(lazio, example.residents)[code]),
    example.items.items.map(([code]) => example.peers[code])
  );
  const bill = must(receipt(it, example), "scontrino");
  const scale = Math.max(...bill.lines.flatMap(line => [line.perResident, line.peer]));
  for (const line of bill.lines) {
    assert.ok(Math.abs(line.width - (100 * line.perResident) / scale) < 0.06, line.code);
    assert.ok(Math.abs(line.peerWidth - (100 * line.peer) / scale) < 0.06, line.code);
  }
  const texts = must(comuniTexts(it, "it-IT", { data: national, inflation: null, list: null }), "testi");
  assert.match(texts["comuni-line-1-peer"] ?? "", /^simili \d/);
  assert.match(texts["comuni-receipt-key"] ?? "", /dei 6 comuni con 500\.000 residenti o più$/);
});

void test("il confronto della seconda domanda è con la cifra dell'apertura", async () => {
  const input = await data();
  const texts = must(comuniTexts(it, "it-IT", input), "testi");
  assert.equal(texts["comuni-pair-value-2"], texts["comuni-phone-value"]);
  assert.match(texts["comuni-pair-note"] ?? "", /della media$/);
});

void test("gli incassi dei comuni fanno quelli dell'Italia per ogni fonte, al centesimo, e nessuno è negativo", async () => {
  const { data: national, list } = await data();
  const sums = INCOME_SOURCES.map(() => 0);
  let seen = 0;
  for (const region of COMUNI_REGIONS) {
    for (const [istat, comune] of Object.entries((await regionItems(region)).comuni)) {
      seen += 1;
      assert.equal(comune.income.length, INCOME_SOURCES.length, istat);
      comune.income.forEach((euros, index) => {
        assert.ok(euros >= 0, istat);
        sums[index] = (sums[index] ?? 0) + cents(euros);
      });
      const piles = incomePiles(comune.income);
      assert.equal(Math.round(piles.reduce((sum, pile) => sum + pile.printed, 0) * 10), 1000, istat);
      assert.ok(
        piles.every(pile => pile.printed >= 0),
        istat
      );
      assert.equal(piles.at(-1)?.source, "rest", istat);
    }
  }
  assert.equal(seen, list.rows.length);
  assert.deepEqual(sums, national.income.map(cents));
  assert.deepEqual((await regionItems("12")).comuni[national.example.istat]?.income, national.example.income);
});

void test("la risposta della quinta domanda è la fonte con un nome più alta, e il file la ripete", async () => {
  const input = await data();
  const choice = exampleChoice(input.data);
  const texts = must(comuniTexts(it, "it-IT", input), "testi");
  assert.equal(texts["comuni-income-value"], texts["comuni-income-1-value"]);
  assert.match(texts["comuni-income-label"] ?? "", /^Roma, per esempio, nel \d{4}: ogni 100 euro incassati, da/);
  const rows = incomeCsv(it, input.data, choice).rows;
  assert.equal(rows.length, INCOME_SOURCES.length + 1);
  assert.equal(total(rows.slice(0, -1).map(row => Number(row[3]))), cents(Number(rows.at(-1)?.[3])));
  // La fonte più alta può essere «Tutto il resto»: resta in fondo e la frase non la dice prima.
  assert.deepEqual(
    incomePiles([10, 20, 5, 5, 40, 20, 0]).map(pile => pile.source),
    ["state", "loans", "taxes", "regions", "services", "unclassified", "rest"]
  );
});

void test("gli incassi non ancora classificati si vedono: a San Sosti sono la risposta, e le tasse non passano per zero", async () => {
  const input = await data();
  const row = must(
    input.list.rows.find(([istat]) => istat === "078128"),
    "San Sosti"
  );
  const { income } = must((await regionItems(row[3])).comuni[row[0]], "voci di San Sosti");
  const first = must(incomePiles(income)[0], "prima pila");
  assert.equal(first.source, "unclassified");
  assert.ok(first.printed > 80);
  const example = exampleChoice(input.data);
  const view = { ...DEFAULT_VIEW, items: { ...example, istat: row[0], name: row[1], items: { ...example.items, income } } };
  const label = must(comuniTexts(it, "it-IT", input, view), "testi")["comuni-income-label"];
  assert.match(label ?? "", /^San Sosti nel \d{4}: .* senza ancora una provenienza registrata sono$/);
  assert.equal(must(comuniClasses(input, view), "classi")["comuni-income-1"], "coin-stack is-answer tone-soft");
});

void test("sync: un incasso va a chi versa i soldi; anticipazioni e partite di giro restano fuori, quelli da regolarizzare sono a parte", () => {
  const expected = [
    ["1.01.01.06.001", "taxes"],
    ["1.03.01.01.001", "state"],
    ["1.03.02.01.001", "regions"],
    ["2.01.01.01.001", "state"],
    ["2.01.01.02.001", "regions"],
    ["2.01.01.03.001", "regions"],
    ["2.01.05.01.004", "rest"],
    ["3.01.02.01.008", "services"],
    ["3.02.02.01.004", "services"],
    ["3.04.02.03.002", "rest"],
    ["4.02.01.01.001", "state"],
    ["4.03.10.02.001", "regions"],
    ["4.05.01.01.001", "rest"],
    ["0.00.00.99.999", "unclassified"],
    ["6.03.01.04.003", "loans"],
    ["7.01.01.01.001", null],
    ["9.01.02.01.001", null]
  ] as const;
  for (const [code, source] of expected) assert.equal(incomeSource(code), source, code);
  const receipts: Receipts = new Map();
  const comuni = new Set(["000024685"]);
  addReceiptLine(receipts, comuni, 2025, '"000024685","2025","03","1.01.01.06.001","12345"');
  addReceiptLine(receipts, comuni, 2025, '"000024685","2025","03","7.01.01.01.001","100"');
  addReceiptLine(receipts, comuni, 2025, '"000024685","2025","03","9999","70"');
  addReceiptLine(receipts, comuni, 2025, '"999","2025","03","1.01.01.06.001","500"');
  assert.deepEqual(
    [...(receipts.get("000024685") ?? [])],
    [
      ["taxes", 12345],
      ["unclassified", 70]
    ]
  );
  for (const line of ['"000024685","2025","03","1310","100"', '"000024685","2024","03","1.01.01.06.001","100"', '"000024685","2025","03","1.01.01.06.001",""'])
    assert.throws(() => {
      addReceiptLine(receipts, comuni, 2025, line);
    });
});

const wheelOf = (own: number, neighbours: readonly (readonly [string, number])[]): NeighbourSubject => ({
  name: "Prova",
  residents: 10,
  euros: own * 10,
  neighbours: neighbours.map(([name, value]) => ({ name, residents: 10, euros: value * 10 }))
});

void test("la ruota dei vicini: tutti, dal più alto, e il posto del comune scelto", () => {
  const near = [
    ["Alto", 3000],
    ["Basso", 1],
    ["Pari", 2000.2]
  ] as const;
  const found = compareNeighbours(wheelOf(2000, near));
  assert.deepEqual(
    found.shown.map(row => row.name),
    ["Alto", "Pari", "Prova", "Basso"]
  );
  assert.equal(found.rank, 2, "a parità di cifra stampata lo stesso posto");
  const texts = (subject: NeighbourSubject): Readonly<Record<string, string>> => neighbourTexts(it, "it-IT", 2025, subject, false);
  const answer = (subject: NeighbourSubject): string => [texts(subject)["comuni-near-label"], texts(subject)["comuni-near-value"]].join(" ");
  assert.match(answer(wheelOf(2000, near)), /il comune di Prova ha pagato più di 1 vicino su 3$/);
  assert.match(answer(wheelOf(4000, near)), /ha pagato più di tutti i 3 vicini$/);
  assert.match(answer(wheelOf(2500, near)), /ha pagato più di 2 vicini su 3$/);
  assert.match(answer(wheelOf(0.4, near)), /ha pagato meno di tutti i 3 vicini$/);
  assert.match(answer(wheelOf(2000, [["Solo", 1000]])), /ha pagato più di Solo$/);
  assert.match(answer(wheelOf(2000, [["Solo", 2000.1]])), /ha pagato quanto Solo$/);
  const alone = wheelOf(2000, []);
  assert.equal(texts(alone)["comuni-near-label"], "Prova non confina con nessun altro comune");
  assert.equal(texts(alone)["comuni-near-value"], "");
  for (const subject of [alone, { ...wheelOf(2000, near), residents: null }]) assert.equal(neighbourWheel(it, "it-IT", subject), "");
  // Fino a otto raggi i nomi stanno nella ruota; oltre, un elenco li dice tutti.
  assert.equal(wheelList("it-IT", wheelOf(2000, near)), "");
  const many = wheelOf(
    2000,
    Array.from({ length: 13 }, (_, index) => [`Vicino ${String(index)}`, 1000 + index] as const)
  );
  assert.equal(wheelList("it-IT", many).match(/<li/g)?.length, 14);
  assert.equal(neighbourWheel(it, "it-IT", many).match(/wheel-spoke/g)?.length, 14);
});

void test("la ruota: raggi in proporzione dal bordo del mozzo, e il cerchio passa per la punta del comune scelto", () => {
  const svg = neighbourWheel(
    it,
    "it-IT",
    wheelOf(2000, [
      ["A", 4000],
      ["B", 1000]
    ])
  );
  const ends = [...svg.matchAll(/A([\d.]+) \1 0 0 1/g)].map(match => Number(match[1]));
  const hub = Number(must(/wheel-hub"[^>]* r="([\d.]+)"/.exec(svg)?.[1], "mozzo"));
  const ring = Number(must(/wheel-ring"[^>]* r="([\d.]+)"/.exec(svg)?.[1], "cerchio"));
  const [high, own, low] = ends.map(end => end - hub);
  assert.ok(Math.abs(must(high, "A") - 2 * must(own, "Prova")) < 0.2);
  assert.ok(Math.abs(must(own, "Prova") - 2 * must(low, "B")) < 0.2);
  assert.equal(ring, ends[1]);
  assert.deepEqual(nameLines("Bolzano/Bozen"), ["Bolzano"]);
  assert.deepEqual(nameLines("San Donato Milanese"), ["San Donato", "Milanese"]);
  assert.deepEqual(nameLines("Saint-Rhémy-en-Bosses"), ["Saint-Rhémy-", "en-Bosses"]);
});

void test("i vicini sono reciproci, hanno tutti un dato, e la mappa ha un posto per ogni comune", async () => {
  const { data: national, list } = await data();
  const near = new Map<string, readonly string[]>();
  for (const region of COMUNI_REGIONS) {
    const file = await regionItems(region);
    for (const [istat, comune] of Object.entries(file.comuni)) {
      near.set(istat, comune.near);
      assert.ok(
        comune.at.every(value => value >= 0 && value <= 100),
        istat
      );
    }
  }
  assert.equal(near.size, list.rows.length);
  for (const [istat, others] of near) for (const other of others) assert.ok(near.get(other)?.includes(istat), `${istat} e ${other}`);
  // L'esempio in comuni.json è lo stesso comune dei file delle regioni.
  const example = exampleChoice(national);
  const lazio = await regionItems("12");
  assert.deepEqual(
    [...example.neighbours].sort((a, b) => a.name.localeCompare(b.name)),
    [...neighboursOf(lazio, comuniOf(list), example.istat)].sort((a, b) => a.name.localeCompare(b.name))
  );
  assert.ok(example.neighbours.length > 20, "Roma confina con più di venti comuni");
  const csv = neighbourCsv(it, national.year, example.istat, example);
  assert.equal(csv.rows.length, example.neighbours.length + 1);
  assert.ok(Number.parseFloat(mapMark(example).left) > 40 && Number.parseFloat(mapMark(example).left) < 60, "Roma è a metà della carta");
});

void test("il nome di ogni comune sta nella mappa di un telefono, dalla parte con più posto", async () => {
  const { data: national, list } = await data();
  const names = new Map(list.rows.map(row => [row[0], row[1]]));
  const example = exampleChoice(national);
  for (const region of COMUNI_REGIONS)
    for (const [istat, comune] of Object.entries((await regionItems(region)).comuni)) {
      const mark = mapMark({ ...example, name: names.get(istat) ?? "", items: { ...example.items, at: comune.at } });
      const left = Number.parseFloat(mark.left);
      const room = ((mark.side === "left" ? left : 100 - left) / 100) * 324;
      const wide = Math.max(...mark.name.split("\n").map(line => line.length)) * 8.4 + 18;
      // La scheda ha 17 px di margine oltre la mappa.
      assert.ok(wide <= room + 17, `${mark.name}: ${wide} su ${room}`);
    }
});

void test("la fonte più alta: i conti della legenda sono quelli dei file delle regioni e fanno tutti i comuni", async () => {
  const input = await data();
  const counts = { taxes: 0, state: 0, regions: 0, other: 0, undecided: 0 };
  for (const region of COMUNI_REGIONS)
    for (const { income } of Object.values((await regionItems(region)).comuni)) counts[topSource(income) ?? "undecided"] += 1;
  assert.deepEqual(input.data.topSources, counts);
  assert.equal(
    Object.values(counts).reduce((sum, count) => sum + count, 0),
    input.list.rows.length
  );
  // Nell’ordine di INCOME_SOURCES: gli ultimi due sono il resto e gli incassi da classificare.
  assert.equal(topSource([10, 5, 1, 0, 0, 0, 0]), "taxes");
  assert.equal(topSource([1, 5, 10, 0, 0, 0, 0]), "regions");
  assert.equal(topSource([1, 5, 2, 0, 0, 9, 0]), "other");
  assert.equal(topSource([10, 5, 1, 0, 0, 0, 5]), null, "gli incassi da classificare basterebbero a cambiare il primo posto");
  const texts = must(comuniTexts(it, "it-IT", input), "testi");
  assert.match(texts["comuni-top-label"] ?? "", /^Roma, per esempio, nel \d{4} ha incassato di più dalle tasse locali\. È così in$/);
  assert.match(texts["comuni-top-value"] ?? "", /^[\d.]+ comuni su [\d.]+$/);
  for (const key of TOP_SOURCES) assert.ok((texts[`comuni-top-${key}-count`] ?? "") !== "", key);
});

void test("sync: confina chi ha un lato in comune, non chi si tocca in un punto; il centro è quello dell'anello più grande", () => {
  const square = (x: number, y: number, size = 1000): Ring => [
    [x, y],
    [x, y + size],
    [x + size, y + size],
    [x + size, y],
    [x, y]
  ];
  assert.deepEqual(borderingShapes([[square(0, 0)], [square(1000, 0)], [square(1000, 1000)]]), [[1], [0, 2], [1]]);
  const [big, both] = [shapeCentre([square(800000, 4600000, 20000)]), shapeCentre([square(700000, 4500000), square(800000, 4600000, 20000)])];
  assert.deepEqual(both, big);
});

void test("i soldi per funzionare: titoli 1, 2 e 3, e quelli da altri enti pubblici", () => {
  const running = new Map<string, RunningReceipts>();
  const line = (code: string, cents: number, ente = "000000001"): string => `"${ente}","2025","12","${code}","${String(cents)}"`;
  for (const [code, cents] of [
    ["1.01.01.06.001", 500],
    ["1.03.01.01.001", 200],
    ["2.01.01.02.001", 300],
    ["3.01.02.01.001", 100],
    ["4.02.01.02.001", 900],
    ["6.03.01.04.003", 900]
  ] as const)
    addRunningLine(running, new Set(["000000001"]), line(code, cents));
  addRunningLine(running, new Set(["000000001"]), line("1.01.01.06.001", 500, "000000002"));
  assert.deepEqual([...running], [["000000001", { current: 1100, others: 500, fund: 200 }]]);
});

void test("i quattro passi dei soldi da altri enti, e nessuna risposta se gli incassi da classificare la cambiano", () => {
  assert.deepEqual(
    [25, 26, 50, 51, 75, 76].map(others => transferBand(others, 100, 0)),
    [1, 2, 2, 3, 3, 4]
  );
  assert.equal(transferBand(48, 100, 3), 2);
  assert.equal(transferBand(48, 100, 10), null, "tutti da altri enti: 58 su 110, oltre la metà");
  assert.equal(transferBand(52, 100, 10), null, "nessuno da altri enti: 52 su 110, sotto la metà");
});

void test("la lente contiene i centri di tutti i comuni del territorio", () => {
  assert.deepEqual(
    lensView(
      [
        [10, 20],
        [30, 40]
      ],
      { width: 100, height: 200 }
    ),
    [20, 30, 46.7]
  );
});

void test("comuni-transfers.json conta gli stessi comuni e gli stessi passi delle voci", async () => {
  const transfers = await read("comuni-transfers.json");
  assert.ok(isComuniTransfersSnapshot(transfers));
  const bands = (await Promise.all(COMUNI_REGIONS.map(regionItems))).flatMap(file => Object.values(file.comuni).map(items => items.band));
  assert.equal(transfers.year, (await data()).data.year);
  assert.equal(transfers.count, bands.length);
  assert.equal(transfers.over, bands.filter(band => band === 3 || band === 4).length);
  assert.equal(transfers.unknown, bands.filter(band => band === null).length);
  assert.deepEqual(
    transfers.bands,
    [1, 2, 3, 4].map(step => bands.filter(band => band === step).length)
  );
  assert.ok(transfers.overWithoutFund < transfers.over);
  assert.equal(transfers.territories.length, 21);
  assert.equal(
    transfers.territories.reduce((total, row) => total + row.comuni, 0),
    transfers.count
  );
  assert.equal(
    transfers.territories.reduce((total, row) => total + row.over, 0),
    transfers.over
  );
});

void test("sync: i confini di Eurostat prendono i codici di arrivo, e i comuni fusi diventano una forma sola", () => {
  const row = (from: string, to: string): Record<string, string> => ({ PRO_COM_T_DT_IN: from, PRO_COM_T_DT_FI: to });
  const filler = Array.from({ length: 7000 }, (_unused, index) => row(`F${String(index)}`, `F${String(index)}`));
  const changes = parseChanges({ resultset: [row("000001", "000009"), row("000002", "000009"), row("000003", "000003"), ...filler] });
  assert.throws(() => parseChanges({ resultset: [row("000001", "000008"), row("000001", "000009"), ...filler] }), /più di un comune/);
  const square = (x: number): Ring => [
    [x, 0],
    [x, 1000],
    [x + 1000, 1000],
    [x + 1000, 0],
    [x, 0]
  ];
  const feature = (id: string, type: string, coordinates: unknown, country = "IT"): unknown => ({
    properties: { GISCO_ID: `${country}_${id}`, CNTR_CODE: country, LAU_NAME: id },
    geometry: { type, coordinates }
  });
  const features = [
    feature("000001", "Polygon", [square(0)]),
    feature("000002", "MultiPolygon", [[square(1000)], [square(9000)]]),
    feature("000003", "Polygon", [square(2000)]),
    feature("000001", "Polygon", [square(3000)], "FR")
  ];
  const borders = parseLauBorders({ features }, changes);
  assert.deepEqual(
    borders.map(border => [border.code, border.rings.length]),
    [
      ["000009", 3],
      ["000003", 1]
    ]
  );
  assert.deepEqual(borderingShapes(borders.map(border => border.rings)), [[1], [0]], "un comune fuso non confina con sé stesso");
  assert.throws(() => parseLauBorders({ features: [feature("999999", "Polygon", [square(0)])] }, changes), /999999/);
});

void test("la legenda della mappa di /regioni: quattro parti di 100 che si sommano, le due blu alla risposta", async () => {
  const transfers = await read("comuni-transfers.json");
  assert.ok(isComuniTransfersSnapshot(transfers));
  const texts = transfersTexts(translator({}), "it-IT", transfers);
  const parts = [1, 2, 3, 4].map(step => Number.parseInt(texts[`regions-band-${String(step)}-count`] ?? "", 10));
  assert.equal(
    parts.reduce((total, part) => total + part, 0),
    100
  );
  assert.equal((parts[2] ?? 0) + (parts[3] ?? 0), Number.parseInt(texts["regions-transfers-value"] ?? "", 10));
  for (const [index, part] of parts.entries()) assert.ok(Math.abs(part - (100 * (transfers.bands[index] ?? 0)) / transfers.count) < 1.5);
});
