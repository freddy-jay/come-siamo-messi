// Pagina delle pensioni: prima quanto costano in tutto (la spesa ESSPROS, con la frase-risposta
// in cima), poi chi le paga, quanti occupati ci sono per ogni pensionato e quanti le ricevono,
// ognuna nella sua scheda sempre aperta. La missione del bilancio dello Stato (BDAP) e le
// previsioni di popolazione stanno in due dettagli da aprire. Le schede usano Eurostat, la scheda
// del bilancio il rendiconto: la fonte è scritta sotto ogni grafico, mai mescolata.

import { missionSeriesPoints, missionValue } from "./budget.ts";
import type { AppContext } from "../context.ts";
import { playground } from "../context.ts";
import { assertNever, must } from "../errors.ts";
import type {
  PensionBeneficiariesRow,
  PensionCohortRow,
  PensionExpenditureRow,
  PensionReceiptsRow,
  PensionSceneId,
  PensionsSnapshot,
  PlaygroundController,
  SceneSelection,
  SceneView,
  StateAccountRow
} from "../types.ts";
import { type WorkersColumn, workersBreaks, workersMissingNote, workersRatio } from "../pensions-model.ts";
import { categoryBarStage, echartsStage, mountCategoryBars, mountEuroSwitch, mountStageTimeLine, renderEchartsTimeLine } from "./charts.ts";
import {
  axisNumberFormatter,
  billionsAxisLabel,
  changePercent,
  decimalFormatter,
  escapeHtml,
  formatBillions,
  formatCompactMoney,
  formatPercent,
  formatPersonCount,
  formatPersonRound,
  personAxisLabel,
  ratioFormatter
} from "./format.ts";
import { t } from "./i18n.ts";
import { appendAmountDisclosure, euroValueModeNote, inflationCoverageStartYear, inflationFactor, realFactor, samePriceBasis } from "./inflation.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { sharePage } from "./nav.ts";
import { type PlaygroundScene, controlSelect, metric, mountPlayground, mountUnitSwitch, unavailableScene } from "./playground.ts";
import { shareOf, unitView } from "./state.ts";

// Lo snapshot di pensions.json omette la colonna dell'anno quando Eurostat non pubblica
// quel valore (mergeYearRows in scripts/sync-pensions.ts scrive la chiave solo se c'è):
// i tipi condivisi la dichiarano sempre presente, quindi qui la si rilegge come opzionale.
// Non è una guardia nuova: i filtri "!= null" che seguono c'erano già.
function publishedNumber(value: number | null | undefined): number | null {
  return value ?? null;
}

// La riga di partenza della serie: il primo anno in cui la missione 025 vale qualcosa, con
// il suo importo e la sua quota. La quota può mancare anche quando l'importo c'è: se le
// spese finali di quell'anno non sono positive, shareOf non restituisce un numero.
interface PensionBaseline {
  readonly row: StateAccountRow;
  readonly value: number;
  readonly share: number | null;
}

export function renderPensionMissionCard(ctx: AppContext): void {
  if (!ctx.elements.pensionValue) return;
  const series = ctx.state.displaySeries;
  // Serie vuota: non c'è un anno da mostrare, quindi la scheda non si disegna. È un dato
  // che manca, non un guasto del portale, e la pagina intorno resta in piedi.
  const lastRow = series.at(-1);
  if (lastRow === undefined) return;
  const selectedYear = ctx.state.pensionCardYear ?? lastRow.year;
  const row = series.find(item => item.year === selectedYear) ?? lastRow;
  renderPensionAnalysis(ctx, row);
}

function renderPensionAnalysis(ctx: AppContext, row: StateAccountRow): void {
  const pensionValue = ctx.elements.pensionValue;
  if (!pensionValue) return;
  const series = ctx.state.displaySeries;
  const value = missionValue(row, "025");
  const baselineRow = series.find(item => missionValue(item, "025") > 0);
  // shareOf restituisce null quando le spese finali dell'anno non sono positive: una quota
  // su un totale che non c'è non significa niente. Il null resta null fino al punto in cui
  // si stampa, dove diventa "n.d.": la scheda continua a disegnarsi, con quel riquadro vuoto.
  const baseline: PensionBaseline | null =
    baselineRow === undefined
      ? null
      : {
          row: baselineRow,
          value: missionValue(baselineRow, "025"),
          share: shareOf(missionValue(baselineRow, "025"), baselineRow.actual.finalSpending)
        };
  const share = shareOf(value, row.actual.finalSpending);
  const baselineShare = baseline === null ? null : baseline.share;
  const longDelta = baseline === null ? null : value - baseline.value;
  const shareDelta = share === null || baselineShare === null ? null : share - baselineShare;
  // In euro la spesa previdenziale sale sempre; in quota sulle spese finali si vede
  // un'altra cosa, cioè se sta prendendo più o meno posto nel bilancio.
  const view = unitView(ctx, "pension", "finalSpending");
  // In quota sulle spese finali la scheda non è in euro: al posto dell'interruttore la riga che
  // dice perché l'inflazione non la cambia.
  mountEuroSwitch(ctx.elements.pensionEuro, {
    kind: view.isShare ? "share" : "euro",
    checked: ctx.state.valueMode === "real",
    onChange: checked => document.dispatchEvent(new CustomEvent("valuemodechange", { detail: checked ? "real" : "nominal" }))
  });
  mountUnitSwitch(ctx, ctx.elements.pensionUnits, {
    key: "pension",
    baseId: "finalSpending",
    onChange: () => {
      renderPensionMissionCard(ctx);
    }
  });
  // "+78,7% dal 2008" in euro come pubblicati dice più del doppio della crescita reale
  // (+32,6%). Il pannello del confronto trascinato lo sa già dire, ma solo a chi scopre il
  // gesto: qui la riga piccola lo dice a tutti, con la stessa formula.
  const realChangeNote = ((): string => {
    if (ctx.state.valueMode === "real") return t`già rivalutati a oggi, corretti per l’inflazione`;
    if (baseline === null || !Number.isFinite(value)) return "";
    const factorNow = realFactor(ctx, row.year);
    const factorThen = realFactor(ctx, baseline.row.year);
    if (factorNow === null || factorThen === null || !Number.isFinite(factorNow) || !Number.isFinite(factorThen)) return "";
    const realDelta = value * factorNow - baseline.value * factorThen;
    const realPercent = changePercent(value * factorNow, baseline.value * factorThen);
    return t`euro come pubblicati: rivalutati a oggi sono ${escapeHtml(formatBillions(realDelta, { signed: true }))} (${escapeHtml(formatPercent(realPercent))})`;
  })();
  // La scheda ha l'anatomia delle altre: la cifra dell'anno è la risposta, sotto il titolo; il
  // confronto col primo anno è una cifra di contorno, sotto il grafico.
  pensionValue.innerHTML = view.isShare
    ? `<div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${share !== null ? escapeHtml(view.formatValue(share)) : t`n.d.`}</b><small>${share !== null ? t`delle spese finali autorizzate · ${escapeHtml(formatBillions(value))}` : `${t`dato non disponibile`} · ${escapeHtml(formatBillions(value))}`}</small></div>`
    : `<div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${share !== null ? t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali autorizzate` : t`dato non disponibile`}</small></div>`;
  const readout = view.isShare
    ? `<div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${shareDelta !== null ? escapeHtml(t`${shareDelta > 0 ? "+" : ""}${decimalFormatter.format(shareDelta)}\u00a0punti`) : t`n.d.`}</b><small>${baselineShare !== null ? t`dal ${escapeHtml(view.formatValue(baselineShare))} di allora` : t`serie non disponibile`}</small></div>`
    : `<div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${longDelta !== null ? escapeHtml(formatBillions(longDelta, { signed: true })) : t`n.d.`}</b><small>${baseline !== null ? escapeHtml(formatPercent(changePercent(value, baseline.value))) : t`serie non disponibile`}${realChangeNote ? ` · ${realChangeNote}` : ""}</small></div>`;
  if (ctx.elements.pensionReadout) ctx.elements.pensionReadout.innerHTML = readout;
  // Con l'interruttore acceso, sotto la cifra rivalutata quella come il rendiconto la pubblica.
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  appendAmountDisclosure(ctx, pensionValue.firstElementChild, row.year, publishedRow ? missionValue(publishedRow, "025") : null, formatBillions);
  // La missione 025 vale zero fino al 2007: in quota deve sparire negli stessi anni in cui
  // sparisce in euro, o i due modi coprirebbero anni diversi e il confronto trascinato si
  // azzererebbe a ogni pressione dell'interruttore.
  const points = missionSeriesPoints(series, item => {
    const amount = missionValue(item, "025");
    return amount ? view.value(amount, item) : null;
  });
  // La scheda vive in un dettaglio chiuso: il grafico si disegna quando il lettore lo apre (la
  // pagina ridisegna al toggle), perché dentro un <details> chiuso la tela sarebbe larga zero.
  if (!ctx.elements.pensionChart?.closest("details:not([open])"))
    renderEchartsTimeLine(ctx, ctx.elements.pensionChart, points, row.year, {
      formatValue: view.formatValue,
      shortFormat: view.shortFormat,
      zeroBased: view.zeroBased,
      money: view.money,
      share: view.share,
      anatomy: true,
      ariaTitle: view.isShare ? t`Quota delle politiche previdenziali sulle spese finali dello Stato` : t`Politiche previdenziali nel bilancio dello Stato`,
      onSelectYear: year => {
        ctx.state.pensionCardYear = year;
        renderPensionMissionCard(ctx);
      }
    });
  // Il riassunto per chi usa uno screen reader: senza la quota la frase non la inventa, dice
  // che manca e tiene lo stanziamento, che invece è pubblicato.
  must(ctx.elements.pensionSummary, "#pension-summary").textContent =
    share === null
      ? t`Politiche previdenziali: nel ${row.year} erano stanziati ${formatBillions(value)}; la quota sulle spese finali non è disponibile per quell’anno.`
      : view.isShare
        ? t`Politiche previdenziali: stanziamento pari al ${view.formatValue(share)} delle spese finali nel ${row.year}, cioè ${formatBillions(value)}${baseline !== null && baselineShare !== null ? t`; era il ${view.formatValue(baselineShare)} nel ${baseline.row.year}` : ""}.`
        : t`Politiche previdenziali: stanziati ${formatBillions(value)} nel ${row.year}, pari al ${decimalFormatter.format(share)}% delle spese finali${baseline !== null && longDelta !== null ? t`; ${formatBillions(longDelta, { signed: true })} dal ${baseline.row.year}` : ""}.`;
  // La parola "stanziati" viveva solo nel riassunto per lo screen reader: chi vede lo schermo
  // leggeva 122,2 mld senza sapere che è spesa autorizzata, e poche schermate sotto trovava
  // 331,9 mld di spesa davvero sostenuta. La frase lo dice in chiaro, senza ripetere le cifre
  // della risposta qui sopra: lo stanziamento e la sua quota stavano tre volte nella stessa scheda.
  if (ctx.elements.pensionStory) {
    const opening =
      share === null
        ? t`Lo stanziamento del ${row.year} è spesa che il bilancio autorizza, non spesa già sostenuta. La quota sulle spese finali non è disponibile per quell’anno.`
        : t`Lo stanziamento del ${row.year} è spesa che il bilancio autorizza, non spesa già sostenuta.`;
    // Il titolo della scheda chiede quanto pesano le pensioni sul bilancio, ma la vista che si
    // apre per prima è in euro: la riga dice subito da dove parte la quota, senza obbligare a
    // premere l'interruttore; la quota dell'anno scelto è nella risposta qui sopra. Serve la quota
    // di entrambi gli anni: se ne manca una il confronto non si scrive, invece di confrontare un
    // numero con un buco.
    const bothViews =
      baseline !== null && baselineShare !== null && share !== null && baseline.row.year !== row.year
        ? ` ${t`In euro la voce sale; in quota sulle spese finali si passa dal ${decimalFormatter.format(baselineShare)}% del ${baseline.row.year} alla quota del ${row.year} qui sopra: le due letture si scelgono sotto il grafico.`}`
        : "";
    ctx.elements.pensionStory.textContent = `${opening}${bothViews} ${t`Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico: quello è nella prima scheda, in cima alla pagina.`}`;
  }
  // È l'unico grafico della pagina senza fonte accanto: sul telefono il piè di pagina è a
  // diverse schermate di distanza, quindi lì la fonte in pratica non è raggiungibile.
  if (ctx.elements.pensionSource) {
    const dataset = ctx.state.accounts?.source.datasets.find(item => item.role === "spending-deep");
    ctx.elements.pensionSource.innerHTML = dataset
      ? t`Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali” · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri il dataset ↗</a>`
      : t`Fonte: BDAP, bilancio dello Stato, missione 025 “Politiche previdenziali”.`;
  }
  pensionValue.removeAttribute("aria-busy");
  ctx.elements.pensionChart?.removeAttribute("aria-busy");
  ctx.elements.pensionChart?.classList.remove("is-loading");
}

export const pensionScenes = [
  {
    id: "spend",
    short: t`Quanto spendiamo`,
    title: t`Quanto spende l’Italia in pensioni?`,
    lead: t`La spesa pensionistica complessiva rilevata da Eurostat, non solo la quota che compare nel bilancio dello Stato.`
  },
  {
    id: "funding",
    short: t`Come si finanzia`,
    title: t`Da dove arrivano i soldi delle pensioni?`,
    lead: t`Contributi di lavoratori e datori di lavoro, fiscalità generale e altre entrate: il finanziamento è comune a tutta la protezione sociale, non solo alle pensioni.`
  },
  // Le due parole del rapporto spiegate prima della cifra: chi sono gli occupati e chi i
  // pensionati, e che i pensionati sono persone e non pensioni (la scheda dopo conta pensioni).
  {
    id: "workers",
    short: t`Chi lavora`,
    title: t`Quante persone lavorano per ogni pensionato?`,
    lead: t`Occupati: chi ha un lavoro, da 15 a 64 anni, in media nell’anno. Pensionati: le persone che al 31 dicembre ricevono almeno una pensione, di qualunque età; chi ne riceve due conta una volta.`
  },
  // Il titolo chiedeva "quante persone" ma il dato conta prestazioni: chi prende due pensioni
  // conta due volte. La frase di lettura dice quello che il grafico disegna davvero (una sola
  // linea, la somma) e chiama il flusso dei 65 anni per quello che è.
  {
    id: "pensioners",
    short: t`Chi le riceve`,
    title: t`Quanti beneficiari, per tipo di pensione?`,
    lead: t`Quanti beneficiari, sommando vecchiaia, superstiti e invalidità: chi riceve due pensioni conta due volte. Accanto, quante persone compiono 65 anni ogni anno: è un flusso annuale, non la popolazione già in pensione.`
  },
  // "L'età della pensione" era un'inferenza del portale, smentita dalla nota di confine della
  // stessa scheda; il grafico mostra un decennio, non "i prossimi decenni".
  {
    id: "retirement",
    short: t`Chi si avvicina`,
    title: t`Quante persone si avvicinano alla pensione?`,
    lead: t`Quante persone compiono l’età scelta ogni anno, oggi e nel prossimo decennio, secondo le previsioni di popolazione di Eurostat. È un’indicazione di chi si avvicina alla pensione, non il numero di pensioni che verranno liquidate.`
  }
] as const satisfies readonly PlaygroundScene<PensionSceneId>[];

// Le scelte del lettore in una scena. I valori di partenza (l'ultimo anno, i contributi, i 67 anni)
// non si scrivono qui: la scena li legge con un ripiego nel punto in cui li usa. Quello che sta
// nella scelta finisce nell'URL, e un valore di partenza nell'URL era un valore che nessuno aveva
// scelto: il link dell'altra lingua lo portava con sé, e l'altra pagina si apriva sulla scheda.
function pensionSelection(ctx: AppContext, id: PensionSceneId): SceneSelection {
  const selection: SceneSelection = ctx.state.pensionSelections[id] ?? {};
  ctx.state.pensionSelections[id] = selection;
  return selection;
}

function pensionLagNote(ctx: AppContext, latestYear: number): string {
  // Il ritardo si misura contro il conto dello Stato: se quello snapshot non è caricato il
  // confronto non si fa, ma la frase sull'ultimo anno pubblicato da Eurostat resta vera.
  const accounts = ctx.state.accounts;
  const lag = accounts === null ? 0 : accounts.coverage.latestActualYear - latestYear;
  return lag > 0
    ? t`Eurostat pubblica questi dati con un ritardo di ${lag} ${lag === 1 ? t`anno` : t`anni`} rispetto al conto dello Stato: il ${latestYear} è l’anno più recente disponibile.`
    : t`Il ${latestYear} è l’anno più recente pubblicato da Eurostat.`;
}

// In quali euro è una cifra di Eurostat. La usano anche le schede di /debito-pubblico, che
// tagliano ancora la serie agli anni coperti dall'indice: qui le schede usano euroValueModeNote
// (inflation.ts), che sa dire anche quando un anno resta in euro come pubblicati.
export function pensionValueModeNote(ctx: AppContext): string {
  return ctx.state.valueMode === "real"
    ? t`euro rivalutati a oggi (${ctx.state.inflationBaseYear}), corretti per l’inflazione`
    : t`euro come pubblicati da Eurostat, senza rivalutazione`;
}

// Chi pubblica la serie: Eurostat, oppure la sigla del programma dentro Eurostat.
interface PensionSourceOptions {
  readonly via?: string;
}

function pensionDatasetSource(ctx: AppContext, id: string, { via = "Eurostat" }: PensionSourceOptions = {}): string {
  // Senza lo snapshot non si conosce l'indirizzo della serie: la fonte si nomina lo stesso,
  // senza il collegamento, invece di fermare la scena per un link mancante.
  const dataset = ctx.state.pensions?.source.datasets.find(item => item.id === id);
  return dataset
    ? t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.`;
}

// La frase-risposta in cima alla pagina, scritta dai dati appena arrivano: l'ultimo anno della
// spesa ESSPROS, come Eurostat la pubblica. Non segue il commutatore «Rivalutato a oggi», che vale
// per le schede: una frase che cambiasse cifra senza dirlo sarebbe un numero rivalutato
// spacciato per pubblicato.
function renderPensionsIntro(ctx: AppContext): void {
  const answer = ctx.elements.pensionsIntroAnswer;
  const latest = ctx.state.pensions?.expenditure.filter(row => publishedNumber(row.total) !== null).at(-1);
  if (!answer || latest === undefined) return;
  answer.textContent = t`Nel ${latest.year} in Italia le pensioni sono costate ${formatCompactMoney(latest.total)}.`;
}

// Le righe che ogni scena disegna, scelte in un punto solo: la scena le usa per il grafico, e
// pensionUrlValues per scartare dall'URL un anno che la serie non ha.
function spendRows(data: PensionsSnapshot): readonly PensionExpenditureRow[] {
  return data.expenditure.filter(row => publishedNumber(row.total) !== null);
}

function fundingRows(data: PensionsSnapshot): readonly PensionReceiptsRow[] {
  return data.receipts.filter(row => publishedNumber(row.total) !== null);
}

// Senza le tre componenti la somma non si può fare: con `?? 0` un anno a cui ne mancasse
// una verrebbe disegnato come un crollo invece che come un buco.
function beneficiaryRows(data: PensionsSnapshot): readonly PensionBeneficiariesRow[] {
  return data.beneficiaries.filter(
    row => publishedNumber(row.oldAge) !== null && publishedNumber(row.survivors) !== null && publishedNumber(row.disability) !== null
  );
}

// Un anno della serie della spesa: il totale e le tre componenti, già rivalutate. Le
// componenti possono mancare anche quando il totale c'è.
interface PensionSpendPoint {
  readonly year: number;
  readonly value: number;
  readonly oldAge: number | null;
  readonly survivors: number | null;
  readonly disability: number | null;
  readonly flag: null;
}

function renderPensionSpendScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "expenditureTotal", { via: "Eurostat (ESSPROS)" })
    );
  const selection = pensionSelection(ctx, "spend");
  const available = spendRows(data);
  // Tutti gli anni pubblicati restano: ESSPROS parte dal 1990, l'indice ISTAT dal 2003, e con
  // la rivalutazione accesa gli anni prima del 2003 restano in euro come pubblicati, tratteggiati
  // nel grafico. Le differenze qui sotto si calcolano solo fra anni con la stessa base.
  const points: readonly PensionSpendPoint[] = available.map(row => {
    const factor = inflationFactor(ctx, row.year);
    const oldAge = publishedNumber(row.oldAge);
    const survivors = publishedNumber(row.survivors);
    const disability = publishedNumber(row.disability);
    return {
      year: row.year,
      value: row.total * factor,
      oldAge: oldAge !== null ? oldAge * factor : null,
      survivors: survivors !== null ? survivors * factor : null,
      disability: disability !== null ? disability * factor : null,
      flag: null
    };
  });
  const latest = points.at(-1);
  const start = points[0];
  if (latest === undefined || start === undefined)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "expenditureTotal", { via: "Eurostat (ESSPROS)" })
    );
  const selectedYear = Number(selection["focus"]) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  // Il primo anno con la stessa base di prezzo dell'anno scelto: con la rivalutazione accesa e un
  // anno scelto dopo il 2003, il confronto parte dal 2003 e non dal 1990, che resta nominale.
  const first = must(
    points.find(item => samePriceBasis(ctx, item.year, selected.year)),
    "primo anno con la stessa base di prezzo"
  );
  const delta = selected.value - first.value;
  const oldAgeShare = selected.oldAge !== null ? (selected.oldAge / selected.value) * 100 : null;
  const survivorsShare = selected.survivors !== null ? (selected.survivors / selected.value) * 100 : null;
  const disabilityShare = selected.disability !== null ? (selected.disability / selected.value) * 100 : null;
  // Vecchiaia, superstiti e invalidità non fanno il totale: nel 2023 restano fuori 12 punti
  // di altre prestazioni pensionistiche rilevate da ESSPROS. Dire "il resto è superstiti e
  // invalidità" faceva concludere che valessero il 30,7% invece del 18,7%.
  const compositionNote = ((): string => {
    if (oldAgeShare === null || survivorsShare === null || disabilityShare === null) return t`calcolo del portale sul totale ESSPROS`;
    if (!Number.isFinite(oldAgeShare) || !Number.isFinite(survivorsShare) || !Number.isFinite(disabilityShare))
      return t`calcolo del portale sul totale ESSPROS`;
    const otherShare = 100 - oldAgeShare - survivorsShare - disabilityShare;
    return t`calcolo del portale sul totale ESSPROS: superstiti ${decimalFormatter.format(survivorsShare)}%, invalidità ${decimalFormatter.format(disabilityShare)}%, altre prestazioni pensionistiche ${decimalFormatter.format(otherShare)}%`;
  })();
  return {
    controls: "",
    stage: echartsStage(t`Spesa pensionistica dal ${start.year} al ${latest.year}`, true),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatCompactMoney(value),
        // Stessa convenzione del grafico del bilancio: con l'asse tagliato a 100 mld la salita
        // 1990-2023 sembrava molto più ripida di quella della scheda "Politiche previdenziali",
        // e le due pendenze non erano confrontabili.
        zeroBased: true,
        shortFormat: billionsAxisLabel,
        money: true,
        anatomy: true,
        ariaTitle: t`Spesa pensionistica dal ${start.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "spend");
        }
      });
    },
    readout:
      // La cifra grande dice in quali euro è: con l'interruttore acceso una risposta senza questa
      // nota sarebbe un numero rivalutato spacciato per pubblicato.
      metric(`${selected.year}`, formatCompactMoney(selected.value), `${t`spesa pensionistica totale (ESSPROS)`} · ${euroValueModeNote(ctx, selected.year)}`) +
      metric(t`Quota vecchiaia`, oldAgeShare !== null ? `${decimalFormatter.format(oldAgeShare)}%` : t`n.d.`, compositionNote) +
      metric(t`Dal ${first.year} al ${selected.year}`, formatCompactMoney(delta, { signed: true }), euroValueModeNote(ctx, selected.year)),
    // Il ponte fra i due numeri della pagina, 122 mld nel bilancio e 331 in tutto, sta qui e non
    // in fondo, o il sito sembra contraddirsi.
    boundary: t`Include tutte le prestazioni pensionistiche italiane rilevate da Eurostat (INPS e altri enti), non solo la quota che compare nel bilancio dello Stato.`,
    method: `${((): string => {
      // Il numeratore stava fisso sull'ultimo anno del bilancio mentre il denominatore
      // seguiva l'anno toccato sul grafico: sul 1990 la frase diceva "se ne vede il 106,4%".
      // Ora i due termini sono dello stesso anno, e se per quell'anno il bilancio non c'è
      // la percentuale non si stampa.
      const budgetRow = ctx.state.displaySeries.find(item => item.year === selected.year);
      const budgetAmount = budgetRow === undefined ? null : missionValue(budgetRow, "025");
      if (budgetRow === undefined || budgetAmount === null || !budgetAmount || !(selected.value > 0)) return "";
      return t`Calcolo del portale: nel bilancio dello Stato se ne vede il ${decimalFormatter.format((budgetAmount / selected.value) * 100)}%, cioè ${formatBillions(budgetAmount)} stanziati nel ${budgetRow.year} sui ${formatBillions(selected.value)} spesi nel ${selected.year} secondo Eurostat. Al numeratore c’è una spesa autorizzata dal bilancio, al denominatore una spesa rilevata: il resto passa dall’INPS e dagli altri enti previdenziali. `;
    })()}${pensionLagNote(ctx, latest.year)}${((): string => {
      // +217,1 mld dal 1990 è in buona parte aumento dei prezzi, e il portale non può
      // correggerlo: l'indice ISTAT parte dal 2003. "Senza rivalutazione" non basta, non
      // dice la conseguenza.
      const indexStart = inflationCoverageStartYear(ctx);
      if (ctx.state.valueMode === "real" || indexStart === null || first.year >= indexStart) return "";
      return ` ${t`Una parte dell’aumento dal ${first.year} è aumento dei prezzi, non più pensioni pagate: l’indice ISTAT del portale parte dal ${indexStart}, quindi per gli anni precedenti non possiamo tradurre gli importi in euro di oggi.`}`;
    })()}`,
    amounts: "euro",
    money: { year: selected.year, nominalValue: data.expenditure.find(item => item.year === selected.year)?.total ?? null },
    source: pensionDatasetSource(ctx, "expenditureTotal", { via: "Eurostat (ESSPROS)" })
  };
}

// Le tre voci delle entrate, nell'ordine delle barre: sono anche i soli valori che ?voce= può avere.
const PENSION_FUNDING_KEYS = ["contributions", "generalGovernment", "other"] as const;

// Una voce delle entrate della protezione sociale: short è il nome corto sulla barra,
// label la spiegazione per esteso nel riquadro sotto.
interface PensionFundingItem {
  readonly key: (typeof PENSION_FUNDING_KEYS)[number];
  readonly short: string;
  readonly label: string;
  readonly value: number;
}

function renderPensionFundingScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
    );
  // Tutti gli anni pubblicati si possono scegliere: quelli che l'indice ISTAT non copre, con la
  // rivalutazione accesa, restano in euro come pubblicati e la risposta lo dice.
  const rows = fundingRows(data);
  const latest = rows.at(-1);
  if (latest === undefined)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
    );
  // Senza una scelta del lettore: l'ultimo anno pubblicato e la voce dei contributi.
  const selection = pensionSelection(ctx, "funding");
  const row = rows.find(item => item.year === Number(selection["year"])) ?? latest;
  const factor = inflationFactor(ctx, row.year);
  // Le tre voci sono scritte qui, non cercate in una tabella: contributions è anche il
  // ripiego quando la selezione non corrisponde a nessuna, così la voce esiste sempre.
  const contributions: PensionFundingItem = {
    key: "contributions",
    short: t`Contributi`,
    label: t`Contributi obbligatori versati da lavoratori e datori di lavoro, calcolati sul reddito da lavoro: finanziano tutta la protezione sociale, non solo le pensioni`,
    value: row.contributions * factor
  };
  const items: readonly PensionFundingItem[] = [
    contributions,
    {
      key: "generalGovernment",
      short: t`Fiscalità generale`,
      label: t`Fondi trasferiti dalle amministrazioni pubbliche, finanziati dalle imposte generali (IRPEF, IVA e altre), non da un contributo specifico legato al lavoro`,
      value: row.generalGovernment * factor
    },
    {
      key: "other",
      short: t`Altro`,
      label: t`Rendimenti da investimenti e altre entrate minori dei sistemi di protezione sociale`,
      value: row.other * factor
    }
  ];
  const total = row.total * factor;
  const selected = items.find(item => item.key === selection["slice"]) ?? contributions;
  const accountRow = ctx.state.displaySeries.find(item => item.year === row.year);
  const missionAmount = accountRow === undefined ? null : missionValue(accountRow, "025");
  return {
    controls: "",
    // L'anno si sceglie dalla fila degli anni sotto le barre, come nelle schede con la serie.
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    // Con una frase fissa il grafico era muto per chi usa uno screen reader: role="img" nasconde
    // l'SVG sotto. La frase dice l'anno e il totale; le quote di ogni voce le aggiunge
    // categoryBarStage, gli importi stanno nei pulsanti sotto il grafico.
    stage: categoryBarStage(items, selected, t`Entrate della protezione sociale nel ${row.year}, ${formatCompactMoney(total)} in tutto`),
    mount: stage => {
      mountCategoryBars(ctx, stage, items, selected.key, key => {
        selection["slice"] = key;
        renderPensionsExplorer(ctx, "funding");
        // Il tocco su una barra è una scelta come quello sui pulsanti sotto: va nell'URL subito.
        // Il tocco ha già reso questa la scheda dell'URL (pointerdown in mountPlayground).
        document.dispatchEvent(new Event("capturepagestate"));
      });
    },
    readout:
      metric(
        `${row.year}`,
        formatCompactMoney(total),
        `${t`entrate totali della protezione sociale, non solo pensioni`} · ${euroValueModeNote(ctx, row.year)}`
      ) +
      // La quota della voce scelta sta già sulla sua barra: qui resta solo la cifra che il grafico
      // non ha, la missione del bilancio dello Stato.
      metric(
        t`Bilancio dello Stato`,
        missionAmount ? formatCompactMoney(missionAmount) : t`n.d.`,
        t`missione “Politiche previdenziali”: è dentro la voce “Fiscalità generale”, non un importo in più`
      ),
    boundary: t`Le entrate mostrate coprono l’intera protezione sociale (pensioni, sanità, disoccupazione, famiglia…), non le sole pensioni: il finanziamento è comune, non tracciabile prestazione per prestazione.`,
    method: `${pensionLagNote(ctx, latest.year)} ${t`La voce “Fiscalità generale” comprende la missione “Politiche previdenziali” del bilancio dello Stato, ma è più ampia: la missione è una singola voce di spesa statale, la fiscalità generale è tutto quello che le amministrazioni pubbliche trasferiscono al sistema di protezione sociale.`}`,
    amounts: "euro",
    money: { year: row.year, nominalValue: row.total },
    source: pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
  };
}

// Un anno del rapporto fra occupati e pensionati. value è il rapporto, calcolato dal portale, ed è
// null quando una delle due serie quell'anno non è pubblicata: il grafico lascia il buco e la
// risposta scrive "n.d.", invece di stimare l'anno che manca. flag è "b" quando Eurostat segnala
// un'interruzione di serie in una delle due colonne: il grafico la disegna tratteggiata.
interface WorkersPoint {
  readonly year: number;
  readonly value: number | null;
  readonly employed: number | null;
  readonly pensioners: number | null;
  readonly flag: string | null;
}

// La serie in cui Eurostat segnala un'interruzione, detta con le parole della scheda. Il rapporto,
// le serie che mancano e le interruzioni stanno in pensions-model.ts, che i test leggono in Node.
function workersColumnName(column: WorkersColumn): string {
  switch (column) {
    case "employed":
      return t`negli occupati`;
    case "pensioners":
      return t`nei pensionati`;
    default:
      return assertNever(column, "workersColumnName");
  }
}

// "2018", "2018 e 2021", "2012, 2018 e 2021": gli anni scritti come si leggono.
function yearList(years: readonly number[]): string {
  const last = years.at(-1);
  if (last === undefined) return "";
  return years.length === 1 ? String(last) : t`${years.slice(0, -1).join(", ")} e ${last}`;
}

// La fonte delle due serie, ognuna col suo codice e il suo collegamento. Senza lo snapshot i
// collegamenti non ci sono e la frase resta, con i codici.
function workersSource(ctx: AppContext): string {
  const link = (id: string): string => {
    const dataset = ctx.state.pensions?.source.datasets.find(item => item.id === id);
    return dataset ? ` · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la serie`} ↗</a>` : "";
  };
  return t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT. Occupati: indagine sulle forze di lavoro, lfsi_emp_a${link("employed")}. Pensionati: ESSPROS, spr_pns_ben${link("beneficiariesTotal")}.`;
}

function renderWorkersScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, workersSource(ctx));
  // Senza una scelta del lettore: l'ultimo anno con tutte e due le serie (il ripiego qui sotto).
  const selection = pensionSelection(ctx, "workers");
  const rows = data.workersAndPensioners;
  const points: readonly WorkersPoint[] = rows.map(row => ({
    year: row.year,
    value: workersRatio(row),
    employed: row.employed,
    pensioners: row.pensioners,
    flag: workersBreaks(row).length ? "b" : null
  }));
  const computed = points.filter(item => item.value !== null);
  const firstComputed = computed[0];
  const latestComputed = computed.at(-1);
  // Nessun anno con tutte e due le serie: il rapporto non esiste, e la scena lo dice invece di
  // disegnare una linea vuota.
  if (firstComputed === undefined || latestComputed === undefined)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, workersSource(ctx));
  // Si apre sull'ultimo anno con tutte e due le serie, non sull'ultimo dell'asse: il 2025 degli
  // occupati c'è già, quello dei pensionati ancora no.
  const selectedYear = Number(selection["focus"]) || latestComputed.year;
  const selected = points.find(item => item.year === selectedYear) ?? latestComputed;
  // Perché un anno non ha il rapporto: prima del primo anno degli occupati, dopo l'ultimo dei
  // pensionati, oppure un buco in mezzo che Eurostat non riempie.
  const firstEmployed = rows.find(row => row.employed !== null)?.year ?? null;
  const lastPensioners = rows.filter(row => row.pensioners !== null).at(-1)?.year ?? null;
  const employedMissing = (year: number): string =>
    firstEmployed !== null && year < firstEmployed
      ? t`la serie Eurostat degli occupati da 15 a 64 anni parte dal ${firstEmployed}`
      : t`Eurostat non pubblica questo dato per il ${year}`;
  const pensionersMissing = (year: number): string =>
    lastPensioners !== null && year > lastPensioners
      ? t`Eurostat non ha ancora pubblicato i pensionati del ${year}`
      : t`Eurostat non pubblica questo dato per il ${year}`;
  // Le interruzioni di serie, colonna per colonna: la frase del metodo dice in quale serie e in
  // quale anno, l'etichetta del grafico lo ripete sul punto.
  const breakColumns = [...new Set(rows.flatMap(row => workersBreaks(row)))];
  const breakSentences = breakColumns.map(
    column =>
      t`Eurostat segnala un’interruzione di serie ${workersColumnName(column)} nel ${yearList(rows.filter(row => workersBreaks(row).includes(column)).map(row => row.year))}: la linea tratteggiata la mostra.`
  );
  const [onlyBreakColumn] = breakColumns;
  const breakLabel =
    breakColumns.length === 1 && onlyBreakColumn !== undefined
      ? t`interruzione di serie ${workersColumnName(onlyBreakColumn)}, segnalata da Eurostat`
      : t`interruzione di serie segnalata da Eurostat`;
  return {
    controls: "",
    stage: echartsStage(t`Occupati per ogni pensionato dal ${firstComputed.year} al ${latestComputed.year}, calcolo del portale`, true),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => t`${ratioFormatter.format(value)} occupati per ogni pensionato`,
        shortFormat: value => axisNumberFormatter.format(value),
        // Da zero, come i conteggi di persone della pagina: con l'asse adattivo il passaggio da 1,33
        // a 1,46 riempirebbe tutta l'altezza e sembrerebbe un raddoppio.
        zeroBased: true,
        breakLabel,
        anatomy: true,
        // «Confronta due anni» con un anno senza rapporto (prima del 2009, il 2025): il riquadro dice
        // quale serie manca, invece di restare vuoto sotto la fascia del confronto.
        missingNote: year => workersMissingNote(t, rows, year),
        ariaTitle: t`Occupati per ogni pensionato dal ${firstComputed.year} al ${latestComputed.year}, calcolo del portale`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "workers");
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        selected.value === null ? null : ratioFormatter.format(selected.value),
        selected.value === null
          ? `${t`occupati per ogni pensionato`} · ${workersMissingNote(t, rows, selected.year)}`
          : t`occupati per ogni pensionato · calcolo del portale: occupati ÷ pensionati`
      ) +
      metric(
        t`Occupati`,
        selected.employed === null ? null : formatPersonRound(selected.employed),
        selected.employed === null ? employedMissing(selected.year) : t`da 15 a 64 anni, media del ${selected.year}: ${formatPersonCount(selected.employed)}`
      ) +
      metric(
        t`Pensionati`,
        selected.pensioners === null ? null : formatPersonRound(selected.pensioners),
        selected.pensioners === null
          ? pensionersMissing(selected.year)
          : t`persone con almeno una pensione al 31 dicembre, contate una volta: ${formatPersonCount(selected.pensioners)}`
      ),
    // Il limite della cifra, visibile nel piede: è un rapporto fra due conteggi di persone, non un
    // conto di chi paga. Tutto il resto (copertura, rilevazioni, residenza, interruzioni) sta in
    // «Metodo e limiti».
    boundary: t`Il rapporto è un calcolo del portale fra due conteggi di persone: non dice quanto paga ciascun occupato.`,
    method: [
      t`Il rapporto è un calcolo del portale: gli occupati divisi per i pensionati dello stesso anno. Il portale non stima gli anni in cui una delle due serie manca e non prolunga la linea nel futuro: gli occupati da 15 a 64 anni sono pubblicati dal ${firstEmployed ?? firstComputed.year}, i pensionati fino al ${lastPensioners ?? latestComputed.year}.`,
      t`Le due serie vengono da due rilevazioni diverse: gli occupati dall’indagine sulle forze di lavoro, che intervista le famiglie che vivono in Italia; i pensionati dalle statistiche europee sulla protezione sociale (ESSPROS). Chi lavora e riceve già una pensione è in tutti e due i conteggi; gli occupati con più di 64 anni non sono contati.`,
      // La scheda di metadati ESSPROS di Eurostat (spr_esms, 3.6 «Statistical population»): «Benefits
      // paid to non-residents are included in ESSPROS data». Si cita, non se ne stima il peso.
      t`Secondo la scheda di metadati ESSPROS di Eurostat (spr_esms, punto 3.6), i dati comprendono anche le prestazioni pagate a chi non risiede in Italia; gli occupati invece sono solo persone che vivono in Italia.`,
      ...breakSentences,
      t`Nella scheda «Quanti beneficiari, per tipo di pensione?» la stessa persona conta in ogni tipo di pensione che riceve: sono due conteggi diversi, e i due numeri non coincidono.`,
      t`Le pensioni si pagano con i contributi e con la fiscalità generale, come mostra la scheda «Da dove arrivano i soldi delle pensioni?».`
    ].join(" "),
    amounts: "count",
    source: workersSource(ctx)
  };
}

// Un anno della serie dei beneficiari: la somma delle tre prestazioni e la sola vecchiaia,
// che è la componente citata nella riga di lettura. flag è "b" quando Eurostat segnala
// un'interruzione di serie in una delle tre: il grafico la disegna con la linea tratteggiata.
interface PensionBeneficiaryPoint {
  readonly year: number;
  readonly value: number;
  readonly oldAge: number;
  readonly flag: string | null;
}

// La serie è interrotta, per Eurostat, quando una delle tre componenti porta il flag "b" (break
// in time series). Gli altri flag (provvisorio, stimato) non cambiano il disegno della somma.
function beneficiariesBreak(row: PensionBeneficiariesRow): string | null {
  return Object.values(row.flags ?? {}).some(flag => flag.includes("b")) ? "b" : null;
}

// Fra il 2017 e il 2019 i beneficiari di vecchiaia calano e quelli di invalidità crescono, e la
// somma disegnata scende: Eurostat non segnala un'interruzione di serie e non ne dice il motivo
// (verificato sui flag del dataset spr_pns_ben e sulla sua scheda di metadati). La nota lo
// scrive con i valori dello snapshot, senza inventare una causa, e sparisce se i dati cambiano.
const MOVEMENT_FROM = 2017;
const MOVEMENT_TO = 2019;

function oppositeMovementNote(rows: readonly PensionBeneficiariesRow[]): string {
  const from = rows.find(row => row.year === MOVEMENT_FROM);
  const to = rows.find(row => row.year === MOVEMENT_TO);
  if (!from || !to || !(to.oldAge < from.oldAge) || !(to.disability > from.disability)) return "";
  const flagged = rows.some(row => row.year > MOVEMENT_FROM && row.year <= MOVEMENT_TO && beneficiariesBreak(row) !== null);
  const movement = t`Fra il ${MOVEMENT_FROM} e il ${MOVEMENT_TO} i beneficiari di pensioni di vecchiaia calano di ${formatPersonRound(from.oldAge - to.oldAge)} e quelli di invalidità crescono di ${formatPersonRound(to.disability - from.disability)} (calcolo del portale sui dati Eurostat).`;
  return `${movement} ${flagged ? t`Eurostat segnala un’interruzione di serie in quegli anni: la linea tratteggiata la mostra.` : t`Eurostat non segnala un’interruzione di serie in quegli anni e non ne spiega il motivo.`}`;
}

function renderPensionersScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, pensionDatasetSource(ctx, "beneficiariesOldAge"));
  const selection = pensionSelection(ctx, "pensioners");
  const rows = beneficiaryRows(data);
  const points: readonly PensionBeneficiaryPoint[] = rows.map(row => ({
    year: row.year,
    value: row.oldAge + row.survivors + row.disability,
    oldAge: row.oldAge,
    flag: beneficiariesBreak(row)
  }));
  const latest = points.at(-1);
  const first = points[0];
  // Se nessun anno ha tutte e tre le componenti la somma non esiste: la scena lo dice invece
  // di disegnare una linea costruita su una componente sola.
  if (latest === undefined || first === undefined)
    return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, pensionDatasetSource(ctx, "beneficiariesOldAge"));
  const selectedYear = Number(selection["focus"]) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const population65 = data.cohorts.find(item => item.year === selected.year && !item.projected)?.age65 ?? null;
  const movement = oppositeMovementNote(rows);
  return {
    controls: "",
    stage: `${echartsStage(t`Beneficiari di pensione dal ${first.year} al ${latest.year}`, true)}${movement ? `<p class="chart-note">${escapeHtml(movement)}</p>` : ""}`,
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatPersonCount(value),
        // Un conteggio di persone è una quantità come un importo, non un tasso: con l'asse
        // adattivo un'escursione del 5,4% riempiva tutta l'altezza e la serie, che è quasi
        // ferma, sembrava un boom seguito da un crollo.
        zeroBased: true,
        shortFormat: personAxisLabel,
        anatomy: true,
        ariaTitle: t`Beneficiari di pensione dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "pensioners");
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        formatPersonRound(selected.value),
        t`pensioni per vecchiaia, superstiti e invalidità: ${formatPersonCount(selected.value)} in tutto, somma calcolata dal portale`
      ) +
      metric(t`Di cui vecchiaia`, formatPersonRound(selected.oldAge), t`la componente più numerosa: ${formatPersonCount(selected.oldAge)} prestazioni`) +
      metric(
        t`Persone di 65 anni`,
        population65 !== null ? formatPersonRound(population65) : t`n.d.`,
        t`quante ne compiono in un anno: è un flusso annuale, non coincide con i beneficiari, si può andare in pensione prima o dopo`
      ),
    boundary: t`I beneficiari sono conteggiati per tipo di prestazione, non per persona: chi riceve più pensioni (per esempio vecchiaia e superstiti insieme) può comparire in più conteggi.`,
    method: t`Il confronto con le persone che compiono 65 anni in un anno è solo illustrativo: l’età pensionabile effettiva varia in base alla storia contributiva.`,
    amounts: "count",
    // La linea non è una serie pubblicata da Eurostat: è la somma di tre serie distinte,
    // e il collegamento portava a una sola delle tre.
    source: `${pensionDatasetSource(ctx, "beneficiariesOldAge")} ${t`La linea è la somma, calcolata dal portale, delle tre serie Eurostat vecchiaia, superstiti e invalidità: il collegamento apre la prima.`}`
  };
}

// Le tre età offerte dal menu della scheda. Sono anche le tre colonne della tabella delle
// coorti: fuori da questo insieme non esiste una colonna da leggere.
const RETIREMENT_AGES = ["65", "66", "67"] as const;

type RetirementAge = (typeof RETIREMENT_AGES)[number];

// L'età che la scheda mostra finché il lettore non ne sceglie un'altra.
const RETIREMENT_DEFAULT_AGE: RetirementAge = "67";

// L'età si sceglie solo dal menu, che offre 65, 66 e 67 (quella di un link passa prima da
// pensionUrlValues, che scarta le altre): un altro valore vorrebbe dire markup cambiato sotto al
// codice, e ci si ferma qui invece di leggere una colonna che non esiste (era
// `age${selection.age}`, che dava "ageundefined" e una serie vuota).
function retirementAge(value: string | number | null | undefined): RetirementAge {
  return must(
    RETIREMENT_AGES.find(item => item === String(value)),
    `età di pensionamento ${String(value)}`
  );
}

function cohortValue(row: PensionCohortRow, age: RetirementAge): number | null {
  switch (age) {
    case "65":
      return publishedNumber(row.age65);
    case "66":
      return publishedNumber(row.age66);
    case "67":
      return publishedNumber(row.age67);
    default:
      return assertNever(age, "cohortValue");
  }
}

// Un anno dell'onda: quante persone compiono l'età scelta, se è previsione e la nota di
// rottura della serie sul primo anno previsto.
interface RetirementCandidate {
  readonly year: number;
  readonly value: number | null;
  readonly projected: boolean;
  readonly flag: string | null;
}

interface RetirementPoint extends RetirementCandidate {
  readonly value: number;
}

// L'onda di chi compie l'età scelta: quindici anni osservati e al più dieci di previsione, solo gli
// anni in cui Eurostat pubblica quella coorte.
function retirementPoints(data: PensionsSnapshot, age: RetirementAge): readonly RetirementPoint[] {
  const lastObserved = data.coverage.cohortLatestObservedYear;
  const windowStart = lastObserved - 14;
  const windowEnd = Math.min(data.coverage.cohortLatestProjectedYear, lastObserved + 10);
  return data.cohorts
    .filter(row => row.year >= windowStart && row.year <= windowEnd)
    .map((row): RetirementCandidate => ({
      year: row.year,
      value: cohortValue(row, age),
      projected: row.projected,
      flag: row.projected && row.year === lastObserved + 1 ? "b" : null
    }))
    .filter((item): item is RetirementPoint => item.value !== null);
}

function renderRetirementWaveScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  const selection = pensionSelection(ctx, "retirement");
  const age = retirementAge(selection["age"] ?? RETIREMENT_DEFAULT_AGE);
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, `projection${age}`, { via: "Eurostat (EUROPOP)" })
    );
  const lastObserved = data.coverage.cohortLatestObservedYear;
  const points = retirementPoints(data, age);
  const latest = points.at(-1);
  const first = points[0];
  // Nessun anno della finestra pubblica quella coorte: la scena lo dice invece di fermarsi
  // su un punto che non esiste.
  if (latest === undefined || first === undefined)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, `projection${age}`, { via: "Eurostat (EUROPOP)" })
    );
  const selectedYear = Number(selection["focus"]) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const isProjected = selected.year > lastObserved;
  const peak = points.reduce<RetirementPoint | null>((best, item) => (best === null || item.value > best.value ? item : best), null);
  return {
    controls: controlSelect(
      "age",
      t`Età`,
      [
        { value: "65", label: t`65 anni` },
        { value: "66", label: t`66 anni` },
        { value: "67", label: t`67 anni` }
      ],
      age
    ),
    stage: echartsStage(t`Persone che compiono ${age} anni dal ${first.year} al ${latest.year}`, true),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatPersonCount(value),
        // Con l'asse tagliato a 500.000 la distanza fra il minimo e il massimo era cinque volte
        // quella vera: la serie cresce del 61%, non del 400%. Un conteggio di persone è una
        // quantità, non un tasso, quindi lo zero resta il riferimento.
        zeroBased: true,
        shortFormat: personAxisLabel,
        breakLabel: t`da qui in poi previsione Eurostat`,
        anatomy: true,
        ariaTitle: t`Persone che compiono ${age} anni dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "retirement");
        }
      });
    },
    readout:
      metric(
        `${selected.year}`,
        formatPersonCount(selected.value),
        isProjected ? t`persone che compiono ${age} anni · previsione Eurostat, scenario base` : t`persone che compiono ${age} anni · dato osservato`
      ) +
      metric(t`Ultimo anno osservato`, String(lastObserved), t`da qui in poi: previsione, non dato rilevato`) +
      // La finestra si ferma dieci anni dopo l'ultimo osservato: il colmo dell'onda cade
      // dentro la finestra ma prima dell'ultimo anno, e il confronto fra i due estremi da
      // solo faceva leggere una salita continua dove il grafico mostra già la discesa.
      metric(
        t`Dal ${first.year} al ${latest.year}`,
        `${formatPersonCount(first.value)} → ${formatPersonCount(latest.value)}`,
        peak && peak.year !== latest.year
          ? t`persone che compiono ${age} anni: l’anno più alto della finestra è il ${peak.year}, con ${formatPersonCount(peak.value)}`
          : t`persone che compiono ${age} anni, non spesa pensionistica`
      ),
    boundary: t`Questa scheda mostra quante persone compiono ${age} anni ogni anno, come indicazione approssimativa di chi si avvicina alla pensione, non una previsione di quante pensioni verranno effettivamente liquidate.`,
    method: t`L’età pensionabile effettiva non è un singolo numero: dipende dalla storia contributiva. Gli anni dopo il ${lastObserved} sono la previsione di popolazione di Eurostat (scenario base), non un dato osservato né una stima del portale.`,
    amounts: "count",
    source: pensionDatasetSource(ctx, `projection${age}`, { via: "Eurostat (EUROPOP)" })
  };
}

// L'id della scheda di una scena nella pagina: la prima è #pensions-playground, com'era il
// pannello unico, così i link vecchi a quell'ancora portano ancora alla spesa.
function pensionSectionId(scene: PensionSceneId): string {
  return scene === "spend" ? "pensions-playground" : `pensions-${scene}`;
}

function yearValues(rows: readonly { readonly year: number }[]): readonly string[] {
  return rows.map(row => String(row.year));
}

// I valori che ogni scena accetta da un link: gli anni che la sua serie disegna, le tre voci delle
// entrate, le tre età del menu. Gli anni dell'onda dipendono dall'età, quindi si leggono per l'età
// del link se è una delle tre, altrimenti per quella di partenza.
function pensionUrlValues(ctx: AppContext, sceneId: PensionSceneId, restored: SceneSelection): SceneUrlValues {
  const data = ctx.state.pensions;
  if (data === null) return {};
  switch (sceneId) {
    case "spend":
      return { focus: yearValues(spendRows(data)) };
    case "funding":
      return { year: yearValues(fundingRows(data)), slice: PENSION_FUNDING_KEYS };
    // Tutti gli anni dell'asse, anche quelli «n.d.» (prima del 2009, il 2025): la scheda li disegna
    // come buchi e si possono scegliere, e un link che li nomina deve riaprirli con il loro perché.
    case "workers":
      return { focus: yearValues(data.workersAndPensioners) };
    case "pensioners":
      return { focus: yearValues(beneficiaryRows(data)) };
    case "retirement": {
      const age = RETIREMENT_AGES.find(item => item === restored["age"]) ?? RETIREMENT_DEFAULT_AGE;
      return { age: RETIREMENT_AGES, focus: yearValues(retirementPoints(data, age)) };
    }
    default:
      return assertNever(sceneId, "pensionUrlValues");
  }
}

// Cinque schede fisse, una per scena, invece del mazzo che cambiava la scena di un pannello
// solo. Il mazzo resta dichiarato (senza pulsanti) perché ?scene= nei link vecchi e in quelli
// di Condividi dice a quale scheda appartengono ?anno=, ?voce= ed ?eta=. Come per il debito,
// il pannello nasce da una funzione che riceve il contesto, non da un oggetto costruito
// all'import.
export function createPensionsPlayground(ctx: AppContext): PlaygroundController {
  const cards = pensionScenes.map(scene =>
    mountPlayground<PensionSceneId>(ctx, {
      anatomy: true,
      fixedScene: scene.id,
      chartStateKey: `pensioni.${scene.id}`,
      deck: {
        attr: "pension-scene-id",
        urlParam: "scene",
        readSceneId: state => state.pensionSceneId,
        writeSceneId: (state, sceneId) => {
          state.pensionSceneId = sceneId;
        }
      },
      deckScenes: pensionScenes,
      sceneUrlKeys: {
        spend: { focus: "anno" },
        funding: { year: "anno", slice: "voce" },
        workers: { focus: "anno" },
        pensioners: { focus: "anno" },
        retirement: { focus: "anno", age: "eta" }
      },
      sceneUrlValues: (sceneId, restored) => pensionUrlValues(ctx, sceneId, restored),
      readSelections: state => state.pensionSelections,
      renderers: {
        spend: () => renderPensionSpendScene(ctx),
        funding: () => renderPensionFundingScene(ctx),
        workers: () => renderWorkersScene(ctx),
        pensioners: () => renderPensionersScene(ctx),
        retirement: () => renderRetirementWaveScene(ctx)
      },
      // La prima scheda non ha titolo né occhiello suoi: la sua domanda è il titolo della pagina,
      // e la risposta la frase sotto. Nessuna scheda porta l'occhiello «Analisi interattiva».
      elementsFor: () => {
        const prefix = pensionSectionId(scene.id);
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
      guard: () => ctx.state.pensions !== null,
      onControlChange: (sceneId, key, selection) => {
        if (sceneId === "funding" && key === "year") delete selection["slice"];
        if (sceneId === "retirement" && key === "age") delete selection["focus"];
      }
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || pensionScenes[index]?.id === sceneId) card.render();
      });
    },
    bind: () => {
      cards.forEach(card => {
        card.bind();
      });
      // Condividi della scheda del bilancio: non è una scena, quindi il suo stato è quello che
      // l'URL ha già (?euro=oggi, il confronto); l'ancora riapre il dettaglio e porta alla scheda.
      const share = document.querySelector("[data-share-card]");
      if (share instanceof HTMLButtonElement)
        share.addEventListener("click", () => {
          const url = new URL(window.location.href);
          url.hash = share.dataset["shareCard"] ?? "";
          sharePage(url.toString(), share);
        });
      // I grafici dentro i due dettagli si disegnano quando il lettore li apre.
      document.querySelectorAll("#pensioni details.page-detail").forEach(details => {
        details.addEventListener("toggle", () => {
          cards.forEach(card => {
            card.render();
          });
          renderPensionMissionCard(ctx);
        });
      });
      if (ctx.elements.pensionsPlayground) window.addEventListener("hashchange", restorePensionLocation);
    }
  };
}

// Un link con ?scene= o con l'ancora di una scheda porta a quella scheda, e se sta in un
// dettaglio chiuso lo apre. La prima scheda no: sta già sotto il titolo, e scorrere fino a lei
// nasconderebbe la domanda (cardToScrollTo). Le ancore del pannello unico di prima valgono solo
// insieme a ?scene=, che dice di quale scheda si parla.
export function restorePensionLocation(): void {
  const id = cardToScrollTo(new URLSearchParams(window.location.search), window.location.hash.slice(1), {
    sceneParam: "scene",
    cards: Object.fromEntries(pensionScenes.map(scene => [scene.id, pensionSectionId(scene.id)])),
    firstCard: pensionSectionId("spend"),
    sceneAnchors: ["pensions-playground", "pensions-playground-stage", "pensioni-esplora"]
  });
  const target = id === null ? null : document.getElementById(id);
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  requestAnimationFrame(() => {
    target.scrollIntoView({ block: "start" });
  });
}

// sceneId ridisegna una scheda sola. Non la rende la scheda dell'URL: qui arriva anche il puntatore
// che passa sopra un grafico (updateAxisPointer → onSelectYear), e una scelta fatta in un'altra
// scheda andava persa al primo passaggio. La scheda dell'URL la cambiano solo il tocco, il fuoco e
// i comandi (mountPlayground).
export function renderPensionsExplorer(ctx: AppContext, sceneId?: PensionSceneId): void {
  renderPensionsIntro(ctx);
  playground(ctx, "pensions").render(sceneId);
}
