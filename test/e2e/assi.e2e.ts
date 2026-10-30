// Gli assi dei grafici dopo D39 «Grafici più puliti» (docs/comportamento-atteso.md, «Schede leggere»):
// sull'asse dei valori l'unità è scritta una volta sola, in cima, e le altre tacche sono numeri nudi
// (SITO-88); una tacca negativa ha il meno vero U+2212, mai il trattino (SITO-89). Le tacche si
// leggono dal grafico stesso: la scala che ECharts ha calcolato e il formatter che la pagina gli ha dato.
import assert from "node:assert/strict";
import { MAIN_PAGES } from "../../src/site/page-start.ts";
import { SOURCE_PAGES } from "../../src/site/sources-model.ts";
import { SITE_PAGES, check, openAllDetails, startE2E } from "./harness.ts";
import { E2EError } from "./services.ts";

const run = await startE2E();

// Un asse dei valori come lo scrive il grafico: dove sta, e le etichette delle sue tacche.
interface AxisReport {
  readonly where: string;
  readonly labels: readonly string[];
  // Le scritte del grafico che non sono tacche e nominano un'unità («% del PIL» in testa ai punti
  // per voce di /europa, D39): l'unità scritta una volta sola sopra il grafico invece che sull'asse.
  readonly unitHeaders: readonly string[];
}

// Eseguita nella pagina. Per ogni grafico ECharts visibile in <main>, ogni asse di tipo «value» con
// le etichette accese: le tacche della scala calcolata, passate al formatter che la pagina ha dato.
// getModel() non è nella dichiarazione di src/site/echarts.ts: si legge con Reflect, e se manca
// il controllo lo dice invece di passare a vuoto.
function valueAxes(): AxisReport[] | string {
  // Una pagina senza grafici ECharts (catalogo, vocabolario, tasse, redditi) non carica la libreria.
  if (document.querySelector("main [_echarts_instance_]") === null) return [];
  const library: unknown = Reflect.get(window, "echarts");
  if (typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function")
    return "ECharts non c'è";
  const reports: AxisReport[] = [];
  for (const node of document.querySelectorAll("main [_echarts_instance_]")) {
    if (!(node instanceof HTMLElement) || node.getBoundingClientRect().width < 2 || !node.checkVisibility()) continue;
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    if (typeof instance !== "object" || instance === null) continue;
    const getModel: unknown = Reflect.get(instance, "getModel");
    const getOption: unknown = Reflect.get(instance, "getOption");
    if (typeof getModel !== "function" || typeof getOption !== "function") return "il grafico non espone getModel/getOption";
    const model: unknown = Reflect.apply(getModel, instance, []);
    const option: unknown = Reflect.apply(getOption, instance, []);
    const card = node.closest("article")?.id ?? node.closest("section")?.id ?? "pagina";
    for (const mainType of ["xAxis", "yAxis"] as const) {
      const findComponents: unknown = typeof model === "object" && model !== null ? Reflect.get(model, "findComponents") : null;
      if (typeof findComponents !== "function") return "il modello non ha findComponents";
      const components: unknown = Reflect.apply(findComponents, model, [{ mainType }]);
      const declared: unknown = typeof option === "object" && option !== null ? Reflect.get(option, mainType) : null;
      const declaredList: readonly unknown[] = Array.isArray(declared) ? declared : [];
      const list: readonly unknown[] = Array.isArray(components) ? components : [];
      list.forEach((component, index) => {
        if (typeof component !== "object" || component === null) return;
        const axis: unknown = Reflect.get(component, "axis");
        if (typeof axis !== "object" || axis === null || Reflect.get(axis, "type") !== "value") return;
        const axisOption = declaredList[index];
        const axisLabel: unknown = typeof axisOption === "object" && axisOption !== null ? Reflect.get(axisOption, "axisLabel") : null;
        // Un asse nascosto, o con le etichette spente, non scrive niente.
        if (typeof axisOption === "object" && axisOption !== null && Reflect.get(axisOption, "show") === false) return;
        if (typeof axisLabel === "object" && axisLabel !== null && Reflect.get(axisLabel, "show") === false) return;
        const formatter: unknown = typeof axisLabel === "object" && axisLabel !== null ? Reflect.get(axisLabel, "formatter") : null;
        // La tacca del minimo o del massimo che non cade sul passo si spegne con showMinLabel/showMaxLabel.
        const hideMin = typeof axisLabel === "object" && axisLabel !== null && Reflect.get(axisLabel, "showMinLabel") === false;
        const hideMax = typeof axisLabel === "object" && axisLabel !== null && Reflect.get(axisLabel, "showMaxLabel") === false;
        const scale: unknown = Reflect.get(axis, "scale");
        const getTicks: unknown = typeof scale === "object" && scale !== null ? Reflect.get(scale, "getTicks") : null;
        if (typeof getTicks !== "function") return;
        const ticks: unknown = Reflect.apply(getTicks, scale, []);
        const tickList: readonly unknown[] = Array.isArray(ticks) ? ticks : [];
        const values = tickList.map((tick): unknown => (typeof tick === "object" && tick !== null ? Reflect.get(tick, "value") : tick));
        const shown = values.filter((_, position) => !(hideMin && position === 0) && !(hideMax && position === values.length - 1));
        const labels = shown.map((value, position) => {
          if (typeof formatter === "function") {
            const text: unknown = Reflect.apply(formatter, null, [value, position]);
            return typeof text === "string" ? text : String(text);
          }
          return String(value);
        });
        const tickTexts = new Set(
          labels.map(label =>
            label
              .replace(/\{[a-zA-Z]+\|([^}]*)\}/g, "$1")
              .replace(/\s+/g, " ")
              .trim()
          )
        );
        const unitHeaders = [...node.querySelectorAll("svg text")]
          .map(text => text.textContent.replace(/\s+/g, " ").trim())
          .filter(
            text =>
              !tickTexts.has(text) &&
              !/\d/.test(text) &&
              /%|€|\bmld\b|\bmln\b|\bpunti\b|\bmila\b|\bmilioni\b|\bbn\b|\bthousand\b|\bmillion\b|\bpoints\b|\bper /.test(text)
          );
        reports.push({ where: `${card} ${mainType}[${index}]`, labels, unitHeaders });
      });
    }
  }
  return reports;
}

// Il testo di un'etichetta senza i marcatori rich di ECharts («{unit|mld €}\n{tick|300}» → «mld € 300»).
function plain(label: string): string {
  return label
    .replace(/\{[a-zA-Z]+\|([^}]*)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const BARE_NUMBER = /^\u2212?\d{1,3}(?:[.,\u00a0\u202f]\d{3})*(?:[.,]\d+)?$/u;

const TIME_SERIES_PAGES: ReadonlySet<string> = new Set([
  "/pensioni",
  "/debito-pubblico",
  "/ricchezza",
  "/lavoro",
  "/crescita",
  "/pressione-fiscale",
  "/disuguaglianza"
]);

// Il registro di avvio dichiara quali pagine disegnano grafici. Un test degli assi su
// catalogo, vocabolario, redditi, tasse o viaggio non guardava alcun asse.
const CHART_PAGES = SITE_PAGES.filter(entry => {
  const source = SOURCE_PAGES.find(page => page.href === entry.path || (entry.path === "/" && page.page === "home"));
  return source !== undefined && MAIN_PAGES.some(([id, start]) => id === source.page && start.charts);
});

for (const entry of CHART_PAGES) {
  for (const width of [390, 1280] as const) {
    check(
      run,
      "SITO-88",
      `${entry.path} a ${width} px: ogni asse dei valori scrive l'unità una volta sola, in cima, e le altre tacche sono numeri nudi`,
      async ({ open }) => {
        const page = await open(entry.path, { width, height: width === 390 ? 844 : 800 });
        await openAllDetails(page);
        const axes = await page.evaluate(valueAxes);
        assert.ok(typeof axes !== "string", typeof axes === "string" ? axes : "");
        // Le pagine con serie nel tempo hanno almeno un asse dei valori: un controllo che non ne trova
        // nessuno non sta guardando.
        if (TIME_SERIES_PAGES.has(entry.path)) assert.ok(axes.length > 0, "nessun asse dei valori trovato");
        const problems: string[] = [];
        for (const axis of axes) {
          const withUnit = axis.labels.filter(label => label.includes("{unit|"));
          const headerOnly = withUnit.length === 0 && axis.unitHeaders.length === 1;
          if (!headerOnly && withUnit.length !== 1)
            problems.push(`${axis.where}: unità scritta ${withUnit.length} volte (${axis.labels.map(plain).join(" | ")})`);
          const top = axis.labels.reduce((best, label, index) => (label.trim() === "" ? best : index), -1);
          if (withUnit.length === 1 && !must(axis.labels[top]).includes("{unit|"))
            problems.push(`${axis.where}: l'unità non è sulla tacca più alta (${axis.labels.map(plain).join(" | ")})`);
          for (const label of axis.labels) {
            const tick = plain(label.replace(/\{unit\|[^}]*\}/g, ""));
            if (tick !== "" && !BARE_NUMBER.test(tick)) problems.push(`${axis.where}: tacca non nuda «${plain(label)}»`);
          }
        }
        assert.deepEqual(problems, []);
      }
    );
  }
}

for (const entry of CHART_PAGES) {
  for (const lang of ["it", "en"] as const) {
    check(run, "SITO-89", `${entry.path} (${lang}): sugli assi dei valori una tacca negativa ha il meno vero (U+2212), mai il trattino`, async ({ open }) => {
      const page = await open(entry.path, { lang, width: 1280, height: 800 });
      await openAllDetails(page);
      const axes = await page.evaluate(valueAxes);
      assert.ok(typeof axes !== "string", typeof axes === "string" ? axes : "");
      const hyphen = axes.flatMap(axis => axis.labels.filter(label => /-\d/.test(plain(label))).map(label => `${axis.where}: «${plain(label)}»`));
      assert.deepEqual(hyphen, []);
    });
  }
}

function must(value: string | undefined): string {
  if (value === undefined) throw new E2EError("etichetta mancante");
  return value;
}
