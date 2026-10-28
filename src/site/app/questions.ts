// Il carosello delle domande in cima alla home: una domanda per scheda, con la risposta in
// cifre già scritta nell'HTML (scripts/build-leads.ts, con le funzioni di leads.ts). Gli snapshot
// delle pagine arrivano dopo, in parallelo: servono ai piccoli grafici, e la cifra si riscrive solo
// se è cambiata. Se un file non arriva, quella scheda resta senza grafico invece di far saltare la
// home.

import { renderEchartsSparkline, type MiniBar } from "./charts.ts";
import { formatBillions, formatPersonCount, formatPersonRound, MONEY_FORMATTERS, numberFormatter } from "./format.ts";
import { LANG, localHref, t } from "./i18n.ts";
import { onThemeChange } from "./theme-switch.ts";
import { escapeLabel } from "../text.ts";
import { bandCounts, debtCardAnswer, euroAmount, incomeCardAnswer, labourCardAnswer, pensionsCardAnswer, wealthCardAnswer, type CardAnswer } from "../leads.ts";
import { NAV_LINKS } from "./nav.ts";
import { must, mustBe, SnapshotError } from "../errors.ts";
import {
  isComeVaSnapshot,
  isDebtSnapshot,
  isIncomeSnapshot,
  isPensionsSnapshot,
  isWealthSnapshot,
  type ComeVaSnapshot,
  type DebtSnapshot,
  type IncomeSnapshot,
  type PensionsSnapshot,
  type SnapshotGuard,
  type WealthSnapshot
} from "../types.ts";

// La risposta di una scheda: la cifra grande e la frase che la spiega (le scrive leads.ts, nel
// browser e nell'HTML), e le barre degli ultimi anni. bars può essere vuoto: la scheda dei redditi
// non ha una serie storica, e una tela vuota sarebbe peggio che niente.
interface QuestionAnswer extends CardAnswer {
  readonly bars: readonly MiniBar[];
  // "line" per una serie storica (conta la forma), "bars" per una distribuzione (conta la
  // lunghezza di ogni barra, che è un conteggio).
  readonly shape?: "bars" | "line" | undefined;
  // Quale barra è piena, quando non è l'ultima: sulla distribuzione dei redditi la coda
  // ("oltre 300.000") è la classe meno numerosa, e riempirla direbbe il contrario del vero.
  readonly highlight?: number | undefined;
  // Come si legge una barra quando il dito la tocca: senza, il tooltip stamperebbe il numero
  // grezzo (3095887600000) invece di "3095,9 mld €".
  readonly formatValue: (value: number) => string;
}

// Una scheda del carosello: il nome con cui l'HTML la conosce (data-lead="card-<id>-value"), la
// pagina a cui porta, la fonte dichiarata e la funzione che scarica il suo snapshot e ne ricava la
// risposta. Il tipo dello snapshot resta dentro questionCard().
interface QuestionCard {
  readonly id: string;
  readonly href: string;
  readonly source: string;
  readonly load: () => Promise<QuestionAnswer | null>;
}

function questionCard<T>(
  id: string,
  href: string,
  source: string,
  path: string,
  guard: SnapshotGuard<T>,
  answer: (snapshot: T) => QuestionAnswer | null
): QuestionCard {
  return {
    id,
    href,
    source,
    load: async () => {
      const response = await fetch(path);
      if (!response.ok) throw new SnapshotError(path, `risposta ${response.status}`);
      const payload: unknown = await response.json();
      if (!guard(payload)) throw new SnapshotError(path, "forma inattesa");
      return answer(payload);
    }
  };
}

// Le serie storiche partono tutte dalla stessa annata, ricavata dagli snapshot (sei anni prima
// della più corta): finestre diverse una accanto all'altra sarebbero un'incoerenza gratuita, e un
// anno scritto a mano invecchierebbe al primo npm run sync.
const CARD_SPARK_YEARS = 7;

function debtCard(): QuestionCard {
  return questionCard("debt", "/debito-pubblico", t`Debito pubblico · Eurostat`, "/data/debt.json", isDebtSnapshot, (snapshot: DebtSnapshot) => {
    const answer = debtCardAnswer(t, MONEY_FORMATTERS, LANG, snapshot);
    if (!answer) return null;
    return { ...answer, bars: snapshot.stock.map(row => ({ label: String(row.year), value: row.euro })), formatValue: formatBillions, shape: "line" };
  });
}

function pensionsCard(): QuestionCard {
  return questionCard("pensions", "/pensioni", t`Pensioni · Eurostat`, "/data/pensions.json", isPensionsSnapshot, (snapshot: PensionsSnapshot) => {
    const answer = pensionsCardAnswer(t, MONEY_FORMATTERS, snapshot);
    if (!answer) return null;
    return { ...answer, bars: snapshot.expenditure.map(row => ({ label: String(row.year), value: row.total })), formatValue: formatBillions, shape: "line" };
  });
}

// I trimestri di Eurostat arrivano come "2026-Q1": per lo sparkline serve l'anno, e di ogni
// anno si tiene l'ultimo trimestre pubblicato, come fa la tabella di /lavoro.
function yearlyFromQuarters(quarters: readonly string[], values: readonly number[]): readonly MiniBar[] {
  const byYear = new Map<string, number>();
  quarters.forEach((quarter, index) => {
    const year = quarter.slice(0, 4);
    const value = values[index];
    if (year.length === 4 && value !== undefined) byYear.set(year, value);
  });
  return [...byYear.entries()].map(([label, value]) => ({ label, value }));
}

function labourCard(): QuestionCard {
  return questionCard("labour", "/lavoro", t`Lavoro · Eurostat`, "/data/come-va.json", isComeVaSnapshot, (snapshot: ComeVaSnapshot) => {
    const answer = labourCardAnswer(t, MONEY_FORMATTERS, snapshot);
    if (!answer) return null;
    return {
      ...answer,
      bars: yearlyFromQuarters(snapshot.labour.quarters, snapshot.labour.employed),
      formatValue: value => formatPersonRound(value * 1000),
      shape: "line"
    };
  });
}

function wealthCard(): QuestionCard {
  return questionCard("wealth", "/ricchezza", t`Ricchezza · Banca d’Italia`, "/data/wealth.json", isWealthSnapshot, (snapshot: WealthSnapshot) => {
    const answer = wealthCardAnswer(t, MONEY_FORMATTERS, snapshot);
    if (!answer) return null;
    // La serie è la mediana, la stessa cosa che dice la cifra: la ricchezza netta di tutte le
    // famiglie sale mentre la mediana scende, e disegnarla sotto la cifra direbbe il contrario.
    return {
      ...answer,
      bars: snapshot.series.map(row => ({ label: String(row.year), value: row.medianWealth })),
      formatValue: value => euroAmount(t, MONEY_FORMATTERS, value),
      shape: "line"
    };
  });
}

// L'estremo di una classe di reddito, per l'asse: "0", "300.000". Le classi aperte (la prima
// e l'ultima) hanno un estremo nullo, e lì si scrive solo l'altro.
function bandEdge(value: number | null): string {
  return value === null ? "" : numberFormatter.format(value);
}

// La classe di reddito più numerosa: è lì che sta il grosso dei contribuenti, ed è la barra
// che ha senso riempire in una distribuzione.
function modalBandIndex(counts: readonly number[]): number {
  let best = 0;
  let bestValue = -1;
  counts.forEach((total, index) => {
    if (total > bestValue) {
      bestValue = total;
      best = index;
    }
  });
  return best;
}

function incomeCard(): QuestionCard {
  return questionCard("income", "/redditi", t`Redditi · MEF, Dipartimento delle Finanze`, "/data/income.json", isIncomeSnapshot, (snapshot: IncomeSnapshot) => {
    const answer = incomeCardAnswer(t, MONEY_FORMATTERS, snapshot);
    if (!answer) return null;
    return {
      ...answer,
      // La distribuzione vera: quanti contribuenti in ciascuna delle 34 classi del MEF, sommando
      // le fasce d'età. Le celle non pubblicate restano null, non zero.
      bars: snapshot.bands.map((row, index) => ({
        label: row.label,
        // Sull'asse solo l'estremo in cifre: il nome ufficiale della classe è largo quanto mezza
        // scheda, e resta nel tooltip.
        axisLabel: index === 0 ? bandEdge(row.upper) : bandEdge(row.lower),
        value: snapshot.groups.reduce<number | null>((sum, group) => {
          const count = group.counts[index];
          return count === null || count === undefined ? sum : (sum ?? 0) + count;
        }, null)
      })),
      formatValue: value => t`${formatPersonCount(value)} contribuenti`,
      highlight: modalBandIndex(bandCounts(snapshot))
    };
  });
}

// L'ordine è quello in cui le schede si incontrano scorrendo: si apre sul debito, che è la
// domanda che porta più lettori da fuori. La sesta, "Dove vanno le mie tasse?", è uscita: alla
// stessa domanda risponde il conto dello Stato subito sotto il carosello.
function questionCards(): readonly QuestionCard[] {
  return [debtCard(), pensionsCard(), labourCard(), wealthCard(), incomeCard()];
}

// Il markup di una scheda, quando la home non lo porta già (public/index.html lo porta, con cifra
// e frase scritte da scripts/build-leads.ts: questo è il ripiego).
function cardMarkup(card: QuestionCard, index: number): string {
  const link = NAV_LINKS.find(item => item.href === card.href);
  if (!link) return "";
  return (
    `<article class="question-slide" data-slide="${index}">` +
    `<p class="question-slide-source">${escapeLabel(card.source)}</p>` +
    // h2: sopra le schede c'è il titolo del sito (h1), e un h3 saltava un livello.
    `<h2>${escapeLabel(link.question)}</h2>` +
    `<p class="question-slide-value" data-slide-value data-lead="card-${card.id}-value"><span class="value-skeleton" aria-hidden="true"></span></p>` +
    `<p class="question-slide-lead" data-slide-lead data-lead="card-${card.id}-sentence">${escapeLabel(link.blurb)}</p>` +
    `<div class="question-slide-spark" data-slide-spark role="img" aria-label="${escapeLabel(t`Andamento degli ultimi anni`)}"></div>` +
    // Un comando solo per scheda: il ↗ «Condividi» è uscito (↗ dice «si apre altrove»).
    `<div class="question-slide-actions">` +
    `<a class="question-slide-open" href="${localHref(card.href)}">${escapeLabel(t`Apri la pagina`)}</a>` +
    `</div></article>`
  );
}

// Cifra e frase sono già nell'HTML: quando lo snapshot arriva si riscrivono solo se diverse, così
// la scheda non si muove. Il grafico aspetta le altre schede, perché la sua finestra si sa solo
// quando si sa dove finiscono le altre serie.
async function fillCard(card: QuestionCard, node: HTMLElement): Promise<FilledCard | null> {
  const answer = await card.load();
  if (!answer) return null;
  const value = mustBe(node.querySelector("[data-slide-value]"), HTMLElement, "[data-slide-value]");
  const sentence = mustBe(node.querySelector("[data-slide-lead]"), HTMLElement, "[data-slide-lead]");
  if (value.textContent !== answer.value) value.textContent = answer.value;
  if (sentence.textContent !== answer.sentence) sentence.textContent = answer.sentence;
  return { node, answer };
}

interface FilledCard {
  readonly node: HTMLElement;
  readonly answer: QuestionAnswer;
}

// L’anno da cui partono tutte le serie storiche: sei anni prima della più corta, così anche
// la scheda che resta più indietro (le pensioni di Eurostat, ferme al 2023) porta i suoi sette
// punti invece di ridursi a tre. Le altre ne portano qualcuno in più, e va bene: partono dallo
// stesso anno, che è quello che si legge sull’asse.
function commonStartYear(filled: readonly FilledCard[]): number | null {
  const lastYears = filled
    .filter(item => item.answer.shape === "line")
    .map(item => Number(item.answer.bars.at(-1)?.label))
    .filter(year => Number.isFinite(year));
  return lastYears.length ? Math.min(...lastYears) - (CARD_SPARK_YEARS - 1) : null;
}

function drawSpark({ node, answer }: FilledCard, startYear: number | null): void {
  const spark = mustBe(node.querySelector("[data-slide-spark]"), HTMLElement, "[data-slide-spark]");
  // Il grafico prende il nome dalla domanda della sua scheda: cinque etichette identiche
  // ("Andamento degli ultimi anni") lasciavano chi legge con lo screen reader senza sapere
  // di quale scheda fosse il grafico appena annunciato.
  const question = node.querySelector("h2")?.textContent ?? "";
  // La finestra vale per le serie storiche. La scheda dei redditi non ha anni sull’asse ma le
  // 34 classi di reddito del MEF, e tagliarle vorrebbe dire mostrarne una parte come se
  // fossero tutte.
  const bars = answer.shape === "line" && startYear !== null ? answer.bars.filter(bar => Number(bar.label) >= startYear) : answer.bars;
  if (!bars.length) {
    spark.hidden = true;
    return;
  }
  // Con l'asse: nella scheda c'è posto per le due etichette estreme e per il tooltip, e un
  // grafico che si interroga è un grafico, non un fregio sotto il numero.
  // Il nome dice anche da dove parte e dove arriva la serie: senza, i valori stavano solo nel
  // tooltip (HIG Charts, «it's rarely enough to merely report a data value unless you also include
  // context»).
  const valued = bars.flatMap(bar => (bar.value === null ? [] : [{ label: bar.label, value: bar.value }]));
  const firstBar = valued[0];
  const lastBar = valued.at(-1);
  // La scheda dei redditi non disegna anni ma le classi di reddito: il nome lo dice, invece di
  // annunciare un «andamento» e leggere «dal minore di -1.000 al oltre 300.000».
  const yearly = answer.shape === "line";
  const span =
    firstBar && lastBar && firstBar !== lastBar
      ? ` ${
          yearly
            ? t`Dal ${firstBar.label} (${answer.formatValue(firstBar.value)}) al ${lastBar.label} (${answer.formatValue(lastBar.value)}).`
            : t`Dalla classe «${firstBar.label}» (${answer.formatValue(firstBar.value)}) alla classe «${lastBar.label}» (${answer.formatValue(lastBar.value)}).`
        }`
      : "";
  const kind = yearly ? t`Andamento degli ultimi anni` : t`Contribuenti per classe di reddito`;
  renderEchartsSparkline(spark, bars, {
    ariaTitle: `${question ? `${kind}: ${question}` : kind}${span}`,
    formatValue: answer.formatValue,
    axis: true,
    highlight: answer.highlight,
    shape: answer.shape ?? "bars"
  });
}

// Gli indicatori sono le posizioni in cui la fila si può fermare, non le schede: con tre
// schede visibili su cinque le posizioni raggiungibili sono tre, e cinque punti sopra tre
// posizioni saltano per forza — al secondo tocco il punto acceso non era quello scelto. Il
// numero dei punti si rifà a ogni ridimensionamento, perché quante schede si vedono insieme
// dipende dalla larghezza.
//
// Prima qui c’era un IntersectionObserver: segue bene una scheda per volta, ma quando se ne
// vedono tre accende l’ultima entrata nella finestra, cioè l’opposto di quella a cui si è
// arrivati. Il punto acceso e il contatore ora leggono la stessa cosa, la prima scheda a
// sinistra, e non possono più dire due numeri diversi.
interface Indicators {
  readonly refresh: () => void;
  readonly slides: () => readonly HTMLElement[];
  readonly current: () => number;
}

function trackSlides(track: HTMLElement): readonly HTMLElement[] {
  return [...track.querySelectorAll(".question-slide")].map(node => mustBe(node, HTMLElement, ".question-slide"));
}

// La scheda a cui si è arrivati: quella con il bordo sinistro più vicino al bordo sinistro
// della fila, cioè quella su cui lo scatto si è fermato. Prendere la prima che supera quel
// bordo sbagliava di uno in fondo alla fila: lì la scheda precedente sporge ancora di una
// dozzina di pixel, e il contatore diceva "domanda 4 di 5" con la quinta a schermo pieno.
function leadingIndex(track: HTMLElement, slides: readonly HTMLElement[]): number {
  const left = track.getBoundingClientRect().left;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  slides.forEach((slide, index) => {
    const distance = Math.abs(slide.getBoundingClientRect().left - left);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

// Quante schede stanno nella fila per intero: da lì nasce il numero delle posizioni, cioè dei
// punti. Almeno una, altrimenti una scheda più larga della fila cancellerebbe gli indicatori.
function slidesPerView(track: HTMLElement, slides: readonly HTMLElement[]): number {
  const first = slides[0];
  if (!first) return 1;
  const width = first.getBoundingClientRect().width;
  if (width <= 0) return 1;
  return Math.max(Math.min(Math.round(track.clientWidth / (width + trackGap(track))), slides.length), 1);
}

function trackGap(track: HTMLElement): number {
  const gap = Number.parseFloat(getComputedStyle(track).columnGap);
  return Number.isFinite(gap) ? gap : 0;
}

function bindIndicators(track: HTMLElement, dots: HTMLElement, counter: HTMLElement | null): Indicators {
  let slides = trackSlides(track);
  // Il numero dei punti cambia solo quando cambia la larghezza, non a ogni scorrimento:
  // ridisegnarli sotto il dito toglierebbe il fuoco al punto appena toccato.
  const drawDots = (): void => {
    const stops = Math.max(slides.length - slidesPerView(track, slides) + 1, 1);
    dots.hidden = stops < 2;
    dots.innerHTML = Array.from(
      { length: stops },
      (_, index) => `<button type="button" class="question-dot" data-dot="${index}" aria-label="${t`Vai alla domanda ${index + 1}`}"></button>`
    ).join("");
  };
  const showState = (): void => {
    const index = leadingIndex(track, slides);
    dots.querySelectorAll(".question-dot").forEach(dot => {
      const node = mustBe(dot, HTMLButtonElement, ".question-dot");
      const active = Number(node.dataset["dot"]) === index;
      node.classList.toggle("active", active);
      node.setAttribute("aria-current", String(active));
    });
    // Il contatore dice le schede che si vedono, non solo la prima: con tre schede a schermo
    // «Domanda 3 di 5» in fondo alla fila sembrava dire che 4 e 5 erano ancora da vedere.
    const last = Math.min(index + slidesPerView(track, slides), slides.length);
    if (counter) counter.textContent = last > index + 1 ? t`Domande ${index + 1}–${last} di ${slides.length}` : t`Domanda ${index + 1} di ${slides.length}`;
  };
  const refresh = (): void => {
    slides = trackSlides(track);
    drawDots();
    showState();
  };
  track.addEventListener("scroll", showState, { passive: true });
  window.addEventListener("resize", refresh);
  refresh();
  return { refresh, slides: () => slides, current: () => leadingIndex(track, slides) };
}

// Si porta in testa una scheda precisa, al suo scatto, senza chiedere un’animazione.
// scrollBy con un passo calcolato e behavior "smooth" faceva due cose fragili in una: il
// punto d’arrivo poteva cadere fra due scatti, e se l’animazione non parte (browser che la
// disattivano, prefers-reduced-motion, pannelli incorporati) il comando non muove niente e
// il lettore vede una freccia che non fa nulla. Qui l’arrivo è il bordo della scheda, cioè
// già uno scatto, e lo scorrimento avviene comunque.
function scrollToSlide(track: HTMLElement, slides: readonly HTMLElement[], index: number): void {
  const target = slides[Math.min(Math.max(index, 0), slides.length - 1)];
  if (!target) return;
  track.scrollLeft = target.offsetLeft - track.offsetLeft;
}

// Le frecce si spengono agli estremi: una freccia che non porta da nessuna parte dice che il
// carosello è rotto. La soglia di un pixel è il residuo dell'arrotondamento del browser.
function updateSteps(container: HTMLElement, track: HTMLElement): void {
  // La tolleranza è il margine interno della fila: a riposo sulla prima scheda scrollLeft
  // vale quel margine, non zero, e con un confronto secco la freccia indietro resterebbe
  // accesa sulla prima domanda.
  const slack = Number.parseFloat(getComputedStyle(track).paddingLeft) + 1;
  const atStart = track.scrollLeft <= slack;
  const atEnd = track.scrollLeft >= track.scrollWidth - track.clientWidth - slack;
  container.querySelectorAll("[data-question-step]").forEach(node => {
    const button = mustBe(node, HTMLButtonElement, "[data-question-step]");
    button.disabled = button.dataset["questionStep"] === "-1" ? atStart : atEnd;
  });
}

export function renderHomeCarousel(): void {
  const host = document.querySelector("[data-question-carousel]");
  if (!host) return;
  const container = mustBe(host, HTMLElement, "[data-question-carousel]");
  const cards = questionCards();
  // La home porta già il carosello nell'HTML, con cifre e frasi (D33): qui lo si collega e basta.
  // Riscriverlo dopo i dati spostava il conto dello Stato di 600px sul telefono.
  if (!container.querySelector("[data-question-track]"))
    container.innerHTML =
      `<div class="question-head"><p class="question-counter" data-question-counter>${t`Domanda ${1} di ${cards.length}`}</p>` +
      // Le frecce sono l'unico comando visibile su desktop: lì il dito non trascina e la
      // rotellina scorre la pagina, non la fila, quindi senza di loro le schede oltre la terza
      // non si raggiungono. Sul telefono restano e affiancano il trascinamento.
      `<div class="question-steps"><button type="button" class="question-step" data-question-step="-1" aria-label="${t`Domanda precedente`}"><span aria-hidden="true">‹</span></button>` +
      `<button type="button" class="question-step" data-question-step="1" aria-label="${t`Domanda successiva`}"><span aria-hidden="true">›</span></button></div></div>` +
      `<div class="question-track" data-question-track>${cards.map((card, index) => cardMarkup(card, index)).join("")}</div>` +
      // Sotto la fila solo i punti. Le pastiglie dei temi (Tutte e i tre gruppi del menu) sono
      // uscite: con cinque schede filtrare non serviva, ripetevano i gruppi del menu, e «E
      // rispetto agli altri?» svuotava il carosello, perché nessuna scheda sta in quel gruppo.
      `<div class="question-dots" role="group" aria-label="${t`Vai a una domanda`}" data-question-dots></div>`;
  const track = mustBe(container.querySelector("[data-question-track]"), HTMLElement, "[data-question-track]");
  const counter = container.querySelector("[data-question-counter]");
  const indicators = bindIndicators(
    track,
    mustBe(container.querySelector("[data-question-dots]"), HTMLElement, "[data-question-dots]"),
    counter === null ? null : mustBe(counter, HTMLElement, "[data-question-counter]")
  );
  const steps = (): void => {
    updateSteps(container, track);
  };
  track.addEventListener("scroll", steps, { passive: true });
  window.addEventListener("resize", steps);
  steps();
  // Le frecce da tastiera fanno quello che fanno le frecce sullo schermo, ma solo quando il
  // fuoco è dentro il carosello: altrove sono la scorciatoia degli anni sui grafici.
  track.tabIndex = 0;
  track.setAttribute("role", "group");
  track.setAttribute("aria-label", t`Le domande, una scheda per volta`);
  const step = (direction: number): void => {
    scrollToSlide(track, indicators.slides(), indicators.current() + direction);
    // scrollLeft non emette l’evento di scorrimento in ogni motore: contatore, punti e
    // frecce si aggiornano qui, altrimenti resterebbero sulla scheda di prima.
    indicators.refresh();
    steps();
  };
  track.addEventListener("keydown", event => {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    step(direction);
  });
  container.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sul carosello");
    const arrow = target.closest("[data-question-step]");
    if (arrow) {
      step(Number(must(mustBe(arrow, HTMLElement, "[data-question-step]").dataset["questionStep"], "data-question-step")));
      return;
    }
    // Anche gli indicatori portano dove dicono di portare: sono grandi come un dito e sopra
    // a una fila che scorre, e un lettore che li tocca si aspetta di arrivare a quella scheda.
    const dot = target.closest("[data-dot]");
    if (dot) {
      const index = Number(must(mustBe(dot, HTMLElement, "[data-dot]").dataset["dot"], "data-dot"));
      scrollToSlide(track, indicators.slides(), index);
      indicators.refresh();
      steps();
      return;
    }
  });
  // Gli snapshot arrivano dopo, uno per scheda e in parallelo: la home non aspetta nessuno
  // di loro per disegnarsi. Uno che non arriva lascia la scheda con la sua domanda e la sua
  // fonte: è una scheda in meno che risponde, non una home rotta.
  const pending = cards.map(async (card, index) => {
    const node = track.querySelector(`[data-slide="${index}"]`);
    if (!(node instanceof HTMLElement)) return null;
    try {
      return await fillCard(card, node);
    } catch {
      mustBe(node.querySelector("[data-slide-value]"), HTMLElement, "[data-slide-value]").replaceChildren();
      mustBe(node.querySelector("[data-slide-spark]"), HTMLElement, "[data-slide-spark]").hidden = true;
      return null;
    }
  });
  // I grafici si disegnano quando tutte le schede hanno risposto, perché l’anno di partenza si
  // ricava dalle serie che sono arrivate. Una scheda che non arriva non entra nel conto: toglie
  // il suo grafico, non la finestra alle altre.
  void Promise.all(pending).then(results => {
    const filled = results.filter((item): item is FilledCard => item !== null);
    const startYear = commonStartYear(filled);
    const draw = (): void => {
      filled.forEach(item => {
        drawSpark(item, startYear);
      });
    };
    draw();
    // ECharts fissa i colori quando riceve le opzioni: senza ridisegnare, dopo il cambio di
    // tema le cinque tele restavano con la tinta di prima (la linea sul primario del tema
    // chiaro dentro una scheda diventata scura) mentre il resto della pagina si ripitturava.
    // Si ridisegna solo il grafico, non la fila: rifare il markup perderebbe la posizione
    // dello scorrimento.
    onThemeChange(draw);
  });
}
