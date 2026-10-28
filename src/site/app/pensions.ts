// Pagina delle pensioni: tre schede leggere (D38, «un grafico, un messaggio»): quanto spendiamo in
// tutto (la spesa ESSPROS, con la frase-risposta in cima), quante persone lavorano per ogni
// pensionato, da dove arrivano i soldi. La missione del bilancio dello Stato (BDAP) e le previsioni
// di popolazione stanno in «Altre domande sulle pensioni», in fondo. Le schede usano Eurostat, la
// scheda del bilancio il rendiconto: la fonte è scritta nei dettagli di ogni scheda, mai mescolata.
// La scheda «Quanti beneficiari, per tipo di pensione?» non c'è più (D38, 2 ottobre 2026): la sua
// nota sul 2017-2019 sta nei dettagli della spesa.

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
import { categoryListStage, lightChartStage, mountStageTimeLine, renderEchartsTimeLine } from "./charts.ts";
import {
  changePercent,
  decimalFormatter,
  escapeHtml,
  formatBillions,
  formatCompactMoney,
  formatDate,
  formatPercent,
  formatPersonCount,
  formatPersonRound,
  integerFormatter,
  MONEY_FORMATTERS,
  moneyAxis,
  plainAxis
} from "./format.ts";
import { t } from "./i18n.ts";
import { pensionsChangeFigure, pensionsFundingFigure, pensionsLead, pensionsSpendFigure } from "../leads.ts";
import { chartNoteCaption, pensionsSpendNote } from "../chart-notes.ts";
import { appendAmountDisclosure, inflationCoverageStartYear, inflationFactor, realFactor, revaluedValueNote, samePriceBasis } from "./inflation.ts";
import { cardToScrollTo, type SceneUrlValues } from "./chart-state.ts";
import { sharePage } from "./nav.ts";
import { type PlaygroundScene, controlSelect, holdCardInView, metric, metricFigure, mountPlayground, mountUnitSwitch, unavailableScene } from "./playground.ts";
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
  // Anche questa scheda è leggera (D38): il commutatore degli euro sta una volta sola, in testa alla
  // pagina, e «Tutti gli anni», il confronto e la tabella stanno nei suoi dettagli. Il corpo dei
  // dettagli si registra sul palco del grafico, dove renderEchartsTimeLine lo cerca.
  const stage = ctx.elements.pensionChart?.parentElement;
  const detailsBody = pensionValue.closest("article")?.querySelector(":scope > .card-details > .card-details-body");
  if (stage && detailsBody instanceof HTMLElement) ctx.cardDetails.set(stage, detailsBody);
  mountUnitSwitch(ctx, ctx.elements.pensionUnits, {
    key: "pension",
    baseId: "finalSpending",
    onChange: () => {
      renderPensionMissionCard(ctx);
    }
  });
  // "+78,7% dal 2008" in euro come pubblicati dice più del doppio della crescita reale
  // (+32,6%). Il pannello del confronto trascinato lo sa già dire, ma solo a chi scopre il
  // gesto: qui la riga piccola lo dice a tutti, con la stessa formula. La riga resta corta (la
  // percentuale al netto dell'inflazione); la cifra in euro rivalutati e il perché stanno in
  // «Metodo e limiti»: tutto nella didascalia si doveva leggere due volte.
  const realChange = ((): { readonly caption: string; readonly method: string } => {
    if (ctx.state.valueMode === "real") return { caption: t`già rivalutati a oggi, corretti per l’inflazione`, method: "" };
    if (baseline === null || !Number.isFinite(value)) return { caption: "", method: "" };
    const factorNow = realFactor(ctx, row.year);
    const factorThen = realFactor(ctx, baseline.row.year);
    if (factorNow === null || factorThen === null || !Number.isFinite(factorNow) || !Number.isFinite(factorThen)) return { caption: "", method: "" };
    const realDelta = value * factorNow - baseline.value * factorThen;
    const realPercent = formatPercent(changePercent(value * factorNow, baseline.value * factorThen));
    return {
      caption: t`al netto dell’inflazione ${realPercent}`,
      method: t`In euro come pubblicati, dal ${baseline.row.year} al ${row.year}: ${formatPercent(changePercent(value, baseline.value))}. Rivalutati a oggi con l’indice ISTAT dei prezzi al consumo gli euro del ${baseline.row.year} valgono di più, e la variazione al netto dell’inflazione è ${formatBillions(realDelta, { signed: true })} (${realPercent}). Calcolo del portale.`
    };
  })();
  const realChangeMethod = pensionValue.closest("article")?.querySelector("[data-pension-real-change]");
  if (realChangeMethod instanceof HTMLElement) {
    realChangeMethod.textContent = realChange.method;
    realChangeMethod.hidden = realChange.method === "";
  }
  // La scheda ha l'anatomia delle altre: la cifra dell'anno è la risposta, sotto il titolo; il
  // confronto col primo anno è una cifra di contorno, sotto il grafico.
  pensionValue.innerHTML = view.isShare
    ? `<div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${share !== null ? escapeHtml(view.formatValue(share)) : t`n.d.`}</b><small>${share !== null ? `${t`delle spese finali autorizzate · ${escapeHtml(formatBillions(value))}`} · ${t`calcolo del portale`}` : `${t`dato non disponibile`} · ${escapeHtml(formatBillions(value))}`}</small></div>`
    : `<div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${share !== null ? `${t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali autorizzate`} · ${t`calcolo del portale`}` : t`dato non disponibile`}</small></div>`;
  const readout = view.isShare
    ? `<div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${shareDelta !== null ? escapeHtml(t`${shareDelta > 0 ? "+" : ""}${decimalFormatter.format(shareDelta)}\u00a0punti`) : t`n.d.`}</b><small>${baselineShare !== null ? `${t`dal ${escapeHtml(view.formatValue(baselineShare))} di allora`} · ${t`calcolo del portale`}` : t`serie non disponibile`}</small></div>`
    : `<div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${longDelta !== null ? escapeHtml(formatBillions(longDelta, { signed: true })) : t`n.d.`}</b><small>${baseline !== null ? `${escapeHtml(formatPercent(changePercent(value, baseline.value)))}${realChange.caption ? ` · ${escapeHtml(realChange.caption)}` : ""} · ${t`calcolo del portale`}` : t`serie non disponibile`}</small></div>`;
  if (ctx.elements.pensionReadout) ctx.elements.pensionReadout.innerHTML = readout;
  // Con l'interruttore acceso, sotto la cifra rivalutata quella come il rendiconto la pubblica.
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  appendAmountDisclosure(ctx, ctx.elements.pensionReadout, row.year, publishedRow ? missionValue(publishedRow, "025") : null, formatBillions);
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
      axis: view.axis,
      zeroBased: view.zeroBased,
      money: view.money,
      share: view.share,
      anatomy: true,
      valueLabel: view.isShare ? t`Quota sulle spese finali` : t`Stanziato`,
      ariaTitle: view.isShare ? t`Quota delle politiche previdenziali sulle spese finali dello Stato` : t`Politiche previdenziali nel bilancio dello Stato`,
      onSelectYear: year => {
        ctx.state.pensionCardYear = year;
        renderPensionMissionCard(ctx);
      }
    });
  // Il riassunto per chi usa uno screen reader dice che cosa disegna il grafico e dove stanno le
  // cifre, senza ripeterle: la cifra dell'anno è già nella risposta e sul grafico (D27, al più due
  // volte per scheda), e il grafico la annuncia anche come valore del cursore.
  must(ctx.elements.pensionSummary, "#pension-summary").textContent = view.isShare
    ? t`Quota della voce “Politiche previdenziali” sulle spese finali dello Stato, anno per anno: la quota dell’anno scelto è sopra il grafico, quella di ogni anno nella tabella dei dettagli.`
    : t`Stanziamenti della voce “Politiche previdenziali” del bilancio dello Stato, anno per anno: la cifra dell’anno scelto è sopra il grafico, quella di ogni anno nella tabella dei dettagli.`;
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
    // premere l'interruttore, con la quota dei due anni. Serve la quota
    // di entrambi gli anni: se ne manca una il confronto non si scrive, invece di confrontare un
    // numero con un buco.
    const bothViews =
      baseline !== null && baselineShare !== null && share !== null && baseline.row.year !== row.year
        ? ` ${t`In euro la voce sale; in quota sulle spese finali si passa dal ${decimalFormatter.format(baselineShare)}% del ${baseline.row.year} al ${decimalFormatter.format(share)}% del ${row.year}: le due letture si scelgono sopra il grafico.`}`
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

// Le schede leggere non hanno occhiello sotto il titolo (D38: domanda, risposta, grafico): quello che
// l'occhiello spiegava sta nei dettagli, in testa al metodo. Il titolo è anche nell'HTML.
export const pensionScenes = [
  { id: "spend", title: t`Quanto spendiamo per le pensioni?` },
  { id: "workers", title: t`Quante persone lavorano per ogni pensionato?` },
  // Le entrate sono di tutta la protezione sociale, non delle sole pensioni: la domanda non lo
  // promette, la didascalia lo dice.
  { id: "funding", title: t`Da dove arrivano i soldi della protezione sociale?` },
  // "L'età della pensione" era un'inferenza del portale, smentita dalla nota di confine della
  // stessa scheda; il grafico mostra un decennio, non "i prossimi decenni".
  { id: "retirement", title: t`Quante persone si avvicinano alla pensione?` }
] as const satisfies readonly PlaygroundScene<PensionSceneId>[];

// Le scelte del lettore in una scena. I valori di partenza (l'ultimo anno, i contributi, i 67 anni)
// non si scrivono qui: la scena li legge con un ripiego nel punto in cui li usa. Quello che sta
// nella scelta finisce nell'URL, e un valore di partenza nell'URL era un valore che nessuno aveva
// scelto: il link dell'altra lingua lo portava con sé, e l'altra pagina si apriva sulla scheda.
export function pensionSelection(ctx: AppContext, id: PensionSceneId): SceneSelection {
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

// Chi pubblica la serie: Eurostat, oppure la sigla del programma dentro Eurostat.
interface PensionSourceOptions {
  readonly via?: string;
}

function pensionDatasetSource(ctx: AppContext, id: string, { via = "Eurostat" }: PensionSourceOptions = {}): string {
  // Senza lo snapshot non si conosce l'indirizzo della serie: la fonte si nomina lo stesso,
  // senza il collegamento, invece di fermare la scena per un link mancante.
  const dataset = ctx.state.pensions?.source.datasets.find(item => item.id === id);
  const read = pensionsReadNote(ctx);
  return dataset
    ? t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT · <a href="${escapeHtml(dataset.apiUrl)}" target="_blank" rel="noreferrer">apri la serie ↗</a>${read}`
    : t`Fonte: ${via}, dati trasmessi dall’Italia tramite ISTAT.${read}`;
}

// Il giorno in cui il portale ha letto i dati da Eurostat, in coda alla fonte (D38: la riga della
// fonte dice anche quando è stata aggiornata).
export function pensionsReadNote(ctx: AppContext): string {
  const read = ctx.state.pensions?.source.retrievedAt;
  return read ? ` · ${t`dati letti il ${formatDate(read)}`}` : "";
}

// La frase-risposta in cima alla pagina, scritta dai dati appena arrivano: l'ultimo anno della
// spesa ESSPROS, come Eurostat la pubblica. Non segue il commutatore «Rivalutato a oggi», che vale
// per le schede: una frase che cambiasse cifra senza dirlo sarebbe un numero rivalutato
// spacciato per pubblicato.
//
// La frase la scrive anche scripts/build-leads.ts nell'HTML, dalla stessa pensionsLead: qui si
// riscrive solo se lo snapshot arrivato dice qualcosa di diverso (un HTML rimasto indietro), così
// il testo già sulla pagina non viene toccato.
function renderPensionsIntro(ctx: AppContext): void {
  const answer = ctx.elements.pensionsIntroAnswer;
  const data = ctx.state.pensions;
  if (!answer || !data) return;
  const lead = pensionsLead(t, MONEY_FORMATTERS, data);
  if (lead !== null && answer.textContent !== lead) answer.textContent = lead;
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
  // La nota sul salto è in euro come pubblicati: con «Rivalutato a oggi» la linea disegna altri valori
  // e la nota non c'è.
  const note = ctx.state.valueMode === "real" ? null : pensionsSpendNote(t, MONEY_FORMATTERS, data);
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
    stage: lightChartStage(t`Spesa pensionistica dal ${start.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatCompactMoney(value),
        valueLabel: t`Spesa pensionistica`,
        // Stessa convenzione del grafico del bilancio: con l'asse tagliato a 100 mld la salita
        // 1990-2023 sembrava molto più ripida di quella della scheda "Politiche previdenziali",
        // e le due pendenze non erano confrontabili.
        zeroBased: true,
        axis: moneyAxis(points.map(point => point.value)),
        money: true,
        anatomy: true,
        annotation: note,
        ariaTitle: t`Spesa pensionistica dal ${start.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "spend");
        }
      });
    },
    readout:
      // Con l'interruttore acceso la cifra grande dice in quali euro è: senza questa nota sarebbe un
      // numero rivalutato spacciato per pubblicato. Con «Come pubblicato» lo dice il commutatore (#45).
      // La stessa funzione scrive la cifra nell'HTML per la prima resa (scripts/build-leads.ts).
      // La cifra grande è quanto la spesa è cambiata dal primo anno all'anno scelto (pensionsChangeFigure):
      // la spesa dell'anno la dice già la frase in cima, e il grafico la scrive sul punto scelto. Scelto
      // il primo anno, la variazione è zero per costruzione e la cifra torna la spesa dell'anno.
      (first.year === selected.year
        ? metricFigure(pensionsSpendFigure(t, MONEY_FORMATTERS, selected.year, selected.value, revaluedValueNote(ctx, selected.year)))
        : metricFigure(pensionsChangeFigure(t, MONEY_FORMATTERS, first.year, selected.year, delta, revaluedValueNote(ctx, selected.year))) +
          metricFigure(pensionsSpendFigure(t, MONEY_FORMATTERS, selected.year, selected.value, revaluedValueNote(ctx, selected.year)))) +
      metric(t`Quota vecchiaia`, oldAgeShare !== null ? `${decimalFormatter.format(oldAgeShare)}%` : t`n.d.`, compositionNote),
    // Il ponte fra i due numeri della pagina, 122 mld nel bilancio e 331 in tutto, sta qui e non
    // in fondo, o il sito sembra contraddirsi: nella didascalia, sotto il grafico.
    caption:
      ctx.state.valueMode === "real"
        ? // La nota sul salto è in euro come pubblicati e con la rivalutazione non c'è: la riga lo dice.
          `${t`Euro rivalutati a oggi dal portale, su dati Eurostat (ESSPROS): tutte le pensioni, non solo quelle nel bilancio dello Stato.`}${pensionsSpendNote(t, MONEY_FORMATTERS, data) === null ? "" : ` ${t`La nota sul grafico c’è solo con «Come pubblicato».`}`}`
        : `${t`Euro dell’anno, come li pubblica Eurostat (ESSPROS): tutte le pensioni, non solo quelle nel bilancio dello Stato.`}${note === null ? "" : ` ${chartNoteCaption(t)}`}`,
    boundary: t`Include tutte le prestazioni pensionistiche italiane rilevate da Eurostat (INPS e altri enti), non solo la quota che compare nel bilancio dello Stato.`,
    method: `${((): string => {
      // Il numeratore stava fisso sull'ultimo anno del bilancio mentre il denominatore
      // seguiva l'anno toccato sul grafico: sul 1990 la frase diceva "se ne vede il 106,4%".
      // Ora i due termini sono dello stesso anno, e se per quell'anno il bilancio non c'è
      // la percentuale non si stampa.
      const budgetRow = ctx.state.displaySeries.find(item => item.year === selected.year);
      const budgetAmount = budgetRow === undefined ? null : missionValue(budgetRow, "025");
      if (budgetRow === undefined || budgetAmount === null || !budgetAmount || !(selected.value > 0)) return "";
      return t`Calcolo del portale: nel bilancio dello Stato se ne vede il ${decimalFormatter.format((budgetAmount / selected.value) * 100)}%, cioè ${formatBillions(budgetAmount)} stanziati nel ${budgetRow.year} sulla spesa del ${selected.year} rilevata da Eurostat (la cifra in cima alla scheda). Al numeratore c’è una spesa autorizzata dal bilancio, al denominatore una spesa rilevata: il resto passa dall’INPS e dagli altri enti previdenziali. `;
    })()}${pensionLagNote(ctx, latest.year)}${((): string => {
      // Gli importi sono MIO_NAC: gli anni della lira convertiti in euro al cambio fisso (spr_esms,
      // scripts/sync-pensions.ts), quindi la serie non porta più gli sbalzi del cambio. L'aumento dal
      // 1990 resta però in euro dell'anno: dentro ci sono più pensioni, pensioni più alte e prezzi più
      // alti, e il portale non può separare i prezzi prima del 2003, dove parte l'indice ISTAT.
      const units = ` ${t`Gli anni della lira sono convertiti in euro al cambio fisso, come Eurostat li pubblica per tutti gli anni (metadati ESSPROS, spr_esms).`}`;
      const indexStart = inflationCoverageStartYear(ctx);
      if (ctx.state.valueMode === "real" || indexStart === null || first.year >= indexStart) return units;
      return `${units} ${t`L’aumento dal ${first.year} somma più pensioni, pensioni più alte e prezzi più alti: l’indice ISTAT del portale parte dal ${indexStart}, quindi per gli anni precedenti la parte dovuta ai prezzi non si può separare.`}`;
    })()}${((): string => {
      // La nota della scheda dei beneficiari, che non c'è più: quello che i dati dicono (e non
      // dicono) del 2017-2019 resta leggibile accanto alla spesa.
      const movement = oppositeMovementNote(beneficiaryRows(data));
      return movement ? ` ${movement}` : "";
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
      short: t`Tasse di tutti (fiscalità generale)`,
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
  // La voce che il lettore ha toccato: nessuna finché non ne tocca una. Il suo importo e la sua
  // spiegazione aprono i dettagli.
  const picked = items.find(item => item.key === selection["slice"]) ?? null;
  const ordered = picked === null ? items : [picked, ...items.filter(item => item !== picked)];
  const accountRow = ctx.state.displaySeries.find(item => item.year === row.year);
  const missionAmount = accountRow === undefined ? null : missionValue(accountRow, "025");
  return {
    controls: "",
    // L'anno si sceglie da «Tutti gli anni» nei dettagli (la scheda leggera non ha la fila degli anni).
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    // Un elenco solo (D38): nome, barra e «% · €» sulla stessa riga, e la riga è il pulsante. Prima
    // del tocco tutte le barre hanno lo stesso colore; la spiegazione di ogni voce sta nei dettagli.
    stage: categoryListStage(items, {
      ariaLabel: t`Entrate della protezione sociale nel ${row.year}: quota sul totale (calcolo del portale) e importo di ogni voce`,
      selected: picked?.key ?? null
    }),
    readout:
      // La risposta in parole, con le quote: la stessa funzione la scrive nell'HTML alla prima resa.
      metricFigure(pensionsFundingFigure(t, MONEY_FORMATTERS, row.year, row.contributions, row.generalGovernment, row.total)) +
      ordered.map(item => metric(item.short, formatCompactMoney(item.value), item.label)).join("") +
      metric(
        t`Entrate totali`,
        formatCompactMoney(total),
        [t`di tutta la protezione sociale, non solo pensioni`, revaluedValueNote(ctx, row.year)].filter(Boolean).join(" · ")
      ) +
      metric(
        t`Bilancio dello Stato`,
        missionAmount ? formatCompactMoney(missionAmount) : t`n.d.`,
        t`missione “Politiche previdenziali”: è dentro la voce “Tasse di tutti”, non un importo in più`
      ),
    caption: t`Sono le entrate di tutta la protezione sociale (pensioni, sanità, famiglia…), non solo delle pensioni. Quote: calcolo del portale.`,
    boundary: t`Le entrate mostrate coprono l’intera protezione sociale (pensioni, sanità, disoccupazione, famiglia…), non le sole pensioni: il finanziamento è comune, non tracciabile prestazione per prestazione.`,
    method: `${pensionLagNote(ctx, latest.year)} ${t`La voce “Tasse di tutti” (la fiscalità generale) comprende la missione “Politiche previdenziali” del bilancio dello Stato, ma è più ampia: la missione è una singola voce di spesa statale, la fiscalità generale è tutto quello che le amministrazioni pubbliche trasferiscono al sistema di protezione sociale.`}`,
    amounts: "euro",
    money: { year: row.year, nominalValue: row.total },
    source: pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
  };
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
  return `${movement} ${flagged ? t`Eurostat segnala un’interruzione di serie in quegli anni.` : t`Eurostat non segnala un’interruzione di serie in quegli anni e non ne spiega il motivo.`}`;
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
    stage: lightChartStage(t`Persone che compiono ${age} anni dal ${first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatPersonCount(value),
        // Con l'asse tagliato a 500.000 la distanza fra il minimo e il massimo era cinque volte
        // quella vera: la serie cresce del 61%, non del 400%. Un conteggio di persone è una
        // quantità, non un tasso, quindi lo zero resta il riferimento.
        zeroBased: true,
        axis: plainAxis(t`mila persone`, 1_000, integerFormatter),
        breakLabel: t`da qui in poi previsione Eurostat`,
        anatomy: true,
        valueLabel: t`Persone che compiono ${age} anni`,
        ariaTitle: t`Persone che compiono ${age} anni dal ${first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "retirement");
        }
      });
    },
    readout:
      metric(
        t`${selected.year}, persone che compiono ${age} anni`,
        formatPersonCount(selected.value),
        isProjected ? t`previsione Eurostat, scenario base` : ""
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
    caption: t`Persone che compiono ${age} anni ogni anno (Eurostat); dopo il ${lastObserved} è una previsione.`,
    boundary: t`Questa scheda mostra quante persone compiono ${age} anni ogni anno, come indicazione approssimativa di chi si avvicina alla pensione, non una previsione di quante pensioni verranno effettivamente liquidate.`,
    method: `${t`Quante persone compiono l’età scelta ogni anno, oggi e nel prossimo decennio, secondo le previsioni di popolazione di Eurostat. È un’indicazione di chi si avvicina alla pensione, non il numero di pensioni che verranno liquidate.`} ${t`L’età pensionabile effettiva non è un singolo numero: dipende dalla storia contributiva. Gli anni dopo il ${lastObserved} sono la previsione di popolazione di Eurostat (scenario base), non un dato osservato né una stima del portale.`}`,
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
    // Anche gli anni «n.d.»: la scheda li lascia scegliere.
    case "workers":
      return { focus: yearValues(data.workersAndPensioners) };
    case "retirement": {
      const age = RETIREMENT_AGES.find(item => item === restored["age"]) ?? RETIREMENT_DEFAULT_AGE;
      return { age: RETIREMENT_AGES, focus: yearValues(retirementPoints(data, age)) };
    }
    default:
      return assertNever(sceneId, "pensionUrlValues");
  }
}

// Quattro schede fisse, una per scena, invece del mazzo che cambiava la scena di un pannello
// solo. Il mazzo resta dichiarato (senza pulsanti) perché ?scene= nei link vecchi e in quelli
// di Condividi dice a quale scheda appartengono ?anno=, ?voce= ed ?eta=. Un link vecchio con
// ?scene=pensioners (la scheda tolta) apre la pagina in cima, senza scelte. Come per il debito,
// il pannello nasce da una funzione che riceve il contesto, non da un oggetto costruito
// all'import. Tutte le schede sono leggere (D38); la prima dice nella didascalia come si sceglie
// un anno.
export function createPensionsPlayground(ctx: AppContext): PlaygroundController {
  const cards = pensionScenes.map(scene =>
    mountPlayground<PensionSceneId>(ctx, {
      anatomy: true,
      light: true,
      touchHint: scene.id === "spend",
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
        retirement: { focus: "anno", age: "eta" }
      },
      sceneUrlValues: (sceneId, restored) => pensionUrlValues(ctx, sceneId, restored),
      readSelections: state => state.pensionSelections,
      renderers: {
        spend: () => renderPensionSpendScene(ctx),
        funding: () => renderPensionFundingScene(ctx),
        // Caricata con import() solo su /pensioni (app/pensions-workers.ts, initializePensions).
        workers: () => ctx.lazyScenes.get("pensionWorkers")?.(ctx) ?? unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, ""),
        retirement: () => renderRetirementWaveScene(ctx)
      },
      // Ogni scheda ha la sua domanda e nessun occhiello (D38); niente commutatore degli euro nella
      // scheda: sta in testa alla pagina. La didascalia è il nodo -boundary, sotto il grafico.
      elementsFor: () => {
        const prefix = pensionSectionId(scene.id);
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
      guard: () => ctx.state.pensions !== null,
      onControlChange: (sceneId, key, selection) => {
        if (sceneId === "retirement" && key === "age") delete selection["focus"];
      }
    })
  );
  return {
    render: sceneId => {
      cards.forEach((card, index) => {
        if (sceneId === undefined || pensionScenes[index]?.id === sceneId) card.render();
      });
      // Senza argomento è cambiato lo stato della pagina (rivalutazione, tema): si ridisegnano anche
      // la frase d'apertura e la scheda del bilancio, che non sono scene. app.ts chiama solo questo,
      // perché il modulo delle pensioni arriva con import() e app.ts non ne conosce le funzioni.
      if (sceneId === undefined) {
        renderPensionsIntro(ctx);
        renderPensionMissionCard(ctx);
      }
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
  holdCardInView(target);
}

// sceneId ridisegna una scheda sola. Non la rende la scheda dell'URL: qui arriva anche il puntatore
// che passa sopra un grafico (updateAxisPointer → onSelectYear), e una scelta fatta in un'altra
// scheda andava persa al primo passaggio. La scheda dell'URL la cambiano solo il tocco, il fuoco e
// i comandi (mountPlayground).
export function renderPensionsExplorer(ctx: AppContext, sceneId?: PensionSceneId): void {
  renderPensionsIntro(ctx);
  playground(ctx, "pensions").render(sceneId);
}
