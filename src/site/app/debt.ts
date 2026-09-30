// Pagina del debito pubblico: la risposta in cima (lo stock in euro e in % del PIL, scritto dai
// dati), poi tre schede sempre aperte (lo stock nel tempo, gli interessi del conto dello Stato,
// chi possiede il debito) e la forma e la durata del debito in due dettagli da aprire. Eurostat
// pubblica alcune scomposizioni a pezzi: qui si tengono solo gli anni completi, e gli anni ancora
// provvisori sono dichiarati tali invece di passare per definitivi.

import { type AppContext, playground } from "../context.ts";
import { assertNever, must } from "../errors.ts";
import type {
  DebtHoldersRow,
  DebtInstrumentsRow,
  DebtMaturityRow,
  DebtSceneId,
  DebtSnapshot,
  DebtStockRow,
  EurostatFlags,
  PlaygroundController,
  SceneSelection,
  SceneView,
  StateAccountRow
} from "../types.ts";
import { type BreakdownPick, pickBreakdown } from "../breakdown.ts";
import { missionSeriesPoints } from "./budget.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { categoryBarStage, echartsStage, mountCategoryBars, mountEuroSwitch, mountStageTimeLine, renderEchartsTimeLine } from "./charts.ts";
import { billionsAxisLabel, countLabel, decimalFormatter, escapeHtml, escapeLabel, formatBillions, formatCompactMoney, numberArticle } from "./format.ts";
import { t } from "./i18n.ts";
import { appendAmountDisclosure, euroValueModeNote, inflationFactor, samePriceBasis } from "./inflation.ts";
import { type PlaygroundScene, metric, mountPlayground, mountUnitSwitch, stageSwitch, unavailableScene } from "./playground.ts";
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

// Le due misure dello stock: i valori che l'interruttore sotto il grafico scrive nella scelta, e i
// soli che ?misura= può avere.
const DEBT_STOCK_UNITS = ["gdpShare", "euro"] as const;
type DebtStockUnit = (typeof DEBT_STOCK_UNITS)[number];

export function renderInterestMissionCard(ctx: AppContext): void {
  if (!ctx.elements.interestValue) return;
  const series = ctx.state.displaySeries;
  if (!series.length) return;
  const last = must(series.at(-1), "ultimo anno del conto dello Stato");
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
  // «In euro di oggi»: anche nella vista in quota la scheda porta cifre in euro (gli interessi
  // sotto la quota, il saldo primario), quindi l'interruttore c'è in tutte e due le viste.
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
  // Con l'interruttore acceso, sotto le cifre rivalutate quelle come il rendiconto le pubblica:
  // gli interessi e il saldo primario, le due cifre in euro della scheda.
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
  // del lettore: il conto sarebbe in rosso comunque, gli interessi lo raddoppiano. La frase
  // che rimandava alle schede "qui sotto" non c'è più: lo stock ora sta sopra questa scheda.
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
          ? t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}; la quota sulle spese finali autorizzate non è disponibile. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare.`
          : t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}; la quota sulle spese finali autorizzate non è disponibile. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}.`
        : primary < 0
          ? t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Anche senza contare gli interessi il conto sarebbe già in rosso di ${formatBillions(Math.abs(primary))}: con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare.`
          : t`Nel ${row.year} per gli interessi sul debito erano stanziati ${formatBillions(value)}, ${shareArticle}${decimalFormatter.format(share)}% delle spese finali autorizzate. Senza contare gli interessi il conto sarebbe in attivo di ${formatBillions(primary)}: sono gli interessi a portarlo a ${formatBillions(net)}.`;
  }
  const interestPoints = missionSeriesPoints(series, item => view.value(item.actual.interestSpending, item));
  // La scheda è chiara come le altre della pagina: la fila degli anni, «Confronta due anni» e
  // l'interruttore degli euro sono i comandi di tutte le schede, e su un fondo scuro non hanno
  // colori loro.
  renderEchartsTimeLine(ctx, ctx.elements.interestChart, interestPoints, row.year, {
    formatValue: view.formatValue,
    shortFormat: view.shortFormat,
    zeroBased: view.zeroBased,
    money: view.money,
    share: view.share,
    anatomy: true,
    ariaTitle: view.isShare ? t`Quota degli interessi sulle spese finali dello Stato` : t`Spesa per interessi del conto dello Stato`,
    onSelectYear: year => {
      ctx.state.interestCardYear = year;
      renderInterestMissionCard(ctx);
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
  // La domanda della prima scheda è il titolo della pagina, e la sua risposta la frase sotto il
  // titolo: titolo e occhiello qui restano come ripiego, la pagina non li mostra.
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
] as const satisfies readonly PlaygroundScene<DebtSceneId>[];

// Le scelte del lettore in una scena, e solo quelle. I valori di partenza (la quota sul PIL,
// l'ultimo anno, la prima voce) non si scrivono qui: la scena li legge con un ripiego nel punto in
// cui li usa. Quello che sta nella scelta finisce nell'URL, e un valore di partenza nell'URL era un
// valore che nessuno aveva scelto: il link dell'altra lingua di una pagina mai toccata portava
// ?scene=stock&misura=gdpShare. Come per le pensioni.
function debtSelection(ctx: AppContext, id: DebtSceneId): SceneSelection {
  const selection: SceneSelection = ctx.state.debtSelections[id] ?? {};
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

// La risposta di una scomposizione è la voce scelta, non il totale dell'anno: toccando una barra
// o scegliendo un anno cambia la cifra grande. Prima la risposta era lo stock totale, che il tocco
// su una barra non muoveva, e la quota scelta finiva sotto il grafico. Gli euro della voce e del
// totale stanno nella nota, con la base di prezzo accanto. La voce, il totale e la quota vengono da
// pickBreakdown (breakdown.ts, provato sotto Node), lo stesso cento per cento delle barre.
function debtSliceAnswer(ctx: AppContext, pick: BreakdownPick<DebtBarItem>, row: DebtFlaggedRow, keys: readonly string[]): string {
  return metric(
    t`${pick.selected.short}, ${row.year}`,
    `${decimalFormatter.format(pick.share)}%`,
    t`${formatCompactMoney(pick.selected.value)} su ${formatCompactMoney(pick.total)} · ${euroValueModeNote(ctx, row.year)}` + debtProvisionalNote(row, keys)
  );
}

// Il valore di una riga dello stock nella misura scelta. Il tipo di ritorno dice che può
// mancare: sync-debt.ts scrive la colonna solo per gli anni in cui Eurostat la pubblica.
function debtStockValue(row: DebtStockRow, unit: DebtStockUnit): number | undefined {
  if (unit === "gdpShare") return row.gdpShare;
  return row.euro;
}

// Gli anni dello stock che hanno la misura scelta: la scena li disegna, debtUrlValues li accetta da
// un link.
function debtStockRows(data: DebtSnapshot, unit: DebtStockUnit): readonly DebtStockRow[] {
  return data.stock.filter(row => debtStockValue(row, unit) != null);
}

function renderDebtStockScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const selection = debtSelection(ctx, "stock");
  const unitId: DebtStockUnit = selection["unit"] === "euro" ? "euro" : "gdpShare";
  const isGdp = unitId === "gdpShare";
  // La quota sul PIL è già un rapporto: rivalutarla non ha senso e resta identica nei due modi.
  // Il valore assoluto invece sì, e tutti gli anni pubblicati restano: con la rivalutazione
  // accesa quelli che l'indice ISTAT non copre restano in euro come pubblicati, tratteggiati.
  const available = debtStockRows(data, unitId);
  // L'anno entra nella serie solo se Eurostat ha pubblicato quella misura: l'anno senza
  // valore esce dai punti invece di passare per uno zero moltiplicato per il fattore.
  const points = available.flatMap(row => {
    const rowValue = debtStockValue(row, unitId);
    if (rowValue == null) return [];
    const factor = isGdp ? 1 : inflationFactor(ctx, row.year);
    return [{ year: row.year, value: rowValue * factor, flag: null }];
  });
  if (!points.length)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtDatasetSource(ctx, isGdp ? "stockGdpShare" : "stockEuro"));
  const latest = must(points.at(-1), "ultimo anno dello stock del debito");
  const start = must(points[0], "primo anno dello stock del debito");
  const selected = points.find(item => item.year === Number(selection["focus"])) ?? latest;
  // Il primo anno con la stessa base di prezzo dell'anno scelto: con la rivalutazione accesa la
  // differenza non si fa fra un anno rivalutato e uno rimasto in euro come pubblicati.
  const first = must(
    points.find(item => isGdp || samePriceBasis(ctx, item.year, selected.year)),
    "primo anno con la stessa base di prezzo"
  );
  const delta = selected.value - first.value;
  const formatValue = (value: number): string => (isGdp ? `${decimalFormatter.format(value)}%` : formatCompactMoney(value));
  // Sulle tacche dell'asse il decimale è rumore e ruba larghezza al disegno: "100,0%" e
  // "3.095,9 mld €" diventano "100%" e "3.100 mld". Stessa regola già usata da shareView.
  const shortFormat = (value: number): string => (isGdp ? `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%` : billionsAxisLabel(value));
  const unitPhrase = isGdp ? t`quota sul PIL` : t`valore assoluto`;
  const stockRow = data.stock.find(item => item.year === selected.year);
  const provisional = debtProvisionalNote(
    available.find(item => item.year === selected.year),
    [unitId]
  );
  // L'altra misura dello stesso anno, sotto la risposta: la quota sul PIL può scendere mentre il
  // debito in euro sale, ed è l'equivoco più comune su questo numero. Nella vista in % la scheda
  // non segue la rivalutazione (lo dice la riga sotto le cifre), quindi qui gli euro restano come
  // pubblicati, e la nota lo scrive.
  const otherMeasure = isGdp
    ? stockRow !== undefined && Number.isFinite(stockRow.euro)
      ? metric(t`In euro`, formatCompactMoney(stockRow.euro), t`stesso anno, ${t`euro come pubblicati dalla fonte, senza rivalutazione`}`)
      : ""
    : stockRow !== undefined && Number.isFinite(stockRow.gdpShare)
      ? metric(t`In % del PIL`, `${decimalFormatter.format(stockRow.gdpShare)}%`, t`stesso anno, quota del debito sul PIL`)
      : "";
  // Scelto il primo anno, la variazione dal primo anno è zero per costruzione: non si scrive.
  const change =
    first.year === selected.year
      ? ""
      : metric(
          t`Dal ${first.year} al ${selected.year}`,
          isGdp ? t`${delta >= 0 ? "+" : ""}${decimalFormatter.format(delta)}\u00a0punti percentuali` : formatCompactMoney(delta, { signed: true }),
          isGdp
            ? t`variazione della quota sul PIL, calcolo del portale`
            : t`variazione dello stock (calcolo del portale), ${euroValueModeNote(ctx, selected.year)}`
        );
  return {
    controls: "",
    // Il grafico viene prima, poi la fila degli anni e la scelta della misura: sul telefono la
    // risposta e la serie stanno nella prima schermata, e i comandi arrivano dopo il fatto.
    stage:
      echartsStage(t`Debito pubblico dal ${start.year} al ${latest.year} (${unitPhrase})`, true) +
      stageSwitch(
        "unit",
        t`Misura del grafico`,
        [
          { value: "gdpShare", label: t`In % del PIL` },
          { value: "euro", label: t`In euro` }
        ],
        unitId
      ),
    mount: (stage: HTMLElement) => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue,
        shortFormat,
        // L'asse parte da zero anche per la quota sul PIL: con l'asse adattivo lo stesso dato
        // sembrava un'impennata verticale qui e una salita graduale nel riquadro Europa, che
        // lo disegna da zero più in basso. Sarebbe l'asse a decidere la conclusione di chi legge.
        zeroBased: true,
        money: !isGdp,
        // Una quota fra due anni si confronta in punti, non in percentuale di se stessa.
        share: isGdp,
        anatomy: true,
        ariaTitle: t`Debito pubblico dal ${start.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderDebtExplorer(ctx, "stock");
        }
      });
    },
    readout:
      // La cifra grande segue l'anno scelto sul grafico o nella fila degli anni: è la risposta di
      // quell'anno, con l'altra misura sotto. La frase in cima alla pagina resta sull'ultimo anno.
      metric(
        `${selected.year}`,
        formatValue(selected.value),
        (isGdp ? t`quota del debito pubblico sul PIL` : `${t`stock del debito pubblico consolidato`} · ${euroValueModeNote(ctx, selected.year)}`) + provisional
      ) +
      otherMeasure +
      change,
    boundary: `${t`È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht. Attenzione: è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno, e non coincide con i titoli emessi nell’anno.`} ${t`La quota sul PIL può scendere anche quando il debito in euro sale: succede quando il PIL cresce più del debito.`}`,
    amounts: isGdp ? "share" : "euro",
    ...(isGdp ? {} : { money: { year: selected.year, nominalValue: stockRow?.euro ?? null } }),
    source: debtDatasetSource(ctx, isGdp ? "stockGdpShare" : "stockEuro")
  };
}

function renderDebtInstrumentScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtInstrumentsRow[] = debtCompositionRows(data.instruments, DEBT_INSTRUMENT_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per strumento`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per strumento");
  // Senza una scelta del lettore: l'ultimo anno e i titoli di Stato, la prima voce.
  const selection = debtSelection(ctx, "instruments");
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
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
  const pick = pickBreakdown(items, selection["slice"], must(items[0], "prima voce della scomposizione per strumento"));
  const selected = pick.selected;
  // Quanto scende, al minimo, la quota dei titoli negli anni pubblicati: serve al riquadro
  // di confine per dire quello che i dati mostrano invece di un "da sempre" non verificabile.
  const minSecuritiesShare = Math.min(...rows.map(item => (item.securities / (item.securities + item.loans + item.currencyDeposits)) * 100));
  return {
    controls: "",
    // L'anno si sceglie dalla fila degli anni sopra le barre, come nelle altre schede a barre.
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: categoryBarStage(items, selected, t`Composizione del debito per strumento`),
    mount: (stage: HTMLElement) => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderDebtExplorer(ctx, "instruments");
        // Il tocco su una barra è una scelta come quello sui pulsanti sotto: va nell'URL subito. Il
        // tocco ha già reso questa la scheda dell'URL (pointerdown in mountPlayground).
        document.dispatchEvent(new Event("capturepagestate"));
      });
    },
    readout: debtSliceAnswer(ctx, pick, row, DEBT_INSTRUMENT_KEYS),
    // "I titoli dominano da sempre" era un'affermazione storica che sei anni di dati non
    // possono sostenere: al suo posto quello che le righe pubblicate dicono davvero.
    boundary: t`La scomposizione per strumento è disponibile su un periodo più corto dello stock totale: Eurostat la pubblica dal ${data.coverage.compositionStartYear}. Nei ${countLabel(rows.length, t`anno pubblicato`, t`anni pubblicati`)} i titoli di Stato non scendono mai sotto ${numberArticle(minSecuritiesShare)}${Math.floor(minSecuritiesShare)}% del totale: è un conto del portale sulle quote Eurostat.`,
    amounts: "euro",
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtHolderScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtHoldersRow[] = debtCompositionRows(data.holders, DEBT_HOLDER_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per detentore`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per detentore");
  // Senza una scelta del lettore: l'ultimo anno e la voce più grande, la prima barra.
  const selection = debtSelection(ctx, "holders");
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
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
  // L'ordine delle righe segue l'ultimo anno pubblicato e non cambia con l'anno scelto:
  // riordinando a ogni anno le barre saltavano di posto (Banca d'Italia terza nel 2020,
  // seconda nel 2021, terza nel 2022) e spariva l'unico appiglio per confrontare due anni.
  items.sort((left, right) => latest[right.key] - latest[left.key]);
  const pick = pickBreakdown(items, selection["slice"], must(items[0], "prima voce della scomposizione per detentore"));
  const { selected, total } = pick;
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
        // Il tocco su una barra va nell'URL subito, come i pulsanti sotto.
        document.dispatchEvent(new Event("capturepagestate"));
      });
    },
    readout:
      debtSliceAnswer(ctx, pick, row, DEBT_HOLDER_KEYS) +
      // Eurostat pubblica le sei controparti, non un aggregato interno/estero: la somma delle
      // cinque italiane la fa il portale, ed è la cifra che il lettore riporterà per prima.
      metric(
        t`Detenuto in Italia`,
        `${decimalFormatter.format(domesticShare)}%`,
        t`somma delle cinque componenti italiane, calcolo del portale; il resto è in mano a investitori esteri`
      ),
    boundary: t`La scomposizione per detentore è disponibile solo dal ${data.coverage.compositionStartYear}: Eurostat non la pubblica per gli anni precedenti, mentre lo stock totale parte dal ${data.coverage.startYear}. La classificazione segue la residenza del proprietario finale dichiarata a Eurostat, non chi ha collocato il titolo sul mercato. Banca d’Italia è qui separata dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune, non a una scelta di investimento.`,
    amounts: "euro",
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtMaturityScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtMaturityRow[] = debtCompositionRows(data.maturity, DEBT_MATURITY_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per durata all’emissione`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per durata");
  // Senza una scelta del lettore: l'ultimo anno e il breve termine, la prima voce.
  const selection = debtSelection(ctx, "maturity");
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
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
  const pick = pickBreakdown(items, selection["slice"], must(items[0], "prima voce della scomposizione per durata"));
  const { selected, total } = pick;
  const shortTermShare = (must(items[0], "voce del debito a breve termine").value / total) * 100;
  // Il riquadro del breve termine porta il confronto con il primo anno pubblicato, che è la sola
  // notizia contenuta in una serie di sei anni: con "Fino a 1 anno" scelto non ripete la risposta.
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
        // Il tocco su una barra va nell'URL subito, come i pulsanti sotto.
        document.dispatchEvent(new Event("capturepagestate"));
      });
    },
    readout:
      debtSliceAnswer(ctx, pick, row, DEBT_MATURITY_KEYS) +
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
    source: debtDatasetSources(ctx, items)
  };
}

// L'id della scheda di una scena nella pagina: la prima è #debt-playground, com'era il pannello
// unico, così i link vecchi a quell'ancora portano ancora allo stock.
function debtSectionId(scene: DebtSceneId): string {
  return scene === "stock" ? "debt-playground" : `debt-${scene}`;
}

// Gli anni come li scrive l'URL.
function debtUrlYears(rows: readonly { readonly year: number }[]): readonly string[] {
  return rows.map(row => String(row.year));
}

// I valori che ogni scena accetta da un link (acceptSceneUrl in chart-state.ts): gli anni che la sua
// serie disegna, le due misure dello stock, le voci di ogni scomposizione. Gli anni dello stock
// dipendono dalla misura, quindi si leggono per quella del link se è una delle due, altrimenti per
// la quota sul PIL. Un valore scritto a mano, o rimasto da una versione vecchia della pagina, non
// arriva alla scena e non torna nell'URL.
function debtUrlValues(ctx: AppContext, sceneId: DebtSceneId, restored: SceneSelection): SceneUrlValues {
  const data = ctx.state.debt;
  if (data === null) return {};
  switch (sceneId) {
    case "stock":
      return { unit: DEBT_STOCK_UNITS, focus: debtUrlYears(debtStockRows(data, restored["unit"] === "euro" ? "euro" : "gdpShare")) };
    case "instruments":
      return { year: debtUrlYears(debtCompositionRows(data.instruments, DEBT_INSTRUMENT_KEYS)), slice: DEBT_INSTRUMENT_KEYS };
    case "holders":
      return { year: debtUrlYears(debtCompositionRows(data.holders, DEBT_HOLDER_KEYS)), slice: DEBT_HOLDER_KEYS };
    case "maturity":
      return { year: debtUrlYears(debtCompositionRows(data.maturity, DEBT_MATURITY_KEYS)), slice: DEBT_MATURITY_KEYS };
    default:
      return assertNever(sceneId, "debtUrlValues");
  }
}

// Quattro schede fisse, una per scena, invece del mazzo che cambiava la scena di un pannello
// solo. Il mazzo resta dichiarato (senza pulsanti) perché ?scene= nei link vecchi e in quelli di
// Condividi dice a quale scheda appartengono ?anno=, ?voce= e ?misura=. Il pannello nasce da una
// funzione che riceve il contesto, non da un oggetto costruito all'import.
export function createDebtPlayground(ctx: AppContext): PlaygroundController {
  const cards = debtScenes.map(scene =>
    mountPlayground<DebtSceneId>(ctx, {
      anatomy: true,
      fixedScene: scene.id,
      chartStateKey: `debito.${scene.id}`,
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
        stock: { focus: "anno", unit: "misura" },
        instruments: { year: "anno", slice: "voce" },
        holders: { year: "anno", slice: "voce" },
        maturity: { year: "anno", slice: "voce" }
      },
      sceneUrlValues: (sceneId, restored) => debtUrlValues(ctx, sceneId, restored),
      readSelections: state => state.debtSelections,
      renderers: {
        stock: () => renderDebtStockScene(ctx),
        instruments: () => renderDebtInstrumentScene(ctx),
        holders: () => renderDebtHolderScene(ctx),
        maturity: () => renderDebtMaturityScene(ctx)
      },
      // La prima scheda non ha titolo né occhiello suoi: la sua domanda è il titolo della pagina,
      // e la risposta la frase sotto. Nessuna scheda porta l'occhiello «Analisi interattiva».
      elementsFor: () => {
        const prefix = debtSectionId(scene.id);
        return {
          deck: null,
          number: null,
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
      guard: () => ctx.state.debt !== null
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || debtScenes[index]?.id === sceneId) card.render();
      });
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      // Le schede dentro i due dettagli si disegnano quando il lettore li apre.
      document.querySelectorAll("#debito details.page-detail").forEach(details => {
        details.addEventListener("toggle", () => {
          cards.forEach(card => {
            card.render();
          });
        });
      });
      // Un'ancora nuova (un link nella pagina, un indirizzo scritto a mano) porta alla sua scheda.
      // Tornando indietro da un'ancora l'indirizzo resta senza: non c'è niente da raggiungere, e
      // ?scene= della scheda toccata per ultima riportava lì chi tornava da «Prima: come stiamo…».
      if (ctx.elements.debtPlayground)
        window.addEventListener("hashchange", () => {
          if (!window.location.hash) return;
          restoreDebtLocation();
        });
    }
  };
}

// Un link con ?scene= o con l'ancora di una scheda porta a quella scheda, e se sta in un
// dettaglio chiuso lo apre. La prima scheda no: sta già sotto il titolo, e scorrere fino a lei
// nasconderebbe la domanda e la risposta (cardToScrollTo, come su /pensioni). Le ancore del
// pannello unico di prima valgono solo insieme a ?scene=, che dice di quale scheda si parla.
export function restoreDebtLocation(): void {
  const id = cardToScrollTo(new URLSearchParams(window.location.search), window.location.hash.slice(1), {
    sceneParam: "scene",
    cards: Object.fromEntries(debtScenes.map(scene => [scene.id, debtSectionId(scene.id)])),
    firstCard: debtSectionId("stock"),
    sceneAnchors: ["debt-playground", "debt-playground-stage", "debito-esplora"]
  });
  const target = id === null ? null : document.getElementById(id);
  if (!target) return;
  const scroll = (): void => {
    requestAnimationFrame(() => {
      target.scrollIntoView({ block: "start" });
    });
  };
  // Il dettaglio disegna la sua scheda quando si apre (l'ascoltatore di bind, registrato prima):
  // si scorre dopo, quando la scheda ha già la sua altezza.
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement && !details.open) {
    details.addEventListener("toggle", scroll, { once: true });
    details.open = true;
  } else scroll();
}

// La frase-risposta in cima alla pagina, scritta dai dati appena arrivano: lo stock dell'ultimo
// anno in euro e in % del PIL, come Eurostat lo pubblica. Senza, il primo numero grande della
// pagina sarebbe un altro, e un lettore che scorre lo leggerebbe come il debito. Non segue
// l'interruttore «In euro di oggi», che vale per le schede: una frase che cambiasse cifra senza
// dirlo sarebbe un numero rivalutato spacciato per pubblicato.
function renderDebtIntroAnswer(ctx: AppContext): void {
  const answer = ctx.elements.debtIntroAnswer;
  const debt = ctx.state.debt;
  if (!answer || !debt) return;
  const row = [...debt.stock].reverse().find(item => Number.isFinite(item.euro) && Number.isFinite(item.gdpShare));
  answer.textContent = row
    ? t`A fine ${row.year} il debito pubblico italiano vale ${formatCompactMoney(row.euro)}, ${numberArticle(row.gdpShare)}${decimalFormatter.format(row.gdpShare)}% del PIL.`
    : "";
}

// Ridisegna la pagina, o la sola scheda che è cambiata. Non decide quale scheda racconta l'URL: lo
// decidono il tocco e il fuoco sulla scheda (pointerdown e focusin in mountPlayground) e i suoi
// comandi. onSelectYear arriva anche al solo passaggio del puntatore sul grafico: prima bastava
// sfiorare lo stock per portargli via l'URL, e il link dell'altra lingua perdeva il detentore scelto
// e apriva lo stock sull'anno sfiorato.
export function renderDebtExplorer(ctx: AppContext, sceneId?: DebtSceneId): void {
  renderDebtIntroAnswer(ctx);
  playground(ctx, "debt").render(sceneId);
}
