// La scheda «Quante persone lavorano per ogni pensionato?» di /pensioni. Sta in un modulo suo,
// caricato con import() solo su /pensioni (initializePensions in app.ts, page-start.ts), come dal
// 2 ottobre 2026 anche app/pensions.ts: sul percorso critico di ogni pagina pesavano fino a far
// sforare il bilancio dei byte (test/perf-budget.test.ts). La scena arriva alla scheda dal contesto
// (ctx.lazyScenes), perché app/pensions.ts non importa questo modulo (lo importa lui).

import type { AppContext } from "../context.ts";
import { assertNever } from "../errors.ts";
import { type WorkersColumn, workersBreaks, workersMissingNote, workersRatio } from "../pensions-model.ts";
import type { SceneView } from "../types.ts";
import { lightChartStage, mountStageTimeLine } from "./charts.ts";
import { axisNumberFormatter, escapeHtml, formatPersonCount, formatPersonRound } from "./format.ts";
import { LOCALE_TAG, t } from "./i18n.ts";
import { pensionsWorkersFigure, workersRatioFormat } from "../leads.ts";
import { pensionSelection, pensionsReadNote, renderPensionsExplorer } from "./pensions.ts";
import { metric, metricFigure, unavailableScene } from "./playground.ts";

// Il rapporto fra due conteggi di persone: due decimali (workersRatioFormat in leads.ts, lo stesso
// che scrive la risposta nell'HTML alla prima resa).
const ratioFormatter = workersRatioFormat(LOCALE_TAG);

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
  return `${t`Fonte: Eurostat, dati trasmessi dall’Italia tramite ISTAT. Occupati: indagine sulle forze di lavoro, lfsi_emp_a${link("employed")}. Pensionati: ESSPROS, spr_pns_ben${link("beneficiariesTotal")}.`}${pensionsReadNote(ctx)}`;
}

export function renderWorkersScene(ctx: AppContext): SceneView {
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
  const breakYears = rows.filter(row => workersBreaks(row).length > 0).map(row => row.year);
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
    stage: lightChartStage(t`Occupati per ogni pensionato dal ${firstComputed.year} al ${latestComputed.year}, calcolo del portale`),
    mount: stage => {
      mountStageTimeLine(ctx, stage, points, selected.year, {
        formatValue: value => t`${ratioFormatter.format(value)} occupati per ogni pensionato`,
        shortFormat: value => axisNumberFormatter.format(value),
        // Da zero, come i conteggi di persone della pagina: con l'asse adattivo il passaggio da 1,33
        // a 1,46 riempirebbe tutta l'altezza e sembrerebbe un raddoppio.
        zeroBased: true,
        breakLabel,
        anatomy: true,
        pointLabel: value => ratioFormatter.format(value),
        tableFormat: value => ratioFormatter.format(value),
        valueLabel: t`Occupati per pensionato`,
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
      // La risposta: la stessa funzione la scrive nell'HTML alla prima resa (scripts/build-leads.ts).
      metricFigure(pensionsWorkersFigure(t, ratioFormatter, selected.year, selected.value, workersMissingNote(t, rows, selected.year))) +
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
    // La linea tratteggiata si spiega dove si vede, nella didascalia; il limite («non dice quanto paga
    // ciascun occupato») resta per esteso nei dettagli.
    caption: breakYears.length
      ? t`Occupati da 15 a 64 anni diviso pensionati: calcolo del portale. Tratteggio: cambio di serie Eurostat nel ${yearList(breakYears)}.`
      : t`Occupati da 15 a 64 anni diviso pensionati: calcolo del portale. Non dice quanto paga ciascun occupato.`,
    boundary: t`Il rapporto è un calcolo del portale fra due conteggi di persone: non dice quanto paga ciascun occupato.`,
    method: [
      t`Occupati: chi ha un lavoro, da 15 a 64 anni, in media nell’anno. Pensionati: le persone che al 31 dicembre ricevono almeno una pensione, di qualunque età; chi ne riceve due conta una volta.`,
      t`Il rapporto è un calcolo del portale: gli occupati divisi per i pensionati dello stesso anno. Il portale non stima gli anni in cui una delle due serie manca e non prolunga la linea nel futuro: gli occupati da 15 a 64 anni sono pubblicati dal ${firstEmployed ?? firstComputed.year}, i pensionati fino al ${lastPensioners ?? latestComputed.year}.`,
      t`Le due serie vengono da due rilevazioni diverse: gli occupati dall’indagine sulle forze di lavoro, che intervista le famiglie che vivono in Italia; i pensionati dalle statistiche europee sulla protezione sociale (ESSPROS). Chi lavora e riceve già una pensione è in tutti e due i conteggi; gli occupati con più di 64 anni non sono contati.`,
      // La scheda di metadati ESSPROS di Eurostat (spr_esms, 3.6 «Statistical population»): «Benefits
      // paid to non-residents are included in ESSPROS data». Si cita, non se ne stima il peso.
      t`Secondo la scheda di metadati ESSPROS di Eurostat (spr_esms, punto 3.6), i dati comprendono anche le prestazioni pagate a chi non risiede in Italia; gli occupati invece sono solo persone che vivono in Italia.`,
      ...breakSentences,
      t`Le pensioni si pagano con i contributi e con la fiscalità generale, come mostra la scheda «Da dove arrivano i soldi?».`
    ].join("\n"),
    amounts: "count",
    source: workersSource(ctx)
  };
}
