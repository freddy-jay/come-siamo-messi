// Il carosello delle domande in cima alla home: una domanda per scheda, con la risposta in
// cifre già scritta. Prima il primo schermo era titolo, tre link e un invito a scorrere, e il
// primo numero arrivava novecento pixel più in basso; qui la prima cosa che si legge è una
// risposta vera, presa dagli stessi snapshot che alimentano le pagine.
//
// Gli snapshot delle altre pagine si scaricano dopo il conto dello Stato, in parallelo e
// senza bloccare niente: la scheda nasce con la domanda e la fonte, e la cifra ci entra
// quando arriva. Se un file non arriva, quella scheda resta senza numero invece di far
// saltare la home.

import { renderEchartsSparkline, type MiniBar } from "./charts.ts";
import { formatBillions, formatPersonCount, formatPersonRound, numberFormatter } from "./format.ts";
import { localHref, t } from "./i18n.ts";
import { escapeHtml, escapeLabel } from "../text.ts";
import { NAV_GROUPS, NAV_LINKS, type NavGroupId } from "./nav.ts";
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

// La risposta di una scheda: la cifra grande, la frase che la spiega e le barre degli ultimi
// anni. points può essere vuoto: la scheda dei redditi non ha una serie storica, e disegnare
// una tela vuota sarebbe peggio che non disegnarla.
interface QuestionAnswer {
  readonly value: string;
  readonly sentence: string;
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

// Una scheda del carosello: la pagina a cui porta, la fonte dichiarata e la funzione che
// scarica il suo snapshot e ne ricava la risposta. Il tipo dello snapshot resta dentro
// questionCard(), così l'elenco delle schede non ha bisogno di un tipo comune inventato.
interface QuestionCard {
  readonly href: string;
  readonly source: string;
  readonly load: () => Promise<QuestionAnswer | null>;
}

function questionCard<T>(href: string, source: string, path: string, guard: SnapshotGuard<T>, answer: (snapshot: T) => QuestionAnswer | null): QuestionCard {
  return {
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

// Quante barre nello sparkline della scheda: sette anni si leggono a 326px di larghezza.
const CARD_SPARK_YEARS = 7;

function debtCard(): QuestionCard {
  return questionCard("/debito-pubblico", t`Debito pubblico · Eurostat`, "/data/debt.json", isDebtSnapshot, (snapshot: DebtSnapshot) => {
    const last = snapshot.stock.at(-1);
    if (!last) return null;
    return {
      value: formatBillions(last.euro),
      sentence: t`a fine ${last.year}: il ${Math.round(last.gdpShare)}% di quello che l’Italia produce in un anno.`,
      bars: snapshot.stock.slice(-CARD_SPARK_YEARS).map(row => ({ label: String(row.year), value: row.euro })),
      formatValue: formatBillions,
      shape: "line"
    };
  });
}

function pensionsCard(): QuestionCard {
  return questionCard("/pensioni", t`Pensioni · Eurostat`, "/data/pensions.json", isPensionsSnapshot, (snapshot: PensionsSnapshot) => {
    const last = snapshot.expenditure.at(-1);
    if (!last) return null;
    return {
      value: formatBillions(last.total),
      sentence: t`di pensioni nel ${last.year}: vecchiaia, superstiti e invalidità messe insieme.`,
      bars: snapshot.expenditure.slice(-CARD_SPARK_YEARS).map(row => ({ label: String(row.year), value: row.total })),
      formatValue: formatBillions,
      shape: "line"
    };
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
  return [...byYear.entries()].slice(-CARD_SPARK_YEARS).map(([label, value]) => ({ label, value }));
}

// Eurostat scrive i trimestri come "2026-Q1": scritto così nella frase si legge male. Qui
// diventa "T1 2026", la stessa forma che usano /lavoro, /crescita e /pressione-fiscale.
function quarterLabel(quarter: string): string {
  const [year, part] = quarter.split("-Q");
  return year !== undefined && part !== undefined ? t`T${part} ${year}` : quarter;
}

function labourCard(): QuestionCard {
  return questionCard("/lavoro", t`Lavoro · Eurostat`, "/data/come-va.json", isComeVaSnapshot, (snapshot: ComeVaSnapshot) => {
    const employed = snapshot.labour.employed.at(-1);
    const quarter = snapshot.labour.quarters.at(-1);
    if (employed === undefined || quarter === undefined) return null;
    // Eurostat pubblica le forze di lavoro in migliaia: senza il fattore mille la scheda
    // direbbe "23 mila occupati" invece di ventitré milioni.
    return {
      value: formatPersonRound(employed * 1000),
      sentence: t`di persone al lavoro nel ${quarterLabel(quarter)}, fra dipendenti e autonomi.`,
      bars: yearlyFromQuarters(snapshot.labour.quarters, snapshot.labour.employed),
      formatValue: value => formatPersonRound(value * 1000),
      shape: "line"
    };
  });
}

function wealthCard(): QuestionCard {
  return questionCard("/ricchezza", t`Ricchezza · Banca d’Italia`, "/data/wealth.json", isWealthSnapshot, (snapshot: WealthSnapshot) => {
    const median = snapshot.thresholds.at(-1)?.p50;
    if (median === undefined || !Number.isFinite(median)) return null;
    return {
      value: `${numberFormatter.format(Math.round(median))} €`,
      sentence: t`è la ricchezza netta della famiglia a metà classifica: metà delle famiglie ne ha meno.`,
      bars: snapshot.series.slice(-CARD_SPARK_YEARS).map(row => ({ label: String(row.year), value: row.netWealth })),
      formatValue: formatBillions,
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
function modalBandIndex(snapshot: IncomeSnapshot): number {
  let best = 0;
  let bestValue = -1;
  snapshot.bands.forEach((_, index) => {
    const total = snapshot.groups.reduce((sum, group) => sum + (group.counts[index] ?? 0), 0);
    if (total > bestValue) {
      bestValue = total;
      best = index;
    }
  });
  return best;
}

function incomeCard(): QuestionCard {
  return questionCard("/redditi", t`Redditi · MEF, Dipartimento delle Finanze`, "/data/income.json", isIncomeSnapshot, (snapshot: IncomeSnapshot) => ({
    value: formatPersonRound(snapshot.total),
    sentence: t`di contribuenti hanno dichiarato un reddito per l’anno d’imposta ${snapshot.taxYear}.`,
    // Qui il grafico non è una serie storica ma la distribuzione vera: quanti contribuenti
    // in ciascuna delle 34 classi di reddito pubblicate dal MEF, sommando le fasce d'età.
    // Le celle non pubblicate restano null, non zero.
    bars: snapshot.bands.map((band, index) => ({
      label: band.label,
      // Sull'asse solo l'estremo in cifre: il nome ufficiale della classe ("minore di
      // -1.000", "oltre 300.000") è largo quanto mezza scheda. Il nome resta nel tooltip.
      axisLabel: index === 0 ? bandEdge(band.upper) : bandEdge(band.lower),
      value: snapshot.groups.reduce<number | null>((sum, group) => {
        const count = group.counts[index];
        return count === null || count === undefined ? sum : (sum ?? 0) + count;
      }, null)
    })),
    formatValue: value => t`${formatPersonCount(value)} contribuenti`,
    highlight: modalBandIndex(snapshot)
  }));
}

// L'ordine è quello in cui le schede si incontrano scorrendo: si apre sul debito, che è la
// domanda che porta più lettori da fuori, e si chiude sui redditi, che è quella personale.
function questionCards(): readonly QuestionCard[] {
  return [debtCard(), pensionsCard(), labourCard(), wealthCard(), incomeCard()];
}

function cardMarkup(card: QuestionCard, index: number): string {
  const link = NAV_LINKS.find(item => item.href === card.href);
  if (!link) return "";
  return (
    `<article class="question-slide" data-group="${escapeHtml(link.group)}" data-slide="${index}">` +
    `<p class="question-slide-source">${escapeLabel(card.source)}</p>` +
    `<h3>${escapeLabel(link.question)}</h3>` +
    `<p class="question-slide-value" data-slide-value><span class="value-skeleton" aria-hidden="true"></span></p>` +
    `<p class="question-slide-lead" data-slide-lead>${escapeLabel(link.blurb)}</p>` +
    `<div class="question-slide-spark" data-slide-spark role="img" aria-label="${escapeLabel(t`Andamento degli ultimi anni`)}"></div>` +
    `<div class="question-slide-actions">` +
    `<a class="question-slide-open" href="${localHref(card.href)}">${t`Apri la pagina`}</a>` +
    `<button type="button" class="question-slide-share" data-slide-share="${escapeHtml(card.href)}" aria-label="${t`Condividi questa domanda`}">↗</button>` +
    `</div></article>`
  );
}

// Le pastiglie dei temi sotto al carosello: i tre gruppi del menu più "Tutte". Filtrano le
// schede nascondendole, non ricostruendo la fila: il carosello sta scorrendo sotto il dito.
function themeChipsMarkup(): string {
  const chip = (id: string, label: string, active: boolean): string =>
    `<button type="button" class="question-theme${active ? " active" : ""}" data-question-theme="${escapeHtml(id)}" aria-pressed="${active}">${escapeLabel(label)}</button>`;
  return chip("all", t`Tutte`, true) + NAV_GROUPS.map(group => chip(group.id, group.label, false)).join("");
}

function isGroupId(value: string): value is NavGroupId {
  return NAV_GROUPS.some(group => group.id === value);
}

async function fillCard(card: QuestionCard, node: HTMLElement): Promise<void> {
  const answer = await card.load();
  if (!answer) return;
  mustBe(node.querySelector("[data-slide-value]"), HTMLElement, "[data-slide-value]").textContent = answer.value;
  mustBe(node.querySelector("[data-slide-lead]"), HTMLElement, "[data-slide-lead]").textContent = answer.sentence;
  const spark = mustBe(node.querySelector("[data-slide-spark]"), HTMLElement, "[data-slide-spark]");
  if (!answer.bars.length) {
    spark.hidden = true;
    return;
  }
  // Con l'asse: nella scheda c'è posto per le due etichette estreme e per il tooltip, e un
  // grafico che si interroga è un grafico, non un fregio sotto il numero.
  renderEchartsSparkline(spark, answer.bars, {
    ariaTitle: t`Andamento degli ultimi anni`,
    formatValue: answer.formatValue,
    axis: true,
    highlight: answer.highlight,
    shape: answer.shape ?? "bars"
  });
}

// L'indicatore sotto al carosello segue quello che si vede davvero, non quello che il codice
// crede di aver mostrato: IntersectionObserver sulla fila che scorre.
function bindIndicators(track: HTMLElement, dots: HTMLElement, counter: HTMLElement | null): void {
  const slides = [...track.querySelectorAll(".question-slide")].map(node => mustBe(node, HTMLElement, ".question-slide"));
  dots.innerHTML = slides
    .map(
      (_, index) =>
        `<button type="button" class="question-dot${index === 0 ? " active" : ""}" data-dot="${index}" aria-label="${t`Vai alla domanda ${index + 1}`}"></button>`
    )
    .join("");
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = mustBe(entry.target, HTMLElement, ".question-slide").dataset["slide"];
        dots.querySelectorAll(".question-dot").forEach(dot => {
          const node = mustBe(dot, HTMLButtonElement, ".question-dot");
          const active = node.dataset["dot"] === index;
          node.classList.toggle("active", active);
          node.setAttribute("aria-current", String(active));
        });
      }
    },
    { root: track, threshold: 0.6 }
  );
  slides.forEach(slide => {
    observer.observe(slide);
  });
  if (!counter) return;
  // Il contatore dice a quale scheda si è arrivati, cioè la prima che si vede a sinistra: da
  // 992px in su se ne vedono tre o quattro insieme, e l'osservatore delle pastiglie
  // segnalerebbe l'ultima che è entrata, che è l'opposto. Si scrive il testo, non si ricrea
  // il nodo: questa riga cambia a ogni scorrimento.
  const showCounter = (): void => {
    const left = track.getBoundingClientRect().left;
    const first = slides.findIndex(slide => !slide.hidden && slide.getBoundingClientRect().right > left + 1);
    counter.textContent = t`Domanda ${Math.max(first, 0) + 1} di ${slides.filter(slide => !slide.hidden).length}`;
  };
  track.addEventListener("scroll", showCounter, { passive: true });
  showCounter();
}

function shareQuestion(href: string): void {
  const url = new URL(localHref(href), window.location.origin).toString();
  // navigator.share dove c'è (telefono), copia dell'indirizzo altrove: in nessuno dei due
  // casi si apre una finestra che il lettore non ha chiesto.
  if (typeof navigator.share === "function") void navigator.share({ url });
  else void navigator.clipboard.writeText(url);
}

// Di quanto scorre la fila a ogni freccia: una scheda, cioè la sua larghezza più il divario
// dichiarato nel foglio di stile. Si misura sulla scheda vera invece di scriverla qui, così
// resta giusta a ogni larghezza e se la scheda cambia misura non c'è un numero da inseguire.
function slideStep(track: HTMLElement): number {
  const slide = track.querySelector(".question-slide");
  if (!(slide instanceof HTMLElement)) return track.clientWidth;
  const gap = Number.parseFloat(getComputedStyle(track).columnGap);
  return slide.getBoundingClientRect().width + (Number.isFinite(gap) ? gap : 0);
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
  container.innerHTML =
    `<div class="question-head"><p class="eyebrow"><span></span> <span data-question-counter>${t`Domanda ${1} di ${cards.length}`}</span></p>` +
    // Le frecce sono l'unico comando visibile su desktop: lì il dito non trascina e la
    // rotellina scorre la pagina, non la fila, quindi senza di loro le schede oltre la terza
    // non si raggiungono. Sul telefono restano e affiancano il trascinamento.
    `<div class="question-steps"><button type="button" class="question-step" data-question-step="-1" aria-label="${t`Domanda precedente`}"><span aria-hidden="true">‹</span></button>` +
    `<button type="button" class="question-step" data-question-step="1" aria-label="${t`Domanda successiva`}"><span aria-hidden="true">›</span></button></div></div>` +
    `<div class="question-track" data-question-track>${cards.map((card, index) => cardMarkup(card, index)).join("")}</div>` +
    `<div class="question-dots" role="group" aria-label="${t`Vai a una domanda`}" data-question-dots></div>` +
    `<div class="question-themes" role="group" aria-label="${t`Filtra le domande per tema`}">${themeChipsMarkup()}</div>`;
  const track = mustBe(container.querySelector("[data-question-track]"), HTMLElement, "[data-question-track]");
  const counter = container.querySelector("[data-question-counter]");
  bindIndicators(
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
  track.addEventListener("keydown", event => {
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    track.scrollBy({ left: direction * slideStep(track), behavior: "smooth" });
  });
  container.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sul carosello");
    const step = target.closest("[data-question-step]");
    if (step) {
      const direction = Number(must(mustBe(step, HTMLElement, "[data-question-step]").dataset["questionStep"], "data-question-step"));
      track.scrollBy({ left: direction * slideStep(track), behavior: "smooth" });
      return;
    }
    // Anche gli indicatori portano dove dicono di portare: sono grandi come un dito e sopra
    // a una fila che scorre, e un lettore che li tocca si aspetta di arrivare a quella scheda.
    const dot = target.closest("[data-dot]");
    if (dot) {
      const index = Number(must(mustBe(dot, HTMLElement, "[data-dot]").dataset["dot"], "data-dot"));
      const slide = track.querySelector(`[data-slide="${index}"]`);
      if (slide instanceof HTMLElement) track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: "smooth" });
      return;
    }
    const theme = target.closest("[data-question-theme]");
    if (theme) {
      const chosen = must(mustBe(theme, HTMLElement, "[data-question-theme]").dataset["questionTheme"], "data-question-theme");
      container.querySelectorAll("[data-question-theme]").forEach(node => {
        const chip = mustBe(node, HTMLButtonElement, "[data-question-theme]");
        const active = chip.dataset["questionTheme"] === chosen;
        chip.classList.toggle("active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
      track.querySelectorAll(".question-slide").forEach(node => {
        const slide = mustBe(node, HTMLElement, ".question-slide");
        slide.hidden = isGroupId(chosen) && slide.dataset["group"] !== chosen;
      });
      track.scrollLeft = 0;
      steps();
      return;
    }
    const share = target.closest("[data-slide-share]");
    if (!share) return;
    shareQuestion(must(mustBe(share, HTMLElement, "[data-slide-share]").dataset["slideShare"], "data-slide-share"));
  });
  // Gli snapshot arrivano dopo, uno per scheda e in parallelo: la home non aspetta nessuno
  // di loro per disegnarsi. Uno che non arriva lascia la scheda con la sua domanda e la sua
  // fonte: è una scheda in meno che risponde, non una home rotta.
  cards.forEach((card, index) => {
    const node = track.querySelector(`[data-slide="${index}"]`);
    if (!(node instanceof HTMLElement)) return;
    void fillCard(card, node).catch(() => {
      mustBe(node.querySelector("[data-slide-value]"), HTMLElement, "[data-slide-value]").replaceChildren();
      mustBe(node.querySelector("[data-slide-spark]"), HTMLElement, "[data-slide-spark]").hidden = true;
    });
  });
}
