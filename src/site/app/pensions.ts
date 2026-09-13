// Pension page: ESSPROS spending first, then funding and beneficiaries in persistent
// sections. State-budget appropriations and population projections remain in details.

import { missionSeriesPoints, missionValue } from "./budget.ts";
import type { AppContext } from "../context.ts";
import { playground } from "../context.ts";
import { assertNever, must } from "../errors.ts";
import type { PensionCohortRow, PensionSceneId, PlaygroundController, SceneSelection, SceneView, StateAccountRow } from "../types.ts";
import { echartsStage, mountEuroSwitch, mountStackedBar, mountStageTimeLine, renderEchartsTimeLine, stackedBarStage } from "./charts.ts";
import {
  billionsAxisLabel,
  changePercent,
  decimalFormatter,
  escapeHtml,
  formatBillions,
  formatCompactMoney,
  formatPercent,
  formatPersonCount,
  formatPersonRound,
  personAxisLabel
} from "./format.ts";
import { t } from "./i18n.ts";
import { appendAmountDisclosure, inflationCoverageNote, inflationCoverageStartYear, inflationFactor, realFactor, samePriceBasis } from "./inflation.ts";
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
  mountEuroSwitch(ctx.elements.pensionEuro, {
    kind: "euro",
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
    if (ctx.state.valueMode === "real") return t`già in euro di oggi, corretti per l’inflazione`;
    if (baseline === null || !Number.isFinite(value)) return "";
    const factorNow = realFactor(ctx, row.year);
    const factorThen = realFactor(ctx, baseline.row.year);
    if (factorNow === null || factorThen === null || !Number.isFinite(factorNow) || !Number.isFinite(factorThen)) return "";
    const realDelta = value * factorNow - baseline.value * factorThen;
    const realPercent = changePercent(value * factorNow, baseline.value * factorThen);
    return t`euro come pubblicati: in euro di oggi sono ${escapeHtml(formatBillions(realDelta, { signed: true }))} (${escapeHtml(formatPercent(realPercent))})`;
  })();
  pensionValue.innerHTML = view.isShare
    ? `
    <div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${share !== null ? escapeHtml(view.formatValue(share)) : t`n.d.`}</b><small>${share !== null ? t`delle spese finali autorizzate · ${escapeHtml(formatBillions(value))}` : `${t`dato non disponibile`} · ${escapeHtml(formatBillions(value))}`}</small></div>
    <div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${shareDelta !== null ? escapeHtml(t`${shareDelta > 0 ? "+" : ""}${decimalFormatter.format(shareDelta)} punti`) : t`n.d.`}</b><small>${baselineShare !== null ? t`dal ${escapeHtml(view.formatValue(baselineShare))} di allora` : t`serie non disponibile`}</small></div>
  `
    : `
    <div><span>${t`${row.year}, stanziato nel bilancio dello Stato`}</span><b>${escapeHtml(formatBillions(value))}</b><small>${share !== null ? t`${escapeHtml(decimalFormatter.format(share))}% delle spese finali autorizzate` : t`dato non disponibile`}</small></div>
    <div><span>${t`Dal ${baseline?.row.year ?? t`n.d.`}`}</span><b>${longDelta !== null ? escapeHtml(formatBillions(longDelta, { signed: true })) : t`n.d.`}</b><small>${baseline !== null ? escapeHtml(formatPercent(changePercent(value, baseline.value))) : t`serie non disponibile`}${realChangeNote ? ` · ${realChangeNote}` : ""}</small></div>
  `;
  const publishedRow = ctx.state.accounts?.series.find(item => item.year === row.year);
  appendAmountDisclosure(ctx, pensionValue.firstElementChild, row.year, publishedRow ? missionValue(publishedRow, "025") : null, formatBillions);
  // La missione 025 vale zero fino al 2007: in quota deve sparire negli stessi anni in cui
  // sparisce in euro, o i due modi coprirebbero anni diversi e il confronto trascinato si
  // azzererebbe a ogni pressione dell'interruttore.
  const points = missionSeriesPoints(series, item => {
    const amount = missionValue(item, "025");
    return amount ? view.value(amount, item) : null;
  });
  if (!ctx.elements.pensionChart?.closest("details:not([open])"))
    renderEchartsTimeLine(ctx, ctx.elements.pensionChart, points, row.year, {
      formatValue: view.formatValue,
      shortFormat: view.shortFormat,
      zeroBased: view.zeroBased,
      money: view.money,
      share: view.share,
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
  // 331,9 mld di spesa davvero sostenuta. La stessa frase, in chiaro, come nella scheda interessi.
  if (ctx.elements.pensionStory) {
    const opening =
      share === null
        ? t`Nel ${row.year} per la missione “Politiche previdenziali” erano stanziati ${formatBillions(value)}: è spesa che il bilancio autorizza, non spesa già sostenuta. La quota sulle spese finali non è disponibile per quell’anno.`
        : t`Nel ${row.year} per la missione “Politiche previdenziali” erano stanziati ${formatBillions(value)}, il ${decimalFormatter.format(share)}% delle spese finali autorizzate: è spesa che il bilancio autorizza, non spesa già sostenuta.`;
    // Il titolo della scheda chiede quanto pesano le pensioni sul bilancio, ma la vista che si
    // apre per prima è in euro: la riga dice subito com'è andata la quota, senza obbligare a
    // premere l'interruttore. Serve la quota di entrambi gli anni: se ne manca una il confronto
    // non si scrive, invece di confrontare un numero con un buco.
    const bothViews =
      baseline !== null && baselineShare !== null && share !== null && baseline.row.year !== row.year
        ? ` ${t`In euro la voce sale; in quota sulle spese finali è passata dal ${decimalFormatter.format(baselineShare)}% del ${baseline.row.year} al ${decimalFormatter.format(share)}% del ${row.year}: le due letture si scelgono nei comandi della scheda.`}`
        : "";
    ctx.elements.pensionStory.textContent = `${opening}${bothViews} ${t`Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico: il totale ESSPROS è nella sezione iniziale.`}`;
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

function pensionSelection(ctx: AppContext, id: PensionSceneId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...defaults, ...(ctx.state.pensionSelections[id] ?? {}) };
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

export function pensionValueModeNote(ctx: AppContext, year?: number): string {
  if (ctx.state.valueMode === "real" && year !== undefined && realFactor(ctx, year) === null)
    return t`euro nominali: indice ISTAT NIC non disponibile per il ${year}`;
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
  const selection = pensionSelection(ctx, "spend", { focus: null });
  const available = data.expenditure.filter(row => publishedNumber(row.total) !== null);
  // All published years remain selectable. The chart splits nominal and adjusted
  // segments; changes below are calculated only between years with the same price basis.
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
  if (latest === undefined)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "expenditureTotal", { via: "Eurostat (ESSPROS)" })
    );
  const selectedYear = Number(selection["focus"]) || latest.year;
  const selected = points.find(item => item.year === selectedYear) ?? latest;
  const first = must(
    points.find(item => samePriceBasis(ctx, item.year, selected.year)),
    "primo anno con la stessa base monetaria"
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
    stage: echartsStage(t`Spesa pensionistica dal ${points[0]?.year ?? first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatCompactMoney(value),
        // Stessa convenzione del grafico in cima alla pagina: con l'asse tagliato a 100 mld la
        // salita 1990-2023 sembrava molto più ripida di quella della scheda "Politiche
        // previdenziali", e le due pendenze non erano confrontabili.
        zeroBased: true,
        shortFormat: billionsAxisLabel,
        money: true,
        ariaTitle: t`Spesa pensionistica dal ${points[0]?.year ?? first.year} al ${latest.year}`,
        onSelectYear: year => {
          selection["focus"] = String(year);
          renderPensionsExplorer(ctx, "spend");
        }
      });
    },
    readout:
      // La cifra grande dice in quali euro e', come su debito e ricchezza: con l'interruttore
      // acceso una risposta senza questa nota sarebbe un numero rivalutato spacciato per pubblicato.
      metric(
        `${selected.year}`,
        formatCompactMoney(selected.value),
        `${t`spesa pensionistica totale (ESSPROS)`} · ${pensionValueModeNote(ctx, selected.year)}`
      ) +
      metric(t`Quota vecchiaia`, oldAgeShare !== null ? `${decimalFormatter.format(oldAgeShare)}%` : t`n.d.`, compositionNote) +
      metric(t`Dal ${first.year} al ${selected.year}`, formatCompactMoney(delta, { signed: true }), pensionValueModeNote(ctx, selected.year)),
    // Il lettore ha appena visto 122 mld nella scheda sopra e ora ne legge 331: il ponte
    // fra i due numeri deve stare qui, non in fondo, o il sito sembra contraddirsi.
    boundary: `${((): string => {
      // Il numeratore stava fisso sull'ultimo anno del bilancio mentre il denominatore
      // seguiva l'anno toccato sul grafico: sul 1990 la frase diceva "se ne vede il 106,4%".
      // Ora i due termini sono dello stesso anno, e se per quell'anno il bilancio non c'è
      // la percentuale non si stampa.
      const budgetRow = ctx.state.displaySeries.find(item => item.year === selected.year);
      const budgetAmount = budgetRow === undefined ? null : missionValue(budgetRow, "025");
      if (budgetRow === undefined || budgetAmount === null || !budgetAmount || !(selected.value > 0)) return "";
      return t`Calcolo del portale: nel bilancio dello Stato se ne vede il ${decimalFormatter.format((budgetAmount / selected.value) * 100)}%, cioè ${formatBillions(budgetAmount)} stanziati nel ${budgetRow.year} sui ${formatBillions(selected.value)} spesi nel ${selected.year} secondo Eurostat. Al numeratore c’è una spesa autorizzata dal bilancio, al denominatore una spesa rilevata: il resto passa dall’INPS e dagli altri enti previdenziali. `;
    })()}${pensionLagNote(ctx, latest.year)} ${t`Include tutte le prestazioni pensionistiche italiane rilevate da Eurostat (INPS e altri enti), non solo la quota che compare nel bilancio dello Stato.`}${((): string => {
      // +217,1 mld dal 1990 è in buona parte aumento dei prezzi, e il portale non può
      // correggerlo: l'indice ISTAT parte dal 2003. "Senza rivalutazione" non basta, non
      // dice la conseguenza.
      const indexStart = inflationCoverageStartYear(ctx);
      if (ctx.state.valueMode === "real" || indexStart === null || first.year >= indexStart) return "";
      return ` ${t`Una parte dell’aumento dal ${first.year} è aumento dei prezzi, non più pensioni pagate: l’indice ISTAT del portale parte dal ${indexStart}, quindi per gli anni precedenti non possiamo tradurre gli importi in euro di oggi.`}`;
    })()}${inflationCoverageNote(
      ctx,
      points.map(item => item.year)
    )}`,
    amounts: "euro",
    money: { year: selected.year, nominalValue: data.expenditure.find(item => item.year === selected.year)?.total ?? null },
    source: pensionDatasetSource(ctx, "expenditureTotal", { via: "Eurostat (ESSPROS)" })
  };
}

// Una voce delle entrate della protezione sociale: short è il nome corto sulla barra,
// label la spiegazione per esteso nel riquadro sotto.
interface PensionFundingItem {
  readonly key: string;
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
  const available = data.receipts.filter(row => publishedNumber(row.total) !== null);
  // Uncovered years remain nominal, labelled in the answer and patterned in the bar.
  const rows = available;
  const latest = rows.at(-1);
  const firstRow = rows[0];
  if (latest === undefined || firstRow === undefined)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
    );
  const selection = pensionSelection(ctx, "funding", { year: String(latest.year), slice: "contributions" });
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
    year: { key: "year", selected: row.year, years: rows.map(item => item.year) },
    // Una barra a tasselli con le tre voci e sotto le righe di legenda, una per colore: è la
    // scheda «Chi le paga» del disegno. Il totale non si ripete sopra la barra perché la
    // risposta della scheda lo dice già. Con una frase fissa il grafico era muto per chi usa
    // uno screen reader: role="img" nasconde l'SVG, e due voci su tre non erano raggiungibili.
    stage: stackedBarStage(items, total, selected.key, {
      key: "slice",
      showTotal: false,
      detail: true,
      ariaLabel: t`Entrate della protezione sociale nel ${row.year}, ${formatCompactMoney(total)} in tutto: ${items.map(item => t`${item.short} ${formatCompactMoney(item.value)} (${decimalFormatter.format((item.value / total) * 100)}%)`).join(", ")}`
    }),
    mount: stage => {
      mountStackedBar(
        ctx,
        stage,
        items,
        selected.key,
        key => {
          selection["slice"] = key;
          renderPensionsExplorer(ctx, "funding");
        },
        ctx.state.valueMode === "real" && realFactor(ctx, row.year) === null
      );
    },
    readout:
      metric(
        `${row.year}`,
        formatCompactMoney(total),
        `${t`entrate totali della protezione sociale, non solo pensioni`} · ${pensionValueModeNote(ctx, row.year)}`
      ) +
      metric(selected.short, `${decimalFormatter.format((selected.value / total) * 100)}%`, t`quota sul totale delle entrate, calcolo del portale`) +
      metric(
        t`Bilancio dello Stato`,
        missionAmount ? formatCompactMoney(missionAmount) : t`n.d.`,
        t`missione “Politiche previdenziali”: parte della fiscalità generale qui sopra, non un importo separato`
      ),
    boundary: `${pensionLagNote(ctx, latest.year)} ${t`Le entrate mostrate coprono l’intera protezione sociale (pensioni, sanità, disoccupazione, famiglia…), non le sole pensioni: il finanziamento è comune, non tracciabile prestazione per prestazione. La fiscalità generale qui sopra comprende la missione “Politiche previdenziali” del bilancio dello Stato, ma è più ampia: la missione è una singola voce di spesa statale, la fiscalità generale è tutto quello che le amministrazioni pubbliche trasferiscono al sistema di protezione sociale.`}${inflationCoverageNote(
      ctx,
      rows.map(item => item.year),
      "bar"
    )}`,
    amounts: "euro",
    money: { year: row.year, nominalValue: row.total },
    source: pensionDatasetSource(ctx, "receiptsTotal", { via: "Eurostat (ESSPROS)" })
  };
}

// Un anno della serie dei beneficiari: la somma delle tre prestazioni e la sola vecchiaia,
// che è la componente citata nella riga di lettura.
interface PensionBeneficiaryPoint {
  readonly year: number;
  readonly value: number;
  readonly oldAge: number;
  readonly flag: null;
}

function renderPensionersScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null) return unavailableScene(t`Nessun anno di questa serie è disponibile in questi dati.`, pensionDatasetSource(ctx, "beneficiariesOldAge"));
  const selection = pensionSelection(ctx, "pensioners", { focus: null });
  // Senza le tre componenti la somma non si può fare: con `?? 0` un anno a cui ne mancasse
  // una verrebbe disegnato come un crollo invece che come un buco.
  const points: readonly PensionBeneficiaryPoint[] = data.beneficiaries
    .filter(row => publishedNumber(row.oldAge) !== null && publishedNumber(row.survivors) !== null && publishedNumber(row.disability) !== null)
    .map(row => ({
      year: row.year,
      value: row.oldAge + row.survivors + row.disability,
      oldAge: row.oldAge,
      flag: null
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
  return {
    controls: "",
    stage: echartsStage(t`Beneficiari di pensione dal ${first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatPersonCount(value),
        // Un conteggio di persone è una quantità come un importo, non un tasso: con l'asse
        // adattivo un'escursione del 5,4% riempiva tutta l'altezza e la serie, che è quasi
        // ferma, sembrava un boom seguito da un crollo.
        zeroBased: true,
        shortFormat: personAxisLabel,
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
    boundary: t`I beneficiari sono conteggiati per tipo di prestazione, non per persona: chi riceve più pensioni (per esempio vecchiaia e superstiti insieme) può comparire in più conteggi. Il confronto con le persone che compiono 65 anni in un anno è solo illustrativo: l’età pensionabile effettiva varia in base alla storia contributiva. Questa scheda conta persone, non euro: l’interruttore “Rivalutato a oggi” non la cambia.`,
    // La linea non è una serie pubblicata da Eurostat: è la somma di tre serie distinte,
    // e il collegamento portava a una sola delle tre.
    amounts: "count",
    source: `${pensionDatasetSource(ctx, "beneficiariesOldAge")} ${t`La linea è la somma, calcolata dal portale, delle tre serie Eurostat vecchiaia, superstiti e invalidità: il collegamento apre la prima.`}`
  };
}

// Le tre età offerte dal menu della scheda. Sono anche le tre colonne della tabella delle
// coorti: fuori da questo insieme non esiste una colonna da leggere.
const RETIREMENT_AGES = ["65", "66", "67"] as const;

type RetirementAge = (typeof RETIREMENT_AGES)[number];

// L'età si sceglie solo dal menu, che offre 65, 66 e 67: un altro valore vorrebbe dire
// markup cambiato sotto al codice, e ci si ferma qui invece di leggere una colonna che non
// esiste (era `age${selection.age}`, che dava "ageundefined" e una serie vuota).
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

function renderRetirementWaveScene(ctx: AppContext): SceneView {
  const data = ctx.state.pensions;
  const selection = pensionSelection(ctx, "retirement", { age: "67", focus: null });
  const age = retirementAge(selection["age"]);
  // Senza lo snapshot la scena dice che i dati non ci sono, invece di fermare la pagina.
  if (data === null)
    return unavailableScene(
      t`Nessun anno di questa serie è disponibile in questi dati.`,
      pensionDatasetSource(ctx, `projection${age}`, { via: "Eurostat (EUROPOP)" })
    );
  const lastObserved = data.coverage.cohortLatestObservedYear;
  const windowStart = lastObserved - 14;
  const windowEnd = Math.min(data.coverage.cohortLatestProjectedYear, lastObserved + 10);
  const points: readonly RetirementPoint[] = data.cohorts
    .filter(row => row.year >= windowStart && row.year <= windowEnd)
    .map((row): RetirementCandidate => ({
      year: row.year,
      value: cohortValue(row, age),
      projected: row.projected,
      flag: row.projected && row.year === lastObserved + 1 ? "b" : null
    }))
    .filter((item): item is RetirementPoint => item.value !== null);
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
    stage: echartsStage(t`Persone che compiono ${age} anni dal ${first.year} al ${latest.year}`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => formatPersonCount(value),
        // Con l'asse tagliato a 500.000 la distanza fra il minimo e il massimo era cinque volte
        // quella vera: la serie cresce del 61%, non del 400%. Un conteggio di persone è una
        // quantità, non un tasso, quindi lo zero resta il riferimento.
        zeroBased: true,
        shortFormat: personAxisLabel,
        breakLabel: t`da qui in poi previsione Eurostat`,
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
    boundary: t`L’età pensionabile effettiva non è un singolo numero: dipende dalla storia contributiva. Questa scheda mostra quante persone compiono ${escapeHtml(age)} anni ogni anno, come indicazione approssimativa di chi si avvicina alla pensione, non una previsione di quante pensioni verranno effettivamente liquidate. Gli anni dopo il ${lastObserved} sono la previsione di popolazione di Eurostat (scenario base), non un dato osservato né una stima del portale.`,
    amounts: "count",
    source: pensionDatasetSource(ctx, `projection${age}`, { via: "Eurostat (EUROPOP)" })
  };
}

// Come per il debito: il pannello nasce da una funzione che riceve il contesto, non da
// un oggetto costruito al momento dell'import.
export function createPensionsPlayground(ctx: AppContext): PlaygroundController {
  const cards = pensionScenes.map(scene =>
    mountPlayground<PensionSceneId>(ctx, {
      fixedScene: scene.id,
      chartStateKey: `pensions-playground-stage.${scene.id}`,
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
        pensioners: { focus: "anno" },
        retirement: { focus: "anno", age: "eta" }
      },
      readSelections: state => state.pensionSelections,
      renderers: {
        spend: () => ({ ...renderPensionSpendScene(ctx), title: t`Spesa complessiva` }),
        funding: () => ({ ...renderPensionFundingScene(ctx), title: t`Finanziamento della protezione sociale` }),
        pensioners: () => ({ ...renderPensionersScene(ctx), title: t`Beneficiari per prestazione` }),
        retirement: () => renderRetirementWaveScene(ctx)
      },
      elementsFor: () => {
        const prefix = pensionSectionId(scene.id);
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
      document.querySelectorAll("#pensioni > details").forEach(details => {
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

function pensionSectionId(scene: PensionSceneId): string {
  return scene === "spend" ? "pensions-playground" : `pensions-${scene}`;
}

export function restorePensionLocation(): void {
  const requested = new URLSearchParams(location.search).get("scene");
  const scene = pensionScenes.find(item => item.id === requested);
  const anchor = location.hash.slice(1);
  const sharedAnchor = ["pensions-playground", "pensions-playground-stage", "pensioni-esplora"].includes(anchor);
  const id = (!anchor || sharedAnchor) && scene ? pensionSectionId(scene.id) : anchor;
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const details = target.closest("details");
  if (details instanceof HTMLDetailsElement) details.open = true;
  requestAnimationFrame(() => {
    target.scrollIntoView({ block: "start" });
  });
}

export function renderPensionsExplorer(ctx: AppContext, sceneId?: PensionSceneId): void {
  if (sceneId !== undefined) ctx.state.pensionSceneId = sceneId;
  playground(ctx, "pensions").render(sceneId);
  // L'HTML spedisce mazzo e pannello con le sagome di attesa e aria-busy: su rete lenta la
  // pagina dice che sta caricando invece di restare vuota sotto la domanda.
  ctx.elements.pensionsDeck?.removeAttribute("aria-busy");
  ctx.elements.pensionsPlayground?.removeAttribute("aria-busy");
}
