import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  EU,
  ITALY,
  breakIndices,
  composition,
  firstCommon,
  labourFigures,
  labourPanels,
  labourTables,
  labourTexts,
  labourWidths,
  latestCommon,
  rateSeries
} from "../src/site/labour-model.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isComeVaSnapshot, type ComeVaSnapshot, type LabourGeo, type LabourSex } from "../src/site/types.ts";

// /lavoro sul modello A2 (consegna in docs/design/developer-handoff, «Lavoro»): ogni cifra della pagina
// esce da src/site/labour-model.ts sui tassi Eurostat di come-va.json. Qui i conti si rifanno a mano
// sullo snapshot, e i casi limite (rottura di serie, base comune, arrotondamento) su serie finte.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<ComeVaSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(parsed), "come-va.json nella forma del tipo");
  return parsed;
}

const rate = (data: ComeVaSnapshot, indicator: "employment" | "activity", geo: LabourGeo, sex: LabourSex, index: number): number =>
  must(rateSeries(data.labour, indicator, geo, sex).values[index], `${indicator} ${geo} ${sex} al trimestre ${String(index)}`);

void test("lo snapshot ha i tassi Eurostat in percentuale della popolazione 15-64, non i vecchi conteggi in migliaia", async () => {
  const data = await snapshot();
  const employment = must(
    data.source.datasets.find(item => item.id === "employmentRate"),
    "serie del tasso di occupazione"
  );
  const activity = must(
    data.source.datasets.find(item => item.id === "activityRate"),
    "serie del tasso di attività"
  );
  assert.match(employment.apiUrl, /lfsi_emp_q\/Q\.EMP_LFS\.SA\.T\+F\+M\.Y15-64\.PC_POP\.IT\+EU27_2020/);
  assert.match(activity.apiUrl, /lfsi_emp_q\/Q\.ACT\.SA\.T\+F\+M\.Y15-64\.PC_POP\.IT\+EU27_2020/);
  assert.ok(!data.source.datasets.some(item => item.apiUrl.includes("THS_PER")), "nessuna serie in migliaia di persone");
  assert.equal(data.labour.quarters[0], "2009-Q1");
  // Il T1 2018 italiano è segnalato da Eurostat come rottura di serie (b) in tutte e sei le serie
  // italiane, e il valore resta: non diventa un buco.
  for (const indicator of ["employment", "activity"] as const)
    for (const sex of ["T", "F", "M"] as const) {
      const series = rateSeries(data.labour, indicator, ITALY, sex);
      assert.equal(series.flags?.["2018-Q1"], "b", `${indicator} ${sex}: flag b nel T1 2018`);
      assert.ok(series.values[data.labour.quarters.indexOf("2018-Q1")] != null, `${indicator} ${sex}: il valore segnalato resta`);
    }
});

void test("Domanda 1: Italia e UE-27 nell'ultimo trimestre comune, distanza in punti, barre su 100", async () => {
  const data = await snapshot();
  const figures = must(labourFigures(data), "cifre");
  const last = latestCommon(data.labour);
  assert.equal(figures.last, last);
  // Nessun trimestre dopo quello scelto ha tutte le serie: è davvero l'ultimo comune.
  for (let index = last + 1; index < data.labour.quarters.length; index += 1)
    assert.ok(
      (["IT", "EU27_2020"] as const).some(geo =>
        (["T", "F", "M"] as const).some(sex => rateSeries(data.labour, "employment", geo, sex).values[index] == null)
      ) ||
        rateSeries(data.labour, "activity", ITALY, "T").values[index] == null ||
        rateSeries(data.labour, "activity", EU, "T").values[index] == null
    );
  assert.equal(figures.italy, rate(data, "employment", ITALY, "T", last));
  assert.equal(figures.eu, rate(data, "employment", EU, "T", last));
  const texts = must(labourTexts(italian, "it-IT", data), "scritte");
  const gap = Math.round((figures.eu - figures.italy) * 10) / 10;
  assert.equal(texts["labour-level-value"], `${figures.italy.toFixed(1).replace(".", ",")}%`);
  assert.match(must(texts["labour-level-note"], "nota"), new RegExp(`${Math.abs(gap).toFixed(1).replace(".", ",")}\\u00a0punti percentuali in (più|meno)`));
  const widths = must(labourWidths(data), "larghezze");
  assert.equal(widths["labour-level-it"], `${String(Math.round(figures.italy * 10) / 10)}%`, "la riga intera è 100 persone su 100");
  assert.equal(widths["labour-level-eu"], `${String(Math.round(figures.eu * 10) / 10)}%`);
});

void test("Domanda 2: la variazione è in punti percentuali, non in percentuale, dal primo trimestre comune", async () => {
  const data = await snapshot();
  const figures = must(labourFigures(data), "cifre");
  const first = firstCommon(data.labour);
  assert.equal(first, 0, "con lo snapshot di oggi Italia e UE-27 partono insieme dal T1 2009");
  const change = Math.round((figures.italy - rate(data, "employment", ITALY, "T", first)) * 10) / 10;
  const texts = must(labourTexts(italian, "it-IT", data), "scritte");
  assert.equal(texts["labour-history-value"], `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1).replace(".", ",")}\u00a0punti`);
  assert.doesNotMatch(Object.values(texts).join(" "), /\d%\s+in più|crescita del \d/, "nessuna variazione di un tasso detta in percentuale");
  // La distanza del grafico: UE-27 meno Italia, trimestre per trimestre, arrotondata al decimale.
  const panels = labourPanels(data);
  data.labour.quarters.forEach((_, index) => {
    const expected = Math.round((rate(data, "employment", EU, "T", index) - rate(data, "employment", ITALY, "T", index)) * 10) / 10;
    assert.equal(panels.gap.values[index], expected);
  });
  assert.match(must(texts["labour-history-caption"], "didascalia"), /T1 2018/, "la didascalia dice dove la serie italiana si interrompe");
});

void test("la rottura di serie interrompe la linea: l'indice viene dai flag, il valore resta", async () => {
  const data = await snapshot();
  const italy = rateSeries(data.labour, "employment", ITALY, "T");
  assert.deepEqual(breakIndices(data.labour, italy), [data.labour.quarters.indexOf("2018-Q1")]);
  assert.deepEqual(breakIndices(data.labour, rateSeries(data.labour, "employment", EU, "T")), []);
  // Un flag che non è una rottura (p, provvisorio) non interrompe la linea.
  assert.deepEqual(breakIndices(data.labour, { values: italy.values, flags: { "2020-Q1": "p", "2010-Q2": "bp" } }), [data.labour.quarters.indexOf("2010-Q2")]);
  const panels = labourPanels(data);
  assert.deepEqual(panels.total.italy.breaks, breakIndices(data.labour, italy));
  assert.deepEqual(panels.women.italy.breaks, breakIndices(data.labour, rateSeries(data.labour, "employment", ITALY, "F")));
});

void test("Domanda 3: donne e uomini, ognuno con il proprio dato UE-27 nello stesso trimestre", async () => {
  const data = await snapshot();
  const figures = must(labourFigures(data), "cifre");
  const last = figures.last;
  assert.equal(figures.womenItaly, rate(data, "employment", ITALY, "F", last));
  assert.equal(figures.womenEu, rate(data, "employment", EU, "F", last));
  assert.equal(figures.menItaly, rate(data, "employment", ITALY, "M", last));
  assert.equal(figures.menEu, rate(data, "employment", EU, "M", last));
  const texts = must(labourTexts(italian, "it-IT", data), "scritte");
  const women = Math.abs(Math.round((figures.womenItaly - figures.womenEu) * 10) / 10);
  const men = Math.abs(Math.round((figures.menItaly - figures.menEu) * 10) / 10);
  assert.equal(texts["labour-sex-value"], `${women.toFixed(1).replace(".", ",")}\u00a0punti`);
  assert.match(must(texts["labour-sex-note"], "nota"), new RegExp(`${men.toFixed(1).replace(".", ",")}\\u00a0punti`));
  assert.match(must(texts["labour-sex-label"], "etichetta"), /^Donne, T\d \d{4}: Italia (sotto|sopra) l’UE-27 di$/);
});

void test("Domanda 4: occupate, in cerca e inattive su 100 persone, sulla stessa base, sommano a 100", async () => {
  const data = await snapshot();
  const figures = must(labourFigures(data), "cifre");
  for (const geo of [ITALY, EU]) {
    const mix = figures.composition[geo];
    assert.equal(mix.employed, rate(data, "employment", geo, "T", figures.last));
    assert.equal(mix.looking, Math.round((rate(data, "activity", geo, "T", figures.last) - mix.employed) * 10) / 10);
    assert.equal(mix.inactive, Math.round((100 - rate(data, "activity", geo, "T", figures.last)) * 10) / 10);
    assert.ok(Math.abs(mix.employed + mix.looking + mix.inactive - 100) < 0.05 + 1e-9, `${geo}: le tre quote fanno 100 entro l'arrotondamento`);
  }
  // Su serie finte: una differenza a un decimale resta a un decimale (67,1 − 63,2 = 3,9, non 3,8999…).
  assert.deepEqual(composition(63.2, 67.1), { employed: 63.2, looking: 3.9, inactive: 32.9 });
  const texts = must(labourTexts(italian, "it-IT", data), "scritte");
  const notWorking = Math.round((figures.composition.IT.looking + figures.composition.IT.inactive) * 10) / 10;
  assert.equal(texts["labour-groups-value"], notWorking.toFixed(1).replace(".", ","));
  const tables = must(labourTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.groups.rows.length, 4, "occupate, in cerca, inattive e il totale");
  assert.deepEqual(tables.groups.rows.at(-1), ["Totale", "100,0", "100,0"]);
  assert.equal(tables.history.rows.length, data.labour.quarters.length, "una riga per trimestre");
  assert.ok(
    tables.history.rows.some(row => row[0] === "T1 2018" && row[1]?.endsWith("(b)")),
    "il valore segnalato porta il suo flag"
  );
});

void test("le frasi non danno cause e non parlano del tasso di disoccupazione come di una quota su 100 persone", async () => {
  const data = await snapshot();
  for (const [t, locale] of [
    [italian, "it-IT"],
    [english, "en-GB"]
  ] as const) {
    const texts = must(labourTexts(t, locale, data), `scritte ${locale}`);
    const all = Object.values(texts).join(" ");
    assert.doesNotMatch(all, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(all, /tasso di disoccupazione|unemployment rate/i);
    assert.doesNotMatch(all, /governo|government/i, "la risposta non dipende dai governi");
  }
});

// La pagina: l'h1 è la domanda del menu, quattro domande numerate in ordine, nessuna scheda scura, i
// quattro grafici e le tre tabelle, il limite sul tasso di disoccupazione visibile senza aprire nulla.
void test("la pagina /lavoro apre con la risposta e ha le quattro domande in ordine", async () => {
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const entry = nav.indexOf('href: "/lavoro",');
  const question = must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], "domanda di /lavoro");
  assert.equal(question, "Quante persone lavorano in Italia?");
  for (const [page, title] of [
    ["../public/lavoro.html", question],
    ["../public/en/lavoro.html", must(EN[question], "traduzione della domanda")]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: l'h1 è la domanda del menu`);
    assert.match(html, /<b id="lavoro-intro-answer" data-lead="labour-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta già nell'HTML`);
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 4, `${page}: quattro domande numerate`);
    const order = ["lavoro-intro-answer", "tasso-occupazione", "storia", "donne-uomini", "chi-non-lavora"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1) && order.every((at, index) => index === 0 || at > (order[index - 1] ?? 0)), `${page}: domande in ordine`);
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura`);
    for (const id of ["labour-total-chart", "labour-gap-chart", "labour-women-chart", "labour-men-chart"]) assert.match(html, new RegExp(`id="${id}"`));
    for (const kind of ["history", "sex", "groups"]) assert.match(html, new RegExp(`data-labour-table="${kind}"`), `${page}: la tabella ${kind}`);
    assert.match(html, /<p class="card-callout">[^<]*(tasso di disoccupazione|unemployment rate)/, `${page}: il limite si legge senza aprire i dettagli`);
    assert.doesNotMatch(html, /data-come-va/, `${page}: la scheda per governo di prima non c'è più`);
  }
});
