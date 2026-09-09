// Il carosello delle domande in cima alla home: una domanda per scheda, con la risposta in
// cifre già scritta. Prima il primo schermo era titolo, tre link e un invito a scorrere, e il
// primo numero arrivava novecento pixel più in basso; qui la prima cosa che si legge è una
// risposta vera, presa dagli stessi snapshot che alimentano le pagine.
//
// Gli snapshot delle altre pagine si scaricano dopo il conto dello Stato, in parallelo e
// senza bloccare niente: la scheda nasce con la domanda e la fonte, e la cifra ci entra
// quando arriva. Se un file non arriva, quella scheda resta senza numero invece di far
// saltare la home.

import { renderEchartsSparkline, type TimeLinePoint } from "./charts.ts";
import { formatBillions, formatPersonRound, numberFormatter } from "./format.ts";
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
  readonly points: readonly TimeLinePoint[];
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
      points: snapshot.stock.slice(-CARD_SPARK_YEARS).map(row => ({ year: row.year, value: row.euro }))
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
      points: snapshot.expenditure.slice(-CARD_SPARK_YEARS).map(row => ({ year: row.year, value: row.total }))
    };
  });
}

// I trimestri di Eurostat arrivano come "2026-Q1": per lo sparkline serve l'anno, e di ogni
// anno si tiene l'ultimo trimestre pubblicato, come fa la tabella di /lavoro.
function yearlyFromQuarters(quarters: readonly string[], values: readonly number[]): readonly TimeLinePoint[] {
  const byYear = new Map<number, number>();
  quarters.forEach((quarter, index) => {
    const year = Number(quarter.slice(0, 4));
    const value = values[index];
    if (Number.isFinite(year) && value !== undefined) byYear.set(year, value);
  });
  return [...byYear.entries()].slice(-CARD_SPARK_YEARS).map(([year, value]) => ({ year, value }));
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
      sentence: t`di persone al lavoro nel ${quarter}, fra dipendenti e autonomi.`,
      points: yearlyFromQuarters(snapshot.labour.quarters, snapshot.labour.employed)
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
      points: snapshot.series.slice(-CARD_SPARK_YEARS).map(row => ({ year: row.year, value: row.netWealth }))
    };
  });
}

function incomeCard(): QuestionCard {
  return questionCard("/redditi", t`Redditi · MEF, Dipartimento delle Finanze`, "/data/income.json", isIncomeSnapshot, (snapshot: IncomeSnapshot) => ({
    value: formatPersonRound(snapshot.total),
    sentence: t`di contribuenti hanno dichiarato un reddito per l’anno d’imposta ${snapshot.taxYear}.`,
    points: []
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
  if (!answer.points.length) {
    spark.hidden = true;
    return;
  }
  renderEchartsSparkline(spark, answer.points, t`Andamento degli ultimi anni`);
}

// L'indicatore sotto al carosello segue quello che si vede davvero, non quello che il codice
// crede di aver mostrato: IntersectionObserver sulla fila che scorre.
function bindIndicators(track: HTMLElement, dots: HTMLElement): void {
  const slides = [...track.querySelectorAll(".question-slide")].map(node => mustBe(node, HTMLElement, ".question-slide"));
  dots.innerHTML = slides.map((_, index) => `<span class="question-dot${index === 0 ? " active" : ""}" data-dot="${index}"></span>`).join("");
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = mustBe(entry.target, HTMLElement, ".question-slide").dataset["slide"];
        dots.querySelectorAll(".question-dot").forEach(dot => {
          dot.classList.toggle("active", mustBe(dot, HTMLElement, ".question-dot").dataset["dot"] === index);
        });
      }
    },
    { root: track, threshold: 0.6 }
  );
  slides.forEach(slide => {
    observer.observe(slide);
  });
}

function shareQuestion(href: string): void {
  const url = new URL(localHref(href), window.location.origin).toString();
  // navigator.share dove c'è (telefono), copia dell'indirizzo altrove: in nessuno dei due
  // casi si apre una finestra che il lettore non ha chiesto.
  if (typeof navigator.share === "function") void navigator.share({ url });
  else void navigator.clipboard.writeText(url);
}

export function renderHomeCarousel(): void {
  const host = document.querySelector("[data-question-carousel]");
  if (!host) return;
  const container = mustBe(host, HTMLElement, "[data-question-carousel]");
  const cards = questionCards();
  container.innerHTML =
    `<div class="question-track" data-question-track>${cards.map((card, index) => cardMarkup(card, index)).join("")}</div>` +
    `<div class="question-dots" data-question-dots aria-hidden="true"></div>` +
    `<div class="question-themes" role="group" aria-label="${t`Filtra le domande per tema`}">${themeChipsMarkup()}</div>`;
  const track = mustBe(container.querySelector("[data-question-track]"), HTMLElement, "[data-question-track]");
  bindIndicators(track, mustBe(container.querySelector("[data-question-dots]"), HTMLElement, "[data-question-dots]"));
  container.addEventListener("click", event => {
    const target = mustBe(event.target, Element, "bersaglio del click sul carosello");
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
