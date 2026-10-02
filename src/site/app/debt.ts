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
  SceneView
} from "../types.ts";
import { debtLead, debtProvisionalNote as provisionalNote, debtShareFigure } from "../leads.ts";
import { type BreakdownPick, pickBreakdown } from "../breakdown.ts";
import { missionSeriesPoints } from "./budget.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { categoryBarStage, echartsStage, mountCategoryBars, mountStageTimeLine } from "./charts.ts";
import {
  billionsAxisLabel,
  countLabel,
  decimalFormatter,
  escapeHtml,
  escapeLabel,
  formatBillions,
  formatCompactMoney,
  MONEY_FORMATTERS,
  numberArticle
} from "./format.ts";
import { LANG, t } from "./i18n.ts";
import { inflationFactor, samePriceBasis, withRevaluedNote } from "./inflation.ts";
import { type PlaygroundScene, holdCardInView, metric, metricFigure, mountPlayground, stageSwitch, unavailableScene } from "./playground.ts";
import { shareOf, unitViewFor } from "./state.ts";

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

// Le due misure della scheda degli interessi: i valori che l'interruttore sotto il grafico scrive
// nella scelta, e i soli che ?misura= può avere.
const DEBT_INTEREST_UNITS = ["euro", "share"] as const;
type DebtInterestUnit = (typeof DEBT_INTEREST_UNITS)[number];

// La serie degli interessi nella misura scelta: la scena la disegna, debtUrlValues ne accetta gli
// anni da un link. Gli importi sono quelli di displaySeries, già portati in euro di oggi quando la
// rivalutazione è accesa; la quota è un rapporto fra due importi dello stesso anno.
function debtInterestPoints(ctx: AppContext, unit: DebtInterestUnit): ReturnType<typeof missionSeriesPoints> {
  const view = unitViewFor(unit === "share" ? "share" : "absolute", "finalSpending");
  return missionSeriesPoints(ctx.state.displaySeries, item => view.value(item.actual.interestSpending, item));
}

// La fonte della scheda: il conto dello Stato di BDAP, non Eurostat come il resto della pagina.
function debtInterestSource(ctx: AppContext): string {
  const dataset = ctx.state.accounts?.source.datasets.find(item => item.role === "actual");
  const text = t`Fonte: BDAP, conto dello Stato (solo amministrazione centrale, non Regioni, Comuni ed enti di previdenza)`;
  return dataset
    ? `${escapeHtml(text)} · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>`
    : escapeHtml(text);
}

// Gli interessi del conto dello Stato, sulla stessa anatomia delle altre schede: la risposta è la
// spesa per interessi dell'anno scelto, sotto il grafico il conto senza interessi (il saldo
// primario), nel metodo che cosa sono questi numeri. Prima era una scheda con uno stile suo, e la
// frase di chiusura ripeteva le tre cifre della testa.
function renderDebtInterestScene(ctx: AppContext): SceneView {
  const series = ctx.state.displaySeries;
  const selection = debtSelection(ctx, "interest");
  const unitId: DebtInterestUnit = selection["unit"] === "share" ? "share" : "euro";
  const view = unitViewFor(unitId === "share" ? "share" : "absolute", "finalSpending");
  const points = debtInterestPoints(ctx, unitId);
  if (!points.length) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, debtInterestSource(ctx));
  const first = must(points[0], "primo anno degli interessi");
  const latest = must(points.at(-1), "ultimo anno degli interessi");
  const selectedYear = points.find(item => item.year === Number(selection["focus"]))?.year ?? latest.year;
  const row = must(
    series.find(item => item.year === selectedYear),
    `riga del conto dello Stato per il ${selectedYear}`
  );
  const value = row.actual.interestSpending;
  // shareOf dà null quando le spese finali non sono positive: la quota non si inventa, si dice
  // che manca, e gli euro restano.
  const share = shareOf(value, row.actual.finalSpending);
  const primary = row.actual.primaryBalance;
  const net = row.actual.netBalance;
  // Il verdetto sta dentro il valore: "-82,2 mld €" accanto agli interessi si leggeva come una
  // sottrazione, e affidare a un segno meno la tesi della scheda non basta.
  const primaryText = primary < 0 ? t`In rosso di ${formatBillions(Math.abs(primary))}` : t`In attivo di ${formatBillions(primary)}`;
  const answer = view.isShare
    ? metric(
        t`Interessi, ${row.year}`,
        share === null ? t`n.d.` : view.formatValue(share),
        share === null
          ? t`quota sulle spese finali non disponibile; in euro ${formatBillions(value)}`
          : t`delle spese finali dello Stato, calcolo del portale; in euro ${formatBillions(value)}`
      )
    : metric(
        t`Interessi, ${row.year}`,
        formatBillions(value),
        withRevaluedNote(
          ctx,
          share === null
            ? t`quota sulle spese finali non disponibile`
            : t`${decimalFormatter.format(share)}% delle spese finali dello Stato, calcolo del portale`,
          row.year
        )
      );
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  // Il metodo dice che cosa sono questi numeri, senza ripetere le cifre della testa: la sola cifra
  // nuova è il saldo da finanziare, che la scheda non mostra altrove.
  const story =
    primary < 0
      ? t`Anche senza contare gli interessi il conto dello Stato sarebbe già in rosso; con gli interessi si arriva a ${formatBillions(Math.abs(net))} da finanziare nel ${row.year}.`
      : t`Senza contare gli interessi il conto dello Stato sarebbe in attivo; sono gli interessi a portarlo a ${formatBillions(net)} nel ${row.year}.`;
  return {
    controls: "",
    // Il grafico viene prima, poi la fila degli anni e la scelta della misura, come nello stock.
    stage:
      echartsStage(
        view.isShare
          ? t`Interessi in quota sulle spese finali dello Stato, dal ${first.year} al ${latest.year}`
          : t`Spesa per interessi del conto dello Stato, dal ${first.year} al ${latest.year}`,
        true
      ) +
      stageSwitch(
        "unit",
        t`Misura del grafico`,
        [
          { value: "euro", label: t`In euro` },
          { value: "share", label: t`In % delle spese finali` }
        ],
        unitId
      ),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, row.year, {
        formatValue: view.formatValue,
        shortFormat: view.shortFormat,
        zeroBased: view.zeroBased,
        money: view.money,
        share: view.share,
        anatomy: true,
        ariaTitle: view.isShare ? t`Quota degli interessi sulle spese finali dello Stato` : t`Spesa per interessi del conto dello Stato`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderDebtExplorer(ctx, "interest");
        }
      });
    },
    readout: answer + metric(t`Il conto senza gli interessi`, primaryText, withRevaluedNote(ctx, t`in gergo: saldo primario`, row.year)),
    boundary: t`Sono previsioni definitive del bilancio: la spesa che lo Stato autorizza per l’anno, non quella già pagata.`,
    method: `${story} ${t`Qui c’è solo il conto dello Stato (l’amministrazione centrale): il debito delle altre schede è quello di tutto il settore pubblico, Regioni, Comuni ed enti di previdenza compresi.`}`,
    // Anche nella vista in quota la scheda porta cifre in euro (gli interessi nella nota, il saldo
    // primario), quindi l'interruttore «Come pubblicato / Rivalutato a oggi» resta.
    amounts: "euro",
    ...(view.isShare ? {} : { money: { year: row.year, nominalValue: publishedRow?.actual.interestSpending ?? null } }),
    source: debtInterestSource(ctx)
  };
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
    id: "interest",
    short: t`Gli interessi`,
    title: t`Quanto ci costano gli interessi?`,
    lead: t`Quanto lo Stato mette in bilancio per gli interessi sul debito, anno per anno: in euro o in quota sulle spese finali.`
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
    withRevaluedNote(ctx, t`${formatCompactMoney(pick.selected.value)} su ${formatCompactMoney(pick.total)}`, row.year) + debtProvisionalNote(row, keys)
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
  // pubblicati: con «Rivalutato a oggi» acceso la nota lo scrive, con «Come pubblicato» lo dice già
  // il commutatore della pagina.
  const otherMeasure = isGdp
    ? stockRow !== undefined && Number.isFinite(stockRow.euro)
      ? metric(
          t`In euro`,
          formatCompactMoney(stockRow.euro),
          ctx.state.valueMode === "real" ? t`stesso anno, ${t`euro come pubblicati dalla fonte, senza rivalutazione`}` : t`stesso anno`
        )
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
          isGdp ? t`variazione della quota sul PIL, calcolo del portale` : withRevaluedNote(ctx, t`variazione dello stock, calcolo del portale`, selected.year)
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
      // La quota sul PIL, la vista di partenza, esce dalla stessa funzione che scrive la cifra
      // nell'HTML per la prima resa (scripts/build-leads.ts). In euro la nota dice in quali euro
      // solo con «Rivalutato a oggi»: con «Come pubblicato» lo dice il commutatore (#45).
      (isGdp
        ? metricFigure(debtShareFigure(t, MONEY_FORMATTERS, selected.year, selected.value, provisional))
        : metric(
            `${selected.year}`,
            formatValue(selected.value),
            withRevaluedNote(ctx, t`stock del debito pubblico consolidato`, selected.year) + provisional
          )) +
      otherMeasure +
      change,
    boundary: t`Il debito è il totale accumulato in decenni, non quanto lo Stato prende in prestito quest’anno.`,
    method: `${t`È il debito di tutto il settore pubblico italiano messo insieme (Stato, Regioni, Comuni, enti di previdenza), contando una sola volta i debiti che questi enti hanno tra loro. È la misura che l’Europa usa per confrontare i paesi: in gergo si chiama debito di Maastricht.`} ${t`Non coincide con i titoli emessi nell’anno.`} ${t`La quota sul PIL può scendere anche quando il debito in euro sale: succede quando il PIL cresce più del debito.`}`,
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
  const { selected } = pick;
  // Sotto il grafico la voce scelta (quella della risposta) confrontata con sé stessa nel primo anno
  // della serie, il primo che Eurostat pubblica: la variazione in punti, con la quota di allora nella
  // nota. La quota dell'anno scelto sta già sulla barra e nella risposta. La riga c'è sempre, anche
  // con il primo anno scelto, così la scheda non cambia altezza: lì dice che non c'è confronto.
  // Prima parlava sempre del breve termine, anche con «Oltre 30 anni» scelto, e spariva sul 2020.
  const firstRow = must(rows[0], "primo anno della scomposizione per durata");
  const shareIn = (source: DebtMaturityRow, key: DebtMaturityKey): number =>
    (source[key] / DEBT_MATURITY_KEYS.reduce<number>((sum, field) => sum + source[field], 0)) * 100;
  const selectedKey = must(
    DEBT_MATURITY_KEYS.find(key => key === selected.key),
    "voce della scomposizione per durata"
  );
  const firstShare = shareIn(firstRow, selectedKey);
  const delta = pick.share - firstShare;
  const sinceFirst =
    firstRow.year === row.year
      ? metric(
          t`Rispetto al ${firstRow.year}, primo anno della serie`,
          t`nessun confronto`,
          t`il ${row.year} è il primo anno che Eurostat pubblica per questa scomposizione`
        )
      : metric(
          t`Rispetto al ${firstRow.year}, primo anno della serie`,
          t`${delta >= 0 ? "+" : "−"}${decimalFormatter.format(Math.abs(delta))}\u00a0punti`,
          t`${selected.short}: era ${decimalFormatter.format(firstShare)}% nel ${firstRow.year}; variazione della quota, calcolo del portale`
        );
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
    readout: debtSliceAnswer(ctx, pick, row, DEBT_MATURITY_KEYS) + sinceFirst,
    // Senza la frase sulla durata all'emissione: l'occhiello sopra il grafico la dice già.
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
// serie disegna, le due misure dello stock, le voci di ogni scomposizione. Gli anni dello stock
// dipendono dalla misura, quindi si leggono per quella del link se è una delle due, altrimenti per
// la quota sul PIL. Un valore scritto a mano, o rimasto da una versione vecchia della pagina, non
// arriva alla scena e non torna nell'URL.
function debtUrlValues(ctx: AppContext, sceneId: DebtSceneId, restored: SceneSelection): SceneUrlValues {
  if (sceneId === "interest") {
    const unit = restored["unit"] === "share" ? "share" : "euro";
    return { unit: DEBT_INTEREST_UNITS, focus: debtUrlYears(debtInterestPoints(ctx, unit)) };
  }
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
        interest: { focus: "anno", unit: "misura" },
        instruments: { year: "anno", slice: "voce" },
        holders: { year: "anno", slice: "voce" },
        maturity: { year: "anno", slice: "voce" }
      },
      sceneUrlValues: (sceneId, restored) => debtUrlValues(ctx, sceneId, restored),
      readSelections: state => state.debtSelections,
      renderers: {
        stock: () => renderDebtStockScene(ctx),
        interest: () => renderDebtInterestScene(ctx),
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
