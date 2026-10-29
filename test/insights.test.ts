import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import {
  INCOME_THRESHOLD,
  INSIGHT_IDS,
  type Insight,
  debtRankFigures,
  debtRankInsight,
  growthFigures,
  growthInsight,
  incomeFigures,
  incomeInsight,
  insightsLead,
  interestFigures,
  interestInsight,
  regionsFigures,
  regionsInsight,
  wealthFigures,
  wealthInsight,
  workersFigures,
  workersInsight
} from "../src/site/insights-model.ts";
import { translator } from "../src/site/leads.ts";
import {
  type ComeVaSnapshot,
  type EuropeWireSnapshot,
  type IncomeSnapshot,
  type PensionsSnapshot,
  type SnapshotGuard,
  type StateAccountSnapshot,
  type TerritorialAccountsSnapshot,
  type WealthSnapshot,
  isComeVaSnapshot,
  isEuropeDebtSnapshot,
  isIncomeSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";

// Le sette schede di /in-un-grafico: ogni cifra si rifà qui dallo snapshot, per un'altra strada
// (somme e divisioni scritte a mano sui campi del file), e si confronta con quella del modello.
// Che l'HTML dica le stesse frasi dello snapshot lo controlla test/leads.test.ts (build-leads).
const PUBLIC = new URL("../public/", import.meta.url);

function snapshot<T>(file: string, guard: SnapshotGuard<T>): T {
  const payload: unknown = JSON.parse(readFileSync(new URL(`data/${file}`, PUBLIC), "utf8"));
  assert.ok(guard(payload), `${file} fuori forma`);
  return payload;
}

const stateAccount = (): StateAccountSnapshot => snapshot("state-account.json", isStateAccountSnapshot);
const comeVa = (): ComeVaSnapshot => snapshot("come-va.json", isComeVaSnapshot);
const europeDebt = (): EuropeWireSnapshot => snapshot("europe-debt.json", isEuropeDebtSnapshot);
const pensions = (): PensionsSnapshot => snapshot("pensions.json", isPensionsSnapshot);
const income = (): IncomeSnapshot => snapshot("income.json", isIncomeSnapshot);
const wealth = (): WealthSnapshot => snapshot("wealth.json", isWealthSnapshot);
const territorial = (): TerritorialAccountsSnapshot => snapshot("territorial-accounts.json", isTerritorialAccountsSnapshot);

const it = translator({});
const en = translator(EN);
const IT = "it-IT";

// La cifra come la scrive la pagina: un decimale, virgola italiana.
const oneDecimal = (value: number): string => new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

function allInsights(t = it, locale = IT): readonly Insight[] {
  return [
    interestInsight(t, locale, stateAccount()),
    growthInsight(t, locale, comeVa()),
    debtRankInsight(t, locale, europeDebt()),
    workersInsight(t, locale, pensions()),
    incomeInsight(t, locale, income()),
    wealthInsight(t, locale, wealth()),
    regionsInsight(t, locale, territorial())
  ].map((insight, index) => must(insight, `scheda ${INSIGHT_IDS[index] ?? index}`));
}

void test("interessi contro scuola e università: la voce del rendiconto e le missioni 022 e 023 dell'ultimo anno", () => {
  const data = stateAccount();
  const row = must(data.series.at(-1), "ultimo anno del rendiconto");
  let school = 0,
    university = 0,
    debtMission = 0;
  for (const group of [row.deepDetails.currentSpending, row.deepDetails.capitalSpending]) {
    for (const items of Object.values(group)) {
      for (const item of items) {
        if (item.code === "022") school += item.value;
        if (item.code === "023") university += item.value;
        if (item.code === "034") debtMission += item.value;
      }
    }
  }
  const figures = must(interestFigures(data), "cifre degli interessi");
  assert.equal(figures.year, row.year);
  assert.equal(figures.interest, row.actual.interestSpending);
  assert.equal(figures.school, school);
  assert.equal(figures.university, university);
  assert.equal(figures.debtMission, debtMission);
  assert.ok(figures.interest > school + university, "il fatto della scheda: più interessi che scuola e università");
  // D29: la somma mostrata è la somma delle due cifre mostrate, al decimo di miliardo.
  assert.equal(
    oneDecimal(figures.education / 1e9),
    oneDecimal(Number(oneDecimal(school / 1e9).replace(",", ".")) + Number(oneDecimal(university / 1e9).replace(",", ".")))
  );
  const insight = must(interestInsight(it, IT, data), "scheda degli interessi");
  assert.ok(insight.title.includes(`${oneDecimal(row.actual.interestSpending / 1e9)}\u00a0mld\u00a0€`), insight.title);
  assert.ok(insight.title.includes(String(row.year)));
  const lead = must(insightsLead(it, IT, data), "frase d'apertura");
  assert.ok(lead.includes(`${oneDecimal(figures.education / 1e9)}\u00a0mld\u00a0€`), lead);
});

void test("interessi: un ultimo anno senza il dettaglio per missione non cancella la scheda, vale l'anno prima", () => {
  const data = stateAccount();
  const last = must(data.series.at(-1), "ultimo anno del rendiconto");
  const expected = must(interestFigures(data), "cifre degli interessi sullo snapshot vero");
  // Un anno nuovo con i saldi (interessi compresi) ma senza missioni: come un rendiconto appena uscito
  // di cui BDAP non ha ancora pubblicato il dettaglio.
  const bare = {
    ...last,
    year: last.year + 1,
    deepDetails: { taxRevenue: {}, otherRevenue: {}, currentSpending: {}, capitalSpending: {} }
  };
  const later: StateAccountSnapshot = { ...data, series: [...data.series, bare] };
  const figures = must(interestFigures(later), "cifre degli interessi con l'ultimo anno senza missioni");
  assert.equal(figures.year, last.year);
  assert.deepEqual(figures, expected);
  assert.ok(insightsLead(it, IT, later), "la frase d'apertura resta");
  assert.ok(interestInsight(it, IT, later), "la prima scheda resta");
});

void test("PIL dal 2000: la crescita è il rapporto fra l'ultimo trimestre comune e il primo, per Italia e UE-27", () => {
  const data = comeVa();
  const italy = must(data.gdp.series["IT"], "PIL Italia");
  const eu = must(data.gdp.series["EU27_2020"], "PIL UE-27");
  let end = data.gdp.quarters.length - 1;
  while (end > 0 && (italy[end] == null || eu[end] == null)) end -= 1;
  const figures = must(growthFigures(data), "cifre del PIL");
  assert.equal(figures.start, data.gdp.quarters[0]);
  assert.equal(figures.end, data.gdp.quarters[end]);
  assert.equal(figures.italy, (must(italy[end], "fine Italia") / must(italy[0], "inizio Italia") - 1) * 100);
  assert.equal(figures.eu, (must(eu[end], "fine UE") / must(eu[0], "inizio UE") - 1) * 100);
  const insight = must(growthInsight(it, IT, data), "scheda del PIL");
  assert.ok(insight.title.includes(`${oneDecimal(figures.italy)}%`) && insight.title.includes(`${oneDecimal(figures.eu)}%`), insight.title);
  assert.ok(insight.caption.includes("calcolo del portale"), "il riporto a 100 è dichiarato");
  assert.equal(insight.chart.kind, "lines");
});

void test("debito in % del PIL: la posizione dell'Italia fra i 27 Stati, contata a mano sul file compatto", () => {
  const wire = europeDebt();
  const figures = must(debtRankFigures(wire), "cifre della classifica");
  const series = must(wire.series.debt?.PC_GDP, "debito in % del PIL");
  const valueOf = (geo: string): number | null => {
    const entry = series[geo];
    return entry ? (entry.values[figures.year - entry.from] ?? null) : null;
  };
  const italy = must(valueOf("IT"), "debito Italia");
  const countries = Object.keys(series).filter(geo => geo.length === 2);
  const higher = countries.filter(geo => {
    const value = valueOf(geo);
    return value !== null && Math.round(value * 10) > Math.round(italy * 10);
  }).length;
  assert.equal(countries.length, 27);
  assert.equal(figures.value, italy);
  assert.equal(figures.rank, higher + 1);
  assert.equal(figures.count, countries.filter(geo => valueOf(geo) !== null).length);
  assert.equal(figures.eu, valueOf("EU27_2020"));
  const insight = must(debtRankInsight(it, IT, wire), "scheda della classifica");
  assert.ok(insight.title.includes(`${oneDecimal(italy)}%`), insight.title);
  assert.equal(insight.table?.rows.length, figures.count + 1, "la tabella ha tutti gli Stati e la media UE-27");
  if (insight.chart.kind !== "bars") assert.fail("la classifica è un elenco di barre");
  assert.equal(
    insight.chart.bars
      .filter(bar => bar.role === "answer")
      .map(bar => bar.key)
      .join(),
    "IT",
    "una sola barra in primario, l'Italia"
  );
});

void test("occupati per pensionato: l'ultimo anno con le due serie, diviso come lo scrive Eurostat", () => {
  const data = pensions();
  const row = must(
    data.workersAndPensioners.filter(item => item.employed !== null && item.pensioners !== null && item.pensioners > 0).at(-1),
    "ultimo anno con le due serie"
  );
  const figures = must(workersFigures(data), "cifre del rapporto");
  assert.equal(figures.year, row.year);
  assert.equal(figures.ratio, must(row.employed, "occupati") / must(row.pensioners, "pensionati"));
  const insight = must(workersInsight(it, IT, data), "scheda del rapporto");
  const twoDecimals = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(figures.ratio);
  assert.ok(insight.title.includes(twoDecimals), insight.title);
  assert.ok(insight.caption.includes("calcolo del portale"));
});

void test("dichiaranti fino a 20.000 euro: le classi MEF sotto la soglia, con i due estremi delle celle non pubblicate", () => {
  const data = income();
  const under = new Set(data.bands.flatMap((band, index) => (band.upper !== null && band.upper <= INCOME_THRESHOLD ? [index] : [])));
  let low = 0,
    high = 0;
  for (const group of data.groups) {
    const known = group.counts.reduce<number>((sum, count, index) => sum + (under.has(index) ? (count ?? 0) : 0), 0);
    const hidden = group.counts.flatMap((count, index) => (count === null ? [index] : []));
    const residual = group.total - group.counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
    const inside = hidden.filter(index => under.has(index)).length;
    low += known + (inside > 0 && inside === hidden.length ? residual : 0);
    high += known + (inside > 0 ? residual : 0);
  }
  const figures = must(incomeFigures(data), "cifre dei redditi");
  assert.deepEqual(figures.under, [low, high]);
  assert.equal(figures.underShare, Math.round((low / data.total) * 100));
  assert.equal(figures.underShare, Math.round((high / data.total) * 100), "i due estremi danno lo stesso intero");
  assert.equal(figures.underShare + figures.overShare, 100);
  const insight = must(incomeInsight(it, IT, data), "scheda dei redditi");
  assert.ok(insight.title.includes(`${figures.underShare}%`) && insight.title.includes("20.000"), insight.title);
  assert.ok(insight.caption.includes("calcolo del portale"));
});

void test("il 10% più ricco: la quota pubblicata dalla Banca d'Italia (top10Share), primo e ultimo periodo", () => {
  const data = wealth();
  const published = data.series.filter(row => row.top10Share !== null);
  const figures = must(wealthFigures(data), "cifre della ricchezza");
  assert.deepEqual(figures.first, { year: must(published[0], "primo anno").year, share: must(published[0], "primo anno").top10Share });
  assert.deepEqual(figures.latest, { year: must(published.at(-1), "ultimo anno").year, share: must(published.at(-1), "ultimo anno").top10Share });
  // Il 2012 pubblicato è 53,0: la quota ricalcolata dai totali delle fasce direbbe 52,9.
  const shares = new Map(figures.points.map(point => [point.year, point.share]));
  for (const row of data.series) assert.equal(shares.get(row.year), row.top10Share, `quota del ${row.year}`);
  const insight = must(wealthInsight(it, IT, data), "scheda della ricchezza");
  assert.ok(insight.title.includes(`${oneDecimal(figures.latest.share)}%`) && insight.title.includes(`${oneDecimal(figures.first.share)}%`), insight.title);
  assert.ok(insight.caption.includes("come la pubblica la Banca d’Italia"));
  if (insight.chart.kind !== "lines") assert.fail("la quota nel tempo è una linea");
  assert.equal(insight.chart.zeroBased, true, "una quota parte da zero");
});

// Il residuo è quello di /regioni: entrate meno spese senza gli interessi sul debito, che i CPT contano
// nella regione di chi detiene i titoli di Stato (guida CPT del 2007, paragrafo 5.3).
void test("territori che versano più di quanto ricevono: entrate meno spese senza interessi dell'ultimo anno CPT", () => {
  const data = territorial();
  const index = data.years.length - 1;
  const positive = data.regions.filter(
    region => must(region.revenue.total[index], "entrate") - (must(region.spending.total[index], "spese") - must(region.interest[index], "interessi")) > 0
  ).length;
  const figures = must(regionsFigures(data), "cifre dei territori");
  assert.equal(figures.year, data.years.at(-1));
  assert.equal(figures.positive, positive);
  assert.equal(figures.total, data.regions.length);
  const insight = must(regionsInsight(it, IT, data), "scheda dei territori");
  assert.ok(insight.title.includes(`${positive} territori su ${data.regions.length}`), insight.title);
  assert.ok(insight.caption.includes("calcolo del portale"));
  if (insight.chart.kind !== "columns") assert.fail("i territori sono colonne sopra e sotto lo zero");
  assert.equal(insight.chart.columns.filter(column => column.role === "answer").length, positive);
  assert.equal(insight.chart.columns.filter(column => column.named).length, 2, "i nomi solo sulla prima e sull'ultima colonna");
});

void test("ogni scheda ha titolo, didascalia breve, metodo e fonte con il codice e una data, in italiano e in inglese", () => {
  for (const [t, locale] of [
    [it, IT],
    [en, "en-GB"]
  ] as const) {
    const insights = allInsights(t, locale);
    assert.deepEqual(
      insights.map(insight => insight.id),
      [...INSIGHT_IDS]
    );
    for (const insight of insights) {
      assert.ok(/\d/.test(insight.title), `${insight.id}: il titolo è un fatto con il suo numero`);
      assert.ok(insight.title.length <= 100, `${insight.id}: titolo di ${insight.title.length} caratteri`);
      assert.ok(insight.caption.length <= 180, `${insight.id}: didascalia di ${insight.caption.length} caratteri`);
      assert.ok(insight.method.length > 0, `${insight.id}: senza metodo`);
      assert.ok(insight.source.links.length > 0 && insight.source.links.every(link => link.url.startsWith("https://")), `${insight.id}: fonte senza indirizzo`);
      assert.ok(/\d{4}/.test(insight.source.date), `${insight.id}: fonte senza data`);
      assert.doesNotMatch(`${insight.title} ${insight.caption}`, /—/, `${insight.id}: niente trattini lunghi`);
    }
  }
});

void test("la pagina mostra tre schede e mette le altre quattro dietro un dettaglio, in italiano e in inglese", () => {
  for (const file of ["in-un-grafico.html", "en/in-un-grafico.html"]) {
    const html = readFileSync(new URL(file, PUBLIC), "utf8");
    const more = html.indexOf("data-insights-more");
    const cards = [...html.matchAll(/data-insight="(\w+)"/g)].map(match => ({ id: match[1], at: match.index }));
    assert.deepEqual(
      cards.map(card => card.id),
      [...INSIGHT_IDS],
      `${file}: le sette schede, nell'ordine del modello`
    );
    assert.equal(cards.filter(card => card.at < more).length, 3, `${file}: tre schede in vista (D38)`);
    assert.equal((html.match(/class="insight-open" href="\/(?:en\/)?[a-z-]+(?:#[\w-]+)?"/g) ?? []).length, 7, `${file}: ogni scheda porta alla sua pagina`);
  }
});
