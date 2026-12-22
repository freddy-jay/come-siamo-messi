import test from "node:test";
import assert from "node:assert/strict";
import { readSiteModule, siteModules } from "../scripts/site-modules.ts";
import { must } from "../src/site/errors.ts";
import {
  barRadius,
  barThickness,
  chartName,
  timeAxisName,
  chartNumber,
  chartTooltip,
  denseSeries,
  endNames,
  flaggedPoint,
  pointSize,
  referenceLine,
  tileFill,
  tileRadius,
  tileSeam,
  unitAxisLabel,
  valueAxis,
  valueScale,
  yearLabels,
  zeroLine
} from "../src/site/chart-theme.ts";
import type { Theme } from "../src/site/theme.ts";

// Il tema dei grafici (src/site/chart-theme.ts) è l'unico posto in cui si decide come appare un
// grafico: testi, tooltip, spessori, punti, barre. Questi controlli tengono la regola in due modi.
// Le funzioni del tema si provano qui sotto con una tavolozza finta, in cui ogni colore porta il
// proprio nome, così un colore sbagliato si legge nel messaggio. Poi si legge il sorgente di ogni
// modulo del sito: una dimensione, un peso, uno spessore o un raggio scritti a mano fuori dal tema
// sono esattamente il modo in cui le pagine erano scivolate (linee da 2, 2,2 e 3px, testo a 12,5,
// 13 e 15px, un peso 800 che il carattere non ha, un tooltip bianco nel tema scuro).

// La geometria di public/styles.css (--chart-*), ricopiata a mano: se i token cambiano, questi
// numeri restano quelli delle regole scritte qui, che parlano di rapporti e non di valori.
const THEME: Readonly<Theme> = {
  paper: "paper",
  card: "card",
  ink: "ink",
  muted: "muted",
  primary: "primary",
  primaryHover: "primaryHover",
  surfaceDark: "surfaceDark",
  onDark: "onDark",
  onDarkAccent: "onDarkAccent",
  negative: "negative",
  selected: "selected",
  onSelected: "onSelected",
  selectedInverse: "selectedInverse",
  sankeyGap: "sankeyGap",
  forecast: "forecast",
  forecastLabel: "forecastLabel",
  accent: "accent",
  stack1: "stack1",
  stack2: "stack2",
  stack3: "stack3",
  onPrimary: "onPrimary",
  stackText: ["stackText1", "stackText2", "stackText3"],
  selectedRing: "selectedRing",
  line: "line",
  axisLine: "axisLine",
  axisText: "axisText",
  grid: "grid",
  trackFill: "trackFill",
  pointer: "pointer",
  zeroLine: "zeroLine",
  baseline: "baseline",
  primaryArea: "primaryArea",
  primaryFill: "primaryFill",
  negativeFill: "negativeFill",
  compareBand: "compareBand",
  compareBandDark: "compareBandDark",
  forecastBand: "forecastBand",
  onDarkAccentArea: "onDarkAccentArea",
  onDarkAxis: "onDarkAxis",
  onDarkAxisLine: "onDarkAxisLine",
  onDarkGrid: "onDarkGrid",
  onDarkLabel: "onDarkLabel",
  italyBlue: "italyBlue",
  rowItaly: "rowItaly",
  aggregateGrey: "aggregateGrey",
  contextMark: "contextMark",
  barGrey: "barGrey",
  countryPalette: ["country1", "country2", "country3", "country4"],
  countryColors: { DE: "country1", FR: "country2", ES: "country3", NL: "country4" },
  pointerInverse: "pointerInverse",
  elevationMedium: "elevationMedium",
  fontSans: "fontSans",
  sankey: {
    node: { taxRevenue: "tax", otherRevenue: "other", currentSpending: "current", capitalSpending: "capital", surplus: "surplus" },
    ramp: {
      taxRevenue: ["tax1", "tax2", "tax3", "tax4"],
      otherRevenue: ["other1", "other2", "other3", "other4"],
      currentSpending: ["current1", "current2", "current3", "current4"],
      capitalSpending: ["capital1", "capital2", "capital3", "capital4"]
    },
    note: "sankeyNote"
  },
  chart: {
    fontSize: 12,
    line: 2.5,
    lineFocus: 4,
    linePeer: 1.75,
    lineContext: 1,
    point: 6,
    pointSelected: 11,
    pointFocus: 7,
    pointPeer: 5,
    pointAggregate: 9,
    pointScatter: 14,
    pointScatterMarked: 20,
    ring: 2,
    bar: 22,
    barCompact: 18,
    row: 42,
    stack: 72,
    radius: 4,
    inset: { top: 28, right: 8, bottom: 0, left: 0 },
    linkOpacity: 0.58,
    bandNames: 480,
    narrow: 520,
    stackNames: 560,
    compact: 600,
    wide: 700,
    labelBelow: 18,
    labelAbove: 12,
    labelGap: 8
  }
};

void test("il testo dei grafici è tutto in Titillium: nomi 600 o 700, tacche 400, colonne di valori 600", () => {
  assert.deepEqual(chartName(THEME), { color: "ink", fontFamily: "fontSans", fontSize: 12, fontWeight: 600 });
  assert.equal(chartName(THEME, true).fontWeight, 700, "il soggetto (l'Italia, la voce scelta) è in 700");
  assert.deepEqual(
    chartNumber(THEME),
    { color: "axisText", fontFamily: "fontSans", fontSize: 12, fontWeight: 400 },
    "le tacche erano in Roboto Mono: «400 mld» prendeva 58px di margine a 390px"
  );
  assert.deepEqual(
    chartNumber(THEME, true),
    { color: "ink", fontFamily: "fontSans", fontSize: 12, fontWeight: 600 },
    "in Roboto Mono la virgola prendeva una casella intera: «+52 , 5»"
  );
});

void test("la scala dell'asse: 3 o 4 righe, il passo è il numero tondo più vicino a un terzo, l'asse sale del 6% sopra il dato", () => {
  // La spesa pensionistica 1990-2024 della tavola «Grafici più puliti»: da 90,2 a 350,4 mld €.
  const pensions = valueScale(90.2, 350.4);
  assert.equal(pensions.min, 0, "gli importi partono da zero");
  assert.equal(pensions.interval, 100);
  assert.equal(pensions.top, 300, "la tacca più alta, sotto cui sta l'unità");
  assert.ok(Math.abs(pensions.max - 371.4) < 0.1, `l'asse arriva al massimo più il 6%: ${pensions.max}`);
  assert.equal(pensions.maxIsTick, false, "sopra il 300 la riga del massimo non si disegna");
  // Il debito in % del PIL fino a 155: righe a 0, 50, 100, 150.
  assert.deepEqual([valueScale(40, 155).interval, valueScale(40, 155).top], [50, 150]);
  // Un tasso che non parte da zero: dal multiplo del passo sotto il minimo.
  const rate = valueScale(21, 23.5, false);
  assert.equal(rate.interval, 1);
  assert.equal(rate.min, 20);
  assert.equal(rate.top, 23);
  // Un saldo negativo: lo zero è una tacca, e le righe restano 3 o 4.
  const balance = valueScale(-60, 10);
  const lines = Math.round((balance.top - balance.min) / balance.interval) + 1;
  assert.ok(lines >= 3 && lines <= 4, `righe: ${lines}`);
  assert.equal(((balance.min % balance.interval) + balance.interval) % balance.interval, 0, "lo zero cade su una riga");
  // L'asse che finisce su una tacca (il grafico a punti di /europa): da 0 a 30, passo 10.
  const dots = valueScale(0, 21.3, true, "tick");
  assert.deepEqual([dots.min, dots.max, dots.interval, dots.maxIsTick], [0, 30, 10, true]);
});

void test("l'unità sta una volta sola, sopra la tacca più alta; le altre tacche sono numeri nudi; linea e tacche visibili", () => {
  const scale = valueScale(90.2, 350.4);
  const tick = (value: number): string => String(value);
  const label = unitAxisLabel(THEME, scale, "mld €", tick);
  assert.equal(label.formatter(100), "100");
  assert.equal(label.formatter(300), "{unit|mld €}\n{tick|300}\n{tick|}", "tre righe: unità, numero, riga vuota, così il numero resta sulla sua riga");
  const unit = must(label.rich["unit"], "lo stile dell'unità");
  assert.equal(unit.align, "left", "l'unità comincia dove comincia il numero");
  assert.ok(Math.abs((unit.width ?? 0) - 3 * 0.56 * 12) < 0.01, "la riga dell'unità è larga quanto «300»: il margine non cresce");
  const axis = valueAxis(THEME, scale, { unit: "mld €", tick });
  const ticks = must(axis.axisLabel, "le tacche dell'asse");
  assert.equal(axis.axisLine?.show, true, "la linea collega i numeri alla scala");
  assert.equal(axis.axisTick?.show, true, "le tacche identificano la scala");
  assert.equal(axis.splitLine?.showMaxLine, false, "la riga del massimo (371,4) non si disegna");
  assert.equal(ticks.showMaxLabel, false);
  assert.equal(ticks.fontFamily, "fontSans");
});

void test("gli anni sull'asse: il primo, i decenni, l'ultimo; un decennio a meno di 8px da un vicino cade", () => {
  const years = Array.from({ length: 35 }, (_, index) => 1990 + index);
  const at =
    (count: number) =>
    (_: number, index: number): number =>
      index / (count - 1);
  const candidates = years.map((year, index) => ({ year, at: at(years.length)(year, index) }));
  const shown = [...yearLabels(THEME, candidates, 287)].map(index => years[index]);
  assert.deepEqual(shown, [1990, 2000, 2010, 2024], "a 390px il 2020 cederebbe il posto al 2024");
  const wide = [...yearLabels(THEME, candidates, 980)].map(index => years[index]);
  assert.deepEqual(wide, [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024], "sul computer anche i mezzi decenni");
  // I trimestri: un'etichetta per anno tondo, sul suo primo trimestre.
  const quarters = Array.from({ length: 104 }, (_, index) => 2000 + Math.floor(index / 4));
  const quarterCandidates = quarters.map((year, index) => ({ year, at: index / (quarters.length - 1) }));
  const quarterShown = [...yearLabels(THEME, quarterCandidates, 300)].map(index => quarters[index]);
  assert.deepEqual(quarterShown, [2000, 2010, 2020, 2025]);
});

void test("un tooltip solo: fondo della scheda, filo grigio, raggio del sito; il cursore c'è solo sulle serie nel tempo", () => {
  const axis = chartTooltip(THEME, "axis");
  assert.equal(axis.backgroundColor, "card");
  assert.equal(axis.borderColor, "axisLine");
  assert.equal(axis.borderRadius, 4);
  assert.equal(axis.confine, true, "il tooltip non esce dal riquadro del grafico");
  assert.deepEqual(axis.textStyle, { color: "ink", fontSize: 12, fontFamily: "fontSans" });
  assert.equal(axis.axisPointer?.lineStyle.color, "pointer");
  assert.equal(chartTooltip(THEME, "axis", true).axisPointer?.lineStyle.color, "pointerInverse", "sui pannelli scuri il cursore è chiaro");
  assert.equal(chartTooltip(THEME, "item").axisPointer, undefined, "su barre e tasselli non c'è un asse da seguire");
});

void test("le barre partono dritte dallo zero e hanno la punta tonda, dalla parte del segno", () => {
  assert.deepEqual(barRadius(THEME, 12), [0, 4, 4, 0], "barra orizzontale positiva: tonda a destra");
  assert.deepEqual(barRadius(THEME, -3), [4, 0, 0, 4], "barra orizzontale negativa: tonda a sinistra");
  assert.deepEqual(barRadius(THEME, 0), [0, 4, 4, 0]);
  assert.deepEqual(barRadius(THEME, 5, "vertical"), [4, 4, 0, 0], "barra verticale positiva: tonda in alto");
  assert.deepEqual(barRadius(THEME, -5, "vertical"), [0, 0, 4, 4]);
});

void test("la barra a tasselli è una barra sola: tondi solo gli angoli esterni", () => {
  assert.equal(tileRadius(THEME, 0, 1), 4);
  assert.deepEqual(tileRadius(THEME, 0, 3), [4, 0, 0, 4]);
  assert.equal(tileRadius(THEME, 1, 3), 0);
  assert.deepEqual(tileRadius(THEME, 2, 3), [0, 4, 4, 0]);
});

void test("il tassello scelto prende il colore di ogni scelta, gli altri il loro gradino, separati dal fondo", () => {
  const step = { color: "stack2", text: "stack2Text" };
  assert.deepEqual(tileFill(THEME, step, false), step);
  assert.deepEqual(tileFill(THEME, step, true), { color: "selected", text: "onSelected" });
  assert.deepEqual(tileSeam(THEME), { borderColor: "card", borderWidth: 1 });
});

// /previsto-e-speso a 390px: «Autorizzato» in fondo alla sua linea prendeva 91px dei 260 della tela, e il
// disegno (meno anche le tacche) restava largo metà della scheda. Sotto --chart-narrow i nomi passano
// nella legenda sopra il grafico e la tela non tiene spazio per loro; sopra restano in fondo alle linee.
void test("i nomi in fondo alle linee non tolgono spazio al disegno su una tela stretta", () => {
  const names = ["Pagato", "Autorizzato"];
  assert.deepEqual(endNames(THEME, names, 260), { inKey: true, room: 0 }, "a 390px i nomi vanno nella legenda");
  assert.deepEqual(endNames(THEME, names, 519), { inKey: true, room: 0 }, "fino a --chart-narrow esclusa");
  assert.deepEqual(endNames(THEME, names, 520), { inKey: false, room: 11 * 7 + 14 }, "da --chart-narrow in fondo alle linee");
  assert.deepEqual(endNames(THEME, names, 1118), { inKey: false, room: 91 }, "a 1280px come prima");
  assert.deepEqual(endNames(THEME, [], 260), { inKey: false, room: 0 }, "senza nomi né legenda né spazio");
});

void test("spessori e punti seguono il ruolo, e i punti dei paesi calano solo sui grafici densi", () => {
  assert.equal(barThickness(THEME, 1000), 22);
  assert.equal(barThickness(THEME, 390), 18, "sotto --chart-narrow le barre sono più sottili");
  assert.equal(barThickness(THEME, 548), 22, "la classifica di /europa in mezza pagina a 1280px resta a barre piene");
  assert.equal(barThickness(THEME, 0), 22, "un grafico non ancora disposto prende la misura piena");
  assert.equal(pointSize(THEME, "focus"), 7);
  assert.equal(pointSize(THEME, "peer"), 5);
  assert.equal(pointSize(THEME, "focus", true), 6);
  assert.equal(pointSize(THEME, "peer", true), 4);
  assert.equal(pointSize(THEME, "selected", true), 11, "il punto scelto non cala mai");
  assert.equal(denseSeries(THEME, 31, 326), true, "trent'anni a 390px");
  assert.equal(denseSeries(THEME, 31, 1100), false);
  assert.equal(denseSeries(THEME, 20, 326), false);
  assert.deepEqual(
    flaggedPoint(THEME, "country1", 5),
    { symbolSize: 6, itemStyle: { color: "card", borderColor: "country1", borderWidth: 2 } },
    "il punto segnalato è vuoto e un pixel più grande"
  );
});

void test("il riferimento è grigio e tratteggiato su un alone del fondo; lo zero è pieno", () => {
  const reference = referenceLine(THEME, "x", 81.7, "UE-27", "start");
  const halo = must(reference.data[0], "alone della linea di riferimento");
  const line = must(reference.data[1], "linea di riferimento");
  const name = must(line.label, "nome della linea di riferimento");
  assert.deepEqual(halo.lineStyle, { color: "card", type: "solid", width: 6 });
  assert.deepEqual(line.lineStyle, { color: "aggregateGrey", type: "dashed", width: 2 });
  assert.equal(line.xAxis, 81.7);
  assert.equal(name.formatter, "UE-27");
  assert.equal(name.backgroundColor, "card", "il nome sta su una pastiglia del fondo");
  assert.deepEqual(zeroLine(THEME, "y").data[0], { yAxis: 0, lineStyle: { color: "zeroLine", width: 1, type: "solid" }, label: undefined });
});

// ---------------------------------------------------------------------------
// Il sorgente dei moduli
// ---------------------------------------------------------------------------

// Il sorgente senza i commenti, che citano misure di proposito ("prima 18px"): stringhe e modelli
// restano, compresi i pezzi di codice dentro ${…}.
function withoutComments(source: string): string {
  let out = "";
  const stack: ("code" | "template")[] = ["code"];
  const braces: number[] = [0];
  let index = 0;
  while (index < source.length) {
    const char = source.charAt(index);
    const next = source.charAt(index + 1);
    if (stack.at(-1) === "template") {
      if (char === "\\") {
        out += char + next;
        index += 2;
      } else if (char === "`") {
        out += char;
        stack.pop();
        index += 1;
      } else if (char === "$" && next === "{") {
        out += "${";
        stack.push("code");
        braces.push(0);
        index += 2;
      } else {
        out += char;
        index += 1;
      }
      continue;
    }
    if (char === "/" && next === "/") {
      while (index < source.length && source.charAt(index) !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const start = index;
      index += 1;
      while (index < source.length && source.charAt(index) !== char) index += source.charAt(index) === "\\" ? 2 : 1;
      out += source.slice(start, index + 1);
      index += 1;
      continue;
    }
    if (char === "`") {
      out += char;
      stack.push("template");
      index += 1;
      continue;
    }
    const depth = braces.length - 1;
    if (char === "{") braces[depth] = (braces[depth] ?? 0) + 1;
    if (char === "}") {
      if (stack.length > 1 && braces[depth] === 0) {
        stack.pop();
        braces.pop();
      } else {
        braces[depth] = (braces[depth] ?? 0) - 1;
      }
    }
    out += char;
    index += 1;
  }
  return out;
}

// L'espressione che comincia a start e finisce alla virgola, al punto e virgola o alla parentesi
// che la chiude, allo stesso livello.
function expressionAt(source: string, start: number): string {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source.charAt(index);
    if (char === '"' || char === "'" || char === "`") {
      index += 1;
      while (index < source.length && source.charAt(index) !== char) index += source.charAt(index) === "\\" ? 2 : 1;
      continue;
    }
    if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) {
      if (depth === 0) return source.slice(start, index);
      depth -= 1;
    } else if ((char === "," || char === ";") && depth === 0) return source.slice(start, index);
  }
  return source.slice(start);
}

// I numeri scritti in un'espressione, tranne lo zero (una misura nulla non è una misura: il punto
// che non si disegna, il valore di ripiego di un segno).
const numbersIn = (expression: string): string[] => (expression.match(/(?<![\w.$])\d+(?:\.\d+)?(?![\w.])/g) ?? []).filter(number => number !== "0");

const lineOf = (source: string, index: number): number => source.slice(0, index).split("\n").length;

// I moduli che disegnano, cioè tutti tranne il tema (che le misure le decide), la descrizione dei
// tipi di ECharts e theme.ts, che le legge dal foglio di stile.
const chartModules = (): { readonly file: string; readonly source: string }[] =>
  siteModules()
    .filter(file => !["chart-theme.ts", "echarts.ts", "theme.ts"].includes(file))
    .map(file => ({ file, source: withoutComments(readSiteModule(file)) }));

void test("fuori dal tema nessun modulo scrive una misura di grafico: carattere, peso, punto, barra, raggio, filo", () => {
  const modules = chartModules();
  assert.ok(modules.length >= 25, `i moduli letti sono ${modules.length}: l'elenco ha smesso di scendere nelle sottocartelle di src/site/`);
  const found: string[] = [];
  for (const { file, source } of modules) {
    for (const match of source.matchAll(/\b(fontSize|fontWeight|symbolSize|barWidth|barMaxWidth|borderRadius|borderWidth|textBorderWidth|lineWidth)\s*:/g)) {
      const expression = expressionAt(source, match.index + match[0].length);
      const numbers = numbersIn(expression);
      if (numbers.length) found.push(`${file}:${lineOf(source, match.index)} ${match[1]}:${expression.trim()}`);
    }
    // Lo spessore di una linea sta dentro lineStyle, dove "width" vuol dire proprio quello: altrove
    // (la larghezza di un'etichetta da troncare) è impaginazione e resta alla pagina.
    for (const match of source.matchAll(/\blineStyle\s*:\s*\{/g)) {
      const body = expressionAt(source, match.index + match[0].length);
      const width = /\bwidth\s*:/.exec(body);
      if (width && numbersIn(expressionAt(body, width.index + width[0].length)).length)
        found.push(`${file}:${lineOf(source, match.index)} lineStyle.width in {${body.trim()}}`);
    }
  }
  assert.deepEqual(found, [], `queste misure vanno prese da src/site/chart-theme.ts (e dalle variabili --chart-* di styles.css):\n${found.join("\n")}`);
});

// Lo spessore di una barra dipende dalla larghezza del grafico: sotto --chart-narrow si assottiglia.
// Chi legge chart.bar da sé salta la soglia (le barre di categoria restavano a 22px anche a 390px):
// lo spessore si chiede a barThickness(), che la conosce.
void test("lo spessore delle barre passa da barThickness(), che conosce la soglia dei grafici stretti", () => {
  const found = chartModules().flatMap(({ file, source }) =>
    [...source.matchAll(/\bchart\.(?:bar|barCompact)\b/g)].map(match => `${file}:${lineOf(source, match.index)} ${match[0]}`)
  );
  assert.deepEqual(found, [], `lo spessore di una barra si prende da barThickness(theme, larghezza del grafico):\n${found.join("\n")}`);
});

void test("il carattere dei grafici viene dal tema, non da una stringa scritta nel modulo", () => {
  const found = chartModules().flatMap(({ file, source }) =>
    [...source.matchAll(/\b(fontFamily|font)\s*:\s*["'`]/g)].map(match => `${file}:${lineOf(source, match.index)}`)
  );
  assert.deepEqual(found, [], `un carattere scritto a mano esce dal tema: ${found.join(", ")}`);
});

void test("i grafici non animano i dati e disegnano le legende in HTML, non dentro la tela", () => {
  const found: string[] = [];
  for (const { file, source } of chartModules()) {
    for (const match of source.matchAll(/\banimationDuration\s*:|\banimation\s*:\s*true\b/g)) found.push(`${file}:${lineOf(source, match.index)} ${match[0]}`);
    // Ogni configurazione completa (quella che dichiara serie e assi, non l'aggiornamento di un
    // pezzo) spegne l'animazione: ECharts la accende da solo se non gli si dice niente.
    for (const match of source.matchAll(/\.setOption\(/g)) {
      const option = expressionAt(source, match.index + match[0].length);
      const complete = /\bseries\s*:/.test(option) && /\btype\s*:\s*"(?:line|bar|sankey|scatter|pie)"/.test(option);
      if (complete && !/\banimation\s*:\s*false\b/.test(option)) found.push(`${file}:${lineOf(source, match.index)} setOption senza animation: false`);
    }
    for (const match of source.matchAll(/\blegend\s*:/g)) {
      const legend = expressionAt(source, match.index + match[0].length);
      if (!/^\s*\{\s*show\s*:\s*false\s*\}\s*$/.test(legend)) found.push(`${file}:${lineOf(source, match.index)} legend: ${legend.trim()}`);
    }
  }
  assert.deepEqual(found, [], `animazioni o legende dentro la tela:\n${found.join("\n")}`);
});

void test("il nome del tempo segue il significato dei dati e il tema", () => {
  const axis = timeAxisName(THEME, "Anno d’indagine");
  assert.equal(axis.name, "Anno d’indagine");
  assert.equal(axis.nameLocation, "middle");
  assert.equal(axis.nameTextStyle?.color, THEME.muted);
  assert.equal(timeAxisName(THEME, "Trimestre", true).nameTextStyle?.color, THEME.onDarkLabel);
});
