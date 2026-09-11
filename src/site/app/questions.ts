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
import { countLabel, decimalFormatter, formatBillions, formatPersonCount, formatPersonRound, numberFormatter } from "./format.ts";
import { missionLabel, stateMissions } from "./budget.ts";
import { localHref, t } from "./i18n.ts";
import { onThemeChange } from "./theme-switch.ts";
import { escapeHtml, escapeLabel, tidyLabel } from "../text.ts";
import { NAV_GROUPS, NAV_LINKS, type NavGroupId } from "./nav.ts";
import { must, mustBe, SnapshotError } from "../errors.ts";
import {
  isComeVaSnapshot,
  isDebtSnapshot,
  isIncomeSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isWealthSnapshot,
  type ComeVaSnapshot,
  type DebtSnapshot,
  type IncomeSnapshot,
  type PensionsSnapshot,
  type StateAccountSnapshot,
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
  // "line" per una serie storica: in 36px di altezza le differenze fra barre sono pochi
  // pixel e invitano a leggere valori che non si leggono, mentre una linea dice la
  // direzione, che è l'unica cosa che una miniatura può dire. "bars" per una distribuzione,
  // dove conta la lunghezza di ogni barra, che è un conteggio. Obbligatoria: era facoltativa
  // con "bars" come ripiego, e il ripiego decideva al posto di chi scriveva la scheda.
  readonly shape: "bars" | "line";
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
  // Che cosa c’è scritto sul pulsante. Quasi sempre è "Apri la pagina", perché la pagina
  // è una risposta già scritta; la scheda delle tasse porta invece a un calcolo che il
  // lettore fa lui, e dirglielo sul pulsante è mezza risposta in più.
  readonly cta?: string | undefined;
  readonly load: () => Promise<QuestionAnswer | null>;
}

function questionCard<T>(
  href: string,
  source: string,
  path: string,
  guard: SnapshotGuard<T>,
  answer: (snapshot: T) => QuestionAnswer | null,
  cta?: string
): QuestionCard {
  return {
    href,
    source,
    cta,
    load: async () => {
      const response = await fetch(path);
      if (!response.ok) throw new SnapshotError(path, `risposta ${response.status}`);
      const payload: unknown = await response.json();
      if (!guard(payload)) throw new SnapshotError(path, "forma inattesa");
      return answer(payload);
    }
  };
}

// Le quattro serie storiche partono tutte dalla stessa annata: quattro finestre diverse una
// accanto all’altra (2019-2025, 2017-2023, 2020-2026…) sono un’incoerenza gratuita, perché
// nessuna delle fonti la impone: debito, pensioni, lavoro e ricchezza pubblicano tutte
// almeno dal 2010. L’anno di partenza si ricava dagli snapshot, non si scrive qui e non si
// prende dall’orologio: scritto a mano invecchierebbe al primo npm run sync, e preso
// dall’orologio farebbe dipendere il grafico dal calendario del lettore invece che dalla
// fonte. Ogni serie finisce dove finisce la sua: Eurostat pubblica le pensioni fino al 2023
// e allungare quell’asse fino al 2026 direbbe più di quanto dice il dato.
const CARD_SPARK_YEARS = 7;

function debtCard(): QuestionCard {
  return questionCard("/debito-pubblico", t`Debito pubblico · Eurostat`, "/data/debt.json", isDebtSnapshot, (snapshot: DebtSnapshot) => {
    const last = snapshot.stock.at(-1);
    if (!last) return null;
    return {
      value: formatBillions(last.euro),
      sentence: t`a fine ${last.year}: il ${Math.round(last.gdpShare)}% di quello che l’Italia produce in un anno.`,
      bars: snapshot.stock.map(row => ({ label: String(row.year), value: row.euro })),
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
      bars: snapshot.expenditure.map(row => ({ label: String(row.year), value: row.total })),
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
  return [...byYear.entries()].map(([label, value]) => ({ label, value }));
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

// Gli euro di una famiglia, non di un paese: "178.112 €". formatBillions qui direbbe
// "0,0 mld €", che è la misura dell’aggregato nazionale e non di una famiglia.
function euroFigure(value: number): string {
  return t`${numberFormatter.format(Math.round(value))} €`;
}

function wealthCard(): QuestionCard {
  return questionCard("/ricchezza", t`Ricchezza · Banca d’Italia`, "/data/wealth.json", isWealthSnapshot, (snapshot: WealthSnapshot) => {
    const median = snapshot.thresholds.at(-1)?.p50;
    if (median === undefined || !Number.isFinite(median)) return null;
    return {
      value: euroFigure(median),
      sentence: t`è la ricchezza netta della famiglia a metà classifica: metà delle famiglie ne ha meno.`,
      // La serie è la mediana, la stessa cosa che dice la cifra. Prima qui c’era
      // series[].netWealth, cioè la ricchezza netta di tutte le famiglie italiane messe
      // insieme: sale da 8.932 a 11.339 miliardi mentre la mediana scende da 200.120 a
      // 178.112 euro, quindi la scheda disegnava una linea che cresce sotto un numero che
      // cala. Gli anni senza mediana pubblicata restano null e la linea si interrompe.
      bars: snapshot.series.map(row => ({ label: String(row.year), value: row.medianWealth })),
      formatValue: euroFigure,
      shape: "line"
    };
  });
}

// L'estremo di una classe di reddito, per l'asse: "0", "300.000". Le classi aperte (la prima
// e l'ultima) hanno un estremo nullo, e lì si scrive solo l'altro.
function bandEdge(value: number | null): string {
  return value === null ? "" : numberFormatter.format(value);
}

// Quanti contribuenti stanno in una classe, sommando le cinque fasce d’età. Una cella che il
// MEF non pubblica vale zero in questa somma, che serve solo a ordinare le classi fra loro
// (la più numerosa, quella dove cade la metà): il grafico invece la tiene a null, perché lì
// una barra a zero direbbe "nessun contribuente" al posto di "dato non pubblicato". Oggi
// sono 957 contribuenti su 42,8 milioni, ma se il MEF ne oscurasse una classe intera
// l’ordinamento la darebbe per vuota.
function bandCounts(snapshot: IncomeSnapshot): readonly number[] {
  return snapshot.bands.map((_, index) => snapshot.groups.reduce((sum, group) => sum + (group.counts[index] ?? 0), 0));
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

// La classe in cui cade il contribuente a metà classifica: si sommano i contribuenti classe
// dopo classe finché la somma supera la metà. Si dice la classe, non una cifra: il MEF
// pubblica quanti stanno in ciascuna classe, non quanto dichiara ciascuno, e tirare fuori un
// numero dentro la classe vorrebbe dire inventarlo. È lo stesso confine di /redditi, che
// risponde con un intervallo e non interpola mai dentro una classe.
function medianBandIndex(counts: readonly number[]): number | null {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return null;
  let running = 0;
  for (const [index, count] of counts.entries()) {
    running += count;
    if (running >= total / 2) return index;
  }
  return null;
}

// Il nome della classe come cifra della scheda: "da 20.000 a 26.000 €". Le classi aperte (la
// prima e l’ultima) hanno un estremo nullo e si leggono come le scrive il MEF.
function bandFigure(band: IncomeSnapshot["bands"][number]): string {
  const { lower, upper } = band;
  if (lower !== null && upper !== null) return t`da ${numberFormatter.format(lower)} a ${numberFormatter.format(upper)} €`;
  if (lower !== null) return t`oltre ${numberFormatter.format(lower)} €`;
  if (upper !== null) return t`meno di ${numberFormatter.format(upper)} €`;
  // tidyLabel e non escapeLabel: questa stringa finisce in textContent, che non decodifica
  // le entità — con l’escape si leggerebbe "&amp;" sulla scheda.
  return tidyLabel(band.label);
}

function incomeCard(): QuestionCard {
  return questionCard("/redditi", t`Redditi · MEF, Dipartimento delle Finanze`, "/data/income.json", isIncomeSnapshot, (snapshot: IncomeSnapshot) => {
    const counts = bandCounts(snapshot);
    const median = medianBandIndex(counts);
    const band = median === null ? undefined : snapshot.bands[median];
    if (!band) return null;
    return {
      // La domanda della scheda è quanto dichiarano gli italiani, non quanti dichiarano: la
      // cifra è la classe del contribuente a metà classifica, che a quella domanda risponde.
      value: bandFigure(band),
      sentence: t`è la classe del contribuente a metà classifica nell’anno d’imposta ${snapshot.taxYear}: metà dei ${formatPersonRound(snapshot.total)} che dichiarano sta sotto.`,
      // Qui il grafico non è una serie storica ma la distribuzione vera: quanti contribuenti
      // in ciascuna delle 34 classi di reddito pubblicate dal MEF, sommando le fasce d'età.
      // Le celle non pubblicate restano null, non zero.
      bars: snapshot.bands.map((row, index) => ({
        label: row.label,
        // Sull'asse solo l'estremo in cifre: il nome ufficiale della classe ("minore di
        // -1.000", "oltre 300.000") è largo quanto mezza scheda. Il nome resta nel tooltip.
        axisLabel: index === 0 ? bandEdge(row.upper) : bandEdge(row.lower),
        value: snapshot.groups.reduce<number | null>((sum, group) => {
          const count = group.counts[index];
          return count === null || count === undefined ? sum : (sum ?? 0) + count;
        }, null)
      })),
      formatValue: value => t`${formatPersonCount(value)} contribuenti`,
      // Le 34 classi di reddito del MEF sono una distribuzione, non una serie storica.
      shape: "bars",
      highlight: modalBandIndex(counts)
    };
  });
}

// La scheda delle tasse chiude il carosello. È l’unica che porta a un calcolo invece che a
// una pagina già scritta, ma apre lo stesso con un fatto e non con un invito: la voce più
// grande del bilancio e quanto pesa. Il numero è una quota del rendiconto, non una stima:
// l’IRPEF del lettore non si può sapere finché non la scrive lui, e mettere qui una cifra
// media vorrebbe dire dargli la risposta di un altro.
//
// Sono spese autorizzate (previsioni definitive di competenza), non soldi già usciti: la
// frase dice "che il bilancio autorizza a spendere" e non "che lo Stato spende".
function taxCard(): QuestionCard {
  return questionCard(
    "/le-mie-tasse",
    t`Le mie tasse · MEF`,
    "/data/state-account.json",
    isStateAccountSnapshot,
    (snapshot: StateAccountSnapshot) => {
      const row = snapshot.series.at(-1);
      if (!row) return null;
      const missions = stateMissions(row);
      const total = missions.reduce((sum, item) => sum + item.value, 0);
      const first = missions[0];
      if (!first || total <= 0) return null;
      return {
        value: t`${decimalFormatter.format((first.value / total) * 100)}%`,
        // La frase deve dire dove vanno, che è la domanda: "è la voce più grande" senza il
        // nome lasciava la scheda senza risposta, con la destinazione nel solo tooltip. Il
        // nome sta dopo i due punti e non dentro la frase, perché MISSION_LABELS sono titoli
        // di elenco ("Soldi a Regioni e Comuni (dentro c’è la sanità)"): dietro un "va a" non
        // reggono, dopo i due punti sì, e vale per qualunque missione risulti la prima.
        // Quello ufficiale del rendiconto resta raggiungibile nel tooltip del grafico.
        //
        // Il numero delle altre voci viene dai dati e passa da countLabel: scritto a mano
        // ("le altre trentatré") diventerebbe falso al primo rendiconto con una missione
        // in più, e senza countLabel direbbe "1 voci".
        sentence: t`di ogni euro che il bilancio ${row.year} autorizza a spendere va alla voce più grande: ${missionLabel(first.code) ?? tidyLabel(first.label)}. Le altre ${countLabel(missions.length - 1, t`voce`, t`voci`)} si dividono il resto.`,
        // Le 34 missioni in ordine di grandezza. L’asse resta muto perché i loro nomi sono
        // lunghi quanto mezza scheda. Nel tooltip va il nome ufficiale del rendiconto, non
        // quello riscritto: la frase sopra usa già il nome in italiano corrente, e la regola
        // di casa vuole che dove compare un nome riscritto quello ufficiale resti a portata.
        bars: missions.map(item => ({ label: tidyLabel(item.label), value: item.value, axisLabel: "" })),
        formatValue: formatBillions,
        // Le missioni di spesa sono una distribuzione: conta quanto è lunga ognuna.
        shape: "bars",
        highlight: 0
      };
    },
    t`Calcola le mie tasse`
  );
}

// L'ordine è quello in cui le schede si incontrano scorrendo: si apre sul debito, che è la
// domanda che porta più lettori da fuori, e si chiude sulle tasse, che è la più personale.
function questionCards(): readonly QuestionCard[] {
  return [debtCard(), pensionsCard(), labourCard(), wealthCard(), incomeCard(), taxCard()];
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
    `<a class="question-slide-open" href="${localHref(card.href)}">${escapeLabel(card.cta ?? t`Apri la pagina`)}</a>` +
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

// La cifra e la frase entrano appena arriva lo snapshot della scheda: sono la risposta, e
// aspettare le altre quattro le terrebbe ferme per niente. Il grafico invece aspetta, perché
// la sua finestra si sa solo quando si sa dove finiscono le altre serie.
async function fillCard(card: QuestionCard, node: HTMLElement): Promise<FilledCard | null> {
  const answer = await card.load();
  if (!answer) return null;
  mustBe(node.querySelector("[data-slide-value]"), HTMLElement, "[data-slide-value]").textContent = answer.value;
  mustBe(node.querySelector("[data-slide-lead]"), HTMLElement, "[data-slide-lead]").textContent = answer.sentence;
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
  const question = node.querySelector("h3")?.textContent ?? "";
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
  renderEchartsSparkline(spark, bars, {
    ariaTitle: question ? t`Andamento degli ultimi anni: ${question}` : t`Andamento degli ultimi anni`,
    formatValue: answer.formatValue,
    axis: true,
    highlight: answer.highlight,
    shape: answer.shape
  });
}

// Gli indicatori sono le posizioni in cui la fila si può fermare, non le schede: con tre
// schede visibili su cinque le posizioni raggiungibili sono tre, e cinque punti sopra tre
// posizioni saltano per forza — al secondo tocco il punto acceso non era quello scelto. Il
// numero dei punti si rifà a ogni ridimensionamento e a ogni filtro dei temi, perché quante
// schede si vedono insieme dipende dalla larghezza.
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

function visibleSlides(track: HTMLElement): readonly HTMLElement[] {
  return [...track.querySelectorAll(".question-slide")].map(node => mustBe(node, HTMLElement, ".question-slide")).filter(slide => !slide.hidden);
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
  let slides = visibleSlides(track);
  // Il numero dei punti cambia solo quando cambia la larghezza o il filtro, non a ogni
  // scorrimento: ridisegnarli sotto il dito toglierebbe il fuoco al punto appena toccato.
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
    if (counter) counter.textContent = t`Domanda ${index + 1} di ${slides.length}`;
  };
  const refresh = (): void => {
    slides = visibleSlides(track);
    drawDots();
    showState();
  };
  track.addEventListener("scroll", showState, { passive: true });
  window.addEventListener("resize", refresh);
  refresh();
  return { refresh, slides: () => slides, current: () => leadingIndex(track, slides) };
}

function shareQuestion(href: string): void {
  const url = new URL(localHref(href), window.location.origin).toString();
  // navigator.share dove c'è (telefono), copia dell'indirizzo altrove: in nessuno dei due
  // casi si apre una finestra che il lettore non ha chiesto.
  if (typeof navigator.share === "function") void navigator.share({ url });
  else void navigator.clipboard.writeText(url);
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
  container.innerHTML =
    `<div class="question-head"><p class="question-counter" data-question-counter>${t`Domanda ${1} di ${cards.length}`}</p>` +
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
      // Il punto porta alla sua posizione fra quelle visibili: con un tema attivo le schede
      // nascoste non contano, e cercare la scheda per data-slide porterebbe a una nascosta.
      scrollToSlide(track, indicators.slides(), index);
      indicators.refresh();
      steps();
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
      // Il filtro cambia quante schede ci sono, quindi quante posizioni e quanti punti.
      indicators.refresh();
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
    // dello scorrimento e la pastiglia del tema selezionata.
    onThemeChange(draw);
  });
}
