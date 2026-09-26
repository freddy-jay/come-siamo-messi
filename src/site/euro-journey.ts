// «Il viaggio di un euro» (/viaggio-di-un-euro): dal costo del lavoro al carrello della spesa,
// con i contributi, le imposte sul reddito, l'IVA e le accise lungo la strada, dal 2002 a oggi.
// Montato da app.ts su [data-euro-journey] con lo snapshot /data/euro-journey.json (Eurostat e
// Bollettino petrolifero della Commissione europea) e l'indice ISTAT di /data/inflation.json.
// I calcoli stanno in euro-journey-model.ts; qui c'è solo la presentazione. Le scelte del lettore
// (profilo e anno) vivono negli attributi data-* del nodo radice: il nodo resta quando la pagina
// si ridisegna per il cambio di tema, e con lui le scelte, senza stato a livello di modulo.
import {
  CASE_IDS,
  STEP_IDS,
  allocateCoins,
  averageRateInYear,
  basketComparison,
  basketStartYear,
  earningsFor,
  findCase,
  freedomDay,
  journey,
  litreBreakdown,
  rateOn,
  savingsPath,
  stepAmounts,
  type BasketId,
  type Journey,
  type LitreBreakdown,
  type SavingsPoint,
  type StepId
} from "./euro-journey-model.ts";
import { assertNever, must, mustBe } from "./errors.ts";
import { echartsLibrary } from "./echarts.ts";
import type { EChartsAxis, EChartsAxisTooltipParams, EChartsInstance, EChartsSeries, EChartsTooltip } from "./echarts.ts";
import { escapeHtml } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { EuroJourneyCaseId, EuroJourneyFuelYear, EuroJourneyRate, EuroJourneySnapshot, InflationSnapshot, Translate } from "./types.ts";

// Quello che app.ts passa alla pagina: i due snapshot (l'indice ISTAT può mancare: allora la
// scheda del risparmio lo dice e il resto della pagina funziona lo stesso).
export interface EuroJourneyData {
  readonly snapshot: EuroJourneySnapshot;
  readonly inflation: InflationSnapshot | null;
}

export interface MountEuroJourneyOptions {
  readonly t: Translate;
  readonly locale: string;
}

// Le scelte del lettore, lette e scritte sugli attributi data-* del nodo radice.
interface Choice {
  readonly caseId: EuroJourneyCaseId;
  readonly year: number;
}

// Il paniere delle monete, dello scontrino, del giorno di liberazione e della serie storica: la
// spesa media. Gli altri quattro non si scelgono più uno alla volta: la scheda dei cinque carrelli
// li mette tutti in fila, sulla stessa scala.
const COINS_BASKET: BasketId = "average";

// La somma messa da parte nello scenario del risparmio: mille euro, un numero tondo che si legge.
const SAVED_AMOUNT = 1000;

// Le quattro linee dello scenario del risparmio: i campi numerici di un punto.
type SavingsLine = keyof Pick<SavingsPoint, "needed" | "bondGross" | "bondNet" | "mattress">;

function isCaseId(value: string | undefined): value is EuroJourneyCaseId {
  return CASE_IDS.some(id => id === value);
}

// Gli attributi della radice hanno un prefisso loro (data-journey-*): con lo stesso nome dei
// bottoni (data-case) un closest("[data-case]") partito da qualunque punto della pagina risaliva
// fino alla radice e ogni tocco diventava «scegli di nuovo lo stesso profilo».
function readChoice(root: HTMLElement, snapshot: EuroJourneySnapshot): Choice {
  const caseValue = root.dataset["journeyCase"];
  const caseId = isCaseId(caseValue) ? caseValue : "average";
  const stored = Number(root.dataset["journeyYear"]);
  const { startYear, latestYear } = snapshot.coverage;
  const year = Number.isInteger(stored) ? Math.min(latestYear, Math.max(startYear, stored)) : latestYear;
  return { caseId, year };
}

function writeChoice(root: HTMLElement, choice: Choice): void {
  root.dataset["journeyCase"] = choice.caseId;
  root.dataset["journeyYear"] = String(choice.year);
}

// Un nodo dentro la radice, cercato per attributo: se manca il markup e il codice non parlano
// più della stessa cosa, e ci si ferma con il nome del nodo.
function part(root: HTMLElement, selector: string): HTMLElement {
  return mustBe(root.querySelector(selector), HTMLElement, selector);
}

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountEuroJourney(root: HTMLElement, data: EuroJourneyData, { t, locale }: MountEuroJourneyOptions): void {
  const { snapshot, inflation } = data;
  const { coverage } = snapshot;
  const theme = siteTheme();

  // ---------------------------------------------------------------- formattatori
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const twoDecimals = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const threeDecimals = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  // Le aliquote di legge si scrivono come nella norma: 12,5%, 26%, 0,15%.
  const rateFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const dayMonth = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  const fullDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const monthShort = new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" });
  const euros = (value: number): string => `${integer.format(Math.round(value))} €`;
  const cents = (value: number): string => `${twoDecimals.format(value)} €`;
  const perLitre = (value: number): string => `${threeDecimals.format(value)} €`;
  const percent = (share: number): string => `${oneDecimal.format(share * 100)}%`;
  const rate = (value: number): string => `${rateFormat.format(value)}%`;
  // Una data per esteso con l'anno: in italiano il primo del mese si scrive 1°.
  const longDate = (iso: string): string => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    const text = fullDate.format(date);
    return locale.startsWith("it") && date.getUTCDate() === 1 ? text.replace(/^1 /, "1° ") : text;
  };
  // Giorno e mese soli, con la stessa regola del 1°.
  const shortDate = (iso: string): string => {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    const text = dayMonth.format(date);
    return locale.startsWith("it") && date.getUTCDate() === 1 ? text.replace(/^1 /, "1° ") : text;
  };
  // Da quando vale un'aliquota: la data della norma, o «già nel 2002» se c'era prima della serie.
  const since = (date: string | null): string => (date === null ? t`già nel ${coverage.startYear}` : longDate(date));
  const per100 = (value: number, total: number): string => oneDecimal.format((value / total) * 100);

  // ---------------------------------------------------------------- nomi
  const caseName = (id: EuroJourneyCaseId): string => {
    switch (id) {
      case "low":
        return t`Stipendio basso`;
      case "average":
        return t`Stipendio medio`;
      case "high":
        return t`Stipendio alto`;
      case "family":
        return t`Famiglia`;
      default:
        return assertNever(id, "caseName");
    }
  };
  const caseDetail = (id: EuroJourneyCaseId): string => {
    switch (id) {
      case "low":
        return t`single, 67% del salario medio`;
      case "average":
        return t`single, salario medio`;
      case "high":
        return t`single, 167% del salario medio`;
      case "family":
        return t`un solo stipendio medio, due figli`;
      default:
        return assertNever(id, "caseDetail");
    }
  };
  const basketName = (id: BasketId): string => {
    switch (id) {
      case "average":
        return t`Spesa media`;
      case "fuel":
        return t`Benzina`;
      case "food":
        return t`Pane e latte`;
      case "bar":
        return t`Bar e ristorante`;
      case "goods":
        return t`Vestiti e telefono`;
      default:
        return assertNever(id, "basketName");
    }
  };
  // L'aliquota IVA di un paniere nell'anno, letta dallo snapshot: se è cambiata durante l'anno
  // (l'ordinaria nel 2011 e nel 2013) si dicono le due aliquote e il giorno del cambio, perché la
  // quota del carrello è la media pesata sui giorni.
  const vatDetail = (list: readonly EuroJourneyRate[], year: number): string => {
    const opening = rateOn(list, `${year}-01-01`);
    const closing = rateOn(list, `${year}-12-31`);
    const changed = list
      .flatMap(entry => (entry.since !== null && entry.since > `${year}-01-01` && entry.since <= `${year}-12-31` ? [entry.since] : []))
      .at(-1);
    if (closing === null) return t`IVA`;
    if (opening === null || changed === undefined || opening === closing) return t`IVA al ${rate(closing)}`;
    return t`IVA al ${rate(opening)}, al ${rate(closing)} dal ${shortDate(changed)}`;
  };
  const basketDetail = (id: BasketId, year: number): string => {
    switch (id) {
      case "average":
        return t`IVA e accise, stima del portale`;
      case "fuel":
        return t`accisa e IVA`;
      case "food":
        return vatDetail(snapshot.rates.vatSuperReduced, year);
      case "bar":
        return vatDetail(snapshot.rates.vatReduced, year);
      case "goods":
        return vatDetail(snapshot.rates.vatStandard, year);
      default:
        return assertNever(id, "basketDetail");
    }
  };
  // Il nome della quarta destinazione delle monete, che usano la spesa media.
  const consumptionName = t`IVA e accise`;
  // Il nome breve scritto in fondo alle linee del grafico storico.
  const shortCaseName = (id: EuroJourneyCaseId): string => {
    switch (id) {
      case "low":
        return t`basso`;
      case "average":
        return t`medio`;
      case "high":
        return t`alto`;
      case "family":
        return t`famiglia`;
      default:
        return assertNever(id, "shortCaseName");
    }
  };
  const stepName = (id: StepId): string => {
    switch (id) {
      case "employer":
        return t`Contributi del datore di lavoro`;
      case "employee":
        return t`Contributi a carico tuo`;
      case "incomeTax":
        return t`Imposte sul reddito`;
      case "consumption":
        return consumptionName;
      case "goods":
        return t`Nel carrello`;
      default:
        return assertNever(id, "stepName");
    }
  };

  // ---------------------------------------------------------------- scheletro della pagina
  // Il markup nasce una volta; le scelte del lettore riscrivono solo le parti che cambiano, così
  // un bottone appena premuto non perde il fuoco sotto il dito. Al cambio di tema la pagina si
  // rimonta: i grafici di prima si chiudono qui, prima che il loro nodo esca dalla pagina.
  root.querySelectorAll(".journey-chart").forEach(node => {
    echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });
  const yearOptions = `min="${coverage.startYear}" max="${coverage.latestYear}" step="1"`;
  root.innerHTML = `
    <article class="analysis-card journey-card" aria-labelledby="journey-title">
      <p class="analysis-number">${t`Il viaggio · dal ${coverage.startYear} al ${coverage.latestYear}, un anno alla volta`}</p>
      <h2 id="journey-title">${t`Dove finiscono 100 euro del tuo lavoro?`}</h2>
      <p class="come-va-note">${t`Ogni moneta è un euro di quello che il datore di lavoro spende per il tuo lavoro: lo stipendio lordo più i contributi che versa lui. Scegli chi lavora e l’anno, e guarda dove vanno le monete. Le monete seguono la spesa media; come cambia il carrello con quello che compri lo vedi nella scheda qui sotto.`}</p>
      <div class="journey-controls">
        <div class="journey-choices" role="group" aria-labelledby="journey-case-label">
          <p class="journey-choices-label" id="journey-case-label">${t`Chi lavora`}</p>
          <div class="journey-chips journey-chips-4">${CASE_IDS.map(
            id =>
              `<button type="button" class="journey-chip" data-case="${id}" aria-pressed="false"><b>${escapeHtml(caseName(id))}</b><small>${escapeHtml(caseDetail(id))}</small></button>`
          ).join("")}</div>
        </div>
        <div class="journey-year">
          <label class="journey-choices-label" for="journey-year-input">${t`Anno`}</label>
          <div class="journey-year-row">
            <button type="button" class="journey-year-step" data-year-step="-1" aria-label="${t`Anno precedente`}">‹</button>
            <input type="range" id="journey-year-input" ${yearOptions} data-year-input>
            <button type="button" class="journey-year-step" data-year-step="1" aria-label="${t`Anno successivo`}">›</button>
            <output for="journey-year-input" class="journey-year-output" data-year-output></output>
          </div>
          <p class="journey-year-note" data-year-note></p>
        </div>
      </div>
      <div class="journey-stage">
        <div class="journey-coins-wrap">
          <div class="journey-coins" data-coins role="img"></div>
          <p class="journey-extra-note" data-extra-note hidden></p>
          <div class="journey-play-row">
            <button type="button" class="journey-play" data-play>${t`Guarda il viaggio`}</button>
            <p class="journey-caption" data-caption aria-live="polite"></p>
          </div>
        </div>
        <div class="journey-side">
          <div class="analysis-card-value journey-answer" data-answer></div>
          <div class="journey-receipt-wrap" data-receipt></div>
        </div>
      </div>
      <div class="journey-calendar" data-calendar></div>
    </article>

    <article class="analysis-card journey-card" aria-labelledby="journey-carts-title">
      <p class="analysis-number">${t`Cinque carrelli · Eurostat e Bollettino petrolifero`}</p>
      <h2 id="journey-carts-title">${t`Con 100 euro del tuo lavoro, quanto finisce nel carrello?`}</h2>
      <div class="analysis-card-value journey-carts-answer" data-carts-answer></div>
      <p class="journey-carts-lead" data-carts-lead></p>
      <div class="journey-carts-cases">
        <p class="journey-choices-label" id="journey-carts-case-label">${t`Chi lavora`}</p>
        <div class="journey-legend" role="group" aria-labelledby="journey-carts-case-label" data-carts-cases>${CASE_IDS.map(
          id => `<button type="button" data-case="${id}" aria-pressed="false">${escapeHtml(caseName(id))}</button>`
        ).join("")}</div>
      </div>
      <div class="journey-carts" data-carts></div>
      <p class="journey-carts-note" data-carts-fuel></p>
      <p class="journey-carts-note" data-carts-method></p>
      <details class="europe-history-details">
        <summary>${t`Apri tutti i valori`}</summary>
        <div class="europe-table-scroll" data-carts-table></div>
      </details>
    </article>

    <article class="analysis-card journey-card" aria-labelledby="journey-history-title">
      <p class="analysis-number">${t`Da quando c’è l’euro · Eurostat`}</p>
      <h2 id="journey-history-title">${t`Oggi un euro costa più lavoro che nel 2002?`}</h2>
      <p class="come-va-note" data-history-lead></p>
      <div class="journey-legend" data-history-legend></div>
      <div class="analysis-echart journey-chart" data-history-chart role="img"></div>
      <p class="analysis-play-hint">${t`Tocca un profilo per metterlo in evidenza, o un anno sul grafico per vederne monete e carrelli nelle schede qui sopra.`}</p>
      <details class="europe-history-details">
        <summary>${t`Apri tutti i valori`}</summary>
        <div class="europe-table-scroll" data-history-table></div>
      </details>
    </article>

    <article class="analysis-card journey-card" aria-labelledby="journey-fuel-title">
      <p class="analysis-number">${t`Al distributore · Bollettino petrolifero della Commissione europea`}</p>
      <h2 id="journey-fuel-title">${t`In un litro di benzina, quante tasse ci sono?`}</h2>
      <p class="come-va-note" data-fuel-lead></p>
      <div class="journey-litre" data-litre></div>
      <div class="journey-legend" data-fuel-legend></div>
      <div class="analysis-echart journey-chart" data-fuel-chart role="img"></div>
      <p class="analysis-play-hint">${t`Tocca un anno per vederne il litro qui sopra.`}</p>
      <details class="europe-history-details">
        <summary>${t`Apri tutti i valori`}</summary>
        <div class="europe-table-scroll" data-fuel-table></div>
      </details>
    </article>

    <article class="analysis-card journey-card" aria-labelledby="journey-savings-title">
      <p class="analysis-number">${t`E se li metti da parte? · Eurostat e ISTAT`}</p>
      <h2 id="journey-savings-title">${t`Che fine hanno fatto 1.000 euro del ${coverage.startYear}?`}</h2>
      <p class="come-va-note" data-savings-lead></p>
      <div class="analysis-card-value come-va-values values-3" data-savings-values></div>
      <div class="journey-legend" data-savings-legend></div>
      <div class="analysis-echart journey-chart" data-savings-chart role="img"></div>
      <div class="journey-rates" data-rates></div>
      <details class="europe-history-details">
        <summary>${t`Apri tutti i valori`}</summary>
        <div class="europe-table-scroll" data-savings-table></div>
      </details>
    </article>

    <section class="journey-method" aria-labelledby="journey-method-title" data-method></section>
  `;

  const coinsNode = part(root, "[data-coins]");
  const captionNode = part(root, "[data-caption]");
  const playButton = mustBe(root.querySelector("[data-play]"), HTMLButtonElement, "[data-play]");
  const yearInput = mustBe(root.querySelector("[data-year-input]"), HTMLInputElement, "[data-year-input]");

  // ---------------------------------------------------------------- grafici
  // ECharts misura il contenitore quando lo inizializza: se il riquadro non ha ancora la sua
  // larghezza (i caratteri che arrivano dopo, la barra di scorrimento) il disegno resta stretto.
  // Un osservatore per ogni grafico lo rimisura, e smette quando il nodo esce dalla pagina.
  const chartOn = (selector: string): EChartsInstance<number> | null => {
    const node = part(root, selector);
    const library = echartsLibrary();
    if (library === null) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
      return null;
    }
    library.getInstanceByDom<number>(node)?.dispose();
    const chart = library.init<number>(node, null, { renderer: "svg" });
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (!node.isConnected) {
          observer.disconnect();
          return;
        }
        if (node.clientWidth !== chart.getWidth() || node.clientHeight !== chart.getHeight()) chart.resize();
      });
      observer.observe(node);
    }
    return chart;
  };
  const historyChart = chartOn("[data-history-chart]");
  const fuelChart = chartOn("[data-fuel-chart]");
  const savingsChart = chartOn("[data-savings-chart]");

  const tooltipBase: EChartsTooltip = {
    trigger: "axis",
    triggerOn: "mousemove|click",
    axisPointer: { type: "line", lineStyle: { color: theme.pointer, width: 1 } },
    backgroundColor: theme.card,
    borderColor: theme.axisLine,
    borderWidth: 1,
    borderRadius: 4,
    padding: [8, 12],
    extraCssText: `box-shadow: ${theme.elevationMedium};`,
    textStyle: { color: theme.ink, fontSize: 12, fontFamily: theme.fontSans },
    confine: true
  };
  const categoryAxis = (years: readonly number[]): EChartsAxis => ({
    type: "category",
    data: years.map(String),
    boundaryGap: true,
    axisLine: { lineStyle: { color: theme.axisLine } },
    axisTick: { show: false },
    axisLabel: { color: theme.axisText, fontFamily: theme.fontMono, fontSize: 12, hideOverlap: true }
  });
  // Gli assi dei valori partono da zero, come in tutto il sito: con un asse che si adatta ai dati
  // un rapporto passato da 2,18 a 2,25 € sembrava un'impennata, e la conclusione la decideva
  // l'asse invece dei numeri.
  const valueAxis = (formatter: (value: number) => string): EChartsAxis => ({
    type: "value",
    min: 0,
    splitNumber: 4,
    axisLabel: { color: theme.axisText, fontFamily: theme.fontMono, fontSize: 12, formatter },
    splitLine: { lineStyle: { color: theme.grid } }
  });
  // Una tacca del tooltip: il pallino del colore della serie e il testo.
  const dot = (color: string): string => `<i class="journey-dot" style="--dot:${color}" aria-hidden="true"></i>`;

  // ---------------------------------------------------------------- il viaggio
  // L'animazione vive dentro il montaggio: il timer si cancella a ogni nuova scelta del lettore.
  const playback: { timer: ReturnType<typeof setTimeout> | undefined; playing: boolean } = { timer: undefined, playing: false };
  const stopPlayback = (): void => {
    clearTimeout(playback.timer);
    playback.timer = undefined;
    playback.playing = false;
    coinsNode.classList.remove("is-playing");
    playButton.textContent = t`Guarda il viaggio`;
  };

  const renderCoins = (value: Journey): void => {
    const coins = allocateCoins(value);
    const cells: string[] = [];
    let index = 0;
    for (const id of STEP_IDS) {
      for (let count = 0; count < coins.counts[id]; count += 1) {
        const extra = index >= 100;
        cells.push(`<span class="journey-coin${extra ? " is-extra" : ""}" data-step="${id}"></span>`);
        index += 1;
      }
    }
    coinsNode.innerHTML = cells.join("");
    coinsNode.setAttribute(
      "aria-label",
      t`${coins.counts.goods} monete su ${coins.total} arrivano nel carrello. ${coins.counts.employer} vanno in contributi del datore di lavoro, ${coins.counts.employee} in contributi a carico tuo, ${coins.counts.incomeTax} in imposte sul reddito e ${coins.counts.consumption} in ${consumptionName}.`
    );
    const extraNote = part(root, "[data-extra-note]");
    extraNote.hidden = coins.extra === 0;
    extraNote.textContent =
      coins.extra > 0
        ? t`Le ${coins.extra} monete tratteggiate in fondo non vengono dallo stipendio: sono assegni per i figli e altri trasferimenti pubblici, e si spendono anche loro.`
        : "";
  };

  const renderAnswer = (value: Journey, choice: Choice): void => {
    part(root, "[data-answer]").innerHTML = `
      <div><span>${t`Lavoro per 1 € nel carrello`}</span><b>${cents(value.labourPerGoods)}</b><small>${t`costo del lavoro per ogni euro di cose comprate, IVA e accise escluse`}</small></div>
      <div><span>${t`Lavoro per 1 € speso alla cassa`}</span><b>${cents(value.labourPerSpent)}</b><small>${t`${caseName(choice.caseId)}, ${choice.year}`}</small></div>`;
  };

  const renderReceipt = (value: Journey, choice: Choice): void => {
    const total = value.labourCost;
    const row = (label: string, amount: string, share: string, step: StepId | null, kind: "total" | "minus" | "plus" | "sum"): string =>
      `<tr class="is-${kind}"${step ? ` data-step="${step}"` : ""}><th scope="row">${step ? `<i class="journey-swatch" aria-hidden="true"></i>` : ""}${escapeHtml(label)}</th><td>${amount}</td><td>${share}</td></tr>`;
    const rows = [
      row(t`Costo del tuo lavoro`, euros(total), per100(total, total), null, "total"),
      row(stepName("employer"), `−${euros(value.employerContributions)}`, per100(value.employerContributions, total), "employer", "minus"),
      row(t`Stipendio lordo`, euros(value.gross), per100(value.gross, total), null, "sum"),
      row(stepName("employee"), `−${euros(value.employeeContributions)}`, per100(value.employeeContributions, total), "employee", "minus"),
      row(stepName("incomeTax"), `−${euros(value.incomeTax)}`, per100(value.incomeTax, total), "incomeTax", "minus"),
      ...(value.familyAllowances > 0
        ? [row(t`Assegni per i figli`, `+${euros(value.familyAllowances)}`, per100(value.familyAllowances, total), null, "plus")]
        : []),
      ...(value.otherTransfers >= 0.5
        ? [row(t`Altri trasferimenti*`, `+${euros(value.otherTransfers)}`, per100(value.otherTransfers, total), null, "plus")]
        : []),
      row(t`Netto in busta paga`, euros(value.net), per100(value.net, total), null, "sum"),
      row(`${stepName("consumption")}*`, `−${euros(value.consumptionTaxes)}`, per100(value.consumptionTaxes, total), "consumption", "minus"),
      row(stepName("goods"), euros(value.goods), per100(value.goods, total), "goods", "sum")
    ];
    const notes = [
      value.otherTransfers >= 0.5
        ? t`* Altri trasferimenti: la parte del netto pubblicato che Eurostat non attribuisce a imposte, contributi o assegni per i figli.`
        : "",
      t`* IVA e accise: stima del portale, il ${percent(value.consumptionShare)} della spesa, cioè il gettito di IVA e accise diviso i consumi delle famiglie nel ${choice.year}.`
    ].filter(Boolean);
    part(root, "[data-receipt]").innerHTML = `
      <table class="journey-receipt">
        <caption>${t`Lo scontrino del tuo euro: ${caseName(choice.caseId).toLowerCase()}, ${choice.year}, euro l’anno`}</caption>
        <thead><tr><th scope="col">${t`Voce`}</th><th scope="col">${t`Euro l’anno`}</th><th scope="col">${t`Su 100 €`}</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
      ${notes.map(note => `<p class="journey-receipt-note">${escapeHtml(note)}</p>`).join("")}`;
  };

  const renderCalendar = (value: Journey, choice: Choice): void => {
    const day = freedomDay(choice.year, value.netTaxShare);
    const date = dayMonth.format(new Date(Date.UTC(choice.year, day.month, day.day)));
    const months = Array.from({ length: 12 }, (_, month) => `<span>${escapeHtml(monthShort.format(new Date(Date.UTC(2021, month, 1))))}</span>`).join("");
    const width = ((day.dayOfYear / day.daysInYear) * 100).toFixed(2);
    part(root, "[data-calendar]").innerHTML = `
      <p class="journey-calendar-title">${t`Il giorno di liberazione`}: <b>${escapeHtml(date)}</b></p>
      <div class="journey-calendar-bar" role="img" aria-label="${t`Dal 1° gennaio al ${date} per contributi e tasse, poi per te`}" style="--free:${width}%">
        <span class="journey-calendar-taxes"></span><span class="journey-calendar-you"></span>
        <span class="journey-calendar-mark"></span>
      </div>
      <div class="journey-calendar-months" aria-hidden="true">${months}</div>
      <p class="journey-calendar-key" aria-hidden="true"><span class="is-taxes"><i></i>${t`Contributi e tasse`}</span><span class="is-you"><i></i>${t`Per te`}</span></p>
      <p class="journey-calendar-note">${t`Se contributi e tasse si pagassero per primi, chi ha questo profilo lavorerebbe per loro dal 1° gennaio al ${date}: il ${percent(value.netTaxShare)} del costo del suo lavoro, al netto di assegni e trasferimenti ricevuti. È un modo di leggere la stessa quota, calcolato dal portale; i contributi finanziano anche la pensione di chi li versa.`}</p>`;
  };

  const renderYearControls = (choice: Choice): void => {
    yearInput.value = String(choice.year);
    yearInput.setAttribute("aria-valuetext", String(choice.year));
    part(root, "[data-year-output]").textContent = String(choice.year);
    root.querySelectorAll("button[data-year-step]").forEach(node => {
      const button = mustBe(node, HTMLButtonElement, "button[data-year-step]");
      const step = Number(button.dataset["yearStep"]);
      button.disabled = step < 0 ? choice.year <= coverage.startYear : choice.year >= coverage.latestYear;
    });
    part(root, "[data-year-note]").textContent =
      coverage.breakYear !== null && choice.year >= coverage.breakYear
        ? t`Dal ${coverage.breakYear} i redditi sono stimati dal Centro comune di ricerca della Commissione europea e non più dall’OCSE: il salario medio è ricalcolato, e il confronto con gli anni prima va letto con cautela.`
        : "";
  };

  // I bottoni «Chi lavora» della prima scheda e quelli dei carrelli sono lo stesso comando: nascono
  // una volta e qui cambia solo aria-pressed, così il fuoco resta sul bottone appena premuto.
  const renderChips = (choice: Choice): void => {
    root.querySelectorAll("button[data-case]").forEach(node => {
      node.setAttribute("aria-pressed", String(mustBe(node, HTMLElement, "button[data-case]").dataset["case"] === choice.caseId));
    });
  };

  // Un litro di benzina di un anno: serve ai carrelli e alla scheda del distributore.
  const fuelYears = snapshot.fuel.years;
  const litreFor = (row: EuroJourneyFuelYear): LitreBreakdown => litreBreakdown(row.petrol, averageRateInYear(snapshot.rates.vatStandard, row.year));

  // ---------------------------------------------------------------- cinque carrelli
  // La stessa busta paga spesa in cinque modi, sulla stessa scala di 100 euro di costo del lavoro:
  // contributi e imposte sono uguali in ogni riga, cambia solo quanto del netto si prendono IVA e
  // accise. Le barre sono HTML come il litro di benzina, e nessun colore sta qui: le tinte sono le
  // --journey-* del foglio di stile. Un paniere senza il dato dell'anno lo dice, non vale zero.
  const renderCarts = (choice: Choice): void => {
    const comparison = basketComparison(snapshot, choice.caseId, choice.year);
    const { carts, withheld } = comparison;
    const fullest = must(carts[0], "carrello più pieno");
    const emptiest = must(carts.at(-1), "carrello più vuoto");
    const average = must(
      carts.find(cart => cart.basket === "average"),
      "carrello della spesa media"
    );
    // Sotto il mezzo centesimo su 100 euro la differenza è arrotondamento della fonte.
    const hasTransfers = comparison.transfers >= 0.005;
    const withheldName = hasTransfers ? t`Contributi e imposte, al netto dei trasferimenti` : t`Contributi e imposte`;
    part(root, "[data-carts-answer]").innerHTML = `
      <div><span>${t`Nel carrello, secondo che cosa compri`}</span><b>${twoDecimals.format(emptiest.goods)}–${twoDecimals.format(fullest.goods)} €</b><small>${t`su 100 € di costo del lavoro: ${caseName(choice.caseId).toLowerCase()}, ${choice.year}`}</small></div>`;
    part(root, "[data-carts-lead]").textContent =
      `${t`Si va da ${cents(emptiest.goods)} di ${basketName(emptiest.basket).toLowerCase()} a ${cents(fullest.goods)} di ${basketName(fullest.basket).toLowerCase()}.`} ${
        hasTransfers
          ? t`Cambia solo l’ultimo passo, IVA e accise: contributi e imposte, al netto dei trasferimenti ricevuti, sono gli stessi ${cents(withheld)} in tutti i carrelli.`
          : t`Cambia solo l’ultimo passo, IVA e accise: contributi e imposte sono gli stessi ${cents(withheld)} in tutti i carrelli.`
      }`;
    // Nome, valore e barra sono tre celle della griglia: sul telefono il nome e il valore stanno
    // sopra la barra, da 992px in fila sulla stessa riga.
    const head = (basket: BasketId, value: string): string =>
      `<p class="journey-cart-name"><b>${escapeHtml(basketName(basket))}</b> <small>${escapeHtml(basketDetail(basket, choice.year))}</small></p><b class="journey-cart-value">${value}</b>`;
    const rows = [
      ...carts.map(
        cart => `<li class="journey-cart">${head(cart.basket, cents(cart.goods))}<div class="journey-cart-bar" aria-hidden="true">
          <span class="is-goods" style="flex-grow:${cart.goods.toFixed(4)}"></span><span class="is-consumption" style="flex-grow:${cart.consumptionTaxes.toFixed(4)}"></span><span class="is-withheld" style="flex-grow:${withheld.toFixed(4)}"></span>
        </div></li>`
      ),
      ...comparison.missing.map(
        basket =>
          `<li class="journey-cart is-missing">${head(basket, t`n.d.`)}<p class="journey-cart-missing">${
            basket === "fuel"
              ? t`I prezzi della benzina con e senza tasse partono dal ${basketStartYear(snapshot, basket)}.`
              : t`Per il ${choice.year} il dato non c’è.`
          }</p></li>`
      )
    ];
    part(root, "[data-carts]").innerHTML = `
      <p class="journey-carts-key" aria-hidden="true"><span class="is-goods"><i></i>${t`Nel carrello`}</span><span class="is-consumption"><i></i>${t`IVA e accise`}</span><span class="is-withheld"><i></i>${escapeHtml(withheldName)}</span></p>
      <div class="journey-carts-scale" aria-hidden="true"><span>${euros(0)}</span><span>${euros(50)}</span><span>${euros(100)}</span></div>
      <ul class="journey-carts-rows" aria-label="${t`Euro che arrivano nel carrello su 100 € di costo del lavoro`}">${rows.join("")}</ul>`;
    const fuelRow = fuelYears.find(item => item.year === choice.year);
    const fuelNote = part(root, "[data-carts-fuel]");
    fuelNote.hidden = fuelRow === undefined;
    if (fuelRow === undefined) {
      fuelNote.textContent = "";
    } else {
      const litre = litreFor(fuelRow);
      fuelNote.innerHTML = `${escapeHtml(
        t`Perché la benzina? Nel ${choice.year} in un litro da ${perLitre(litre.price)} c’erano ${perLitre(litre.taxes)} di tasse, il ${percent(litre.taxShare)} del prezzo, e una parte dell’IVA si paga sull’accisa.`
      )} <a href="#journey-fuel-title">${t`Vai al litro di benzina`} ↓</a>`;
    }
    part(root, "[data-carts-method]").textContent =
      t`Ogni carrello è un calcolo del portale: come se tutto il netto andasse in quel tipo di spesa. La spesa media usa la stima di IVA e accise del portale, il ${percent(average.taxShare)} della spesa nel ${choice.year}; la benzina il prezzo medio dell’anno con e senza tasse; gli altri carrelli la sola IVA di legge. L’anno si cambia con il cursore qui sopra.`;
    const tableRows = [
      ...carts.map(
        cart =>
          `<tr><th scope="row">${escapeHtml(basketName(cart.basket))}</th><td>${percent(cart.taxShare)}</td><td>${cents(cart.goods)}</td><td>${cents(cart.consumptionTaxes)}</td><td>${cents(cart.labourPerGoods)}</td></tr>`
      ),
      ...comparison.missing.map(basket => `<tr><th scope="row">${escapeHtml(basketName(basket))}</th><td colspan="4">${t`n.d.`}</td></tr>`)
    ];
    part(root, "[data-carts-table]").innerHTML = `
      <table class="europe-table">
        <caption>${t`Su 100 € di costo del lavoro: ${caseName(choice.caseId).toLowerCase()}, ${choice.year}. Calcolo del portale su dati Eurostat e del Bollettino petrolifero della Commissione europea.`}</caption>
        <thead><tr><th scope="col">${t`Carrello`}</th><th scope="col">${t`Tasse sul prezzo`}</th><th scope="col">${t`Nel carrello`}</th><th scope="col">${t`IVA e accise`}</th><th scope="col">${t`Lavoro per 1 €`}</th></tr></thead>
        <tbody>${tableRows.join("")}</tbody>
      </table>`;
  };

  // ---------------------------------------------------------------- da quando c'è l'euro
  const years = snapshot.cases[0]?.years.map(row => row.year) ?? [];
  const renderHistory = (choice: Choice): void => {
    const series = (id: EuroJourneyCaseId): readonly (number | null)[] => years.map(year => journey(snapshot, id, COINS_BASKET, year)?.labourPerGoods ?? null);
    const selected = series(choice.caseId);
    const first = selected[0] ?? null;
    const last = selected.at(-1) ?? null;
    const lead = part(root, "[data-history-lead]");
    if (first !== null && last !== null) {
      const firstYear = must(years[0], "primo anno");
      const lastYear = must(years.at(-1), "ultimo anno");
      const others = CASE_IDS.filter(id => id !== choice.caseId).map(id => {
        const line = series(id);
        return t`${caseName(id).toLowerCase()} da ${cents(line[0] ?? 0)} a ${cents(line.at(-1) ?? 0)}`;
      });
      lead.textContent = `${
        last > first
          ? t`${caseName(choice.caseId)}: per 1 euro nel carrello (${basketName(COINS_BASKET).toLowerCase()}) servivano ${cents(first)} di lavoro nel ${firstYear}, ne servono ${cents(last)} nel ${lastYear}.`
          : t`${caseName(choice.caseId)}: per 1 euro nel carrello (${basketName(COINS_BASKET).toLowerCase()}) servivano ${cents(first)} di lavoro nel ${firstYear}, ne bastano ${cents(last)} nel ${lastYear}.`
      } ${t`Negli altri profili: ${others.join("; ")}.`}`;
    }
    // La legenda è fatta di bottoni: toccare un profilo lo mette in evidenza in tutta la pagina,
    // come i bottoni «Chi lavora» della prima scheda.
    part(root, "[data-history-legend]").innerHTML = CASE_IDS.map(
      id => `<button type="button" data-case="${id}" aria-pressed="${id === choice.caseId}"><i aria-hidden="true"></i>${escapeHtml(caseName(id))}</button>`
    ).join("");
    const chartNode = part(root, "[data-history-chart]");
    chartNode.setAttribute("aria-label", lead.textContent);
    if (historyChart) {
      const selectedIndex = years.indexOf(choice.year);
      historyChart.setOption(
        {
          animation: false,
          grid: { left: 8, right: 64, top: 16, bottom: 8, containLabel: true },
          tooltip: {
            ...tooltipBase,
            formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
              const index = params[0]?.dataIndex ?? 0;
              const year = years[index] ?? 0;
              return `<b>${year}</b><br>${CASE_IDS.map(id => {
                const value = series(id)[index];
                return `${dot(id === choice.caseId ? theme.primary : theme.aggregateGrey)}${escapeHtml(caseName(id))}: <b>${value === null || value === undefined ? t`n.d.` : cents(value)}</b>`;
              }).join("<br>")}`;
            }
          },
          xAxis: categoryAxis(years),
          yAxis: valueAxis(value => twoDecimals.format(value)),
          series: CASE_IDS.map((id): EChartsSeries => ({
            id,
            name: caseName(id),
            type: "line",
            z: id === choice.caseId ? 3 : 2,
            showSymbol: false,
            symbol: "circle",
            symbolSize: 8,
            data: [...series(id)],
            // Il nome del profilo scritto in fondo alla linea: tre linee grigie senza nome non si
            // distinguono, e la legenda sta lontana dalla fine del grafico. Il testo resta
            // inchiostro anche per il profilo scelto: il colore della serie sta nella linea.
            endLabel: {
              show: true,
              distance: 6,
              formatter: shortCaseName(id),
              color: id === choice.caseId ? theme.ink : theme.muted,
              fontSize: 12,
              fontWeight: id === choice.caseId ? 700 : 400,
              fontFamily: theme.fontSans
            },
            // Gli spessori dell'Italia fra gli altri paesi (/europa, /crescita): 4 contro 1,75.
            lineStyle: { color: id === choice.caseId ? theme.primary : theme.aggregateGrey, width: id === choice.caseId ? 4 : 1.75 },
            itemStyle: { color: id === choice.caseId ? theme.primary : theme.aggregateGrey },
            ...(id === choice.caseId
              ? {
                  markLine: {
                    silent: true,
                    symbol: "none",
                    data: [
                      ...(selectedIndex >= 0
                        ? [{ xAxis: selectedIndex, lineStyle: { color: theme.selected, width: 1.5, type: "solid" }, label: { show: false } }]
                        : []),
                      ...(coverage.breakYear !== null && years.includes(coverage.breakYear)
                        ? [
                            {
                              xAxis: years.indexOf(coverage.breakYear),
                              lineStyle: { color: theme.axisLine, width: 1, type: "dashed" },
                              label: { show: true, position: "insideEndTop", color: theme.muted, fontSize: 12, formatter: t`nuovo modello` }
                            }
                          ]
                        : [])
                    ]
                  }
                }
              : {})
          }))
        },
        { notMerge: true }
      );
    }
    part(root, "[data-history-table]").innerHTML = `
      <table class="europe-table">
        <caption>${t`Euro di costo del lavoro per 1 euro nel carrello (${basketName(COINS_BASKET).toLowerCase()}). Calcolo del portale su dati Eurostat.`}</caption>
        <thead><tr><th scope="col">${t`Anno`}</th>${CASE_IDS.map(id => `<th scope="col"${id === choice.caseId ? ' class="is-italy"' : ""}>${escapeHtml(caseName(id))}</th>`).join("")}</tr></thead>
        <tbody>${[...years]
          .reverse()
          .map(
            year =>
              `<tr${year === choice.year ? ' class="is-highlight"' : ""}><th scope="row">${year}${coverage.breakYear === year ? " (b)" : ""}</th>${CASE_IDS.map(
                id => {
                  const value = journey(snapshot, id, COINS_BASKET, year);
                  return `<td${id === choice.caseId ? ' class="is-italy"' : ""}>${value ? cents(value.labourPerGoods) : t`n.d.`}</td>`;
                }
              ).join("")}</tr>`
          )
          .join("")}</tbody>
      </table>`;
  };

  // ---------------------------------------------------------------- un litro di benzina
  const renderFuel = (choice: Choice): void => {
    const row = fuelYears.find(item => item.year === choice.year) ?? must(fuelYears.at(-1), "ultimo anno dei carburanti");
    const litre = litreFor(row);
    const latest = snapshot.fuel.latest;
    const latestVat = rateOn(snapshot.rates.vatStandard, latest.date) ?? 22;
    const now = litreBreakdown(latest.petrol, latestVat);
    part(root, "[data-fuel-lead]").textContent =
      t`Nel ${row.year} un litro di benzina costava in media ${perLitre(litre.price)}: ${perLitre(litre.product)} di prodotto e distribuzione, ${perLitre(litre.excise)} di accisa e ${perLitre(litre.vatOnProduct + litre.vatOnExcise)} di IVA. Le tasse erano il ${percent(litre.taxShare)} del prezzo, e ${perLitre(litre.vatOnExcise)} di IVA si pagavano sull’accisa: una tassa sulla tassa. Nella settimana del ${longDate(latest.date)} il litro costava ${perLitre(now.price)}, di cui ${perLitre(now.taxes)} di tasse.`;
    const segments: readonly (readonly [string, number, string])[] = [
      ["product", litre.product, t`Prodotto e distribuzione`],
      ["excise", litre.excise, t`Accisa`],
      ["vat", litre.vatOnProduct, t`IVA sul prodotto`],
      ["vat-excise", litre.vatOnExcise, t`IVA sull’accisa`]
    ];
    part(root, "[data-litre]").innerHTML = `
      <p class="journey-litre-title">${t`Tasse in un litro nel ${row.year}`}: <b>${perLitre(litre.taxes)}</b> ${t`su ${perLitre(litre.price)}`}</p>
      <div class="journey-litre-bar" role="img" aria-label="${escapeHtml(segments.map(([, value, label]) => `${label} ${perLitre(value)}`).join(", "))}">
        ${segments.map(([id, value]) => `<span class="journey-litre-${id}" style="flex-grow:${value.toFixed(4)}"></span>`).join("")}
      </div>
      <ul class="journey-litre-parts">${segments
        .map(
          ([id, value, label]) =>
            `<li class="journey-litre-key-${id}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span><b>${perLitre(value)}</b></li>`
        )
        .join("")}</ul>`;
    part(root, "[data-fuel-legend]").innerHTML =
      `<span class="is-product"><i aria-hidden="true"></i>${t`Prodotto e distribuzione`}</span><span class="is-taxes"><i aria-hidden="true"></i>${t`Accisa e IVA`}</span>`;
    const fuelNode = part(root, "[data-fuel-chart]");
    fuelNode.setAttribute("aria-label", t`Prezzo medio di un litro di benzina e tasse, anno per anno dal ${must(fuelYears[0], "primo anno").year}`);
    if (fuelChart) {
      const litres = fuelYears.map(litreFor);
      fuelChart.setOption(
        {
          animation: false,
          grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
          tooltip: {
            ...tooltipBase,
            formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
              const index = params[0]?.dataIndex ?? 0;
              const item = litres[index];
              const year = fuelYears[index]?.year ?? 0;
              if (item === undefined) return "";
              return `<b>${year}</b><br>${t`Prezzo`}: <b>${perLitre(item.price)}</b><br>${dot(theme.journey.goods)}${t`Prodotto e distribuzione`}: ${perLitre(item.product)}<br>${dot(theme.journey.consumption)}${t`Accisa e IVA`}: ${perLitre(item.taxes)} (${percent(item.taxShare)})`;
            }
          },
          xAxis: categoryAxis(fuelYears.map(item => item.year)),
          yAxis: valueAxis(value => twoDecimals.format(value)),
          series: [
            {
              id: "product",
              name: t`Prodotto e distribuzione`,
              type: "bar",
              stack: "litre",
              barMaxWidth: 22,
              data: litres.map((item, index) => ({
                value: item.product,
                itemStyle: {
                  color: theme.journey.goods,
                  borderColor: fuelYears[index]?.year === row.year ? theme.selected : theme.card,
                  borderWidth: fuelYears[index]?.year === row.year ? 2 : 1
                }
              }))
            },
            {
              id: "taxes",
              name: t`Accisa e IVA`,
              type: "bar",
              stack: "litre",
              barMaxWidth: 22,
              data: litres.map((item, index) => ({
                value: item.taxes,
                itemStyle: {
                  color: theme.journey.consumption,
                  borderColor: fuelYears[index]?.year === row.year ? theme.selected : theme.card,
                  borderWidth: fuelYears[index]?.year === row.year ? 2 : 1,
                  // La barra del sito: quadrata sullo zero, con la punta arrotondata di 4px.
                  borderRadius: [4, 4, 0, 0]
                }
              }))
            }
          ]
        },
        { notMerge: true }
      );
    }
    part(root, "[data-fuel-table]").innerHTML = `
      <table class="europe-table">
        <caption>${t`Benzina, media delle settimane dell’anno, euro al litro. Accisa e IVA sull’accisa sono calcoli del portale.`}</caption>
        <thead><tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Prezzo`}</th><th scope="col">${t`Senza tasse`}</th><th scope="col">${t`Accisa`}</th><th scope="col">${t`IVA`}</th><th scope="col">${t`Tasse sul prezzo`}</th></tr></thead>
        <tbody>${[...fuelYears]
          .reverse()
          .map(item => {
            const value = litreFor(item);
            return `<tr${item.year === row.year ? ' class="is-highlight"' : ""}><th scope="row">${item.year}</th><td>${perLitre(value.price)}</td><td>${perLitre(value.product)}</td><td>${perLitre(value.excise)}</td><td>${perLitre(value.vatOnProduct + value.vatOnExcise)}</td><td>${percent(value.taxShare)}</td></tr>`;
          })
          .join("")}</tbody>
      </table>`;
  };

  // ---------------------------------------------------------------- il risparmio
  const renderSavings = (): void => {
    const lead = part(root, "[data-savings-lead]");
    if (inflation === null) {
      lead.textContent = t`L’indice dei prezzi ISTAT non è disponibile in questo momento: la scheda del risparmio non si può calcolare. Riprova ricaricando la pagina.`;
      return;
    }
    const path = savingsPath(snapshot.bondYields, inflation, snapshot.rates.governmentBonds, coverage.startYear, SAVED_AMOUNT);
    const last = must(path.at(-1), "ultimo anno del risparmio");
    const bondTax = rateOn(snapshot.rates.governmentBonds, `${last.year}-12-31`) ?? 0;
    const realMattress = (SAVED_AMOUNT * SAVED_AMOUNT) / last.needed;
    const taxesPaid = last.bondGross - last.bondNet;
    const realGain = last.bondGross - last.needed;
    const lostYears = path.filter(
      point => point.yieldRate !== null && point.inflationRate !== null && point.yieldRate * (1 - bondTax / 100) < point.inflationRate
    );
    lead.textContent =
      `${t`Chi nel ${coverage.startYear} ha messo 1.000 euro sotto il materasso ha ancora 1.000 euro, ma per comprare le stesse cose nel ${last.year} ne servono ${euros(last.needed)}: il suo euro vale ${cents(realMattress / SAVED_AMOUNT)} di allora. Investiti ogni anno in BTP decennali, al rendimento medio dell’anno, sarebbero diventati ${euros(last.bondGross)}; le tasse sugli interessi (${rate(bondTax)}) li portano a ${euros(last.bondNet)}.`} ${
        realGain > 0
          ? t`Le tasse si pagano sugli interessi interi, anche sulla parte che serve solo a stare dietro ai prezzi: ${euros(taxesPaid)} di tasse su ${euros(realGain)} di guadagno vero.`
          : ""
      } ${lostYears.length > 0 ? t`In ${lostYears.length} anni su ${path.length - 1} il BTP, tolte le tasse, ha reso meno dell’inflazione: le tasse si sono pagate lo stesso.` : ""}`.trim();
    part(root, "[data-savings-values]").innerHTML = `
      <div><span>${t`Sotto il materasso`}</span><b>${euros(realMattress)}</b><small>${t`di potere d’acquisto del ${coverage.startYear}, nel ${last.year}`}</small></div>
      <div><span>${t`In BTP, dopo le tasse`}</span><b>${euros(last.bondNet)}</b><small>${t`contro ${euros(last.needed)} per stare dietro ai prezzi`}</small></div>
      <div><span>${t`Tasse sugli interessi`}</span><b>${euros(taxesPaid)}</b><small>${t`in ${path.length - 1} anni, al ${rate(bondTax)}`}</small></div>`;
    // Le quattro linee: la soglia dei prezzi (inchiostro, tratteggiata), il BTP senza tasse (il
    // gradino chiaro del primario, --primary-mid, che theme.ts chiama stack3), il BTP dopo le
    // tasse (il primario, la linea della risposta) e i soldi fermi (il grigio degli aggregati).
    // La grammatica dei grafici del sito: pieno per ciò che si osserva, tratteggiato per ciò che
    // non è un'osservazione ordinaria (una soglia, un'ipotesi); niente puntinato. La linea della
    // risposta è la sola a 2,5 px, le altre stanno a 1,75.
    const lines: readonly (readonly [SavingsLine, string, string, string])[] = [
      ["needed", t`Quanto serve per comprare le stesse cose`, theme.ink, "dashed"],
      ["bondGross", t`BTP se non ci fossero tasse`, theme.stack3, "dashed"],
      ["bondNet", t`BTP dopo le tasse`, theme.primary, "solid"],
      ["mattress", t`Sotto il materasso`, theme.aggregateGrey, "solid"]
    ];
    part(root, "[data-savings-legend]").innerHTML = lines
      .map(([key, label]) => `<span class="is-${key}"><i aria-hidden="true"></i>${escapeHtml(label)}</span>`)
      .join("");
    const chartNode = part(root, "[data-savings-chart]");
    chartNode.setAttribute("aria-label", lead.textContent);
    if (savingsChart) {
      savingsChart.setOption(
        {
          animation: false,
          grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
          tooltip: {
            ...tooltipBase,
            formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
              const point = path[params[0]?.dataIndex ?? 0];
              if (point === undefined) return "";
              return `<b>${point.year}</b><br>${lines.map(([key, label, color]) => `${dot(color)}${escapeHtml(label)}: <b>${euros(point[key])}</b>`).join("<br>")}`;
            }
          },
          xAxis: categoryAxis(path.map(point => point.year)),
          yAxis: valueAxis(value => integer.format(value)),
          series: lines.map(([key, label, color, type]): EChartsSeries => ({
            id: key,
            name: label,
            type: "line",
            showSymbol: false,
            data: path.map(point => point[key]),
            lineStyle: { color, width: key === "bondNet" ? 2.5 : 1.75, type },
            itemStyle: { color }
          }))
        },
        { notMerge: true }
      );
    }
    const rates = snapshot.rates;
    part(root, "[data-rates]").innerHTML = `
      <h3>${t`Le aliquote sui risparmi`}</h3>
      <ul>
        <li><b>${t`Titoli di Stato (BTP e BOT)`}</b>: ${rates.governmentBonds.map(entry => `${rate(entry.rate)} (${escapeHtml(since(entry.since))})`).join(", ")}</li>
        <li><b>${t`Conti deposito, obbligazioni di banche e imprese, azioni e fondi`}</b>: ${rates.otherInvestments.map(entry => `${rate(entry.rate)} ${t`dal`} ${escapeHtml(since(entry.since))}`).join(", ")}. ${t`Prima del 2012 le aliquote cambiavano da prodotto a prodotto.`}</li>
        <li><b>${t`Imposta di bollo sugli investimenti`}</b>: ${rates.stampDuty.map(entry => `${rate(entry.rate)} ${t`l’anno dal`} ${escapeHtml(since(entry.since))}`).join(", ")}. ${t`Lo scenario non la conta: con il bollo il risultato sarebbe un po’ più basso.`}</li>
      </ul>`;
    part(root, "[data-savings-table]").innerHTML = `
      <table class="europe-table">
        <caption>${t`1.000 euro del ${coverage.startYear}, euro correnti. Rendimento: BTP decennale, media dell’anno (Eurostat). Inflazione: ISTAT, indice NIC. Scenario calcolato dal portale.`}</caption>
        <thead><tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Rendimento`}</th><th scope="col">${t`Inflazione`}</th><th scope="col">${t`Stesse cose`}</th><th scope="col">${t`BTP netto`}</th><th scope="col">${t`BTP lordo`}</th></tr></thead>
        <tbody>${[...path]
          .reverse()
          .map(
            point =>
              `<tr><th scope="row">${point.year}</th><td>${point.yieldRate === null ? "–" : `${twoDecimals.format(point.yieldRate)}%`}</td><td>${point.inflationRate === null ? "–" : `${oneDecimal.format(point.inflationRate)}%`}</td><td>${euros(point.needed)}</td><td>${euros(point.bondNet)}</td><td>${euros(point.bondGross)}</td></tr>`
          )
          .join("")}</tbody>
      </table>`;
  };

  // ---------------------------------------------------------------- fonte e metodo
  const renderMethod = (): void => {
    const dataset = (id: string): string => {
      const found = snapshot.source.datasets.find(item => item.id === id);
      return found ? `<a href="${escapeHtml(found.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(found.code)} ↗</a>` : "";
    };
    const retrieved = longDate(snapshot.source.retrievedAt);
    part(root, "[data-method]").innerHTML = `
      <p class="eyebrow"><span></span> ${t`Fonte e metodo`}</p>
      <h2 id="journey-method-title">${t`Che cosa è fonte e che cosa è calcolo`}</h2>
      <div class="journey-method-grid">
        <div>
          <h3>${t`Dal costo del lavoro al netto`}</h3>
          <p>${t`Costo del lavoro, stipendio lordo, contributi a carico del lavoratore, imposte sul reddito, assegni familiari e netto sono di Eurostat (${dataset("earnings")}): il modello fiscale con cui la Commissione europea confronta i paesi, per quattro casi tipo. Il salario medio è quello lordo di chi lavora a tempo pieno nell’industria e nei servizi di mercato: ${euros(earningsFor(findCase(snapshot, "average"), coverage.latestYear).gross)} l’anno nel ${coverage.latestYear}. I contributi del datore sono la differenza fra costo del lavoro e lordo. Fino al 2023 le stime sono dell’OCSE, dal 2024 del Centro comune di ricerca della Commissione (EUROMOD): Eurostat segnala il ${coverage.breakYear ?? 2024} come interruzione di serie. Verifica: il cuneo fiscale ricalcolato dal portale coincide con quello pubblicato da Eurostat (${dataset("taxWedge")}).`}</p>
        </div>
        <div>
          <h3>${t`Dal netto al carrello`}</h3>
          <p>${t`La spesa media usa il gettito di IVA e di accise e imposte di consumo di tutte le amministrazioni pubbliche (${dataset("taxes")}) diviso la spesa per consumi finali delle famiglie (${dataset("consumption")}): è una stima del portale, un po’ per eccesso perché parte di IVA e accise la pagano imprese ed enti pubblici, un po’ per difetto perché altre imposte sui consumi restano fuori. Per la benzina il portale usa i prezzi settimanali con e senza tasse del Bollettino petrolifero della Commissione europea, in media sull’anno; l’accisa è la differenza fra prezzo senza IVA e prezzo senza tasse. Per gli altri panieri conta solo l’IVA, alle aliquote di legge.`}</p>
        </div>
        <div>
          <h3>${t`Il risparmio`}</h3>
          <p>${t`Lo scenario dei 1.000 euro è un calcolo del portale: ogni anno la somma rende il rendimento medio del BTP decennale di quell’anno (${dataset("bondYield")}), meno le tasse sugli interessi dei titoli di Stato; il prezzo delle stesse cose segue l’indice ISTAT dei prezzi al consumo (NIC). Il livello dei prezzi del 2002 è ricavato dalla variazione del 2003 pubblicata da ISTAT. Non conta il bollo, le commissioni né le variazioni di prezzo dei titoli.`}</p>
        </div>
        <div>
          <h3>${t`Le aliquote di legge`}</h3>
          <p>${t`IVA, tasse sui redditi finanziari e bollo sono parametri curati a mano, con la norma accanto a ciascuno:`}</p>
          <ul class="journey-laws">${[
            ...snapshot.rates.vatStandard.map(entry => t`IVA ordinaria ${rate(entry.rate)} (${since(entry.since)}): ${entry.reference}`),
            ...snapshot.rates.vatReduced.map(entry => t`IVA ridotta ${rate(entry.rate)}: ${entry.reference}`),
            ...snapshot.rates.vatSuperReduced.map(entry => t`IVA minima ${rate(entry.rate)}: ${entry.reference}`),
            ...snapshot.rates.governmentBonds.map(entry => t`Titoli di Stato ${rate(entry.rate)}: ${entry.reference}`),
            ...snapshot.rates.otherInvestments.map(entry => t`Altri redditi finanziari ${rate(entry.rate)} (${since(entry.since)}): ${entry.reference}`),
            ...snapshot.rates.stampDuty.map(entry => t`Bollo ${rate(entry.rate)} (${since(entry.since)}): ${entry.reference}`)
          ]
            .map(item => `<li>${escapeHtml(item)}</li>`)
            .join("")}</ul>
        </div>
      </div>
      <div class="tax-sources">
        <strong>${t`Eurostat · Commissione europea · ISTAT`}</strong>
        <p>${t`Dati acquisiti il ${retrieved}; Bollettino petrolifero aggiornato alla settimana del ${longDate(snapshot.source.oilBulletin.latestWeek)}. Non sono dati BDAP: sono fonti esterne dichiarate.`}</p>
        <a href="${escapeHtml(snapshot.source.oilBulletin.pageUrl)}" target="_blank" rel="noreferrer">${t`Bollettino petrolifero settimanale`} ↗</a>
        <a href="/data/euro-journey.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
      </div>`;
  };

  // ---------------------------------------------------------------- disegno e scelte
  const render = (): void => {
    const choice = readChoice(root, snapshot);
    writeChoice(root, choice);
    stopPlayback();
    renderChips(choice);
    renderYearControls(choice);
    const value = journey(snapshot, choice.caseId, COINS_BASKET, choice.year);
    if (value !== null) {
      renderCoins(value);
      renderAnswer(value, choice);
      renderReceipt(value, choice);
      renderCalendar(value, choice);
      const goods = stepAmounts(value).goods;
      captionNode.textContent = t`Su 100 euro di costo del lavoro, ${per100(goods, value.labourCost)} arrivano nel carrello.`;
    }
    renderCarts(choice);
    renderHistory(choice);
    renderFuel(choice);
  };

  const choose = (update: Partial<Choice>): void => {
    writeChoice(root, { ...readChoice(root, snapshot), ...update });
    render();
  };

  // Il viaggio a tappe: all'inizio tutte le monete sono del lavoro, poi ogni destinazione si
  // prende le sue, nell'ordine in cui succede. Chi ha chiesto meno movimento vede subito la fine.
  const play = (): void => {
    const choice = readChoice(root, snapshot);
    const value = journey(snapshot, choice.caseId, COINS_BASKET, choice.year);
    if (value === null) return;
    if (playback.playing) {
      stopPlayback();
      render();
      return;
    }
    const coins = allocateCoins(value);
    const captions: Readonly<Record<StepId, string>> = {
      employer: t`${coins.counts.employer} monete vanno all’INPS: sono i contributi che versa il datore di lavoro.`,
      employee: t`${coins.counts.employee} vanno all’INPS dalla tua busta paga: i contributi a carico tuo.`,
      incomeTax: t`${coins.counts.incomeTax} sono imposte sul reddito.`,
      consumption: t`Quando spendi, ${coins.counts.consumption} finiscono in ${consumptionName}.`,
      goods: t`Restano ${coins.counts.goods} monete di cose nel carrello.`
    };
    if (reducedMotion()) {
      captionNode.textContent = STEP_IDS.map(id => captions[id]).join(" ");
      return;
    }
    playback.playing = true;
    playButton.textContent = t`Ferma`;
    coinsNode.classList.add("is-playing");
    const nodes = [...coinsNode.querySelectorAll(".journey-coin")];
    nodes.forEach(node => {
      node.classList.remove("is-revealed");
    });
    captionNode.textContent = t`All’inizio le monete sono tutte tue: è quello che il tuo lavoro costa al datore.`;
    const reveal = (stage: number): void => {
      const id = STEP_IDS[stage];
      if (id === undefined) {
        stopPlayback();
        return;
      }
      nodes.forEach(node => {
        if (node instanceof HTMLElement && node.dataset["step"] === id) node.classList.add("is-revealed");
      });
      captionNode.textContent = captions[id];
      playback.timer = setTimeout(() => {
        reveal(stage + 1);
      }, 1500);
    };
    playback.timer = setTimeout(() => {
      reveal(0);
    }, 900);
  };

  // Un gestore solo, assegnato e non aggiunto: al cambio di tema la pagina si rimonta sullo stesso
  // nodo, e un secondo addEventListener farebbe scattare ogni tocco due volte (il viaggio partiva
  // e si fermava nello stesso istante).
  root.onclick = event => {
    const target = event.target instanceof Element ? event.target : null;
    const caseButton = target?.closest("button[data-case]");
    if (caseButton instanceof HTMLElement && isCaseId(caseButton.dataset["case"])) {
      const caseId = caseButton.dataset["case"];
      const inLegend = caseButton.closest("[data-history-legend]") !== null;
      choose({ caseId });
      // La legenda del grafico storico si riscrive a ogni scelta: il fuoco torna sul bottone nuovo.
      const again = inLegend ? root.querySelector(`[data-history-legend] button[data-case="${caseId}"]`) : null;
      if (again instanceof HTMLElement) again.focus();
      return;
    }
    const step = target?.closest("button[data-year-step]");
    if (step instanceof HTMLElement) {
      const current = readChoice(root, snapshot);
      choose({ year: current.year + Number(step.dataset["yearStep"]) });
      return;
    }
    if (target?.closest("button[data-play]")) play();
  };
  yearInput.addEventListener("input", () => {
    choose({ year: Number(yearInput.value) });
  });
  // Un anno toccato sul grafico storico sposta anche monete e carrelli, come il cursore.
  historyChart?.getZr().on("click", event => {
    const index = Math.round(historyChart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX));
    const year = years[index];
    if (year !== undefined) choose({ year });
  });
  fuelChart?.getZr().on("click", event => {
    const index = Math.round(fuelChart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX));
    const year = fuelYears[index]?.year;
    if (year !== undefined && year <= coverage.latestYear) choose({ year });
  });

  render();
  renderSavings();
  renderMethod();
  root.removeAttribute("aria-busy");
}

// La frase d'apertura della pagina, scritta dallo snapshot: il profilo medio, la spesa media e
// l'ultimo anno. Non si confronta con il 2002: nel 2024 Eurostat è passata dal modello OCSE a
// quello del Centro comune di ricerca, e buona parte della differenza viene dal cambio di
// modello; il confronto nel tempo sta nella scheda storica, dove l'interruzione è segnata. Sta
// fuori da mountEuroJourney perché vive nell'intestazione della pagina, sopra la scheda, e app.ts
// la scrive anche se i grafici non partono.
export function euroJourneyLead(snapshot: EuroJourneySnapshot, { t, locale }: MountEuroJourneyOptions): string {
  const cents = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const latest = journey(snapshot, "average", COINS_BASKET, snapshot.coverage.latestYear);
  if (latest === null) return "";
  const now = cents.format(latest.labourPerGoods);
  const rest = cents.format(latest.labourPerGoods - 1);
  return t`Per chi guadagna lo stipendio medio, ${now} euro: tanto deve costare il suo lavoro per mettere nel carrello 1 euro di cose. Il resto, ${rest} euro, va in contributi, imposte sul reddito, IVA e accise.`;
}
