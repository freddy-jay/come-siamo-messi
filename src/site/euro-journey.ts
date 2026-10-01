// «Il viaggio di un euro» (/viaggio-di-un-euro): dal costo del lavoro al carrello della spesa,
// raccontato come quattro scoperte, una per scheda: dove finiscono 100 euro del tuo lavoro, che
// cosa cambia secondo quello che compri, quante tasse ci sono in un litro di benzina, e se dal
// 2002 è cambiato qualcosa. Un'unità sola (100 euro di lavoro, cioè 100 monete), un comando solo
// (chi lavora) e l'ultimo anno pubblicato; lo scontrino, il calendario, le serie e il conto del
// risparmio stanno dietro un «apri», per chi vuole il passo in più.
// Montato da app.ts su [data-euro-journey] con lo snapshot /data/euro-journey.json (Eurostat e
// Bollettino petrolifero della Commissione europea) e l'indice ISTAT di /data/inflation.json.
// I calcoli stanno in euro-journey-model.ts; qui c'è solo la presentazione. Le scelte del lettore
// (profilo, anno del litro, parti aperte) vivono negli attributi data-* del nodo radice: il nodo
// resta quando la pagina si ridisegna per il cambio di tema, e con lui le scelte, senza stato a
// livello di modulo.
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
  type BasketId,
  type Journey,
  type LitreBreakdown,
  type SavingsPoint,
  type StepId
} from "./euro-journey-model.ts";
import { fillScrollTable, initChart, keepChartFitted } from "./chart-frame.ts";
import {
  axisLine,
  axisTicks,
  barRadius,
  barThickness,
  chartGrid,
  chartLine,
  chartName,
  chartTooltip,
  gridLines,
  pointSize,
  selectedPoint,
  seriesBreak
} from "./chart-theme.ts";
import { assertNever, must, mustBe } from "./errors.ts";
import { echartsLibrary } from "./echarts.ts";
import type { EChartsAxis, EChartsAxisTooltipParams, EChartsInstance, EChartsMarkPointItem, EChartsSeries } from "./echarts.ts";
import { sharePage } from "./app/nav.ts";
import { escapeHtml, numberFormat } from "./text.ts";
import { siteTheme } from "./theme.ts";
import type { EuroJourneyCaseId, EuroJourneyFuelYear, EuroJourneyLawId, EuroJourneyRate, EuroJourneySnapshot, InflationSnapshot, Translate } from "./types.ts";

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

// Il paniere delle monete, dello scontrino, del giorno di liberazione e della serie storica: la
// spesa media. Gli altri non si scelgono uno alla volta: la scheda dei cinque carrelli li mette
// tutti in fila, sulla stessa scala.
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
function readCase(root: HTMLElement): EuroJourneyCaseId {
  const value = root.dataset["journeyCase"];
  return isCaseId(value) ? value : "average";
}

// Un nodo dentro la radice, cercato per attributo: se manca il markup e il codice non parlano
// più della stessa cosa, e ci si ferma con il nome del nodo.
function part(root: HTMLElement, selector: string): HTMLElement {
  return mustBe(root.querySelector(selector), HTMLElement, selector);
}

// Le scelte del lettore stanno nell'indirizzo (D30): ?profilo= per «Chi lavora» e ?anno= per il
// litro di benzina. Si scrivono solo a un tocco o a un tasto, mai al passaggio del puntatore, e un
// valore uguale a quello di partenza si toglie, così l'indirizzo della pagina intatta resta pulito.
// «Condividi» manda l'indirizzo così com'è, e chi lo apre ritrova la stessa vista.
const CASE_PARAM = "profilo";
const FUEL_YEAR_PARAM = "anno";

function writeChoice(name: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  window.history.replaceState(window.history.state, "", url);
}

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountEuroJourney(root: HTMLElement, data: EuroJourneyData, { t, locale }: MountEuroJourneyOptions): void {
  const { snapshot, inflation } = data;
  const { coverage } = snapshot;
  // La pagina racconta l'oggi: monete e carrelli sono dell'ultimo anno pubblicato. Il tempo ha la
  // sua scheda, «Dal 2002 a oggi».
  const year = coverage.latestYear;
  const theme = siteTheme();

  // ---------------------------------------------------------------- formattatori
  // numberFormat (text.ts) mette il punto delle migliaia anche a quattro cifre e il meno vero.
  // Una regola di decimali per grandezza, uguale in risposta, figura, tabella e tooltip: euro su
  // 100 di lavoro con un decimale, prezzi al litro e «lavoro per 1 €» con due, somme in euro intere.
  const integer = numberFormat(locale, { maximumFractionDigits: 0 });
  const oneDecimal = numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const twoDecimals = numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Le aliquote di legge si scrivono come nella norma: 12,5%, 26%, 0,15%.
  const rateFormat = numberFormat(locale, { maximumFractionDigits: 2 });
  const dayMonth = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  const fullDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const monthShort = new Intl.DateTimeFormat(locale, { month: "narrow", timeZone: "UTC" });
  // Lo spazio prima di € è indivisibile: il simbolo non resta mai da solo a capo.
  const euros = (value: number): string => `${integer.format(Math.round(value))}\u00a0€`;
  const cents = (value: number): string => `${twoDecimals.format(value)}\u00a0€`;
  // Su 100 euro di lavoro basta un decimale: 44,5 si legge, 44,48 si conta.
  const tenths = (value: number): string => oneDecimal.format(value);
  const tenthsEuro = (value: number): string => `${tenths(value)}\u00a0€`;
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
  // Una parola sola per la stessa cosa: «stipendio medio», spiegato nella frase d'apertura.
  const caseDetail = (id: EuroJourneyCaseId): string => {
    switch (id) {
      case "low":
        return t`single, 67% dello stipendio medio`;
      case "average":
        return t`single, lo stipendio medio`;
      case "high":
        return t`single, 167% dello stipendio medio`;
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
  const vatDetail = (list: readonly EuroJourneyRate[], when: number): string => {
    const opening = rateOn(list, `${when}-01-01`);
    const closing = rateOn(list, `${when}-12-31`);
    const changed = list
      .flatMap(entry => (entry.since !== null && entry.since > `${when}-01-01` && entry.since <= `${when}-12-31` ? [entry.since] : []))
      .at(-1);
    if (closing === null) return t`IVA`;
    if (opening === null || changed === undefined || opening === closing) return t`IVA al ${rate(closing)}`;
    return t`IVA al ${rate(opening)}, al ${rate(closing)} dal ${shortDate(changed)}`;
  };
  const basketDetail = (id: BasketId): string => {
    switch (id) {
      case "average":
        return t`(tutto quello che comprano le famiglie) IVA e accise, stima del portale`;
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

  // ---------------------------------------------------------------- fonti e norme
  // I link alle fonti servono a più schede: il piede di ognuna dice da quale dataset viene il suo
  // numero, e «Metodo e limiti» spiega il calcolo con le norme accanto.
  const dataset = (id: string): string => {
    const found = snapshot.source.datasets.find(item => item.id === id);
    return found ? `<a href="${escapeHtml(found.apiUrl)}" target="_blank" rel="noreferrer">${escapeHtml(found.code)} ↗</a>` : "";
  };
  // Una norma con il link al testo ufficiale. Il riferimento resta in italiano anche nella pagina
  // inglese: è il nome della fonte, come i titoli dei dataset.
  const law = (id: EuroJourneyLawId): string => {
    const found = must(
      snapshot.source.laws.find(item => item.id === id),
      `norma ${id}`
    );
    return `<a href="${escapeHtml(found.url)}" target="_blank" rel="noreferrer">${escapeHtml(found.reference)} ↗</a>`;
  };
  // Nell'elenco delle aliquote la norma è testo e il link porta il nome del sito: undici righe
  // tutte sottolineate e in grassetto si leggevano come un muro.
  const siteName = (url: string): string => (new URL(url).hostname === "eur-lex.europa.eu" ? "EUR-Lex" : "Normattiva");
  const rateItem = (label: string, entry: EuroJourneyRate): string =>
    `<li>${escapeHtml(label)}: ${escapeHtml(entry.reference)} · <a href="${escapeHtml(entry.url)}" target="_blank" rel="noreferrer">${siteName(entry.url)} ↗</a></li>`;
  const bulletin = `<a href="${escapeHtml(snapshot.source.oilBulletin.pageUrl)}" target="_blank" rel="noreferrer">${t`Bollettino petrolifero della Commissione europea`} ↗</a>`;
  // Gli anni in cui Eurostat interrompe la serie: tutti segnati sul grafico e nella tabella. La
  // validazione dello snapshot garantisce che ci sia almeno il 2024 (dall'OCSE al Centro comune di
  // ricerca): se mancasse, qui ci si ferma invece di scrivere un anno inventato.
  const breakYears = coverage.breakYears;
  const firstBreak = must(breakYears[0], "prima interruzione di serie");
  const breakSentence =
    breakYears.length === 1
      ? t`Eurostat segnala il ${firstBreak} come interruzione di serie.`
      : t`Eurostat segnala come interruzioni di serie gli anni ${breakYears.join(", ")}.`;

  // ---------------------------------------------------------------- la scheda del sito
  // Ogni scheda è la scheda condivisa del sito (come su /pensioni): la domanda e la risposta in
  // cima, la figura, le cifre di contorno, e il piede con il confine della risposta sempre in
  // vista, «Metodo e limiti» da aprire, la fonte e «Condividi».
  const foot = (boundary: string, method: string, source: string, boundaryAttribute = ""): string => `
      <footer class="playground-foot">
        <p class="card-boundary"${boundaryAttribute}>${boundary}</p>
        <details class="supporting-details card-method"><summary>${t`Metodo e limiti`}</summary>${method}</details>
        <p>${source}</p>
        <button type="button" class="playground-share" data-share>${t`Condividi`}</button>
      </footer>`;
  // La risposta della scheda: che cosa misura e di quale anno, la cifra, e una nota.
  const answerBlock = (label: string, value: string, note: string): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`;
  // Una cifra di contorno, sotto la figura: mai una cifra che la risposta o la figura dicono già.
  const readoutItem = (label: string, value: string, note: string): string =>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b><small>${escapeHtml(note)}</small></div>`;

  // ---------------------------------------------------------------- scheletro della pagina
  // Il markup nasce una volta; le scelte del lettore riscrivono solo le parti che cambiano, così
  // un bottone appena premuto non perde il fuoco sotto il dito. Al cambio di tema la pagina si
  // rimonta: i grafici di prima si chiudono qui, prima che il loro nodo esca dalla pagina.
  root.querySelectorAll(".journey-chart").forEach(node => {
    echartsLibrary()?.getInstanceByDom(node)?.dispose();
  });
  const fuelYears = snapshot.fuel.years;
  const latestFuelYear = must(fuelYears.at(-1), "ultimo anno dei carburanti").year;
  const fromUrl = root.dataset["journeyUrlRead"] === undefined ? new URL(window.location.href).searchParams : null;
  root.dataset["journeyUrlRead"] = "1";
  const urlCase = fromUrl?.get(CASE_PARAM) ?? undefined;
  if (isCaseId(urlCase)) root.dataset["journeyCase"] = urlCase;
  const urlFuelYear = Number(fromUrl?.get(FUEL_YEAR_PARAM));
  const sharedFuelYear = fuelYears.some(item => item.year === urlFuelYear);
  if (sharedFuelYear) root.dataset["journeyFuelYear"] = String(urlFuelYear);
  const firstFuelYear = must(fuelYears[0], "primo anno dei carburanti").year;
  const averageGross = euros(earningsFor(findCase(snapshot, "average"), year).gross);
  root.innerHTML = `
    <article class="analysis-playground playground-split" id="journey-coins" aria-labelledby="journey-title">
      <header class="playground-head">
        <div>
          <h2 id="journey-title">${t`Dove finiscono 100 euro del tuo lavoro?`}</h2>
          <p>${t`Ogni moneta è un euro di quello che il tuo lavoro costa a chi ti paga: lo stipendio lordo più i contributi che versa lui.`}</p>
          <div class="playground-answer" data-coins-answer></div>
        </div>
      </header>
      <div class="playground-years journey-choices" role="group" aria-labelledby="journey-case-label">
        <p class="journey-choices-label" id="journey-case-label">${t`Chi lavora`}</p>
        <div class="journey-chips">${CASE_IDS.map(
          id =>
            `<button type="button" class="journey-chip" data-case="${id}" aria-pressed="false"><b>${escapeHtml(caseName(id))}</b><small>${escapeHtml(caseDetail(id))}</small></button>`
        ).join("")}</div>
      </div>
      <div class="playground-stage">
        <div class="journey-stage">
          <div class="journey-coins-wrap">
            <div class="journey-coins" data-coins role="img"></div>
            <p class="journey-extra-note" data-extra-note hidden></p>
            <div class="journey-play-row">
              <button type="button" class="journey-play" data-play>${t`Guarda il viaggio`}</button>
              <p class="journey-caption" data-caption aria-live="polite"></p>
            </div>
          </div>
          <ul class="journey-coin-key" data-coin-key></ul>
        </div>
        <details class="supporting-details" id="journey-receipt-more" data-keep>
          <summary>${t`Lo scontrino in euro`}</summary>
          <div data-receipt></div>
        </details>
        <details class="supporting-details" id="journey-calendar-more" data-keep>
          <summary>${t`Il giorno di liberazione`}</summary>
          <div class="journey-calendar" data-calendar></div>
        </details>
      </div>
      <div class="playground-readout" data-coins-readout></div>
      ${foot(
        t`Calcolo del portale su dati Eurostat; IVA e accise sono una stima. I contributi pagano anche la pensione di chi li versa.`,
        `<p>${t`Costo del lavoro, stipendio lordo, contributi a carico del lavoratore, imposte sul reddito, assegni familiari e netto sono di Eurostat (${dataset("earnings")}): il modello fiscale con cui la Commissione europea confronta i paesi, per quattro casi tipo. Lo stipendio medio è il lordo medio di chi lavora nell’industria e nei servizi (le sezioni da B a N della classificazione NACE; fino al 2007 da C a K): ${averageGross} l’anno nel ${year}. I contributi del datore sono la differenza fra costo del lavoro e lordo. Verifica: il cuneo fiscale ricalcolato dal portale coincide con quello pubblicato da Eurostat (${dataset("taxWedge")}).`}</p>
        <p>${t`IVA e accise della spesa media sono il gettito di IVA e di accise e imposte di consumo di tutte le amministrazioni pubbliche (${dataset("taxes")}) diviso la spesa per consumi finali delle famiglie (${dataset("consumption")}): una stima del portale, un po’ per eccesso perché parte di IVA e accise la pagano imprese ed enti pubblici, un po’ per difetto perché altre imposte sui consumi restano fuori.`}</p>`,
        t`Fonte: Eurostat, ${dataset("earnings")} · ${dataset("taxes")} · ${dataset("consumption")}`
      )}
    </article>

    <article class="analysis-playground playground-split" id="journey-carts" aria-labelledby="journey-carts-title">
      <header class="playground-head">
        <div>
          <h2 id="journey-carts-title">${t`Con 100 euro del tuo lavoro, quanto finisce nel carrello?`}</h2>
          <div class="playground-answer" data-carts-answer></div>
        </div>
      </header>
      <div class="playground-stage">
        <div class="journey-carts" data-carts></div>
        <details class="supporting-details">
          <summary>${t`Apri tutti i valori`}</summary>
          <p class="scroll-table-caption" aria-hidden="true" data-carts-caption></p>
          <div class="europe-table-scroll journey-stack" data-carts-table></div>
        </details>
      </div>
      <div class="playground-readout" data-carts-readout></div>
      ${foot(
        "",
        `<p data-carts-method></p>
        <p>${t`Per gli altri carrelli conta solo l’IVA, alle aliquote di legge: le norme sono nell’elenco in fondo alla pagina.`}</p>`,
        t`Fonte: Eurostat, ${dataset("earnings")} · ${dataset("taxes")}; ${bulletin}`,
        " data-carts-note"
      )}
    </article>

    <article class="analysis-playground playground-split" id="journey-fuel" aria-labelledby="journey-fuel-title">
      <header class="playground-head">
        <div>
          <h2 id="journey-fuel-title">${t`In un litro di benzina, quante tasse ci sono?`}</h2>
          <div class="playground-answer" data-fuel-answer></div>
        </div>
      </header>
      <div class="playground-stage">
        <div class="journey-litre" data-litre></div>
        <p class="journey-aha" data-fuel-aha></p>
        <details class="supporting-details" id="journey-fuel-more" data-keep>
          <summary>${t`Dal ${firstFuelYear} a oggi, anno per anno`}</summary>
          <div class="journey-legend" data-fuel-legend></div>
          <div class="analysis-echart journey-chart" data-fuel-chart role="img"></div>
          <p class="analysis-play-hint">${t`Tocca un anno per vederne il litro qui sopra.`}</p>
          <p class="scroll-table-caption" aria-hidden="true" data-fuel-caption></p>
          <div class="europe-table-scroll journey-stack" data-fuel-table></div>
        </details>
      </div>
      <div class="playground-readout" data-fuel-readout></div>
      ${foot(
        t`Prezzo con e senza tasse: Bollettino petrolifero. Accisa e IVA le divide il portale, con l’aliquota IVA di legge.`,
        `<p>${t`Per la benzina il portale usa i prezzi settimanali con e senza tasse del Bollettino petrolifero della Commissione europea, in media sull’anno. La benzina paga l’IVA ordinaria (${law("petrolVat")}), calcolata sul prezzo che comprende già l’accisa (${law("vatOnExcise")}): per questo l’accisa è la differenza fra prezzo senza IVA e prezzo senza tasse, e una parte dell’IVA cade sull’accisa.`}</p>`,
        t`Fonte: ${bulletin}`
      )}
    </article>

    <article class="analysis-playground playground-split" id="journey-history" aria-labelledby="journey-history-title">
      <header class="playground-head">
        <div>
          <h2 id="journey-history-title">${t`Dal ${coverage.startYear} a oggi è cambiato qualcosa?`}</h2>
          <div class="playground-answer" data-history-answer></div>
        </div>
      </header>
      <div class="playground-stage">
        <div class="analysis-echart journey-chart" data-history-chart role="img"></div>
        <details class="supporting-details">
          <summary>${t`Apri tutti i valori`}</summary>
          <p class="scroll-table-caption" aria-hidden="true" data-history-caption></p>
          <div class="europe-table-scroll journey-stack" data-history-table></div>
        </details>
      </div>
      <div class="playground-readout" data-history-readout></div>
      ${foot(
        t`Calcolo del portale su dati Eurostat, con la spesa media.`,
        `<p>${t`Euro nel carrello su 100 euro di costo del lavoro, con la spesa media. Fino al 2023 le stime sono dell’OCSE, dal 2024 del Centro comune di ricerca della Commissione (EUROMOD): ${breakSentence} Sul grafico ogni interruzione è una linea tratteggiata, e i confronti si fanno dentro lo stesso metodo di calcolo.`}</p>`,
        t`Fonte: Eurostat, ${dataset("earnings")}`,
        " data-history-note"
      )}
    </article>

    <article class="analysis-playground playground-split" id="journey-savings" aria-labelledby="journey-savings-title">
      <header class="playground-head">
        <div>
          <h2 id="journey-savings-title">${t`Che fine hanno fatto 1.000 euro del ${coverage.startYear}?`}</h2>
          <div class="playground-answer" data-savings-answer></div>
        </div>
      </header>
      <div class="playground-stage">
        <p class="journey-aha" data-savings-aha></p>
        <details class="supporting-details" id="journey-savings-more" data-keep>
          <summary>${t`Apri il conto, anno per anno`}</summary>
          <p data-savings-lost></p>
          <div class="journey-legend" data-savings-legend></div>
          <div class="analysis-echart journey-chart" data-savings-chart role="img"></div>
          <p class="scroll-table-caption" aria-hidden="true" data-savings-caption></p>
          <div class="europe-table-scroll journey-stack" data-savings-table></div>
        </details>
      </div>
      <div class="playground-readout" data-savings-values></div>
      ${foot(
        t`Scenario del portale: rendimento medio del BTP decennale, meno le tasse sugli interessi; prezzi secondo l’indice ISTAT.`,
        `<p>${t`Lo scenario dei 1.000 euro è un calcolo del portale: ogni anno la somma rende il rendimento medio del BTP decennale di quell’anno (${dataset("bondYield")}), meno le tasse sugli interessi dei titoli di Stato; il prezzo delle stesse cose segue l’indice ISTAT dei prezzi al consumo (NIC). Il livello dei prezzi del 2002 è ricavato dalla variazione del 2003 pubblicata da ISTAT. Non conta il bollo, le commissioni né le variazioni di prezzo dei titoli.`}</p>
        <p>${t`Le tasse sugli interessi dei titoli di Stato (BTP e BOT): ${snapshot.rates.governmentBonds.map(entry => `${rate(entry.rate)} (${escapeHtml(since(entry.since))})`).join(", ")}. Il bollo sugli investimenti non è contato: con il bollo il risultato sarebbe un po’ più basso.`}</p>`,
        `${t`Fonte: Eurostat, ${dataset("bondYield")}`}${
          inflation === null ? "" : `; <a href="${escapeHtml(inflation.source.url)}" target="_blank" rel="noreferrer">${t`ISTAT, indice dei prezzi NIC`} ↗</a>`
        }`,
        " data-savings-note"
      )}
    </article>

    <details class="page-detail" id="journey-laws-more" data-keep>
      <summary>${t`Le aliquote di legge e i dati della pagina`}</summary>
      <p>${t`IVA, tasse sui redditi finanziari e bollo sono parametri curati a mano. Accanto a ciascuno c’è la norma, con il link al testo ufficiale:`}</p>
      <ul class="journey-laws">${[
        ...snapshot.rates.vatStandard.map(entry => rateItem(t`IVA ordinaria ${rate(entry.rate)} (${since(entry.since)})`, entry)),
        ...snapshot.rates.vatReduced.map(entry => rateItem(t`IVA ridotta ${rate(entry.rate)}`, entry)),
        ...snapshot.rates.vatSuperReduced.map(entry => rateItem(t`IVA minima ${rate(entry.rate)}`, entry)),
        ...snapshot.rates.governmentBonds.map(entry => rateItem(t`Titoli di Stato ${rate(entry.rate)}`, entry)),
        ...snapshot.rates.otherInvestments.map(entry => rateItem(t`Altri redditi finanziari ${rate(entry.rate)} (${since(entry.since)})`, entry)),
        ...snapshot.rates.stampDuty.map(entry => rateItem(t`Bollo ${rate(entry.rate)} (${since(entry.since)})`, entry))
      ].join("")}</ul>
      <div class="tax-sources">
        <strong>${t`Eurostat · Commissione europea · ISTAT`}</strong>
        <p>${t`Dati acquisiti il ${longDate(snapshot.source.retrievedAt)}; Bollettino petrolifero aggiornato alla settimana del ${longDate(snapshot.source.oilBulletin.latestWeek)}. Non sono dati BDAP: sono fonti esterne dichiarate.`}</p>
        <a href="/data/euro-journey.json" download>${t`Scarica i dati della pagina (JSON)`} ↓</a>
      </div>
    </details>
  `;

  const coinsNode = part(root, "[data-coins]");
  const captionNode = part(root, "[data-caption]");
  const playButton = mustBe(root.querySelector("[data-play]"), HTMLButtonElement, "[data-play]");

  // Le parti che il lettore ha aperto restano aperte quando la pagina si ridisegna per il tema.
  const opened = new Set((root.dataset["journeyOpen"] ?? "").split(" ").filter(Boolean));
  root.querySelectorAll("details[data-keep]").forEach(node => {
    const details = mustBe(node, HTMLDetailsElement, "details[data-keep]");
    if (opened.has(details.id)) details.open = true;
    details.addEventListener("toggle", () => {
      if (details.open) opened.add(details.id);
      else opened.delete(details.id);
      root.dataset["journeyOpen"] = [...opened].join(" ");
    });
  });

  // ---------------------------------------------------------------- grafici
  // Il grafico nasce e si rimisura con la cornice condivisa (chart-frame.ts); se la libreria non è
  // arrivata, al suo posto resta una frase che manda alla tabella.
  const chartOn = (selector: string): EChartsInstance<number> | null => {
    const node = part(root, selector);
    const chart = initChart<number>(node);
    if (chart === null) {
      node.innerHTML = `<p class="playground-empty">${t`Il grafico non è disponibile: i valori sono nella tabella qui sotto.`}</p>`;
      node.classList.add("is-empty");
      return null;
    }
    keepChartFitted(chart, node);
    return chart;
  };
  // Un grafico dentro un «apri» nasce quando il lettore lo apre: chiuso non ha larghezza, ed
  // ECharts misurerebbe zero.
  const whenOpen = (selector: string, draw: () => void): void => {
    const details = mustBe(root.querySelector(selector), HTMLDetailsElement, selector);
    if (details.open) {
      draw();
      return;
    }
    const first = (): void => {
      if (!details.open) return;
      details.removeEventListener("toggle", first);
      draw();
    };
    details.addEventListener("toggle", first);
  };
  const charts: { history: EChartsInstance<number> | null; fuel: EChartsInstance<number> | null; savings: EChartsInstance<number> | null } = {
    history: chartOn("[data-history-chart]"),
    fuel: null,
    savings: null
  };

  const tooltipBase = chartTooltip(theme, "axis");
  const categoryAxis = (years: readonly number[]): EChartsAxis => ({
    type: "category",
    data: years.map(String),
    boundaryGap: true,
    axisLine: axisLine(theme),
    axisTick: { show: false },
    axisLabel: { ...axisTicks(theme), hideOverlap: true }
  });
  // Gli assi dei valori partono da zero, come in tutto il sito: con un asse che si adatta ai dati
  // una differenza di mezzo euro sembrava un'impennata, e la conclusione la decideva l'asse
  // invece dei numeri. Ogni tacca porta l'unità (€), come le serie nel tempo del resto del sito.
  const valueAxis = (formatter: (value: number) => string): EChartsAxis => ({
    type: "value",
    min: 0,
    splitNumber: 4,
    axisLabel: { ...axisTicks(theme), formatter },
    splitLine: gridLines(theme)
  });
  // Una tacca del tooltip: il pallino del colore della serie e il testo.
  const dot = (color: string): string => `<i class="journey-dot" style="--dot:${color}" aria-hidden="true"></i>`;
  // Una cella delle tabelle dei valori, con il nome della sua colonna: sul telefono la riga diventa
  // una schedina e il nome si legge accanto al valore (data-label), senza scorrere di lato.
  const cell = (label: string, value: string, className = ""): string =>
    `<td data-label="${escapeHtml(label)}"${className ? ` class="${className}"` : ""}>${value}</td>`;

  // ---------------------------------------------------------------- 1. le monete
  // L'animazione vive dentro il montaggio: il timer si cancella a ogni nuova scelta del lettore.
  const playback: { timer: ReturnType<typeof setTimeout> | undefined; playing: boolean } = { timer: undefined, playing: false };
  const idleCaption = t`Guarda in che ordine se ne vanno: prima i contributi, poi le imposte, poi IVA e accise.`;
  const stopPlayback = (): void => {
    clearTimeout(playback.timer);
    playback.timer = undefined;
    playback.playing = false;
    coinsNode.classList.remove("is-playing");
    playButton.textContent = t`Guarda il viaggio`;
  };

  // Le monete tratteggiate in più: chi le paga e quante sono, con il numero giusto. Gli assegni per
  // i figli ci sono solo nella famiglia; gli altri trasferimenti sono la parte del netto che
  // Eurostat non scompone.
  const extraNote = (value: Journey, extra: number): string => {
    const others = value.otherTransfers >= 0.5;
    if (value.familyAllowances > 0) {
      if (extra === 1) {
        return others
          ? t`La moneta tratteggiata in fondo non viene dallo stipendio: sono assegni per i figli e altri trasferimenti pubblici, e si spendono anche loro.`
          : t`La moneta tratteggiata in fondo non viene dallo stipendio: sono gli assegni per i figli, e si spendono anche loro.`;
      }
      return others
        ? t`Le ${extra} monete tratteggiate in fondo non vengono dallo stipendio: sono assegni per i figli e altri trasferimenti pubblici, e si spendono anche loro.`
        : t`Le ${extra} monete tratteggiate in fondo non vengono dallo stipendio: sono gli assegni per i figli, e si spendono anche loro.`;
    }
    return extra === 1
      ? t`La moneta tratteggiata in fondo non viene dallo stipendio: è un trasferimento pubblico che Eurostat conta nel netto, e si spende anche lei.`
      : t`Le ${extra} monete tratteggiate in fondo non vengono dallo stipendio: sono trasferimenti pubblici che Eurostat conta nel netto, e si spendono anche loro.`;
  };

  const renderCoins = (value: Journey, caseId: EuroJourneyCaseId): void => {
    const coins = allocateCoins(value);
    // Le cento monete del costo del lavoro, nell'ordine del viaggio; in fondo, tratteggiate, le
    // monete dei trasferimenti ricevuti, che si spendono anche loro. Testo, legenda ed etichetta per i
    // lettori di schermo contano tutti sulle stesse cento.
    const cells = [
      ...STEP_IDS.flatMap(id => Array.from({ length: coins.counts[id] }, () => `<span class="journey-coin" data-step="${id}"></span>`)),
      ...Array.from({ length: coins.extra }, () => `<span class="journey-coin is-extra" data-step="goods"></span>`)
    ];
    coinsNode.innerHTML = cells.join("");
    const extraLabel =
      coins.extra === 0
        ? ""
        : coins.extra === 1
          ? t`In più c’è 1 moneta di trasferimenti ricevuti, che si spende anche lei.`
          : t`In più ci sono ${coins.extra} monete di trasferimenti ricevuti, che si spendono anche loro.`;
    coinsNode.setAttribute(
      "aria-label",
      [
        t`${coins.counts.goods} monete su 100 arrivano nel carrello. ${coins.counts.employer} vanno in contributi del datore di lavoro, ${coins.counts.employee} in contributi a carico tuo, ${coins.counts.incomeTax} in imposte sul reddito e ${coins.counts.consumption} in ${consumptionName}.`,
        extraLabel
      ]
        .filter(Boolean)
        .join(" ")
    );
    const note = part(root, "[data-extra-note]");
    note.hidden = coins.extra === 0;
    note.textContent = coins.extra > 0 ? extraNote(value, coins.extra) : "";
    // La risposta della scheda è il numero delle monete blu: lo stesso che il lettore vede.
    part(root, "[data-coins-answer]").innerHTML = answerBlock(
      t`${caseName(caseId)}, ${year}: monete che arrivano nel carrello`,
      t`${coins.counts.goods} su 100`,
      t`Le altre ${100 - coins.counts.goods} vanno in contributi, imposte sul reddito, IVA e accise.`
    );
    part(root, "[data-coin-key]").innerHTML = STEP_IDS.map(
      id => `<li data-step="${id}"><i class="journey-swatch" aria-hidden="true"></i><b>${coins.counts[id]}</b><span>${escapeHtml(stepName(id))}</span></li>`
    ).join("");
    const before = coins.counts.employer + coins.counts.employee + coins.counts.incomeTax;
    part(root, "[data-coins-readout]").innerHTML = [
      readoutItem(t`Prima della busta paga`, t`${before} monete`, t`contributi e imposte sul reddito, prima ancora dello stipendio netto`),
      readoutItem(t`Per mettere 1 euro nel carrello`, cents(value.labourPerGoods), t`è quanto deve costare il lavoro`)
    ].join("");
    captionNode.textContent = idleCaption;
  };

  const renderReceipt = (value: Journey, caseId: EuroJourneyCaseId): void => {
    const total = value.labourCost;
    const row = (label: string, amount: string, share: string, step: StepId | null, kind: "is-total" | "is-minus" | "is-plus" | "is-sum"): string =>
      `<tr class="${kind}"${step ? ` data-step="${step}"` : ""}><th scope="row">${step ? `<i class="journey-swatch" aria-hidden="true"></i>` : ""}${escapeHtml(label)}</th><td>${amount}</td><td>${share}</td></tr>`;
    // Gli altri trasferimenti hanno una riga solo quando valgono almeno mezzo euro.
    const hasOthers = value.otherTransfers >= 0.5;
    // Un segno per nota, nell'ordine delle righe: * la prima, ** la seconda. Con lo stesso
    // asterisco su due righe non si capiva quale nota andava con quale riga.
    const othersMark = "*";
    const consumptionMark = hasOthers ? "**" : "*";
    // La riga di somma dice che cosa somma. Dal 2022 gli assegni per i figli sono l'assegno unico,
    // che l'INPS paga a parte: il netto di Eurostat li comprende, la busta paga no; e gli altri
    // trasferimenti, quando ci sono, stanno anche loro dentro il netto pubblicato.
    const netName = hasOthers
      ? value.familyAllowances > 0
        ? t`Netto più assegni e altri trasferimenti`
        : t`Netto più trasferimenti`
      : value.familyAllowances > 0
        ? t`Netto più assegni per i figli`
        : t`Netto in busta paga`;
    const rows = [
      row(t`Costo del tuo lavoro`, euros(total), per100(total, total), null, "is-total"),
      row(stepName("employer"), `−${euros(value.employerContributions)}`, per100(value.employerContributions, total), "employer", "is-minus"),
      row(t`Stipendio lordo`, euros(value.gross), per100(value.gross, total), null, "is-sum"),
      row(stepName("employee"), `−${euros(value.employeeContributions)}`, per100(value.employeeContributions, total), "employee", "is-minus"),
      row(stepName("incomeTax"), `−${euros(value.incomeTax)}`, per100(value.incomeTax, total), "incomeTax", "is-minus"),
      ...(value.familyAllowances > 0
        ? [row(t`Assegni per i figli`, `+${euros(value.familyAllowances)}`, per100(value.familyAllowances, total), null, "is-plus")]
        : []),
      ...(hasOthers
        ? [row(`${t`Altri trasferimenti`}${othersMark}`, `+${euros(value.otherTransfers)}`, per100(value.otherTransfers, total), null, "is-plus")]
        : []),
      row(netName, euros(value.net), per100(value.net, total), null, "is-sum"),
      row(
        `${stepName("consumption")}${consumptionMark}`,
        `−${euros(value.consumptionTaxes)}`,
        per100(value.consumptionTaxes, total),
        "consumption",
        "is-minus"
      ),
      row(stepName("goods"), euros(value.goods), per100(value.goods, total), "goods", "is-sum")
    ];
    const notes = [
      hasOthers
        ? `${othersMark} ${t`Altri trasferimenti: la parte del netto pubblicato che Eurostat non attribuisce a imposte, contributi o assegni per i figli.`}`
        : "",
      `${consumptionMark} ${t`IVA e accise: stima del portale, il ${percent(value.consumptionShare)} della spesa, cioè il gettito di IVA e accise diviso i consumi delle famiglie nel ${year}.`}`
    ].filter(Boolean);
    part(root, "[data-receipt]").innerHTML = `
      <table class="journey-receipt">
        <caption>${t`Lo scontrino del tuo euro: ${caseName(caseId).toLowerCase()}, ${year}, euro l’anno`}</caption>
        <thead><tr><th scope="col">${t`Voce`}</th><th scope="col">${t`Euro l’anno`}</th><th scope="col">${t`Su 100 €`}</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
      ${notes.map(note => `<p class="journey-receipt-note">${escapeHtml(note)}</p>`).join("")}`;
  };

  const renderCalendar = (value: Journey): void => {
    const day = freedomDay(year, value.netTaxShare);
    const date = shortDate(new Date(Date.UTC(year, day.month, day.day)).toISOString());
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

  // Un solo comando per tutta la pagina: i bottoni «Chi lavora» nascono una volta e qui cambia
  // solo aria-pressed, così il fuoco resta sul bottone appena premuto.
  const renderChips = (caseId: EuroJourneyCaseId): void => {
    root.querySelectorAll("button[data-case]").forEach(node => {
      node.setAttribute("aria-pressed", String(mustBe(node, HTMLElement, "button[data-case]").dataset["case"] === caseId));
    });
  };

  // ---------------------------------------------------------------- 2. cinque carrelli
  // La stessa busta paga spesa in cinque modi, sulla stessa scala di 100 euro di costo del lavoro:
  // contributi e imposte sono uguali in ogni riga, cambia solo quanto del netto si prendono IVA e
  // accise. Le barre sono HTML come il litro di benzina, e nessun colore sta qui: le tinte sono le
  // --journey-* del foglio di stile. Un paniere senza il dato dell'anno lo dice, non vale zero.
  const litreFor = (row: EuroJourneyFuelYear): LitreBreakdown => litreBreakdown(row.petrol, averageRateInYear(snapshot.rates.vatStandard, row.year));
  const renderCarts = (caseId: EuroJourneyCaseId): void => {
    const comparison = basketComparison(snapshot, caseId, year);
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
    part(root, "[data-carts-answer]").innerHTML = answerBlock(
      t`${caseName(caseId)}, ${year}: euro nel carrello su 100 € di costo del lavoro`,
      t`da ${tenths(emptiest.goods)} a ${tenthsEuro(fullest.goods)}`,
      t`Dipende da che cosa compri: il meno con ${basketName(emptiest.basket).toLowerCase()}, il più con ${basketName(fullest.basket).toLowerCase()}.`
    );
    // La scoperta: il binario di contributi e imposte è lungo uguale in ogni riga.
    part(root, "[data-carts-readout]").innerHTML = readoutItem(
      hasTransfers ? t`Contributi e imposte, al netto dei trasferimenti` : t`Contributi e imposte`,
      tenthsEuro(withheld),
      t`gli stessi in ogni carrello: cambia solo quanto si prendono IVA e accise`
    );
    // Nome, valore e barra sono tre celle della griglia: sul telefono il nome e il valore stanno
    // sopra la barra, da 992px in fila sulla stessa riga.
    const head = (basket: BasketId, value: string): string =>
      `<p class="journey-cart-name"><b>${escapeHtml(basketName(basket))}</b> <small>${escapeHtml(basketDetail(basket))}</small></p><b class="journey-cart-value">${value}</b>`;
    const rows = [
      ...carts.map(
        cart => `<li class="journey-cart">${head(cart.basket, tenthsEuro(cart.goods))}<div class="journey-cart-bar" aria-hidden="true">
          <span class="is-goods" style="flex-grow:${cart.goods.toFixed(4)}"></span><span class="is-consumption" style="flex-grow:${cart.consumptionTaxes.toFixed(4)}"></span><span class="is-withheld" style="flex-grow:${withheld.toFixed(4)}"></span>
        </div></li>`
      ),
      ...comparison.missing.map(
        basket =>
          `<li class="journey-cart is-missing">${head(basket, t`n.d.`)}<p class="journey-cart-missing">${
            basket === "fuel" && year < basketStartYear(snapshot, basket)
              ? t`I prezzi della benzina con e senza tasse partono dal ${basketStartYear(snapshot, basket)}.`
              : t`Per il ${year} il dato non c’è.`
          }</p></li>`
      )
    ];
    part(root, "[data-carts]").innerHTML = `
      <p class="journey-carts-key" aria-hidden="true"><span class="is-goods"><i></i>${t`Nel carrello`}</span><span class="is-consumption"><i></i>${t`IVA e accise`}</span><span class="is-withheld"><i></i>${escapeHtml(withheldName)}</span></p>
      <div class="journey-carts-scale" aria-hidden="true"><span>${euros(0)}</span><span>${euros(50)}</span><span>${euros(100)}</span></div>
      <ul class="journey-carts-rows" aria-label="${t`Euro che arrivano nel carrello su 100 € di costo del lavoro`}">${rows.join("")}</ul>`;
    // Che cosa è calcolo resta scritto sotto la figura; il metodo per intero sta dietro l'«apri».
    // Il rimando al litro c'è quando c'è il carrello della benzina.
    const hasFuel = carts.some(cart => cart.basket === "fuel");
    part(root, "[data-carts-note]").innerHTML = `${escapeHtml(t`Calcolo del portale: come se tutto il netto andasse in un solo tipo di spesa.`)}${
      hasFuel ? ` <a href="#journey-fuel-title">${t`Il litro di benzina, tassa per tassa`} ↓</a>` : ""
    }`;
    part(root, "[data-carts-method]").textContent =
      t`La spesa media usa la stima di IVA e accise del portale, il ${percent(average.taxShare)} della spesa nel ${year}; la benzina il prezzo medio dell’anno con e senza tasse; gli altri carrelli la sola IVA di legge.`;
    const columns = [t`Tasse sul prezzo`, t`Nel carrello`, t`IVA e accise`, t`Lavoro per 1 €`] as const;
    const tableRows = [
      ...carts.map(
        cart =>
          `<tr><th scope="row">${escapeHtml(basketName(cart.basket))}</th>${[
            percent(cart.taxShare),
            tenthsEuro(cart.goods),
            tenthsEuro(cart.consumptionTaxes),
            cents(cart.labourPerGoods)
          ]
            .map((value, index) => cell(columns[index] ?? "", value))
            .join("")}</tr>`
      ),
      ...comparison.missing.map(basket => `<tr><th scope="row">${escapeHtml(basketName(basket))}</th><td colspan="4">${t`n.d.`}</td></tr>`)
    ];
    fillScrollTable(
      part(root, "[data-carts-caption]"),
      part(root, "[data-carts-table]"),
      t`Su 100 € di costo del lavoro: ${caseName(caseId).toLowerCase()}, ${year}. Calcolo del portale su dati Eurostat e del Bollettino petrolifero della Commissione europea.`,
      `<tr><th scope="col">${t`Carrello`}</th>${columns.map(name => `<th scope="col">${name}</th>`).join("")}</tr>`,
      tableRows.join("")
    );
  };

  // ---------------------------------------------------------------- 3. un litro di benzina
  // Il litro ha il suo anno, che si sceglie toccando il grafico: di solito l'ultimo anno completo
  // del Bollettino, che può essere più recente dell'ultimo anno dei redditi.
  const fuelYear = (): EuroJourneyFuelYear => {
    const stored = Number(root.dataset["journeyFuelYear"]);
    return fuelYears.find(item => item.year === stored) ?? must(fuelYears.at(-1), "ultimo anno dei carburanti");
  };
  const drawFuelChart = (selected: number): void => {
    const chart = charts.fuel;
    if (chart === null) return;
    const litres = fuelYears.map(litreFor);
    // L'anno scelto ha il filo del colore della selezione, le altre barre quello del fondo: lo
    // stesso spessore, così la barra scelta non cambia misura.
    const edge = (index: number): string => (fuelYears[index]?.year === selected ? theme.selected : theme.card);
    const thickness = barThickness(theme, chart.getWidth());
    chart.setOption(
      {
        animation: false,
        grid: chartGrid(theme),
        tooltip: {
          ...tooltipBase,
          formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
            const index = params[0]?.dataIndex ?? 0;
            const item = litres[index];
            const when = fuelYears[index]?.year ?? 0;
            if (item === undefined) return "";
            return `<b>${when}</b><br>${t`Prezzo`}: <b>${cents(item.price)}</b><br>${dot(theme.journey.goods)}${t`Prodotto e distribuzione`}: ${cents(item.product)}<br>${dot(theme.journey.consumption)}${t`Accisa e IVA`}: ${cents(item.taxes)} (${percent(item.taxShare)})`;
          }
        },
        xAxis: categoryAxis(fuelYears.map(item => item.year)),
        yAxis: valueAxis(value => cents(value)),
        series: [
          {
            id: "product",
            name: t`Prodotto e distribuzione`,
            type: "bar",
            stack: "litre",
            barMaxWidth: thickness,
            data: litres.map((item, index) => ({
              value: item.product,
              itemStyle: { color: theme.journey.goods, borderColor: edge(index), borderWidth: theme.chart.ring }
            }))
          },
          {
            id: "taxes",
            name: t`Accisa e IVA`,
            type: "bar",
            stack: "litre",
            barMaxWidth: thickness,
            data: litres.map((item, index) => ({
              value: item.taxes,
              itemStyle: {
                color: theme.journey.consumption,
                borderColor: edge(index),
                borderWidth: theme.chart.ring,
                // La barra del sito: quadrata sullo zero, con la punta tonda.
                borderRadius: barRadius(theme, item.taxes, "vertical")
              }
            }))
          }
        ]
      },
      { notMerge: true }
    );
  };
  const renderFuel = (): void => {
    const row = fuelYear();
    const litre = litreFor(row);
    // La risposta cambia con l'anno toccato sul grafico: il litro qui sotto è lo stesso.
    part(root, "[data-fuel-answer]").innerHTML = answerBlock(
      t`Benzina, ${row.year}: tasse in un litro`,
      cents(litre.taxes),
      t`su ${cents(litre.price)} al litro: il ${percent(litre.taxShare)} del prezzo`
    );
    part(root, "[data-fuel-aha]").textContent = t`E una parte dell’IVA si paga sull’accisa: ${cents(litre.vatOnExcise)} al litro di tassa sulla tassa.`;
    // Le classi stanno scritte intere: il controllo del foglio di stile le cerca nel codice.
    const segments: readonly (readonly [string, string, number, string])[] = [
      ["journey-litre-product", "journey-litre-key-product", litre.product, t`Prodotto e distribuzione`],
      ["journey-litre-excise", "journey-litre-key-excise", litre.excise, t`Accisa`],
      ["journey-litre-vat", "journey-litre-key-vat", litre.vatOnProduct, t`IVA sul prodotto`],
      ["journey-litre-vat-excise", "journey-litre-key-vat-excise", litre.vatOnExcise, t`IVA sull’accisa`]
    ];
    part(root, "[data-litre]").innerHTML = `
      <div class="journey-litre-bar" role="img" aria-label="${escapeHtml(segments.map(([, , value, label]) => `${label} ${cents(value)}`).join(", "))}">
        ${segments.map(([bar, , value]) => `<span class="${bar}" style="flex-grow:${value.toFixed(4)}"></span>`).join("")}
      </div>
      <ul class="journey-litre-parts">${segments
        .map(([, key, value, label]) => `<li class="${key}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span><b>${cents(value)}</b></li>`)
        .join("")}</ul>`;
    part(root, "[data-fuel-legend]").innerHTML =
      `<span class="is-product"><i aria-hidden="true"></i>${t`Prodotto e distribuzione`}</span><span class="is-taxes"><i aria-hidden="true"></i>${t`Accisa e IVA`}</span>`;
    const fuelChartNode = part(root, "[data-fuel-chart]");
    fuelChartNode.setAttribute("aria-label", t`Prezzo medio di un litro di benzina e tasse, anno per anno dal ${firstFuelYear}`);
    // Il cursore da tastiera dice su quale anno si trova e che cosa c'è in quel litro.
    if (charts.fuel !== null) {
      fuelChartNode.setAttribute("aria-valuenow", String(row.year));
      fuelChartNode.setAttribute("aria-valuetext", t`${row.year}: ${cents(litre.taxes)} di tasse su ${cents(litre.price)} al litro`);
    }
    // La cifra di contorno: l'ultima settimana del Bollettino, più recente della media dell'anno.
    const latest = snapshot.fuel.latest;
    const now = litreBreakdown(latest.petrol, must(rateOn(snapshot.rates.vatStandard, latest.date), "IVA ordinaria nella settimana del Bollettino"));
    part(root, "[data-fuel-readout]").innerHTML = readoutItem(
      t`Ultima settimana pubblicata, ${longDate(latest.date)}`,
      t`${cents(now.price)} al litro`,
      t`di cui ${cents(now.taxes)} di tasse`
    );
    drawFuelChart(row.year);
    fillScrollTable(
      part(root, "[data-fuel-caption]"),
      part(root, "[data-fuel-table]"),
      t`Benzina, media delle settimane dell’anno, euro al litro. Accisa e IVA sull’accisa sono calcoli del portale.`,
      `<tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Prezzo`}</th><th scope="col">${t`Senza tasse`}</th><th scope="col">${t`Accisa`}</th><th scope="col">${t`IVA`}</th><th scope="col">${t`Tasse sul prezzo`}</th></tr>`,
      [...fuelYears]
        .reverse()
        .map(item => {
          const value = litreFor(item);
          return `<tr${item.year === row.year ? ' class="is-highlight"' : ""}><th scope="row">${item.year}</th>${cell(t`Prezzo`, cents(value.price))}${cell(t`Senza tasse`, cents(value.product))}${cell(t`Accisa`, cents(value.excise))}${cell(t`IVA`, cents(value.vatOnProduct + value.vatOnExcise))}${cell(t`Tasse sul prezzo`, percent(value.taxShare))}</tr>`;
        })
        .join("")
    );
  };

  // ---------------------------------------------------------------- 4. dal 2002 a oggi
  // La stessa unità delle monete e dei carrelli: euro che arrivano nel carrello su 100 euro di
  // lavoro. Le quattro serie si calcolano una volta: non dipendono dalle scelte del lettore.
  const years = must(snapshot.cases[0], "primo profilo").years.map(row => row.year);
  const historySeries = new Map(
    CASE_IDS.map(id => [
      id,
      years.map(when => {
        const value = journey(snapshot, id, COINS_BASKET, when);
        return value === null ? null : (value.goods / value.labourCost) * 100;
      })
    ])
  );
  const seriesOf = (id: EuroJourneyCaseId): readonly (number | null)[] => must(historySeries.get(id), `serie storica ${id}`);
  const valueIn = (id: EuroJourneyCaseId, when: number): number | null => seriesOf(id)[years.indexOf(when)] ?? null;
  // I punti che la risposta cita, disegnati sempre (D31): ECharts dirada i simboli sui grafici
  // stretti, un markPoint resta.
  const pickedPoints = (points: readonly (readonly [number, number | null])[]): readonly EChartsMarkPointItem[] =>
    points.flatMap(([index, value]) =>
      index < 0 || value === null
        ? []
        : [
            {
              coord: [index, value] as const,
              symbol: "circle",
              symbolSize: pointSize(theme, "selected"),
              itemStyle: selectedPoint(theme),
              label: { show: false }
            }
          ]
    );
  const renderHistory = (caseId: EuroJourneyCaseId): void => {
    const firstYear = must(years[0], "primo anno");
    // I confronti si fanno dentro lo stesso metodo di calcolo: dal 2024 Eurostat usa un altro
    // modello, e un salto a cavallo del cambio non si legge come un cambio delle tasse. Il
    // confronto si ferma all'anno prima della prima interruzione.
    const endYear = firstBreak - 1 > firstYear && firstBreak <= year ? firstBreak - 1 : year;
    const first = valueIn(caseId, firstYear);
    const end = valueIn(caseId, endYear);
    const last = valueIn(caseId, year);
    const answer = part(root, "[data-history-answer]");
    answer.innerHTML =
      first === null || end === null
        ? ""
        : answerBlock(
            t`${caseName(caseId)}, ${endYear}: euro nel carrello su 100 € di costo del lavoro`,
            tenthsEuro(end),
            t`Nel ${firstYear} erano ${tenthsEuro(first)}.`
          );
    // La scoperta non dipende dal profilo scelto: la distanza fra la linea dello stipendio basso e
    // quella dello stipendio alto, due single che differiscono solo per quanto guadagnano.
    const gap = (when: number): number | null => {
      const low = valueIn("low", when);
      const high = valueIn("high", when);
      return low === null || high === null ? null : Math.abs(low - high);
    };
    const gapFirst = gap(firstYear);
    const gapEnd = gap(endYear);
    // Le interruzioni che cadono dentro il grafico, ciascuna con la sua linea tratteggiata.
    const shownBreaks = breakYears.filter(when => years.includes(when));
    const broken = endYear !== year && last !== null;
    part(root, "[data-history-readout]").innerHTML = [
      gapFirst === null || gapEnd === null
        ? ""
        : readoutItem(
            t`Fra stipendio basso e stipendio alto, ${endYear}`,
            tenthsEuro(gapEnd),
            t`di distanza su 100 €; nel ${firstYear} erano ${tenthsEuro(gapFirst)}`
          ),
      broken
        ? readoutItem(
            t`Con il nuovo calcolo di Eurostat, ${year}`,
            tenthsEuro(last),
            t`nel carrello su 100 €: non si confronta con gli anni prima del ${firstBreak}`
          )
        : ""
    ].join("");
    part(root, "[data-history-note]").textContent = broken
      ? t`Calcolo del portale su dati Eurostat. Dal ${firstBreak} Eurostat calcola in un altro modo: i confronti si fermano al ${endYear}.`
      : t`Calcolo del portale su dati Eurostat, con la spesa media.`;
    const chartNode = part(root, "[data-history-chart]");
    chartNode.setAttribute("aria-label", answer.textContent);
    if (charts.history) {
      charts.history.setOption(
        {
          animation: false,
          // A destra lo spazio per il nome del profilo scritto in fondo alla linea.
          grid: chartGrid(theme, { right: 64 }),
          tooltip: {
            ...tooltipBase,
            formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
              const index = params[0]?.dataIndex ?? 0;
              return `<b>${years[index] ?? ""}</b><br>${CASE_IDS.map(id => {
                const value = seriesOf(id)[index];
                return `${dot(id === caseId ? theme.primary : theme.aggregateGrey)}${escapeHtml(caseName(id))}: <b>${value === null || value === undefined ? t`n.d.` : tenthsEuro(value)}</b>`;
              }).join("<br>")}`;
            }
          },
          xAxis: categoryAxis(years),
          yAxis: valueAxis(value => euros(value)),
          series: CASE_IDS.map((id): EChartsSeries => ({
            id,
            name: caseName(id),
            type: "line",
            z: id === caseId ? 3 : 2,
            showSymbol: false,
            symbol: "circle",
            symbolSize: pointSize(theme, "selected"),
            data: [...seriesOf(id)],
            // Il nome del profilo scritto in fondo alla linea: la legenda non serve, e il testo
            // resta inchiostro anche per il profilo scelto: il colore della serie sta nella linea.
            endLabel: {
              show: true,
              distance: 6,
              formatter: shortCaseName(id),
              ...chartName(theme, id === caseId, id === caseId ? theme.ink : theme.muted)
            },
            // Gli spessori dell'Italia fra gli altri paesi (/europa, /crescita): il profilo scelto
            // è la linea in primo piano, gli altri stanno dietro.
            lineStyle: chartLine(theme, id === caseId ? theme.primary : theme.aggregateGrey, id === caseId ? "focus" : "peer"),
            itemStyle: { color: id === caseId ? theme.primary : theme.aggregateGrey },
            ...(id === caseId
              ? {
                  markPoint: {
                    data: pickedPoints([
                      [years.indexOf(firstYear), first],
                      [years.indexOf(endYear), end]
                    ])
                  }
                }
              : {}),
            ...(id === caseId && shownBreaks.length > 0
              ? {
                  markLine: {
                    silent: true,
                    symbol: "none",
                    data: shownBreaks.map(when => ({
                      xAxis: years.indexOf(when),
                      lineStyle: seriesBreak(theme),
                      // In basso, dove l'asse da zero lascia spazio: in alto la scritta
                      // copriva le linee sul telefono.
                      label: { show: true, position: "insideStartTop", ...chartName(theme, false, theme.muted), formatter: t`nuovo modello` }
                    }))
                  }
                }
              : {})
          }))
        },
        { notMerge: true }
      );
    }
    fillScrollTable(
      part(root, "[data-history-caption]"),
      part(root, "[data-history-table]"),
      t`Euro che arrivano nel carrello su 100 euro di costo del lavoro (spesa media). Calcolo del portale su dati Eurostat; (b) segna gli anni in cui Eurostat interrompe la serie perché cambia il modello di calcolo.`,
      `<tr><th scope="col">${t`Anno`}</th>${CASE_IDS.map(id => `<th scope="col"${id === caseId ? ' class="is-italy"' : ""}>${escapeHtml(caseName(id))}</th>`).join("")}</tr>`,
      [...years]
        .reverse()
        .map(
          when =>
            `<tr><th scope="row">${when}${breakYears.includes(when) ? " (b)" : ""}</th>${CASE_IDS.map(id => {
              const value = valueIn(id, when);
              return cell(caseName(id), value === null ? t`n.d.` : tenthsEuro(value), id === caseId ? "is-italy" : "");
            }).join("")}</tr>`
        )
        .join("")
    );
  };

  // ---------------------------------------------------------------- il risparmio
  // Tutto in euro dell'anno: il confronto giusto è con quanto serve per comprare le stesse cose, non
  // fra euro del 2002 ed euro di oggi. Le tasse sono quelle davvero pagate, anno per anno.
  const renderSavings = (): void => {
    const note = part(root, "[data-savings-note]");
    if (inflation === null) {
      note.textContent = t`Manca l’indice dei prezzi ISTAT: lo scenario del risparmio non si può calcolare. Riprova ricaricando la pagina.`;
      part(root, "[data-savings-values]").hidden = true;
      part(root, "#journey-savings-more").hidden = true;
      return;
    }
    const path = savingsPath(snapshot.bondYields, inflation, snapshot.rates.governmentBonds, coverage.startYear, SAVED_AMOUNT);
    const last = must(path.at(-1), "ultimo anno del risparmio");
    const span = path.length - 1;
    // Gli anni in cui il rendimento, tolte le tasse di quell'anno, è stato sotto l'inflazione.
    const lostYears = path.filter(point => {
      const tax = rateOn(snapshot.rates.governmentBonds, `${point.year}-12-31`);
      return point.yieldRate !== null && point.inflationRate !== null && tax !== null && point.yieldRate * (1 - tax / 100) < point.inflationRate;
    }).length;
    const answer = part(root, "[data-savings-answer]");
    answer.innerHTML = answerBlock(
      t`In BTP decennali, ${last.year}, tolte le tasse`,
      euros(last.bondNet),
      t`partendo dai 1.000 euro messi da parte nel ${coverage.startYear}`
    );
    // Le cifre di contorno: i soldi fermi, quanto serve per stare dietro ai prezzi, le tasse pagate.
    part(root, "[data-savings-values]").innerHTML = [
      readoutItem(t`Sotto il materasso`, euros(last.mattress), t`gli stessi euro di partenza`),
      readoutItem(t`Per comprare le stesse cose`, euros(last.needed), t`euro del ${last.year}`),
      readoutItem(t`Tasse sugli interessi`, euros(last.taxesPaid), t`pagate in ${span} anni`)
    ].join("");
    // La scoperta: il risparmio che viene dallo stipendio ha già pagato, e sugli interessi si paga
    // di nuovo, anche sulla parte che copre solo l'inflazione.
    part(root, "[data-savings-aha]").textContent =
      t`Se vengono dallo stipendio, quei 1.000 euro hanno già pagato contributi e imposte. Sugli interessi si paga ancora, anche sulla parte che serve solo a stare dietro ai prezzi.`;
    part(root, "[data-savings-lost]").textContent =
      lostYears === 1
        ? t`In un anno su ${span} il BTP, tolte le tasse, ha reso meno dell’inflazione: le tasse si sono pagate lo stesso.`
        : lostYears > 1
          ? t`In ${lostYears} anni su ${span} il BTP, tolte le tasse, ha reso meno dell’inflazione: le tasse si sono pagate lo stesso.`
          : "";
    // Le quattro linee: la soglia dei prezzi (inchiostro, tratteggiata), il BTP senza tasse (il
    // gradino chiaro del primario, --primary-mid, che theme.ts chiama stack3), il BTP dopo le
    // tasse (il primario, la linea della risposta) e i soldi fermi (il grigio degli aggregati).
    // La grammatica dei grafici del sito: pieno per ciò che si osserva, tratteggiato per ciò che
    // non è un'osservazione ordinaria (una soglia, un'ipotesi); niente puntinato. La linea della
    // risposta è in primo piano, le altre stanno dietro. Le classi della legenda stanno scritte
    // intere: il controllo del foglio di stile le cerca nel codice.
    const lines: readonly (readonly [SavingsLine, string, string, string, "dashed" | "solid"])[] = [
      ["needed", "is-needed", t`Quanto serve per comprare le stesse cose`, theme.ink, "dashed"],
      ["bondGross", "is-bondGross", t`BTP se non ci fossero tasse`, theme.stack3, "dashed"],
      ["bondNet", "is-bondNet", t`BTP dopo le tasse`, theme.primary, "solid"],
      ["mattress", "is-mattress", t`Sotto il materasso`, theme.aggregateGrey, "solid"]
    ];
    part(root, "[data-savings-legend]").innerHTML = lines
      .map(([, className, label]) => `<span class="${className}"><i aria-hidden="true"></i>${escapeHtml(label)}</span>`)
      .join("");
    part(root, "[data-savings-chart]").setAttribute("aria-label", `${answer.textContent} ${t`Per comprare le stesse cose ne servono ${euros(last.needed)}.`}`);
    whenOpen("#journey-savings-more", () => {
      charts.savings = chartOn("[data-savings-chart]");
      charts.savings?.setOption(
        {
          animation: false,
          grid: chartGrid(theme),
          tooltip: {
            ...tooltipBase,
            formatter: (params: readonly EChartsAxisTooltipParams[]): string => {
              const point = path[params[0]?.dataIndex ?? 0];
              if (point === undefined) return "";
              return `<b>${point.year}</b><br>${lines.map(([key, , label, color]) => `${dot(color)}${escapeHtml(label)}: <b>${euros(point[key])}</b>`).join("<br>")}`;
            }
          },
          xAxis: categoryAxis(path.map(point => point.year)),
          yAxis: valueAxis(value => euros(value)),
          series: lines.map(([key, , label, color, dash]): EChartsSeries => ({
            id: key,
            name: label,
            type: "line",
            showSymbol: false,
            data: path.map(point => point[key]),
            lineStyle: chartLine(theme, color, key === "bondNet" ? "series" : "peer", dash),
            itemStyle: { color },
            // L'ultimo anno del BTP dopo le tasse è la cifra della risposta: il punto resta disegnato.
            ...(key === "bondNet" ? { markPoint: { data: pickedPoints([[path.length - 1, last.bondNet]]) } } : {})
          }))
        },
        { notMerge: true }
      );
    });
    fillScrollTable(
      part(root, "[data-savings-caption]"),
      part(root, "[data-savings-table]"),
      t`1.000 euro del ${coverage.startYear}, euro correnti. Rendimento: BTP decennale, media dell’anno (Eurostat). Inflazione: ISTAT, indice NIC. Scenario calcolato dal portale.`,
      `<tr><th scope="col">${t`Anno`}</th><th scope="col">${t`Rendimento`}</th><th scope="col">${t`Inflazione`}</th><th scope="col">${t`Stesse cose`}</th><th scope="col">${t`BTP netto`}</th><th scope="col">${t`Tasse pagate`}</th></tr>`,
      [...path]
        .reverse()
        .map(
          point =>
            `<tr><th scope="row">${point.year}</th>${cell(t`Rendimento`, point.yieldRate === null ? "–" : `${twoDecimals.format(point.yieldRate)}%`)}${cell(t`Inflazione`, point.inflationRate === null ? "–" : `${oneDecimal.format(point.inflationRate)}%`)}${cell(t`Stesse cose`, euros(point.needed))}${cell(t`BTP netto`, euros(point.bondNet))}${cell(t`Tasse pagate`, euros(point.taxesPaid))}</tr>`
        )
        .join("")
    );
  };

  // ---------------------------------------------------------------- disegno e scelte
  // Il profilo cambia le schede che parlano di chi lavora: monete, carrelli e serie storica.
  const renderCase = (): void => {
    const caseId = readCase(root);
    root.dataset["journeyCase"] = caseId;
    stopPlayback();
    renderChips(caseId);
    const value = journey(snapshot, caseId, COINS_BASKET, year);
    if (value !== null) {
      renderCoins(value, caseId);
      renderReceipt(value, caseId);
      renderCalendar(value);
    }
    renderCarts(caseId);
    renderHistory(caseId);
  };

  // Il viaggio a tappe: all'inizio tutte le monete sono del lavoro, poi ogni destinazione si
  // prende le sue, nell'ordine in cui succede. Chi ha chiesto meno movimento vede subito la fine.
  const play = (): void => {
    const value = journey(snapshot, readCase(root), COINS_BASKET, year);
    if (value === null) return;
    if (playback.playing) {
      stopPlayback();
      captionNode.textContent = idleCaption;
      return;
    }
    const coins = allocateCoins(value);
    const captions: Readonly<Record<StepId, string>> = {
      employer: t`${coins.counts.employer} monete vanno all’INPS: sono i contributi che versa il datore di lavoro.`,
      employee: t`${coins.counts.employee} vanno all’INPS dalla tua busta paga: i contributi a carico tuo.`,
      incomeTax: t`${coins.counts.incomeTax} sono imposte sul reddito.`,
      consumption: t`Quando spendi, ${coins.counts.consumption} finiscono in ${consumptionName}.`,
      goods:
        coins.extra === 0
          ? t`Restano ${coins.counts.goods} monete di cose nel carrello.`
          : coins.extra === 1
            ? t`Restano ${coins.counts.goods} monete di cose nel carrello, più 1 tratteggiata: un trasferimento ricevuto, speso anche lui.`
            : t`Restano ${coins.counts.goods} monete di cose nel carrello, più ${coins.extra} tratteggiate: i trasferimenti ricevuti, spesi anche loro.`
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
      root.dataset["journeyCase"] = caseButton.dataset["case"];
      writeChoice(CASE_PARAM, caseButton.dataset["case"] === "average" ? null : caseButton.dataset["case"]);
      renderCase();
      return;
    }
    if (target?.closest("button[data-play]")) {
      play();
      return;
    }
    // Condividi, nel piede di ogni scheda: l'indirizzo della pagina, col sistema del telefono o
    // negli appunti (sharePage, lo stesso del piede delle schede di /pensioni).
    const share = target?.closest("button[data-share]");
    if (share instanceof HTMLButtonElement) sharePage(window.location.href, share);
  };
  // Il grafico della benzina nasce quando il lettore apre la serie; un anno toccato cambia solo il
  // litro qui sopra, non le altre schede.
  whenOpen("#journey-fuel-more", () => {
    charts.fuel = chartOn("[data-fuel-chart]");
    const chart = charts.fuel;
    if (chart === null) return;
    const pick = (index: number): void => {
      const picked = fuelYears[index]?.year;
      if (picked === undefined || picked === fuelYear().year) return;
      root.dataset["journeyFuelYear"] = String(picked);
      writeChoice(FUEL_YEAR_PARAM, picked === latestFuelYear ? null : String(picked));
      renderFuel();
    };
    chart.getZr().on("click", event => {
      pick(Math.round(chart.convertFromPixel({ xAxisIndex: 0 }, event.offsetX)));
    });
    // Da tastiera, come gli altri grafici del sito: il grafico è un solo stop di tabulazione, un
    // cursore sugli anni; le frecce vanno all'anno prima e dopo, Home e Fine agli estremi.
    const node = part(root, "[data-fuel-chart]");
    node.tabIndex = 0;
    node.setAttribute("role", "slider");
    node.setAttribute("aria-orientation", "horizontal");
    node.setAttribute("aria-valuemin", String(firstFuelYear));
    node.setAttribute("aria-valuemax", String(latestFuelYear));
    node.addEventListener("keydown", event => {
      const index = fuelYears.findIndex(item => item.year === fuelYear().year);
      const next =
        event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? Math.max(0, index - 1)
          : event.key === "ArrowRight" || event.key === "ArrowUp"
            ? Math.min(fuelYears.length - 1, index + 1)
            : event.key === "Home"
              ? 0
              : event.key === "End"
                ? fuelYears.length - 1
                : null;
      if (next === null) return;
      event.preventDefault();
      pick(next);
    });
    renderFuel();
  });

  renderCase();
  renderFuel();
  renderSavings();
  root.removeAttribute("aria-busy");
  // Un link con l'anno del litro porta alla scheda della benzina, come i link condivisi delle altre
  // schede del sito.
  if (sharedFuelYear) part(root, "#journey-fuel").scrollIntoView({ block: "start" });
}

// La frase d'apertura della pagina, scritta dallo snapshot: il profilo medio, la spesa media e
// l'ultimo anno, nella stessa unità delle monete (su 100 euro di lavoro, quante arrivano nel
// carrello). Non si confronta con il 2002: nel 2024 Eurostat è passata dal modello OCSE a quello
// del Centro comune di ricerca, e buona parte della differenza viene dal cambio di modello; il
// confronto nel tempo sta nella scheda storica, dove l'interruzione è segnata. Sta fuori da
// mountEuroJourney perché vive nell'intestazione della pagina, sopra la scheda, e app.ts la
// scrive anche se i grafici non partono. Restituisce HTML: la frase della risposta è in neretto,
// come nell'apertura delle altre pagine; i valori sono numeri formattati, niente testo libero.
export function euroJourneyLead(snapshot: EuroJourneySnapshot, { t, locale }: MountEuroJourneyOptions): string {
  const year = snapshot.coverage.latestYear;
  const latest = journey(snapshot, "average", COINS_BASKET, year);
  if (latest === null) return "";
  // Le cento monete del costo del lavoro: quelle che arrivano nel carrello e le altre.
  const goods = allocateCoins(latest).counts.goods;
  // «Stipendio medio» è la prima parola di gergo della pagina: la spiega la parentesi, con la cifra.
  const gross = `${numberFormat(locale, { maximumFractionDigits: 0 }).format(latest.gross)}\u00a0€`;
  const answer = `<b>${t`di 100 euro che il suo lavoro costa, nel carrello ne arrivano ${goods}.`}</b>`;
  return t`Per chi guadagna lo stipendio medio (${gross} lordi l’anno nel ${year}, la media di chi lavora nell’industria e nei servizi), ${answer} Gli altri ${100 - goods} vanno in contributi, imposte sul reddito, IVA e accise.`;
}
