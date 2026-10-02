// Pagina del debito pubblico: la risposta in cima (lo stock in euro e in % del PIL, scritto dai
// dati), poi tre schede leggere (D38, «un grafico, un messaggio»): quanto è grande il debito (la
// quota sul PIL), quanto ci costano gli interessi (il conto dello Stato), chi lo possiede (un elenco
// solo). La forma e la durata del debito stanno in «Altre domande sul debito», in fondo. Eurostat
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
  SceneView
} from "../types.ts";
import {
  DEBT_HOLDER_KEYS,
  type DebtHolderKey,
  debtHolderShort,
  debtHoldersFigure,
  debtInterestFigure,
  debtLead,
  debtProvisionalNote as provisionalNote,
  debtShareFigure
} from "../leads.ts";
import { type BreakdownPick, pickBreakdown } from "../breakdown.ts";
import { chartNoteCaption, debtShareNote } from "../chart-notes.ts";
import { interestGapNote, missionSeriesPoints } from "./budget.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { categoryListStage, lightChartStage, mountStageTimeLine } from "./charts.ts";
import {
  billionsAxisLabel,
  countLabel,
  decimalFormatter,
  escapeHtml,
  escapeLabel,
  formatBillions,
  formatCompactMoney,
  formatDate,
  MONEY_FORMATTERS,
  numberArticle
} from "./format.ts";
import { LANG, t } from "./i18n.ts";
import { inflationFactor, revaluedValueNote, withRevaluedNote } from "./inflation.ts";
import { type PlaygroundScene, holdCardInView, metric, metricFigure, mountPlayground, unavailableScene } from "./playground.ts";
import { shareOf } from "./state.ts";

// Le voci di ogni scomposizione, come chiavi delle righe dello snapshot: servono sia a
// filtrare gli anni completi sia a leggere le note di qualità Eurostat. Quelle dei detentori stanno
// in leads.ts, che scrive la risposta della scheda nell'HTML.
const DEBT_INSTRUMENT_KEYS = ["securities", "loans", "currencyDeposits"] as const;
const DEBT_MATURITY_KEYS = ["upTo1", "y1to5", "y5to10", "y10to30", "over30"] as const;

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

// La serie degli interessi in euro: la scena la disegna, debtUrlValues ne accetta gli anni da un
// link. Gli importi sono quelli di displaySeries, già portati in euro di oggi quando la rivalutazione
// è accesa. La vista in quota sulle spese finali non c'è più (D38: un grafico, un messaggio): la
// quota dell'anno scelto sta nei dettagli.
function debtInterestPoints(ctx: AppContext): ReturnType<typeof missionSeriesPoints> {
  return missionSeriesPoints(ctx.state.displaySeries, item => item.actual.interestSpending);
}

// La fonte della scheda: il conto dello Stato di BDAP, non Eurostat come il resto della pagina. La
// riga dice il codice del dataset e il giorno del suo ultimo aggiornamento (D38).
function debtInterestSource(ctx: AppContext): string {
  const dataset = ctx.state.accounts?.source.datasets.find(item => item.role === "actual");
  const text = t`Fonte: BDAP, conto dello Stato (solo amministrazione centrale, non Regioni, Comuni ed enti di previdenza)`;
  if (!dataset) return escapeHtml(text);
  const updated = dataset.updated ? ` · ${escapeHtml(t`aggiornato il ${formatDate(dataset.updated)}`)}` : "";
  return `${escapeHtml(text)} · ${escapeHtml(dataset.code)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>${updated}`;
}

// «Quanto ci costano gli interessi?» nella scheda leggera (D38): una linea sola, gli interessi in euro.
// Nessun comando sopra il grafico: la quota sulle spese finali dell'anno scelto sta nei dettagli, e il
// conto senza interessi (il saldo primario) non è più una cifra della scheda, resta detto nel metodo.
function renderDebtInterestScene(ctx: AppContext): SceneView {
  const series = ctx.state.displaySeries;
  const selection = debtSelection(ctx, "interest");
  const points = debtInterestPoints(ctx);
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtInterestSource(ctx));
  const first = must(points[0], "primo anno degli interessi");
  const latest = must(points.at(-1), "ultimo anno degli interessi");
  const selectedYear = points.find(item => item.year === Number(selection["focus"]))?.year ?? latest.year;
  const row = must(
    series.find(item => item.year === selectedYear),
    `riga del conto dello Stato per il ${selectedYear}`
  );
  const value = row.actual.interestSpending;
  // shareOf dà null quando le spese finali non sono positive: la quota non si inventa, si dice che manca.
  const share = shareOf(value, row.actual.finalSpending);
  const primary = row.actual.primaryBalance;
  const net = row.actual.netBalance;
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  const gapNote = publishedRow === undefined ? null : interestGapNote(publishedRow, formatBillions, "debt", ctx.state.valueMode === "real");
  // Il metodo dice che cosa sono questi numeri, senza ripetere la cifra della risposta.
  const story =
    primary < 0
      ? t`Anche senza contare gli interessi il conto dello Stato sarebbe già in rosso; con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare nel ${row.year}.`
      : t`Senza contare gli interessi il conto dello Stato sarebbe in attivo; sono gli interessi a portarlo a ${formatBillions(net)} nel ${row.year}.`;
  return {
    controls: "",
    stage: lightChartStage(t`Spesa per interessi del conto dello Stato, dal ${first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, row.year, {
        formatValue: formatBillions,
        shortFormat: billionsAxisLabel,
        valueLabel: t`Interessi`,
        zeroBased: true,
        money: true,
        anatomy: true,
        ariaTitle: t`Spesa per interessi del conto dello Stato, dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderDebtExplorer(ctx, "interest");
        }
      });
    },
    // La risposta esce dalla stessa funzione che la scrive nell'HTML (scripts/build-leads.ts); con
    // «Rivalutato a oggi» la nota dice in quali euro.
    readout:
      metricFigure(debtInterestFigure(t, MONEY_FORMATTERS, row.year, value, revaluedValueNote(ctx, row.year))) +
      metric(
        t`Sulle spese finali, ${row.year}`,
        share === null ? t`n.d.` : `${decimalFormatter.format(share)}%`,
        share === null ? t`quota sulle spese finali non disponibile` : t`degli euro che lo Stato autorizza a spendere, calcolo del portale`
      ) +
      // La home mostra un'altra cifra degli interessi dello stesso bilancio: la riga dice perché.
      (gapNote === null ? "" : `<p>${escapeHtml(gapNote)}</p>`),
    caption: t`Interessi che il bilancio dello Stato autorizza ogni anno (BDAP): previsione definitiva, non pagato. Solo lo Stato centrale.`,
    boundary: t`Sono previsioni definitive del bilancio: la spesa che lo Stato autorizza per l’anno, non quella già pagata.`,
    method: `${story} ${t`Qui c’è solo il conto dello Stato (l’amministrazione centrale): il debito delle altre schede è quello di tutto il settore pubblico, Regioni, Comuni ed enti di previdenza compresi.`}`,
    amounts: "euro",
    money: { year: row.year, nominalValue: publishedRow?.actual.interestSpending ?? null },
    source: debtInterestSource(ctx)
  };
}

// Le schede leggere non hanno occhiello sotto il titolo (D38: domanda, risposta, grafico): quello che
// l'occhiello spiegava sta nella didascalia e nei dettagli. Il titolo è anche nell'HTML.
export const debtScenes = [
  { id: "stock", title: t`Quanto è grande il debito?` },
  { id: "interest", title: t`Quanto ci costano gli interessi?` },
  { id: "instruments", title: t`In che forma è il debito?` },
  { id: "holders", title: t`Chi possiede il debito?` },
  { id: "maturity", title: t`Con quale durata è emesso il debito?` }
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
  return provisionalNote(t, row?.flags, keys);
}

function debtCompositionRows<Row>(rows: readonly Row[], keys: readonly (keyof Row)[]): Row[] {
  return rows.filter(row => keys.every(key => Number.isFinite(row[key])));
}

function debtUnavailableScene(ctx: AppContext, what: string): SceneView {
  const view = unavailableScene(t`Nessun anno con la scomposizione ${what} completa in questi dati.`, debtDatasetSource(ctx, null));
  view.boundary = t`La scomposizione appare solo negli anni in cui Eurostat pubblica tutte le sue componenti.`;
  view.method = t`Una riga incompleta darebbe quote che non sommano al totale.`;
  return view;
}

// Il "via" della fonte: è sempre Eurostat oggi, ma resta un parametro perché la stessa
// riga serve quando la serie arriva da un altro ente.
interface DebtSourceOptions {
  readonly via?: string;
}

// Il giorno in cui il portale ha letto i dati da Eurostat, in coda alla fonte (D38: la riga della
// fonte dice il codice del dataset e quando è stata aggiornata), come su /pensioni.
function debtReadNote(ctx: AppContext): string {
  const read = ctx.state.debt?.source.retrievedAt;
  return read ? ` · ${escapeHtml(t`dati letti il ${formatDate(read)}`)}` : "";
}

function debtDatasetSource(ctx: AppContext, id: string | null, { via = "Eurostat" }: DebtSourceOptions = {}): string {
  const dataset = must(ctx.state.debt, "debt.json").source.datasets.find(item => item.id === id);
  return dataset
    ? `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · ${escapeHtml(dataset.code)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>${debtReadNote(ctx)}`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}

// Le scene di scomposizione leggono più serie Eurostat insieme (una per riga): un solo collegamento ne
// rendeva verificabile una e apriva una serie diversa da quelle mostrate. Ogni voce porta qui il suo
// indirizzo, così il lettore apre la riga che guarda; i codici dei dataset si scrivono una volta.
function debtDatasetSources(ctx: AppContext, items: readonly DebtBarItem[], { via = "Eurostat" }: DebtSourceOptions = {}): string {
  const datasets = must(ctx.state.debt, "debt.json").source.datasets;
  const found = items.flatMap(item => {
    const dataset = datasets.find(entry => entry.id === item.sourceId);
    return dataset === undefined ? [] : [{ short: item.short, dataset }];
  });
  if (!found.length) return t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
  const codes = [...new Set(found.map(item => item.dataset.code))].map(code => escapeHtml(code)).join(", ");
  const links = found.map(item => `<a href="${escapeHtml(item.dataset.apiUrl)}" target="_blank" rel="noreferrer">${escapeLabel(item.short)} ↗</a>`);
  return `${t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT`} · ${codes}${debtReadNote(ctx)} · ${t`apri le serie`}: ${links.join(" · ")}`;
}

// La risposta di una scomposizione nella scheda leggera (D38): la voce più grande dell'anno e la sua
// quota, che non cambia toccando una riga (la riga toccata dice il suo dettaglio dentro «Dettagli»).
// Gli euro di ogni voce stanno sulla sua riga; il totale è la frase d'apertura della pagina e non si
// ripete qui. La voce, il totale e la quota vengono da pickBreakdown (breakdown.ts, provato sotto
// Node), lo stesso cento per cento delle righe.
function debtSliceAnswer(ctx: AppContext, pick: BreakdownPick<DebtBarItem>, row: DebtFlaggedRow, keys: readonly string[]): string {
  return metric(
    t`${row.year}, ${pick.selected.short.toLocaleLowerCase(LANG)}`,
    `${decimalFormatter.format(pick.share)}%`,
    debtProvisionalNote(row, keys).replace(/^ · /, "")
  );
}

// L'elenco per voci di una scomposizione (categoryListStage): una riga per voce con nome, barra e
// «% · €», tutte dello stesso colore. La riga toccata (?voce=) non ha un valore di partenza: finché il
// lettore non ne tocca una nessuna riga è premuta, e i dettagli non hanno la sua spiegazione.
interface DebtList {
  readonly stage: string;
  readonly largest: BreakdownPick<DebtBarItem>;
  readonly picked: DebtBarItem | null;
  readonly detail: string;
}

function debtList(ctx: AppContext, items: readonly DebtBarItem[], selection: SceneSelection, row: DebtFlaggedRow, ariaLabel: string): DebtList {
  const top = must(
    items.reduce<DebtBarItem | null>((best, item) => (best === null || item.value > best.value ? item : best), null),
    "voce più grande della scomposizione"
  );
  const largest = pickBreakdown(items, top.key, top);
  const picked = items.find(item => item.key === selection["slice"]) ?? null;
  const pickedShare = picked === null ? null : pickBreakdown(items, picked.key, picked).share;
  return {
    stage: categoryListStage(items, { ariaLabel, selected: picked?.key ?? null }),
    largest,
    picked,
    detail:
      picked === null || pickedShare === null
        ? ""
        : metric(
            t`${picked.short}, ${row.year}`,
            `${decimalFormatter.format(pickedShare)}%`,
            withRevaluedNote(ctx, `${formatCompactMoney(picked.value)} · ${picked.label}`, row.year)
          )
  };
}

// Gli anni dello stock con la quota sul PIL: la scena li disegna, debtUrlValues li accetta da un
// link. sync-debt.ts scrive la colonna solo per gli anni in cui Eurostat la pubblica.
function debtStockRows(data: DebtSnapshot): readonly DebtStockRow[] {
  return data.stock.filter(row => Number.isFinite(row.gdpShare));
}

// «Quanto è grande il debito?» (D38): una linea sola, la quota sul PIL. Il debito in euro dello stesso
// anno e la variazione dal primo anno stanno nei dettagli: l'interruttore «In % del PIL / In euro»
// sotto il grafico non c'è più (?misura=euro dei link vecchi si ignora, la scheda apre sulla quota).
// La quota è un rapporto: non cambia con «Rivalutato a oggi», e la scheda non porta euro rivalutati.
function renderDebtStockScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const selection = debtSelection(ctx, "stock");
  // L'anno entra nella serie solo se Eurostat ha pubblicato la quota: l'anno senza valore esce dai
  // punti invece di passare per uno zero.
  const points = debtStockRows(data).map(row => ({ year: row.year, value: row.gdpShare, flag: null }));
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtDatasetSource(ctx, "stockGdpShare"));
  const latest = must(points.at(-1), "ultimo anno dello stock del debito");
  const start = must(points[0], "primo anno dello stock del debito");
  const selected = points.find(item => item.year === Number(selection["focus"])) ?? latest;
  const delta = selected.value - start.value;
  const share = (value: number): string => `${decimalFormatter.format(value)}%`;
  // Sulle tacche dell'asse il decimale è rumore e ruba larghezza al disegno: "100,0%" diventa "100%".
  const shortFormat = (value: number): string => `${Number.isInteger(value) ? value : decimalFormatter.format(value)}%`;
  const stockRow = data.stock.find(item => item.year === selected.year);
  const provisional = debtProvisionalNote(stockRow, ["gdpShare"]);
  // La nota sul salto più ampio fra due anni (chart-notes.ts): la quota è un rapporto, non cambia con
  // «Rivalutato a oggi», quindi c'è sempre.
  const note = debtShareNote(t, MONEY_FORMATTERS, data);
  // Gli euro dello stesso anno, nei dettagli: la quota sul PIL può scendere mentre il debito in euro
  // sale, ed è l'equivoco più comune su questo numero. Restano come pubblicati, e la nota lo dice.
  const inEuro =
    stockRow !== undefined && Number.isFinite(stockRow.euro)
      ? metric(t`In euro, ${selected.year}`, formatCompactMoney(stockRow.euro), t`debito a fine anno, euro come pubblicati dalla fonte`)
      : "";
  // Scelto il primo anno, la variazione dal primo anno è zero per costruzione: non si scrive.
  const change =
    start.year === selected.year
      ? ""
      : metric(
          t`Dal ${start.year} al ${selected.year}`,
          t`${delta >= 0 ? "+" : ""}${decimalFormatter.format(delta)}\u00a0punti percentuali`,
          t`variazione della quota sul PIL, calcolo del portale`
        );
  return {
    controls: "",
    stage: lightChartStage(t`Debito pubblico in % del PIL, dal ${start.year} al ${latest.year}`),
    mount: (stage: HTMLElement) => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: share,
        shortFormat,
        valueLabel: t`Debito in % del PIL`,
        // L'asse parte da zero: con l'asse adattivo lo stesso dato sembrava un'impennata verticale
        // qui e una salita graduale nel confronto europeo. Sarebbe l'asse a decidere la conclusione.
        zeroBased: true,
        money: false,
        // Una quota fra due anni si confronta in punti, non in percentuale di se stessa.
        share: true,
        anatomy: true,
        annotation: note,
        ariaTitle: t`Debito pubblico in % del PIL, dal ${start.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderDebtExplorer(ctx, "stock");
        }
      });
    },
    // La cifra grande segue l'anno scelto sul grafico: la stessa funzione la scrive nell'HTML per la
    // prima resa (scripts/build-leads.ts).
    readout: metricFigure(debtShareFigure(t, MONEY_FORMATTERS, selected.year, selected.value, provisional)) + inEuro + change,
    caption: `${t`Debito di tutto il settore pubblico a fine anno, in % del PIL (Eurostat): è il totale accumulato, non il prestito di un anno.`}${note === null ? "" : ` ${chartNoteCaption(t)}`}`,
    boundary: t`Il debito è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno.`,
    method: `${t`È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht.`} ${t`Non coincide con i titoli emessi nell’anno.`} ${t`La quota sul PIL può scendere anche quando il debito in euro sale: succede quando il PIL cresce più del debito.`}`,
    amounts: "share",
    source: debtDatasetSource(ctx, "stockGdpShare")
  };
}

function renderDebtInstrumentScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtInstrumentsRow[] = debtCompositionRows(data.instruments, DEBT_INSTRUMENT_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per strumento`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per strumento");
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
  const list = debtList(
    ctx,
    items,
    selection,
    row,
    t`Composizione del debito per strumento nel ${row.year}: quota di ogni voce sul totale, calcolo del portale`
  );
  // Quanto scende, al minimo, la quota dei titoli negli anni pubblicati: serve al metodo per dire
  // quello che i dati mostrano invece di un "da sempre" non verificabile.
  const minSecuritiesShare = Math.min(...rows.map(item => (item.securities / (item.securities + item.loans + item.currencyDeposits)) * 100));
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: list.stage,
    readout: debtSliceAnswer(ctx, list.largest, row, DEBT_INSTRUMENT_KEYS) + list.detail,
    caption: t`Quote sul debito totale di fine anno: calcolo del portale su dati Eurostat, pubblicati dal ${data.coverage.compositionStartYear}.`,
    boundary: t`La scomposizione per strumento è disponibile su un periodo più corto dello stock totale: Eurostat la pubblica dal ${data.coverage.compositionStartYear}.`,
    method: t`Nei ${countLabel(rows.length, t`anno pubblicato`, t`anni pubblicati`)} i titoli di Stato non scendono mai sotto ${numberArticle(minSecuritiesShare)}${Math.floor(minSecuritiesShare)}% del totale: è un conto del portale sulle quote Eurostat.`,
    amounts: "euro",
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtHolderScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtHoldersRow[] = debtCompositionRows(data.holders, DEBT_HOLDER_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per detentore`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per detentore");
  const selection = debtSelection(ctx, "holders");
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  const factor = inflationFactor(ctx, row.year);
  const labels: Readonly<Record<DebtHolderKey, string>> = {
    centralBank: t`Banca d’Italia, come parte dell’Eurosistema: titoli acquistati nell’ambito dei programmi di politica monetaria della BCE.`,
    otherBanks: t`Banche italiane e altre istituzioni finanziarie monetarie.`,
    otherFinancial: t`Assicurazioni, fondi pensione, fondi comuni e altri intermediari finanziari italiani.`,
    householdsOther: t`Famiglie italiane e istituzioni senza scopo di lucro, compresi i risparmiatori che comprano BTP direttamente.`,
    nonFinancialCorp: t`Società italiane non finanziarie.`,
    restOfWorld: t`Governi, banche centrali, fondi e altri investitori fuori dall’Italia.`
  };
  const sourceIds: Readonly<Record<DebtHolderKey, string>> = {
    centralBank: "holderCentralBank",
    otherBanks: "holderOtherBanks",
    otherFinancial: "holderOtherFinancial",
    householdsOther: "holderHouseholdsOther",
    nonFinancialCorp: "holderNonFinancialCorp",
    restOfWorld: "holderRestOfWorld"
  };
  const items: DebtHolderBarItem[] = DEBT_HOLDER_KEYS.map(key => ({
    key,
    sourceId: sourceIds[key],
    short: debtHolderShort(t, key),
    label: labels[key],
    value: row[key] * factor
  }));
  // Le righe vanno dalla più grande alla più piccola dell'anno scelto (D38: un elenco ordinato si legge
  // dall'alto), e la risposta è la prima riga.
  items.sort((left, right) => right.value - left.value);
  const list = debtList(ctx, items, selection, row, t`Chi possiede il debito pubblico nel ${row.year}: quota di ogni gruppo sul totale, calcolo del portale`);
  const total = list.largest.total;
  const domesticShare =
    ((total -
      must(
        items.find(item => item.key === "restOfWorld"),
        "voce degli investitori esteri"
      ).value) /
      total) *
    100;
  const provisional = DEBT_HOLDER_KEYS.some(key => row.flags?.[key] === "p");
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: list.stage,
    readout:
      // La stessa funzione scrive la risposta nell'HTML per la prima resa (scripts/build-leads.ts).
      metricFigure(debtHoldersFigure(t, MONEY_FORMATTERS, row)) +
      list.detail +
      // Eurostat pubblica le sei controparti, non un aggregato interno/estero: la somma delle cinque
      // italiane la fa il portale.
      metric(
        t`Detenuto in Italia`,
        `${decimalFormatter.format(domesticShare)}%`,
        t`somma delle cinque componenti italiane, calcolo del portale; il resto è in mano a investitori esteri`
      ),
    caption: `${t`Quote sul debito totale di fine anno: calcolo del portale.`}${provisional ? ` ${t`Dati ${row.year} provvisori.`}` : ""}`,
    boundary: t`La classificazione segue la residenza del proprietario finale dichiarata a Eurostat, non chi ha collocato il titolo sul mercato.`,
    method: t`La scomposizione per detentore è disponibile solo dal ${data.coverage.compositionStartYear}: Eurostat non la pubblica per gli anni precedenti, mentre lo stock totale parte dal ${data.coverage.startYear}. Banca d’Italia è qui separata dalle altre banche perché i suoi acquisti rispondono alla politica monetaria comune, non a una scelta di investimento.`,
    amounts: "euro",
    source: debtDatasetSources(ctx, items)
  };
}

function renderDebtMaturityScene(ctx: AppContext): SceneView {
  const data = must(ctx.state.debt, "debt.json");
  const rows: DebtMaturityRow[] = debtCompositionRows(data.maturity, DEBT_MATURITY_KEYS);
  if (!rows.length) return debtUnavailableScene(ctx, t`per durata all’emissione`);
  const latest = must(rows.at(-1), "ultimo anno della scomposizione per durata");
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
  const list = debtList(ctx, items, selection, row, t`Durata all’emissione del debito nel ${row.year}: quota di ogni classe sul totale, calcolo del portale`);
  // Nei dettagli la classe toccata (o la più grande) confrontata con sé stessa nel primo anno della
  // serie, il primo che Eurostat pubblica: la variazione in punti, con la quota di allora nella nota.
  const compared = list.picked ?? list.largest.selected;
  const firstRow = must(rows[0], "primo anno della scomposizione per durata");
  const shareIn = (source: DebtMaturityRow, key: DebtMaturityKey): number =>
    (source[key] / DEBT_MATURITY_KEYS.reduce<number>((sum, field) => sum + source[field], 0)) * 100;
  const comparedKey = must(
    DEBT_MATURITY_KEYS.find(key => key === compared.key),
    "voce della scomposizione per durata"
  );
  const firstShare = shareIn(firstRow, comparedKey);
  const delta = shareIn(row, comparedKey) - firstShare;
  const sinceFirst =
    firstRow.year === row.year
      ? ""
      : metric(
          t`${compared.short}, dal ${firstRow.year}`,
          t`${delta >= 0 ? "+" : "−"}${decimalFormatter.format(Math.abs(delta))}\u00a0punti`,
          t`era ${decimalFormatter.format(firstShare)}% nel ${firstRow.year}, primo anno della serie; variazione della quota, calcolo del portale`
        );
  return {
    controls: "",
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    stage: list.stage,
    readout: debtSliceAnswer(ctx, list.largest, row, DEBT_MATURITY_KEYS) + list.detail + sinceFirst,
    caption: t`Durata con cui il debito è stato emesso, non quanto manca al rimborso. Quote: calcolo del portale su dati Eurostat.`,
    boundary: t`Questa scheda non dice quanto debito scade nei prossimi dodici mesi.`,
    method: `${t`Un BTP trentennale emesso anni fa resta in “oltre 30 anni” anche quando manca poco al rimborso: quanto manca lo dice la vita media residua, una misura diversa che questa serie non contiene.`} ${t`Una quota più alta a breve termine espone a rifinanziamenti più frequenti, non necessariamente a un costo maggiore: il tasso pagato dipende dalle condizioni di mercato al momento dell’emissione.`}`,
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
// serie disegna e le voci di ogni scomposizione. ?misura= non c'è più (D38: lo stock è solo la quota
// sul PIL, gli interessi solo gli euro): un link vecchio che la porta apre la scheda senza quella scelta.
function debtUrlValues(ctx: AppContext, sceneId: DebtSceneId): SceneUrlValues {
  if (sceneId === "interest") return { focus: debtUrlYears(debtInterestPoints(ctx)) };
  const data = ctx.state.debt;
  if (data === null) return {};
  switch (sceneId) {
    case "stock":
      return { focus: debtUrlYears(debtStockRows(data)) };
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

// Cinque schede fisse, una per scena, tutte leggere (D38); la prima dice nella didascalia come si
// sceglie un anno. Il mazzo resta dichiarato (senza pulsanti) perché ?scene= nei link vecchi e in
// quelli di Condividi dice a quale scheda appartengono ?anno= e ?voce=. Il pannello nasce da una
// funzione che riceve il contesto, non da un oggetto costruito all'import.
export function createDebtPlayground(ctx: AppContext): PlaygroundController {
  const cards = debtScenes.map(scene =>
    mountPlayground<DebtSceneId>(ctx, {
      anatomy: true,
      light: true,
      touchHint: scene.id === "stock",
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
        stock: { focus: "anno" },
        interest: { focus: "anno" },
        instruments: { year: "anno", slice: "voce" },
        holders: { year: "anno", slice: "voce" },
        maturity: { year: "anno", slice: "voce" }
      },
      sceneUrlValues: sceneId => debtUrlValues(ctx, sceneId),
      readSelections: state => state.debtSelections,
      renderers: {
        stock: () => renderDebtStockScene(ctx),
        interest: () => renderDebtInterestScene(ctx),
        instruments: () => renderDebtInstrumentScene(ctx),
        holders: () => renderDebtHolderScene(ctx),
        maturity: () => renderDebtMaturityScene(ctx)
      },
      // Ogni scheda ha la sua domanda e nessun occhiello (D38); niente commutatore degli euro nella
      // scheda: sta in testa alla pagina. La didascalia è il nodo -boundary, sotto il grafico.
      elementsFor: () => {
        const prefix = debtSectionId(scene.id);
        const details = document.getElementById(`${prefix}-details`);
        return {
          deck: null,
          number: null,
          title: document.getElementById(`${prefix}-title`),
          lead: null,
          controls: document.getElementById(`${prefix}-controls`),
          stage: document.getElementById(`${prefix}-stage`),
          readout: document.getElementById(`${prefix}-readout`),
          boundary: document.getElementById(`${prefix}-boundary`),
          source: document.getElementById(`${prefix}-source`),
          playground: document.getElementById(prefix),
          details: details instanceof HTMLDetailsElement ? details : null,
          method: document.getElementById(`${prefix}-method`)
        };
      },
      // La scheda degli interessi legge il conto dello Stato (BDAP), le altre lo snapshot Eurostat.
      guard: () => (scene.id === "interest" ? ctx.state.displaySeries.length > 0 : ctx.state.debt !== null)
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
  // La scheda resta agganciata in cima finché le schede sopra di lei finiscono di crescere
  // (holdCardInView): con un solo scorrimento, a 1280px i detentori e le scadenze si fermavano a
  // 216px dal bordo invece di 96.
  const scroll = (): void => {
    holdCardInView(target);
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
// l'interruttore «Come pubblicato / Rivalutato a oggi», che vale per le schede: una frase che cambiasse cifra senza
// dirlo sarebbe un numero rivalutato spacciato per pubblicato.
function renderDebtIntroAnswer(ctx: AppContext): void {
  const answer = ctx.elements.debtIntroAnswer;
  const debt = ctx.state.debt;
  if (!answer || !debt) return;
  // La frase la scrive anche scripts/build-leads.ts nell'HTML, dalla stessa debtLead: qui si riscrive
  // solo se lo snapshot arrivato dice qualcosa di diverso, così il testo già sulla pagina non si muove.
  const lead = debtLead(t, MONEY_FORMATTERS, LANG, debt) ?? "";
  if (answer.textContent !== lead) answer.textContent = lead;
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
