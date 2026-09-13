// Pagina del debito pubblico: lo stock, gli strumenti, chi lo detiene e le scadenze.
// Eurostat pubblica alcune scomposizioni a pezzi: qui si tengono solo gli anni completi,
// e gli anni ancora provvisori sono dichiarati tali invece di passare per definitivi.

import { type AppContext, playground } from "../context.ts";
import { must } from "../errors.ts";
import type {
  DebtHoldersRow,
  DebtInstrumentsRow,
  DebtMaturityRow,
  DebtSceneId,
  DebtStockRow,
  EurostatFlags,
  PlaygroundController,
  SceneSelection,
  SceneView,
  StateAccountRow
} from "../types.ts";
import { missionSeriesPoints } from "./budget.ts";
import {
  categoryBarStage,
  createModeTabs,
  echartsStage,
  mountCategoryBars,
  mountEuroSwitch,
  mountStackedBar,
  mountStageTimeLine,
  renderEchartsSparkline,
  renderEchartsTimeLine,
  stackedBarStage
} from "./charts.ts";
import { billionsAxisLabel, countLabel, decimalFormatter, escapeHtml, escapeLabel, formatBillions, formatCompactMoney, numberArticle } from "./format.ts";
import { t } from "./i18n.ts";
import { appendAmountDisclosure, inflationCoverageNote, inflationFactor, realFactor, samePriceBasis } from "./inflation.ts";
import { pensionValueModeNote } from "./pensions.ts";
import { type PlaygroundScene, metric, mountPlayground, mountUnitSwitch, unavailableScene } from "./playground.ts";
import { shareOf, unitView } from "./state.ts";

// Le voci di ogni scomposizione, come chiavi delle righe dello snapshot: servono sia a
// filtrare gli anni completi sia a leggere le note di qualità Eurostat.
const DEBT_INSTRUMENT_KEYS = ["securities", "loans", "currencyDeposits"] as const;
const DEBT_HOLDER_KEYS = ["centralBank", "otherBanks", "otherFinancial", "householdsOther", "nonFinancialCorp", "restOfWorld"] as const;
const DEBT_MATURITY_KEYS = ["upTo1", "y1to5", "y5to10", "y10to30", "over30"] as const;

type DebtHolderKey = (typeof DEBT_HOLDER_KEYS)[number];
type DebtMaturityKey = (typeof DEBT_MATURITY_KEYS)[number];

// Una barra del grafico a voci: key è la chiave nello snapshot, sourceId il riferimento
// alla serie Eurostat da cui viene, short il nome corto e label la spiegazione per esteso.
interface DebtBarItem {
  readonly key: string;
  readonly sourceId: string;
  readonly short: string;
  readonly label: string;
  readonly value: number;
}

// Le barre dei detentori si riordinano leggendo l'ultimo anno pubblicato: la chiave deve
// essere una colonna vera di quella riga, non una stringa qualsiasi.
interface DebtHolderBarItem extends DebtBarItem {
  readonly key: DebtHolderKey;
}

// Una riga che può portare le note di qualità Eurostat. Le righe dello stock oggi non ne
// hanno, ma sync-debt.ts scrive il campo solo quando Eurostat lo manda: il tipo dice così
// quello che il codice ha sempre dato per possibile.
interface DebtFlaggedRow {
  readonly year: number;
  readonly flags?: EurostatFlags | undefined;
}

// Le due misure dello stock. Sono i valori scritti nel menu "Misura", non nomi nuovi.
type DebtStockUnit = "gdpShare" | "euro";

export function renderInterestMissionCard(ctx: AppContext): void {
  if (!ctx.elements.interestValue) return;
  const series = ctx.state.displaySeries;
  if (!series.length) return;
  const last = must(series.at(-1), "ultimo anno del conto dello Stato");
  const summary = document.getElementById("interest-latest-value");
  if (summary) {
    summary.innerHTML = metric(
      t`${last.year}, interessi`,
      formatBillions(last.actual.interestSpending),
      t`spese autorizzate nel conto dello Stato, solo amministrazione centrale`
    );
    appendAmountDisclosure(
      ctx,
      summary.firstElementChild,
      last.year,
      ctx.state.accounts?.series.find(item => item.year === last.year)?.actual.interestSpending ?? null,
      formatBillions
    );
  }
  mountEuroSwitch(document.getElementById("interest-summary-euro"), {
    kind: "euro",
    checked: ctx.state.valueMode === "real",
    onChange: checked => document.dispatchEvent(new CustomEvent("valuemodechange", { detail: checked ? "real" : "nominal" }))
  });
  renderEchartsSparkline(
    document.getElementById("interest-mini"),
    series.map(item => ({
      label: String(item.year),
      value: ctx.state.valueMode === "real" && realFactor(ctx, item.year) === null ? null : item.actual.interestSpending
    })),
    {
      ariaTitle: t`Spesa per interessi del conto dello Stato`,
      formatValue: formatCompactMoney,
      axis: true,
      shape: "line"
    }
  );
  const coverage = document.getElementById("interest-mini-coverage");
  if (coverage)
    coverage.textContent = inflationCoverageNote(
      ctx,
      series.map(item => item.year)
    );
  const selectedYear = ctx.state.interestCardYear ?? last.year;
  const row = series.find(item => item.year === selectedYear) ?? last;
  renderInterestAnalysis(ctx, row);
}

function renderInterestAnalysis(ctx: AppContext, row: StateAccountRow): void {
  const valueNode = ctx.elements.interestValue;
  if (!valueNode) return;
  const series = ctx.state.displaySeries;
  const value = row.actual.interestSpending;
  // shareOf restituisce null quando le spese finali dell'anno non sono positive, o quando
  // uno dei due importi non è un numero: su quel denominatore una quota non significa
  // niente e non si può inventare. La scheda non si ferma per questo, dice
  // "n.d." dove la quota andrebbe scritta e mostra lo stesso gli euro degli interessi, il
  // saldo primario e il grafico: un dato che manca si dichiara, non si stampa come uno zero.
  const share = shareOf(value, row.actual.finalSpending);
  // Gli interessi in euro sono tornati sopra i livelli di vent'anni fa, ma la quota che si
  // prendono del bilancio no: senza l'interruttore le due letture non si vedono insieme.
  const view = unitView(ctx, "interest", "finalSpending");
  // The card still includes euro amounts when its main measure is a percentage.
  mountEuroSwitch(ctx.elements.interestEuro, {
    kind: "euro",
    checked: ctx.state.valueMode === "real",
    onChange: checked => document.dispatchEvent(new CustomEvent("valuemodechange", { detail: checked ? "real" : "nominal" }))
  });
  mountUnitSwitch(ctx, ctx.elements.interestUnits, {
    key: "interest",
    baseId: "finalSpending",
    onChange: () => {
      renderInterestMissionCard(ctx);
    }
  });
  // Il secondo riquadro resta in euro nei due modi: il saldo primario non è una variante
  // della voce ma un'altra grandezza, e su un saldo negativo una quota non vuol dire nulla.
  // Il verdetto sta dentro il valore: "-82,2 mld €" accanto a "104,8 mld €" si legge come
  // una sottrazione, e affidare a un segno meno la tesi della scheda non basta.
  const primary = row.actual.primaryBalance;
  const primaryText = primary < 0 ? t`In rosso di ${formatBillions(Math.abs(primary))}` : t`In attivo di ${formatBillions(primary)}`;
  const primaryBox = `<div><span>${t`Il conto senza gli interessi`}</span><b class="wordy">${escapeHtml(primaryText)}</b><small>${t`in gergo: saldo primario`}</small></div>`;
  // Senza la quota la tessera non sparisce: in modalità percentuale il numero grande
  // diventa "n.d." e gli euro restano nella riga sotto, che sono pubblicati lo stesso.
  const interestBox = view.isShare
    ? share === null
      ? `<div><span>${t`${row.year}, interessi`}</span><b>${t`n.d.`}</b><small>${t`quota sulle spese finali non disponibile · ${escapeHtml(formatBillions(value))}`}</small></div>`
      : `<div><span>${t`${row.year}, interessi`}</span><b>${escapeHtml(view.formatValue(share))}</b><small>${t`delle spese finali dello Stato · ${escapeHtml(formatBillions(value))}`}</small></div>`
    : `<div><span>${t`${row.year}, interessi`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${
        share === null ? t`quota sulle spese finali non disponibile` : t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali dello Stato`
      }</small></div>`;
  valueNode.innerHTML = `${interestBox}${primaryBox}`;
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  appendAmountDisclosure(ctx, valueNode.firstElementChild, row.year, publishedRow?.actual.interestSpending ?? null, formatBillions);
  appendAmountDisclosure(ctx, valueNode.lastElementChild, row.year, publishedRow?.actual.primaryBalance ?? null, formatBillions);
  // La fonte accanto al grafico: il resto della pagina parla del debito di tutto il settore
  // pubblico (Eurostat), questa scheda del solo conto dello Stato (BDAP). Sul telefono il
  // piè di pagina, dove la distinzione è scritta, sta cinquemila pixel più in basso.
  const sourceNode = ctx.elements.interestSource;
  if (sourceNode) {
    const dataset = ctx.state.accounts?.source.datasets.find(item => item.role === "actual");
    const text = t`Fonte: BDAP, conto dello Stato (solo amministrazione centrale, non Regioni, Comuni ed enti di previdenza)`;
    const portalNote = t` · la quota sulle spese finali è un calcolo del portale`;
    sourceNode.innerHTML = dataset
      ? `${escapeHtml(text)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>${escapeHtml(portalNote)}`
      : `${escapeHtml(text)}${escapeHtml(portalNote)}`;
  }
  // La storia che i tre numeri raccontano insieme, invece di lasciarla alla sottrazione
  // del lettore: il conto sarebbe in rosso comunque, gli interessi lo raddoppiano.
  const storyNode = ctx.elements.interestStory;
  if (storyNode) {
    const net = row.actual.netBalance;
    // "il 11,1%" si legge come una frase scritta da una macchina: l'articolo davanti a un
    // numero segue la pronuncia, quindi "l'11,1%".
    const shareArticle = numberArticle(share);
    // Quando la quota manca cade solo l'inciso con la percentuale: il resto della frase
    // (il conto senza interessi, il saldo da finanziare) sta in piedi da solo.
    storyNode.textContent =
      share === null
        ? primary < 0
          ? t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}; la quota sulle spese finali autorizzate non è disponibile. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, vedi le sezioni iniziali.`
          : t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}; la quota sulle spese finali autorizzate non è disponibile. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, vedi le sezioni iniziali.`
        : primary < 0
          ? t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, vedi le sezioni iniziali.`
          : t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}. Per sapere quanto debito c’è in tutto, com’è fatto e chi lo possiede, vedi le sezioni iniziali.`;
  }
  const interestPoints = missionSeriesPoints(series, item => view.value(item.actual.interestSpending, item));
  if (!ctx.elements.interestChart?.closest("details:not([open])"))
    renderEchartsTimeLine(ctx, ctx.elements.interestChart, interestPoints, row.year, {
      formatValue: view.formatValue,
      shortFormat: view.shortFormat,
      zeroBased: view.zeroBased,
      money: view.money,
      share: view.share,
      dark: true,
      ariaTitle: view.isShare ? t`Quota degli interessi sulle spese finali dello Stato` : t`Spesa per interessi del conto dello Stato`,
      onSelectYear: year => {
        ctx.state.interestCardYear = year;
        const selected = series.find(item => item.year === year);
        if (selected) renderInterestAnalysis(ctx, selected);
      }
    });
  // Il riassunto per i lettori di schermo segue la stessa regola della tessera: senza quota
  // resta la cifra in euro, e l'assenza è detta invece di essere arrotondata a zero.
  must(ctx.elements.interestSummary, "#interest-summary").textContent = `${
    share === null
      ? t`Spesa per interessi: ${formatBillions(value)} nel ${row.year}; la quota sulle spese finali non è disponibile.`
      : view.isShare
        ? t`Spesa per interessi: ${view.formatValue(share)} delle spese finali nel ${row.year}, pari a ${formatBillions(value)}.`
        : t`Spesa per interessi: ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali.`
  } ${t`Il MEF pubblica inoltre un saldo primario di ${formatBillions(row.actual.primaryBalance)} e un saldo netto di ${formatBillions(row.actual.netBalance)}.`}`;
}

export const debtScenes = [
  // Il selettore della scena si chiama "Valore assoluto" e "% del PIL": l'occhiello usa le
  // stesse parole, altrimenti sono due nomi per la stessa scelta a dieci centimetri l'uno
  // dall'altro. È la frase di riserva: appena i dati arrivano il lead lo riscrive con i numeri.
  {
    id: "stock",
    short: t`Quanto debito`,
    title: t`Quanto debito pubblico abbiamo?`,
    lead: t`Quanto debito ha in tutto il settore pubblico italiano, in valore assoluto o in % del PIL.`
  },
  {
    id: "instruments",
    short: t`In che forma`,
    title: t`In che forma è il debito?`,
    lead: t`Titoli di Stato, prestiti, valuta e depositi: la scomposizione per strumento finanziario.`
  },
  {
    id: "holders",
    short: t`Chi lo possiede`,
    title: t`Chi possiede il debito pubblico italiano?`,
    lead: t`Banca d’Italia, banche e assicurazioni italiane, famiglie, investitori esteri: chi detiene i titoli.`
  },
  {
    id: "maturity",
    short: t`Con che durata`,
    title: t`Con quale durata è emesso il debito?`,
    lead: t`La distribuzione per scadenza originaria: la durata con cui il debito è stato emesso, non quanto manca al rimborso.`
  }
] satisfies readonly PlaygroundScene<DebtSceneId>[];

function debtSelection(ctx: AppContext, id: DebtSceneId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...defaults, ...(ctx.state.debtSelections[id] ?? {}) };
  ctx.state.debtSelections[id] = selection;
  return selection;
}

// Eurostat può pubblicare un anno di scomposizione a pezzi (una controparte sospesa, le altre
// no). Filtrare su una sola chiave lascerebbe passare la riga incompleta e le quote sul totale
// diventerebbero "NaN%": si tengono solo gli anni in cui la scomposizione è completa, così
// quello che resta somma sempre allo stock.
// Eurostat marca con "p" i dati ancora provvisori: l'anno più recente lo è quasi sempre.
// Mostrarli come definitivi sarebbe la stessa scorciatoia che il portale evita altrove, e
// households.json li dichiara già: qui vale la stessa regola.
function debtProvisionalNote(row: DebtFlaggedRow | undefined, keys: readonly string[]): string {
  return keys.some(key => row?.flags?.[key] === "p") ? t` · dato provvisorio, Eurostat può ancora rivederlo` : "";
}

function debtCompositionRows<Row>(rows: readonly Row[], keys: readonly (keyof Row)[]): Row[] {
  return rows.filter(row => keys.every(key => Number.isFinite(row[key])));
}

function debtUnavailableScene(ctx: AppContext, what: string): SceneView {
  const view = unavailableScene(t`Nessun anno con la scomposizione ${what} completa in questi dati.`, debtDatasetSource(ctx, null));
  view.boundary = t`La scomposizione viene mostrata solo per gli anni in cui Eurostat pubblica tutte le sue componenti: una riga incompleta darebbe quote che non sommano al totale.`;
  return view;
}

// Il "via" della fonte: è sempre Eurostat oggi, ma resta un parametro perché la stessa
// riga serve quando la serie arriva da un altro ente.
interface DebtSourceOptions {
  readonly via?: string;
}

function debtDatasetSource(ctx: AppContext, id: string | null, { via = "Eurostat" }: DebtSourceOptions = {}): string {
  const dataset = must(ctx.state.debt, "debt.json").source.datasets.find(item => item.id === id);
  return dataset
    ? `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}

// Le scene di scomposizione disegnano più serie Eurostat insieme (una per barra): un solo
// collegamento ne rendeva verificabile una e apriva una serie diversa da quelle mostrate.
// Ogni voce del grafico porta qui il suo indirizzo, così il lettore apre la barra che guarda.
function debtDatasetSources(ctx: AppContext, items: readonly DebtBarItem[], { via = "Eurostat" }: DebtSourceOptions = {}): string {
  const datasets = must(ctx.state.debt, "debt.json").source.datasets;
  const links = items
    .map(item => ({ label: item.short, dataset: datasets.find(entry => entry.id === item.sourceId) }))
    .map(item =>
      item.dataset === undefined ? null : `<a href="${escapeHtml(item.dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeLabel(item.label)} ↗</a>`
    )
    .filter(link => link !== null);
  if (!links.length) return t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
  return `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · ${t`apri le serie`}: ${links.join(" · ")}`;
}

// Il valore di una riga dello stock nella misura scelta dal menu. Il tipo di ritorno dice
// che può mancare: sync-debt.ts scrive la colonna solo per gli anni in cui Eurostat la
// pubblica, e il menu potrebbe portare un nome che nella riga non c'è.
function debtStockValue(row: DebtStockRow, unit: string | number | null | undefined): number | undefined {
  if (unit === "gdpShare") return row.gdpShare;
  if (unit === "euro") return row.euro;
  return undefined;
}

function renderDebtStockScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const selection = debtSelection(ctx, "stock", { unit: "gdpShare", focus: null });
  const unit = selection["unit"] === "euro" ? "euro" : "gdpShare";
  selection["unit"] = unit;
  const isGdp = unit === "gdpShare";
  const unitId: DebtStockUnit = isGdp ? "gdpShare" : "euro";
  // La quota sul PIL è già un rapporto: rivalutarla non ha senso e resta identica nei due modi.
  // Il valore assoluto invece sì, ma solo dagli anni coperti dall'indice ISTAT.
  const available = data.stock.filter(row => debtStockValue(row, unit) != null);
  // L'anno entra nella serie solo se Eurostat ha pubblicato quella misura: l'anno senza
  // valore esce dai punti invece di passare per uno zero moltiplicato per il fattore.
  // È lo stesso filtro di `available` qui sopra, ripetuto perché il tipo non se lo ricorda.
  const points = available.flatMap(row => {
    const rowValue = debtStockValue(row, unit);
    if (rowValue == null) return [];
    const factor = isGdp ? 1 : inflationFactor(ctx, row.year);
    return [{ year: row.year, value: rowValue * factor, flag: null }];
  });
  if (!points.length)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtDatasetSource(ctx, isGdp ? "stockGdpShare" : "stockEuro"));
  const latest = must(points.at(-1), "ultimo anno dello stock del debito");
  const selected = points.find(item => item.year === Number(selection["focus"])) ?? latest;
  const first = must(
    points.find(item => isGdp || samePriceBasis(ctx, item.year, selected.year)),
    "primo anno con la stessa base monetaria"
  );
  const selectedYear = selected.year;
  selection["focus"] = String(selectedYear);
  const delta = selected.value - first.value;
  const formatValue = (value: number): string => (isGdp ? `${decimalFormatter.format(value)}%` : formatCompactMoney(value));
  // Sulle tacche dell'asse il decimale è rumore e ruba larghezza al disegno: "100,0%" e
  // "3.095,9 mld €" diventano "100%" e "3.100 mld". Stessa regola già usata da shareView.
  const shortFormat = (value: number): string => (isGdp ? `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%` : billionsAxisLabel(value));
  const unitPhrase = isGdp ? t`quota sul PIL` : t`valore assoluto`;
  // L'altra misura dello stesso anno, per la terza tessera e per la frase d'apertura: la
  // quota sul PIL può scendere mentre il debito in euro sale, ed è l'equivoco più comune
  // su questo numero. Gli anni senza indice restano nominali e lo dichiarano nella nota.
  const euroAt = (year: number): number | null => {
    const source = data.stock.find(item => item.year === year);
    return source && Number.isFinite(source.euro) ? source.euro * inflationFactor(ctx, year) : null;
  };
  const stockRow = data.stock.find(item => item.year === selected.year);
  const selectedEuro = euroAt(selected.year);
  const selectedGdp = stockRow !== undefined && Number.isFinite(stockRow.gdpShare) ? stockRow.gdpShare : null;
  const peakRow = data.stock.reduce<DebtStockRow | null>(
    (best, item) => (Number.isFinite(item.gdpShare) && (!best || item.gdpShare > best.gdpShare) ? item : best),
    null
  );
  const peakEuro = peakRow ? euroAt(peakRow.year) : null;
  // Con l'interruttore su "Rivalutato a oggi" le cifre in euro della frase sono corrette per
  // l'inflazione: dirlo qui, non solo nelle tessere, o sono numeri Eurostat solo all'aspetto.
  const euroModeNote = ctx.state.valueMode === "real" ? ` ${pensionValueModeNote(ctx, selected.year)}.` : "";
  const lead =
    selectedGdp != null &&
    peakRow &&
    selected.year > peakRow.year &&
    samePriceBasis(ctx, selected.year, peakRow.year) &&
    peakRow.gdpShare > selectedGdp &&
    selectedEuro != null &&
    peakEuro != null &&
    selectedEuro > peakEuro
      ? t`Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL: ${decimalFormatter.format(peakRow.gdpShare - selectedGdp)} punti percentuali sotto il massimo del ${peakRow.year}, mentre in euro nello stesso periodo è cresciuto di ${formatCompactMoney(selectedEuro - peakEuro)}. La quota scende quando il PIL cresce più del debito: le due differenze sono un calcolo del portale.${euroModeNote}`
      : selectedGdp != null && selectedEuro != null
        ? t`Nel ${selected.year} il debito pubblico vale ${numberArticle(selectedGdp)}${decimalFormatter.format(selectedGdp)}% del PIL, pari a ${formatCompactMoney(selectedEuro)}.${euroModeNote}`
        : undefined;
  // La terza tessera portava una definizione che il riquadro di confine, due righe sotto,
  // ripete quasi parola per parola: qui dice l'altra misura dello stesso anno, così le due
  // letture stanno sotto gli occhi senza cambiare il selettore.
  const otherMeasure = isGdp
    ? selectedEuro != null
      ? metric(t`In euro`, formatCompactMoney(selectedEuro), t`stesso anno, ${pensionValueModeNote(ctx, selected.year)}`)
      : null
    : selectedGdp != null
      ? metric(t`In % del PIL`, `${decimalFormatter.format(selectedGdp)}%`, t`stesso anno, quota del debito sul PIL`)
      : null;
  return {
    // lead resta fuori dall'oggetto quando la frase non si può scrivere: il pannello usa
    // allora l'occhiello della scena, esattamente come faceva con un lead indefinito.
    ...(lead === undefined ? {} : { lead }),
    measure: {
      key: "unit",
      selected: unitId,
      options: [
        { id: "gdpShare", label: t`% del PIL` },
        { id: "euro", label: t`Valore assoluto` }
      ]
    },
    controls: "",
    stage: echartsStage(t`Debito pubblico dal ${points[0]?.year ?? first.year} al ${latest.year} (${unitPhrase})`),
    mount: (stage: HTMLElement) => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue,
        shortFormat,
        // L'asse parte da zero anche per la quota sul PIL: con l'asse adattivo lo stesso dato
        // sembrava un'impennata verticale qui e una salita graduale nel riquadro Europa, che
        // lo disegna da zero ottocento pixel più in basso. Sarebbe l'asse a decidere la
        // conclusione di chi legge.
        zeroBased: true,
        money: !isGdp,
        ariaTitle: t`Debito pubblico dal ${points[0]?.year ?? first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderDebtExplorer(ctx, "stock");
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        formatValue(selected.value),
        (isGdp ? t`quota del debito pubblico sul PIL` : `${t`stock del debito pubblico consolidato`} · ${pensionValueModeNote(ctx, selected.year)}`) +
          debtProvisionalNote(
            available.find(item => item.year === selected.year),
            [unitId]
          )
      ) +
      metric(
        t`Dal ${first.year} al ${selected.year}`,
        isGdp ? t`${delta >= 0 ? "+" : ""}${decimalFormatter.format(delta)} punti percentuali` : formatCompactMoney(delta, { signed: true }),
        isGdp
          ? t`variazione della quota sul PIL, calcolo del portale`
          : t`variazione dello stock (calcolo del portale), ${pensionValueModeNote(ctx, selected.year)}`
      ) +
      (otherMeasure ?? metric(t`Che debito è`, t`Il debito di tutto il settore pubblico`, t`Stato, Regioni, Comuni ed enti di previdenza messi insieme`)),
    boundary:
      t`È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht. Attenzione: è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno, e non coincide con i titoli emessi nell’anno.` +
      (isGdp
        ? ""
        : inflationCoverageNote(
            ctx,
            points.map(item => item.year)
          )),
    amounts: isGdp ? "share" : "euro",
    money: { year: selected.year, nominalValue: data.stock.find(item => item.year === selected.year)?.euro ?? null },
    source: debtDatasetSource(ctx, isGdp ? "stockGdpShare" : "stockEuro")
  };
}

function renderDebtInstrumentScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtInstrumentsRow[] = debtCompositionRows(data.instruments, DEBT_INSTRUMENT_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per strumento`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per strumento");
  const selection = debtSelection(ctx, "instruments", { year: String(latest.year), slice: "securities" });
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  selection["year"] = String(row.year);
  const factor = inflationFactor(ctx, row.year);
  const items: readonly DebtBarItem[] = [
    {
      key: "securities",
      sourceId: "instrumentSecurities",
      short: t`Titoli di Stato`,
      label: t`BTP, BOT, CCT e altri titoli negoziabili emessi sul mercato: la grande maggioranza del debito italiano.`,
      value: row.securities * factor
    },
    {
      key: "loans",
      sourceId: "instrumentLoans",
      short: t`Prestiti`,
      label: t`Prestiti ricevuti da banche, altri Stati o istituzioni internazionali (per esempio i fondi europei), non negoziati come titoli.`,
      value: row.loans * factor
    },
    {
      key: "currencyDeposits",
      sourceId: "instrumentCurrencyDeposits",
      short: t`Valuta e depositi`,
      label: t`Banconote, monete e depositi che rientrano nella definizione statistica di debito pubblico.`,
      value: row.currencyDeposits * factor
    }
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection["slice"]) ?? must(items[0], "prima voce della scomposizione per strumento");
  // Quanto scende, al minimo, la quota dei titoli negli anni pubblicati: serve al riquadro
  // di confine per dire quello che i dati mostrano invece di un "da sempre" non verificabile.
  const minSecuritiesShare = Math.min(...rows.map(item => (item.securities / (item.securities + item.loans + item.currencyDeposits)) * 100));
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: stackedBarStage(items, total, selected.key, { key: "slice", detail: true, showTotal: false, ariaLabel: t`Composizione del debito per strumento` }),
    mount: (stage: HTMLElement) => {
      mountStackedBar(
        ctx,
        stage,
        items,
        selected.key,
        key => {
          selection["slice"] = key;
          renderDebtExplorer(ctx, "instruments");
        },
        ctx.state.valueMode === "real" && realFactor(ctx, row.year) === null
      );
    },
    readout:
      metric(
        `${row.year}`,
        formatCompactMoney(total),
        t`stock totale nella scomposizione per strumento, ${pensionValueModeNote(ctx, row.year)}` + debtProvisionalNote(row, DEBT_INSTRUMENT_KEYS)
      ) +
      metric(selected.short, `${decimalFormatter.format((selected.value / total) * 100)}%`, t`quota sul totale`) +
      metric(
        t`Copertura`,
        t`dal ${data.coverage.compositionStartYear}`,
        t`lo stock totale copre dal ${data.coverage.startYear}, la scomposizione per strumento solo dal ${data.coverage.compositionStartYear}`
      ),
    // "I titoli dominano da sempre" era un'affermazione storica che sei anni di dati non
    // possono sostenere: al suo posto quello che le righe pubblicate dicono davvero.
    boundary: t`La scomposizione per strumento è disponibile su un periodo più corto dello stock totale: Eurostat la pubblica dal ${data.coverage.compositionStartYear}. Nei ${countLabel(rows.length, t`anno pubblicato`, t`anni pubblicati`)} i titoli di Stato non scendono mai sotto ${numberArticle(minSecuritiesShare)}${Math.floor(minSecuritiesShare)}% del totale: è un conto del portale sulle quote Eurostat.`,
    amounts: "euro",
    money: { year: row.year, nominalValue: total / factor, derived: true },
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtHolderScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtHoldersRow[] = debtCompositionRows(data.holders, DEBT_HOLDER_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per detentore`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per detentore");
  const selection = debtSelection(ctx, "holders", { year: String(latest.year), slice: null });
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  selection["year"] = String(row.year);
  const factor = inflationFactor(ctx, row.year);
  const items: DebtHolderBarItem[] = [
    {
      key: "centralBank",
      sourceId: "holderCentralBank",
      short: t`Banca d’Italia`,
      label: t`Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`,
      value: row.centralBank * factor
    },
    {
      key: "otherBanks",
      sourceId: "holderOtherBanks",
      short: t`Banche italiane`,
      label: t`Banche italiane e altre istituzioni finanziarie monetarie.`,
      value: row.otherBanks * factor
    },
    {
      key: "otherFinancial",
      sourceId: "holderOtherFinancial",
      short: t`Assicurazioni e fondi`,
      label: t`Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`,
      value: row.otherFinancial * factor
    },
    {
      key: "householdsOther",
      sourceId: "holderHouseholdsOther",
      short: t`Famiglie italiane`,
      label: t`Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`,
      value: row.householdsOther * factor
    },
    {
      key: "nonFinancialCorp",
      sourceId: "holderNonFinancialCorp",
      short: t`Imprese italiane`,
      label: t`Società italiane non finanziarie.`,
      value: row.nonFinancialCorp * factor
    },
    {
      key: "restOfWorld",
      sourceId: "holderRestOfWorld",
      short: t`Investitori esteri`,
      label: t`Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`,
      value: row.restOfWorld * factor
    }
  ];
  // L'ordine delle righe segue l'ultimo anno pubblicato e non cambia con il menu Anno:
  // riordinando a ogni anno le barre saltavano di posto (Banca d'Italia terza nel 2020,
  // seconda nel 2021, terza nel 2022) e spariva l'unico appiglio per confrontare due anni.
  items.sort((left, right) => latest[right.key] - latest[left.key]);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection["slice"]) ?? must(items[0], "prima voce della scomposizione per detentore");
  const domesticShare =
    ((total -
      must(
        items.find(item => item.key === "restOfWorld"),
        "voce degli investitori esteri"
      ).value) /
      total) *
    100;
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: categoryBarStage(items, selected, t`Chi possiede il debito pubblico`),
    mount: (stage: HTMLElement) => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderDebtExplorer(ctx, "holders");
      });
    },
    readout:
      metric(
        `${row.year}`,
        formatCompactMoney(total),
        t`stock totale nella scomposizione per detentore, ${pensionValueModeNote(ctx, row.year)}` + debtProvisionalNote(row, DEBT_HOLDER_KEYS)
      ) +
      metric(selected.short, `${decimalFormatter.format((selected.value / total) * 100)}%`, t`quota sul totale`) +
      // Eurostat pubblica le sei controparti, non un aggregato interno/estero: la somma delle
      // cinque italiane la fa il portale, ed è la cifra che il lettore riporterà per prima.
      metric(
        t`Detenuto in Italia`,
        `${decimalFormatter.format(domesticShare)}%`,
        t`somma delle cinque componenti italiane, calcolo del portale; il resto è in mano a investitori esteri`
      ),
    boundary: t`La scomposizione per detentore è disponibile solo dal ${data.coverage.compositionStartYear}: Eurostat non la pubblica per gli anni precedenti, mentre lo stock totale parte dal ${data.coverage.startYear}. La classificazione segue la residenza del proprietario finale dichiarata a Eurostat, non chi ha collocato il titolo sul mercato. Banca d’Italia è qui separata dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune, non a una scelta di investimento.`,
    amounts: "euro",
    money: { year: row.year, nominalValue: total / factor, derived: true },
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtMaturityScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtMaturityRow[] = debtCompositionRows(data.maturity, DEBT_MATURITY_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per durata all’emissione`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per durata");
  const selection = debtSelection(ctx, "maturity", { year: String(latest.year), slice: "upTo1" });
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  selection["year"] = String(row.year);
  const factor = inflationFactor(ctx, row.year);
  const items: readonly DebtBarItem[] = [
    {
      key: "upTo1",
      sourceId: "maturityUpTo1",
      short: t`Fino a 1 anno`,
      label: t`Emesso con durata originaria non superiore a un anno: BOT e altri strumenti a breve. Nella classificazione europea è la definizione di “debito a breve termine”.`,
      value: row.upTo1 * factor
    },
    { key: "y1to5", sourceId: "maturity1to5", short: t`1-5 anni`, label: t`Emesso con durata originaria tra 1 e 5 anni.`, value: row.y1to5 * factor },
    {
      key: "y5to10",
      sourceId: "maturity5to10",
      short: t`5-10 anni`,
      label: t`Emesso con durata originaria tra 5 e 10 anni: la classe in cui rientra il BTP decennale, il titolo di riferimento del debito italiano.`,
      value: row.y5to10 * factor
    },
    { key: "y10to30", sourceId: "maturity10to30", short: t`10-30 anni`, label: t`Emesso con durata originaria tra 10 e 30 anni.`, value: row.y10to30 * factor },
    {
      key: "over30",
      sourceId: "maturityOver30",
      short: t`Oltre 30 anni`,
      label: t`Emesso con durata originaria superiore a 30 anni: la parte più lontana nel tempo al momento dell’emissione.`,
      value: row.over30 * factor
    }
  ];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const selected = items.find(item => item.key === selection["slice"]) ?? must(items[0], "prima voce della scomposizione per durata");
  const shortTermShare = (must(items[0], "voce del debito a breve termine").value / total) * 100;
  // La terza tessera ripeteva la seconda finché la voce scelta era "Fino a 1 anno", cioè
  // all'apertura: qui porta invece il confronto con il primo anno pubblicato, che è la sola
  // notizia contenuta in una serie di sei anni.
  const firstRow = must(rows[0], "primo anno della scomposizione per durata");
  const shareIn = (source: DebtMaturityRow, key: DebtMaturityKey): number =>
    (source[key] / DEBT_MATURITY_KEYS.reduce<number>((sum, field) => sum + source[field], 0)) * 100;
  const shortTermThen = firstRow.year === row.year ? null : shareIn(firstRow, "upTo1");
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: categoryBarStage(items, selected, t`Durata all’emissione del debito`),
    mount: (stage: HTMLElement) => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderDebtExplorer(ctx, "maturity");
      });
    },
    readout:
      metric(
        `${row.year}`,
        formatCompactMoney(total),
        t`stock totale nella scomposizione per durata all’emissione, ${pensionValueModeNote(ctx, row.year)}` + debtProvisionalNote(row, DEBT_MATURITY_KEYS)
      ) +
      metric(selected.short, `${decimalFormatter.format((selected.value / total) * 100)}%`, t`quota sul totale`) +
      metric(
        t`Debito a breve termine`,
        `${decimalFormatter.format(shortTermShare)}%`,
        shortTermThen === null
          ? t`emesso con durata originaria entro l’anno; è il primo anno pubblicato`
          : t`emesso con durata originaria entro l’anno; era ${decimalFormatter.format(shortTermThen)}% nel ${firstRow.year} (calcolo del portale)`
      ),
    // Due paragrafi invece di un muro di nove righe sul telefono, e senza la prima frase:
    // l'occhiello sopra il grafico dice già che è la durata all'emissione.
    boundary:
      t`Un BTP trentennale emesso anni fa resta in “oltre 30 anni” anche quando manca poco al rimborso. Questa scheda non dice quindi quanto debito va rifinanziato nei prossimi dodici mesi: quella è la vita media residua, una misura diversa che questa serie non contiene.` +
      "\n\n" +
      t`Una quota più alta a breve termine espone a rifinanziamenti più frequenti, non necessariamente a un costo maggiore: il tasso pagato dipende dalle condizioni di mercato al momento dell’emissione.`,
    amounts: "euro",
    money: { year: row.year, nominalValue: total / factor, derived: true },
    source: debtDatasetSources(ctx, items)
  };
}

// Il pannello non è più un oggetto costruito all'import: nasce da qui con il contesto
// in mano e vive in ctx.playgrounds, così le scene leggono lo stato che gli viene passato.
export function createDebtPlayground(ctx: AppContext): PlaygroundController {
  const cards = new Map<DebtSceneId, PlaygroundController>();
  for (const scene of debtScenes) {
    cards.set(
      scene.id,
      mountPlayground<DebtSceneId>(ctx, {
        fixedScene: scene.id,
        chartStateKey: `debt-playground-stage.${scene.id}`,
        deck: {
          attr: "debt-scene-id",
          urlParam: "scene",
          readSceneId: state => state.debtSceneId,
          writeSceneId: (state, sceneId) => {
            state.debtSceneId = sceneId;
          }
        },
        deckScenes: debtScenes,
        sceneUrlKeys: {
          stock: { focus: "anno", unit: "modo" },
          instruments: { year: "anno", slice: "voce" },
          holders: { year: "anno", slice: "voce" },
          maturity: { year: "anno", slice: "voce" }
        },
        readSelections: state => state.debtSelections,
        renderers: {
          stock: () => ({ ...renderDebtStockScene(ctx), title: t`Stock e andamento` }),
          instruments: () => ({ ...renderDebtInstrumentScene(ctx), title: t`Forma` }),
          holders: () => ({ ...renderDebtHolderScene(ctx), title: t`Detentori` }),
          maturity: () => ({ ...renderDebtMaturityScene(ctx), title: t`Durata all’emissione` })
        },
        elementsFor: () => {
          const prefix = debtSectionId(scene.id);
          return {
            deck: null,
            number: document.getElementById(`${prefix}-number`),
            title: document.getElementById(`${prefix}-title`),
            lead: document.getElementById(`${prefix}-lead`),
            controls: document.getElementById(`${prefix}-controls`),
            stage: document.getElementById(`${prefix}-stage`),
            readout: document.getElementById(`${prefix}-readout`),
            boundary: document.getElementById(`${prefix}-boundary`),
            source: document.getElementById(`${prefix}-source`),
            playground: document.getElementById(prefix),
            euro: document.getElementById(`${prefix}-euro`)
          };
        },
        guard: () => ctx.state.debt !== null,
        onControlChange: (_sceneId, key, selection) => {
          if (key === "year") delete selection["slice"];
        }
      })
    );
  }
  const renderComposition = (): void => {
    const selected = ctx.state.debtCompositionSceneId;
    for (const scene of debtScenes) {
      if (scene.id === "stock") continue;
      const card = document.getElementById(debtSectionId(scene.id));
      if (card) card.hidden = scene.id !== selected;
    }
    createModeTabs(
      ctx.elements.debtDeck,
      [
        { id: "instruments", label: t`Forma` },
        { id: "holders", label: t`Detentori` },
        { id: "maturity", label: t`Durata` }
      ],
      selected,
      id => {
        if (id !== "instruments" && id !== "holders" && id !== "maturity") return;
        const year = ctx.state.debtSelections[ctx.state.debtCompositionSceneId]?.["year"];
        if (year) ctx.state.debtSelections[id] = { ...ctx.state.debtSelections[id], year, slice: null };
        ctx.state.debtCompositionSceneId = id;
        ctx.state.debtSceneId = id;
        renderComposition();
        document.dispatchEvent(new Event("capturepagestate"));
      }
    );
    cards.get(selected)?.render();
    ctx.elements.debtDeck?.setAttribute("aria-label", t`Composizione del debito`);
  };
  return {
    render: sceneId => {
      if (sceneId === undefined) {
        cards.get("stock")?.render();
        renderComposition();
      } else {
        const scene = debtScenes.find(item => item.id === sceneId);
        if (scene) cards.get(scene.id)?.render();
      }
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      document.getElementById("interest-history")?.addEventListener("toggle", () => {
        renderInterestMissionCard(ctx);
      });
      if (ctx.elements.debtPlayground)
        window.addEventListener("hashchange", () => {
          restoreDebtLocation(ctx);
        });
    }
  };
}

function debtSectionId(scene: DebtSceneId): string {
  return scene === "stock" ? "debt-playground" : `debt-${scene}`;
}

export function restoreDebtLocation(ctx: AppContext): void {
  const requested = new URLSearchParams(location.search).get("scene");
  const scene = debtScenes.find(item => item.id === requested);
  let id = location.hash.slice(1);
  // Previous scene links all pointed to the same container, now reserved for stock.
  if (!id || ["debt-playground", "debt-playground-stage", "debito-esplora"].includes(id)) id = scene ? debtSectionId(scene.id) : id;
  const composition = debtScenes.find(item => item.id !== "stock" && id.startsWith(debtSectionId(item.id)));
  if (composition && composition.id !== "stock") {
    const changed = ctx.state.debtCompositionSceneId !== composition.id;
    ctx.state.debtCompositionSceneId = composition.id;
    ctx.state.debtSceneId = composition.id;
    if (changed) renderDebtExplorer(ctx);
  }
  const targetId = composition && id === debtSectionId(composition.id) ? "debt-composition" : id;
  const target = targetId ? document.getElementById(targetId) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  requestAnimationFrame(() => {
    target.scrollIntoView({ block: "start" });
  });
}

export function renderDebtExplorer(ctx: AppContext, sceneId?: DebtSceneId): void {
  if (sceneId !== undefined) ctx.state.debtSceneId = sceneId;
  playground(ctx, "debt").render(sceneId);
  // L'HTML spedisce mazzo e pannello già scritti, con la prima domanda e la riga di attesa:
  // finché debt.json non arriva al posto del cuore della pagina c'era un rettangolo bianco
  // alto 450px, e per chi non esegue JavaScript le quattro domande non esistevano.
  if (!ctx.state.debt) return;
  ctx.elements.debtDeck?.removeAttribute("aria-busy");
  ctx.elements.debtPlayground?.removeAttribute("aria-busy");
}
