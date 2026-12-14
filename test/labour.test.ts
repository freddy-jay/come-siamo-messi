import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  EU,
  ITALY,
  breakIndices,
  composition,
  firstCommon,
  euSide,
  labourClasses,
  labourFigures,
  labourHeights,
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

void test("Domanda 1: Italia e UE-27 nell'ultimo trimestre comune, come due barre sulla scala da 0 a 100", async () => {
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
  assert.equal(texts["labour-level-value"], `${figures.italy.toFixed(1).replace(".", ",")}%`);
  assert.equal(texts["labour-level-eu-value"], `${figures.eu.toFixed(1).replace(".", ",")}%`);
  // Il trimestre è detto con i suoi mesi, non con «T2» né con «secondo trimestre».
  assert.match(must(texts["labour-level-label"], "etichetta"), /^Italia, (gennaio-marzo|aprile-giugno|luglio-settembre|ottobre-dicembre) \d{4}: /);
  assert.match(must(texts["labour-lead"], "frase"), /^Nel trimestre \S+ \d{4} in Italia lavorava .*Nell’Unione europea \(UE\) /);
  // Le due barre sulla scala da 0 a 100: la barra dell'Italia è il pezzo fino al tasso più basso dei due
  // più la distanza, tratteggiata quando l'Italia è sotto l'UE; la distanza è detta a parole.
  const widths = must(labourWidths(data), "larghezze");
  const tenth = (value: number): string => `${String(Math.round(value * 10) / 10)}%`;
  assert.equal(widths["labour-level-eu"], tenth(figures.eu));
  assert.equal(widths["labour-level-gap-start"], tenth(Math.min(figures.italy, figures.eu)));
  assert.equal(widths["labour-level-gap"], tenth(Math.abs(Math.round(figures.italy * 10) / 10 - Math.round(figures.eu * 10) / 10)));
  const classes = must(labourClasses(data), "classi");
  assert.equal(classes["labour-level-strip"], figures.italy < figures.eu ? "scale-bars is-share is-pair is-below" : "scale-bars is-share is-pair");
  const gap = Math.round((figures.italy - figures.eu) * 10) / 10;
  assert.equal(texts["labour-level-gap-value"], gap === 0 ? "" : `${Math.abs(gap).toFixed(1).replace(".", ",")} su 100 in ${gap < 0 ? "meno" : "più"} dell’UE`);
});

void test("Domanda 2: da dove parte e dove arriva il tasso italiano, e l'UE sempre sopra solo se è vero", async () => {
  const data = await snapshot();
  const figures = must(labourFigures(data), "cifre");
  const first = firstCommon(data.labour);
  assert.equal(first, 0, "con lo snapshot di oggi Italia e UE-27 partono insieme dal T1 2009");
  const texts = must(labourTexts(italian, "it-IT", data), "scritte");
  const start = rate(data, "employment", ITALY, "T", first);
  assert.equal(texts["labour-history-value"], `Da ${start.toFixed(1).replace(".", ",")} a ${figures.italy.toFixed(1).replace(".", ",")}%`);
  assert.doesNotMatch(Object.values(texts).join(" "), /\d%\s+in più|crescita del \d/, "nessuna variazione di un tasso detta in percentuale");
  // «In ogni trimestre» si rifà a mano sullo snapshot.
  const always = data.labour.quarters.every((_, index) => rate(data, "employment", EU, "T", index) > rate(data, "employment", ITALY, "T", index));
  assert.equal(euSide(data, figures) === "above", always);
  assert.equal(texts["labour-history-note"] === "L’UE è sopra l’Italia in ogni trimestre.", always);
  // Su una serie finta in cui l'Italia supera l'UE-27 una volta, la frase non c'è.
  const italy = rateSeries(data.labour, "employment", ITALY, "T");
  const bumped: ComeVaSnapshot = {
    ...data,
    labour: {
      ...data.labour,
      employment: {
        ...data.labour.employment,
        IT: { ...data.labour.employment.IT, T: { ...italy, values: italy.values.map((value, index) => (index === 3 ? 99 : value)) } }
      }
    }
  };
  assert.equal(euSide(bumped, must(labourFigures(bumped), "cifre finte")), "mixed");
  assert.equal(must(labourTexts(italian, "it-IT", bumped), "scritte finte")["labour-history-note"], "");
  // La distanza della tabella: UE-27 meno Italia, trimestre per trimestre, arrotondata al decimale.
  const panels = labourPanels(data);
  data.labour.quarters.forEach((_, index) => {
    const expected = Math.round((rate(data, "employment", EU, "T", index) - rate(data, "employment", ITALY, "T", index)) * 10) / 10;
    assert.equal(panels.gap.values[index], expected);
  });
  assert.match(must(texts["labour-history-break"], "interruzione"), /T1 2018/, "i dettagli dicono dove la serie italiana si interrompe");
});

void test("la rottura di serie: l'indice viene dai flag, il valore resta", async () => {
  const data = await snapshot();
  const italy = rateSeries(data.labour, "employment", ITALY, "T");
  assert.deepEqual(breakIndices(data.labour, italy), [data.labour.quarters.indexOf("2018-Q1")]);
  assert.deepEqual(breakIndices(data.labour, rateSeries(data.labour, "employment", EU, "T")), []);
  // Un flag che non è una rottura (p, provvisorio) non interrompe la linea.
  assert.deepEqual(breakIndices(data.labour, { values: italy.values, flags: { "2020-Q1": "p", "2010-Q2": "bp" } }), [data.labour.quarters.indexOf("2010-Q2")]);
  const panels = labourPanels(data);
  assert.deepEqual(panels.total.italy.breaks, breakIndices(data.labour, italy));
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
  const one = (value: number): string => value.toFixed(1).replace(".", ",");
  assert.equal(texts["labour-sex-value"], `${one(figures.womenItaly)}%`);
  assert.equal(texts["labour-sex-note"], `Uomini: ${one(figures.menItaly)}%.`);
  // La distanza sotto il tratto: a parole, senza segno e senza «punti», nella direzione giusta.
  const widths = must(labourWidths(data), "larghezze");
  const classes = must(labourClasses(data), "classi");
  for (const [name, italy, eu] of [
    ["women", figures.womenItaly, figures.womenEu],
    ["men", figures.menItaly, figures.menEu]
  ] as const) {
    const gap = Math.round((italy - eu) * 10) / 10;
    assert.equal(texts[`labour-sex-${name}-gap-value`], gap === 0 ? "" : `${one(Math.abs(gap))} su 100 in ${gap < 0 ? "meno" : "più"} dell’UE`);
    assert.equal(widths[`labour-sex-${name}-it`], `${String(Math.round(italy * 10) / 10)}%`, "la scala va da 0 a 100");
    assert.equal(widths[`labour-sex-${name}-eu`], `${String(Math.round(eu * 10) / 10)}%`);
    assert.equal(widths[`labour-sex-${name}-gap-start`], `${String(Math.round(Math.min(italy, eu) * 10) / 10)}%`);
    assert.equal(classes[`labour-sex-${name}-strip`], italy < eu ? "dot-strip has-gap-row is-below" : "dot-strip has-gap-row");
  }
  assert.doesNotMatch(Object.values(texts).join(" "), /punti/, "«punti» non si scrive: i lettori non lo conoscono");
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
  const mix = figures.composition.IT;
  const notWorking = Math.round((mix.looking + mix.inactive) * 10) / 10;
  const one = (value: number): string => value.toFixed(1).replace(".", ",");
  assert.equal(texts["labour-groups-value"], one(notWorking));
  assert.equal(texts["labour-groups-note"], `Sono ${one(mix.inactive)} inattive più ${one(mix.looking)} disoccupate.`, "da dove viene la cifra");
  // I tre tasselli: alti quanto la quota su 100, chi lavora in grigio e chi non lavora nel colore della
  // risposta; quello troppo basso per il nome lo ha scritto sotto la colonna.
  const heights = must(labourHeights(data), "altezze");
  const classes = must(labourClasses(data), "classi");
  assert.deepEqual(heights, {
    "labour-tile-employed": `${String(mix.employed)}%`,
    "labour-tile-inactive": `${String(mix.inactive)}%`,
    "labour-tile-looking": `${String(mix.looking)}%`
  });
  assert.equal(classes["labour-tile-employed"], "treemap-tile");
  assert.equal(classes["labour-tile-inactive"], "treemap-tile is-answer");
  assert.equal(classes["labour-tile-looking"], mix.looking < 10 ? "treemap-tile is-answer is-unnamed" : "treemap-tile is-answer");
  if (mix.looking < 10) {
    assert.equal(texts["labour-groups-key"], "In fondo: Disoccupate (cercano lavoro)");
    assert.equal(texts["labour-groups-key-value"], one(mix.looking));
  }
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

// La pagina: l'h1 è la domanda del menu, quattro domande numerate in ordine, nessuna scheda scura, una
// forma per domanda (due barre, una linea, due strisce di punti, tasselli) e nessun callout né didascalia
// sotto un disegno: il limite sul tasso di disoccupazione sta nei dettagli.
void test("la pagina /lavoro apre con la risposta e ha le quattro domande in ordine, ognuna con la sua forma", async () => {
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  const entry = nav.indexOf('href: "/lavoro",');
  const question = must(/question: t`([^`]+)`/.exec(nav.slice(entry, entry + 240))?.[1], "domanda di /lavoro");
  assert.equal(question, "Quante persone lavorano in Italia?");
  for (const [page, title] of [
    ["../public/lavoro.html", question],
    ["../public/en/lavoro.html", must(EN[question], "traduzione della domanda")]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: l'h1 è la domanda del menu`);
    assert.match(html, /<b id="lavoro-intro-answer" data-lead="labour-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta già nell'HTML`);
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 4, `${page}: quattro domande numerate`);
    const order = ["lavoro-intro-answer", "tasso-occupazione", "storia", "donne-uomini", "chi-non-lavora"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1) && order.every((at, index) => index === 0 || at > (order[index - 1] ?? 0)), `${page}: domande in ordine`);
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 0, `${page}: nessuna scheda scura`);
    // Una forma per domanda, in quest'ordine, e nessuna riga a barre.
    const forms = ['class="scale-bars is-share is-pair', 'id="labour-total-chart"', 'class="dot-strip has-gap-row', 'class="treemap is-rows"'].map(mark =>
      main.indexOf(mark)
    );
    assert.ok(!forms.includes(-1) && forms.every((at, index) => index === 0 || at > (forms[index - 1] ?? 0)), `${page}: due barre, linea, punti, tasselli`);
    assert.equal((main.match(/class="stage-echart/g) ?? []).length, 1, `${page}: un solo grafico a linee`);
    assert.equal((main.match(/class="dot-strip has-gap-row/g) ?? []).length, 2, `${page}: una striscia per le donne e una per gli uomini`);
    assert.doesNotMatch(main, /class="bar-rows|card-callout|class="card-caption"/, `${page}: niente barre, callout o didascalie sotto i disegni`);
    for (const kind of ["history", "sex", "groups"]) assert.match(html, new RegExp(`data-labour-table="${kind}"`), `${page}: la tabella ${kind}`);
    // Il limite sul tasso di disoccupazione e la rottura di serie stanno nei dettagli.
    const details = [...main.matchAll(/<details class="card-details">[\s\S]*?<\/details>/g)].map(match => match[0]).join(" ");
    assert.match(details, /tasso di disoccupazione|unemployment rate/, `${page}: il limite nei dettagli`);
    assert.match(details, /data-lead="labour-history-break">[^<]+</, `${page}: la rottura di serie nei dettagli`);
    assert.doesNotMatch(html, /data-come-va/, `${page}: la scheda per governo di prima non c'è più`);
  }
});
