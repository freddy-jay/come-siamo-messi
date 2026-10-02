import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GROUPS } from "../scripts/sync-wealth.ts";
import { breakdownShare, breakdownTotal, pickBreakdown } from "../src/site/breakdown.ts";
import { WEALTH_GROUP_KEYS, hasCompleteWealthGroups, parseWealthAmount } from "../src/site/wealth-model.ts";
import { numberFormat } from "../src/site/text.ts";
import { isDebtSnapshot, isWealthSnapshot, type DebtHoldersRow, type DebtSnapshot, type WealthSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";

// Le quote si leggono come le scrive il sito: un decimale, con la virgola.
const oneDecimal = numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

async function wealthSnapshot(): Promise<WealthSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/wealth.json", import.meta.url), "utf8"));
  if (!isWealthSnapshot(parsed)) throw new Error("public/data/wealth.json non ha la forma di WealthSnapshot");
  return parsed;
}

async function debtSnapshot(): Promise<DebtSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  if (!isDebtSnapshot(parsed)) throw new Error("public/data/debt.json non ha la forma di DebtSnapshot");
  return parsed;
}

// Una barra delle fasce come la costruisce la prima scheda di /ricchezza: il valore è la quota
// pubblicata del patrimonio di tutte le famiglie, published è la quota stessa, come la risposta la
// stampa.
interface WealthBar {
  readonly key: string;
  readonly label: string;
  readonly short: string;
  readonly value: number;
  readonly published: number;
}

// Le barre dell'ultimo anno con la ricchezza netta, e il patrimonio di tutte le famiglie (la base).
async function latestWealthBars(): Promise<{ readonly base: number; readonly year: number; readonly bars: readonly WealthBar[] }> {
  const data = await wealthSnapshot();
  const row = must(data.series.filter(item => Number.isFinite(item.netWealth)).at(-1), "ultimo anno con la ricchezza netta");
  const base = must(row.netWealth, "ricchezza netta dell'ultimo anno");
  const bars = data.groups.flatMap(group => {
    const share = group.years.find(item => item.year === row.year)?.shareOfNetWealth;
    return share == null ? [] : [{ key: group.key, label: group.label, short: group.label, value: (base * share) / 100, published: share }];
  });
  return { base, year: row.year, bars };
}

// Senza un totale pubblicato a parte, il cento per cento delle barre è la somma delle voci; una
// scomposizione vuota non divide per zero.
void test("il cento per cento delle barre è la somma delle voci, o il totale che la fonte pubblica", () => {
  assert.equal(breakdownTotal([30, 20, 50]), 100);
  assert.equal(breakdownTotal([]), 1, "una scomposizione vuota vale 1, non 0");
  assert.equal(breakdownTotal([30, 20, 49.9], 100), 100, "con il totale pubblicato le voci non si riportano a cento");
  assert.equal(breakdownShare(25, 200), 12.5);
});

// /ricchezza: la frase in cima, la cifra grande della prima scheda e la barra del 10% più ricco
// dicono la stessa quota. Le quote pubblicate delle sei fasce sono arrotondate e sommano a 99,9:
// misurate sulla loro somma, la barra diceva 60,7% sotto una risposta di 60,6%. Il grafico a voci
// (categoryBarStage e mountCategoryBars in app/charts.ts) misura le barre con breakdownTotal e il
// totale nazionale come base: è il conto che si prova qui.
void test("le barre delle fasce si misurano sul patrimonio di tutte le famiglie: barra e risposta dicono la stessa quota", async () => {
  const { base, year, bars } = await latestWealthBars();
  assert.ok(hasCompleteWealthGroups(bars), `nel ${year} ci sono tutte le fasce`);
  const total = breakdownTotal(
    bars.map(bar => bar.value),
    base
  );
  for (const bar of bars)
    assert.equal(
      oneDecimal.format(breakdownShare(bar.value, total)),
      oneDecimal.format(bar.published),
      `${bar.key}: la barra dice la quota pubblicata, come la risposta`
    );
  const top = must(
    bars.find(bar => bar.key === "d10"),
    "il 10% più ricco"
  );
  assert.equal(oneDecimal.format(pickBreakdown(bars, "d10", top, base).share), oneDecimal.format(top.published), "la cifra grande e la barra coincidono");
  // Il motivo del totale pubblicato: dove le quote non sommano a cento, riportarle alla loro somma
  // cambierebbe almeno una cifra rispetto a quella pubblicata.
  const publishedSum = bars.reduce((sum, bar) => sum + bar.published, 0);
  if (Math.abs(publishedSum - 100) >= 0.05) {
    const withoutBase = breakdownTotal(bars.map(bar => bar.value));
    assert.ok(
      bars.some(bar => oneDecimal.format(breakdownShare(bar.value, withoutBase)) !== oneDecimal.format(bar.published)),
      "senza il totale pubblicato almeno una barra direbbe una quota diversa da quella pubblicata"
    );
  }
});

// Una fascia che manca, o contata due volte, non fa una ripartizione: le altre non si riportano a
// cento.
void test("la ripartizione per fasce è completa solo con tutte e sei le fasce, una volta ciascuna", async () => {
  assert.deepEqual(
    [...WEALTH_GROUP_KEYS],
    GROUPS.map(group => group.key),
    "le fasce sono quelle che scrive sync-wealth.ts"
  );
  const all = WEALTH_GROUP_KEYS.map(key => ({ key }));
  assert.equal(hasCompleteWealthGroups(all), true);
  assert.equal(hasCompleteWealthGroups(all.filter(item => item.key !== "d7")), false, "manca il settimo decile");
  assert.equal(hasCompleteWealthGroups([...all.filter(item => item.key !== "d7"), { key: "d8" }]), false, "una fascia doppia al posto di una mancante");
  assert.equal(hasCompleteWealthGroups([...all, { key: "d10" }]), false, "sette voci per sei fasce");
  assert.equal(hasCompleteWealthGroups([]), false);
  const data = await wealthSnapshot();
  for (const row of data.series) {
    const items = data.groups.flatMap(group => (group.years.find(item => item.year === row.year)?.shareOfNetWealth == null ? [] : [{ key: group.key }]));
    assert.ok(hasCompleteWealthGroups(items), `nel ${row.year} lo snapshot ha tutte le fasce`);
  }
});

// «Dove ti collochi?» mostra il patrimonio con i separatori delle migliaia («178.112»), e legge
// quello che il lettore scrive con o senza: punto, virgola, apostrofo, spazio, «€», il meno
// tipografico, i decimali. Un testo che non è un numero non diventa un patrimonio.
void test("il campo del patrimonio legge i numeri come li scrive una persona", () => {
  assert.equal(parseWealthAmount("178112"), 178112);
  assert.equal(parseWealthAmount("178.112"), 178112);
  assert.equal(parseWealthAmount("178,112"), 178112, "la virgola delle migliaia in inglese");
  assert.equal(parseWealthAmount("1.250.000 €"), 1250000);
  assert.equal(parseWealthAmount("1 250 000"), 1250000);
  assert.equal(parseWealthAmount("1'250'000"), 1250000);
  assert.equal(parseWealthAmount("178.112,50"), 178112.5);
  assert.equal(parseWealthAmount("−15.000"), -15000, "un patrimonio netto negativo, con il meno tipografico");
  assert.equal(parseWealthAmount(""), null);
  assert.equal(parseWealthAmount("abc"), null);
  assert.equal(parseWealthAmount("12.34.5"), null, "gruppi che non sono migliaia");
});

// /debito-pubblico: nelle scomposizioni la cifra grande è la voce scelta, non il totale dell'anno.
// debtSliceAnswer (app/debt.ts) stampa quello che pickBreakdown sceglie: la voce, il totale delle
// barre e la quota. La voce di partenza (la prima barra) non sta nella scelta del lettore: la si
// prende con un ripiego, e una chiave che non c'è ricade lì.
void test("la risposta di una scomposizione del debito è la voce scelta, con la stessa quota della barra", async () => {
  const data = await debtSnapshot();
  const holders = ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"] as const;
  const rows = data.holders.filter(row => holders.every(key => Number.isFinite(row[key])));
  const itemsOf = (row: DebtHoldersRow): { key: string; value: number }[] => holders.map(key => ({ key, value: row[key] }));
  const latestRow = must(rows.at(-1), "ultimo anno dei detentori");
  const latest = itemsOf(latestRow);
  const first = must(latest[0], "prima voce");
  const total = latest.reduce((sum, item) => sum + item.value, 0);
  const foreign = pickBreakdown(latest, "restOfWorld", first);
  assert.equal(foreign.selected.key, "restOfWorld");
  assert.equal(foreign.total, total, "il totale è quello delle barre");
  assert.equal(foreign.share, breakdownShare(foreign.selected.value, breakdownTotal(latest.map(item => item.value))), "la quota è quella della barra");
  assert.equal(pickBreakdown(latest, null, first).selected.key, "centralBank", "senza scelta del lettore: la voce di partenza");
  assert.equal(pickBreakdown(latest, "nessuna", first).selected.key, "centralBank", "una chiave che non c'è ricade sulla voce di partenza");
  // Cambiando anno la voce scelta resta, e la quota si misura sul totale di quell'anno.
  const earlierRow = must(rows[0], "primo anno dei detentori");
  const earlier = itemsOf(earlierRow);
  const before = pickBreakdown(earlier, "restOfWorld", first);
  assert.equal(before.selected.key, "restOfWorld");
  assert.equal(
    before.total,
    earlier.reduce((sum, item) => sum + item.value, 0),
    `la quota del ${earlierRow.year} si misura sul totale del ${earlierRow.year}`
  );
});

// Il grafico a voci e le risposte delle schede prendono il cento per cento dallo stesso posto: se
// un giorno uno dei due tornasse a calcolarlo da sé, barra e cifra grande potrebbero divergere.
void test("il grafico a voci e le risposte delle schede usano lo stesso cento per cento", async () => {
  const read = async (path: string): Promise<string> => readFile(new URL(path, import.meta.url), "utf8");
  const charts = await read("../src/site/app/charts.ts");
  assert.equal(
    (charts.match(/breakdownTotal\(/g) ?? []).length,
    3,
    "categoryBarStage, mountCategoryBars e categoryListStage (l'elenco della scheda leggera) misurano le barre con breakdownTotal"
  );
  assert.match(await read("../src/site/app/debt.ts"), /pickBreakdown\(/, "le scomposizioni del debito scelgono la voce con pickBreakdown");
  assert.match(await read("../src/site/app/wealth.ts"), /pickBreakdown\(/, "la composizione della ricchezza sceglie la voce con pickBreakdown");
});

// Installare i globali con un'assegnazione non tipizza: document e window sono le interfacce vere
// del DOM, che il finto ambiente non soddisfa e non deve soddisfare (come in card-anatomy.test.ts).
function install(name: string, value: unknown): void {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true, enumerable: true });
}

// Il grafico a voci stesso: categoryBarStage scrive le quote delle barre nella frase dell'immagine
// (quella che lo screen reader legge, con le stesse cifre disegnate sulle barre) e, sotto le barre, da
// dove vengono. Con il patrimonio di tutte le famiglie come base il 10% più ricco dice 60,6% come la
// risposta; senza, 60,7%. Le quote delle fasce sono quelle pubblicate: la riga sotto le barre non le
// chiama un calcolo del portale. Al caricamento app/charts.ts legge la lingua della pagina e i colori
// del foglio di stile: riceve un documento finto con quel poco, installato prima di importarlo.
void test("le barre delle fasce dicono la quota della risposta, come la pubblica la fonte", async () => {
  install("document", { documentElement: { lang: "it" } });
  install("getComputedStyle", () => ({ getPropertyValue: (): string => "1px" }));
  install("window", globalThis);
  const { categoryBarStage } = await import("../src/site/app/charts.ts");
  const { base, bars } = await latestWealthBars();
  const top = must(
    bars.find(bar => bar.key === "d10"),
    "il 10% più ricco"
  );
  const sharesOf = (markup: string): Map<string, string> => {
    const label = must(/aria-label="([^"]*)"/.exec(markup)?.[1], "frase dell'immagine");
    return new Map(bars.map(bar => [bar.key, must(new RegExp(`${bar.short} ([\\d.,]+)%`).exec(label)?.[1], `quota di ${bar.key}`)]));
  };
  const withBase = categoryBarStage(bars, top, "Ricchezza netta per fascia di famiglie", { base, sharesFrom: "source" });
  const published = sharesOf(withBase);
  for (const bar of bars) assert.equal(published.get(bar.key), oneDecimal.format(bar.published), `${bar.key}: la barra dice la quota pubblicata`);
  assert.match(withBase, /<p class="bar-list-note">Quote come le pubblica la fonte\.<\/p>/, "la riga sotto le barre dice che le quote sono della fonte");
  assert.doesNotMatch(withBase, /calcolo del portale/, "e non le chiama un calcolo del portale");
  const publishedSum = bars.reduce((sum, bar) => sum + bar.published, 0);
  if (Math.abs(publishedSum - 100) >= 0.05) {
    const withoutBase = sharesOf(categoryBarStage(bars, top, "Ricchezza netta per fascia di famiglie"));
    assert.ok(
      bars.some(bar => withoutBase.get(bar.key) !== oneDecimal.format(bar.published)),
      "senza la base le quote si riportano a cento e almeno una cambia"
    );
  }
});
