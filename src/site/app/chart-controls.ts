// La fila degli anni sopra un grafico (D26: testa, anni, grafico): gli ultimi tre anni a un tocco,
// «Tutti gli anni» per gli altri, e «Confronta due anni» con i due campi Da e A. È la versione da
// tastiera e da dito di quello che il grafico fa già con il puntatore (toccare un anno, trascinare
// da un anno all'altro): su un telefono il trascinamento non lo scopre nessuno, e un anno lontano
// non si centra col dito. La disegna renderEchartsTimeLine sopra le serie storiche con l'anatomia
// delle schede, e mountPlayground sopra le scene che dichiarano view.year (la barra delle entrate
// di /pensioni). Sotto i 768px «Confronta due anni» sta dentro l'elenco di tutti gli anni: in fila
// con le tre pillole e «Tutti gli anni ▾» andava a capo da solo, una seconda riga per un pulsante.
import { mustBe } from "../errors.ts";
import type { CompareRange } from "../context.ts";
import { t } from "./i18n.ts";

interface YearControlOptions {
  readonly years: readonly number[];
  readonly selected: number | null;
  // null dove il confronto non ha senso (una barra di un anno solo): il comando non si disegna.
  readonly compare: CompareRange | null;
  readonly onSelect: ((year: number) => void) | null;
  readonly onCompare: ((range: CompareRange | null) => void) | null;
  // Le tre pillole degli ultimi anni. La scheda leggera (D38) non le ha: l'anno si sceglie toccando
  // il grafico, e l'unico comando degli anni è «Tutti gli anni ▾», dentro «Dettagli».
  readonly chips?: boolean;
}

// Il posto dei comandi e delle cifre del grafico dentro i dettagli della scheda leggera: un blocco
// prima del piede (metodo, fonte, Condividi), nato la prima volta che serve. «Tutti gli anni», il
// confronto, la riga sul tratteggio e la tabella dei valori ci entrano nell'ordine in cui arrivano.
export function detailsTools(body: HTMLElement): HTMLElement {
  const existing = body.querySelector(":scope > .card-tools");
  if (existing instanceof HTMLElement) return existing;
  const tools = document.createElement("div");
  tools.className = "card-tools";
  const foot = body.querySelector(":scope > .playground-foot");
  if (foot) foot.before(tools);
  else body.append(tools);
  return tools;
}

// Dove si apre l'elenco di tutti gli anni: sul telefono una finestra dal basso (<dialog>), sullo
// schermo largo un riquadro sotto il pulsante (popover). Senza la Popover API (Safari prima della
// 17, Firefox prima della 125, Chrome prima della 114) il riquadro non si apre, e chiederne lo stato
// con :popover-open fa un errore: lì si usa la finestra anche sullo schermo largo, e il foglio di
// stile nasconde il riquadro (@supports not selector(:popover-open)).
export type YearPickerSurface = "dialog" | "popover";

export function yearPickerSurface(popoverSupported: boolean, phone: boolean): YearPickerSurface {
  return popoverSupported && !phone ? "popover" : "dialog";
}

export function createYearControls(container: HTMLElement): HTMLElement {
  const host = document.createElement("div");
  host.className = "timeline-controls";
  container.before(host);
  return host;
}

// La stessa fila in fondo a un blocco: nei dettagli della scheda leggera (detailsTools).
export function appendYearControls(tools: HTMLElement): HTMLElement {
  const host = document.createElement("div");
  host.className = "timeline-controls";
  tools.append(host);
  return host;
}

// Il markup si scrive solo quando cambia la serie degli anni: le schede si ridisegnano a ogni
// movimento del puntatore sul grafico, e riscrivere qui porterebbe via il fuoco dal pulsante
// appena premuto. A ogni giro cambiano solo aria-pressed, i campi del confronto e i gestori.
export function mountYearControls(host: HTMLElement, options: YearControlOptions): void {
  const { years, selected, compare, onSelect, onCompare, chips = true } = options;
  host.hidden = years.length < 2;
  if (host.hidden) return;
  const popoverSupported = "showPopover" in HTMLElement.prototype;
  const popoverOpen = (node: HTMLElement): boolean => popoverSupported && node.matches(":popover-open");
  const signature = `${chips ? "chips" : "menu"}:${years.join(",")}`;
  if (host.dataset["years"] !== signature) {
    const previous = host.querySelector("dialog");
    if (previous instanceof HTMLDialogElement && previous.open) previous.close();
    const previousPopover = host.querySelector("[popover]");
    if (previousPopover instanceof HTMLElement && popoverOpen(previousPopover)) previousPopover.hidePopover();
    host.dataset["years"] = signature;
    const choices = years.map(year => `<option value="${year}">${year}</option>`).join("");
    const yearButton = (year: number): string => `<button type="button" class="year-chip" data-year="${year}" aria-pressed="false">${year}</button>`;
    const compareButton = (where: string): string =>
      `<button type="button" class="timeline-action ${where}" data-compare-start aria-expanded="false">${t`Confronta due anni`}</button>`;
    const pickerContent = `<div class="year-picker-head"><b>${t`Tutti gli anni`}</b><button type="button" class="year-picker-close" data-years-close aria-label="${t`Chiudi l’elenco degli anni`}">×</button></div>
      <div class="year-grid" role="group" aria-label="${t`Anno`}">${[...years].reverse().map(yearButton).join("")}</div>
      ${compareButton("year-picker-compare")}`;
    // Il pannello con tutti gli anni c'è due volte: sul telefono è una finestra dal basso
    // (<dialog>, showModal), sullo schermo largo un riquadro sotto il pulsante (popover). Stanno
    // tutti e due nello strato superiore del browser, fuori dal ritaglio della scheda.
    host.innerHTML = `<div class="recent-years" role="group" aria-label="${t`Anno`}">
      ${chips ? years.slice(-3).map(yearButton).join("") : ""}
      <button type="button" class="timeline-action" data-all-years aria-haspopup="dialog" aria-expanded="false"><span data-all-years-label>${t`Tutti gli anni`}</span> <span aria-hidden="true">▾</span></button>
    </div>
    ${compareButton("compare-inline")}
    <div class="compare-fields" hidden>
      <label class="field-box"><span>${t`Da`}</span><select data-compare-from>${choices}</select></label>
      <label class="field-box"><span>${t`A`}</span><select data-compare-to>${choices}</select></label>
      <button type="button" class="timeline-action" data-compare-exit>${t`Esci dal confronto`}</button>
    </div>
    <dialog class="year-picker" data-year-picker aria-label="${t`Tutti gli anni`}">${pickerContent}</dialog>
    <div popover="manual" role="dialog" class="year-picker" data-year-picker aria-label="${t`Tutti gli anni`}">${pickerContent}</div>`;
  }
  const dialog = mustBe(host.querySelector("dialog"), HTMLDialogElement, "selettore degli anni");
  const popover = mustBe(host.querySelector("[popover]"), HTMLElement, "riquadro degli anni");
  const opener = mustBe(host.querySelector("[data-all-years]"), HTMLButtonElement, "Tutti gli anni");
  // «Confronta due anni» c'è tre volte: in fila (da 768px), nella finestra e nel riquadro degli anni
  // (sotto i 768px). Il foglio di stile ne mostra uno per larghezza; lo stato vale per tutti.
  const starts = [...host.querySelectorAll("[data-compare-start]")].map(node => mustBe(node, HTMLButtonElement, "Confronta due anni"));
  const start = mustBe(host.querySelector(".compare-inline"), HTMLButtonElement, "Confronta due anni in fila");
  const fields = mustBe(host.querySelector(".compare-fields"), HTMLElement, "campi del confronto");
  const from = mustBe(host.querySelector("[data-compare-from]"), HTMLSelectElement, "anno di partenza del confronto");
  const to = mustBe(host.querySelector("[data-compare-to]"), HTMLSelectElement, "anno di arrivo del confronto");
  fields.hidden = compare === null;
  starts.forEach(button => {
    button.hidden = onCompare === null || compare !== null;
    button.setAttribute("aria-expanded", String(compare !== null));
  });
  if (compare) {
    const first = Math.min(compare.from, compare.to);
    const last = Math.max(compare.from, compare.to);
    from.value = String(years[first]);
    to.value = String(years[last]);
    // Da non può superare A: gli anni che romperebbero l'ordine si spengono invece di sparire,
    // così l'elenco resta lo stesso nei due campi.
    [...from.options].forEach((option, index) => {
      option.disabled = index >= last;
    });
    [...to.options].forEach((option, index) => {
      option.disabled = index <= first;
    });
  }
  opener.disabled = !onSelect;
  // Il pulsante dice se l'elenco è aperto (aria-expanded): si aggiorna all'apertura e alla chiusura, e
  // qui a ogni render, che può arrivare con l'elenco aperto.
  opener.setAttribute("aria-expanded", String(dialog.open || popoverOpen(popover)));
  host.querySelectorAll("[data-year]").forEach(node => {
    const button = mustBe(node, HTMLButtonElement, "pulsante dell'anno");
    button.setAttribute("aria-pressed", String(Number(button.dataset["year"]) === selected));
    button.disabled = !onSelect;
  });
  // Chiuso l'elenco il fuoco torna su «Tutti gli anni», o su «Da» se dall'elenco è partito il
  // confronto. La finestra annuncia la chiusura dopo, con l'evento close: il segno sta sull'host,
  // che resta lo stesso fra un render e l'altro, e non in questa chiusura, che il render rifà.
  const returnFocus = (): void => {
    const target = host.dataset["focusAfterClose"] === "compare" ? from : opener;
    target.focus({ preventScroll: true });
  };
  const closePicker = (): void => {
    const wasOpen = dialog.open || popoverOpen(popover);
    if (dialog.open) dialog.close();
    if (popoverOpen(popover)) popover.hidePopover();
    if (wasOpen) returnFocus();
  };
  const outside = (event: PointerEvent): void => {
    if (event.target instanceof Node && !popover.contains(event.target) && !opener.contains(event.target)) closePicker();
  };
  // Cambiare larghezza può cambiare la forma dell'elenco (finestra dal basso o riquadro), quindi lo
  // chiude. Solo la larghezza: su iOS la barra degli strumenti di Safari che si ritira cambia
  // l'altezza della finestra, e chiudeva l'elenco mentre il lettore lo scorreva.
  const resized = (): void => {
    if (String(innerWidth) !== host.dataset["openWidth"]) closePicker();
  };
  // Il riquadro si apre sotto il pulsante e resta dentro la finestra: la posizione si calcola dal
  // pulsante, che è l'unica cosa che il foglio di stile non può sapere, e dalla misura del riquadro, che
  // esiste solo dopo che si è aperto. Si ricalcola finché è aperto, a ogni scorrimento e a ogni cambio
  // d'altezza della pagina: un grafico più su che finisce di disegnarsi sposta il pulsante, e il
  // riquadro restava dov'era, staccato (SITO-52, a 768 px con la rete lenta).
  const place = (): void => {
    if (!popoverOpen(popover)) return;
    const box = opener.getBoundingClientRect();
    popover.style.left = `${Math.max(8, Math.min(box.left, innerWidth - popover.offsetWidth - 8))}px`;
    popover.style.top = `${Math.max(8, Math.min(box.bottom + 8, innerHeight - popover.offsetHeight - 8))}px`;
  };
  const follow = new ResizeObserver(place);
  const close = (): void => {
    document.removeEventListener("pointerdown", outside);
    window.removeEventListener("resize", resized);
    window.removeEventListener("scroll", place);
    follow.disconnect();
    opener.setAttribute("aria-expanded", "false");
    delete host.dataset["openWidth"];
    returnFocus();
    delete host.dataset["focusAfterClose"];
  };
  const open = (): void => {
    if (dialog.open || popoverOpen(popover)) return;
    dialog.onclose = close;
    popover.ontoggle = () => {
      if (!popoverOpen(popover)) close();
    };
    host.dataset["openWidth"] = String(innerWidth);
    window.addEventListener("resize", resized);
    opener.setAttribute("aria-expanded", "true");
    let active: HTMLElement;
    if (yearPickerSurface(popoverSupported, matchMedia("(max-width: 767px)").matches) === "dialog") {
      dialog.showModal();
      active = dialog;
    } else {
      popover.showPopover();
      place();
      window.addEventListener("scroll", place, { passive: true });
      follow.observe(document.body);
      active = popover;
      document.addEventListener("pointerdown", outside);
    }
    const selectedButton = active.querySelector('[aria-pressed="true"]');
    if (selectedButton instanceof HTMLElement) selectedButton.focus();
  };
  const dismiss = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePicker();
    }
  };
  dialog.onkeydown = dismiss;
  popover.onkeydown = dismiss;
  // La finestra dal basso si chiude anche toccando lo sfondo, come la scheda del catalogo: la × e Esc
  // non bastano a chi ha il pollice fuori dal foglio (Apple HIG, Sheets: un foglio si chiude in modo
  // ovvio, https://developer.apple.com/design/human-interface-guidelines/sheets). Lo sfondo è il
  // dialog stesso come bersaglio del clic, ma fuori dal suo riquadro: dentro, il bersaglio dialog è
  // il suo bordo interno, che non chiude. Un clic da tastiera ha un bottone come bersaglio.
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closePicker();
  };
  // I gestori si assegnano come proprietà e non con addEventListener: il markup resta quello
  // della prima volta, ma onSelect e onCompare arrivano nuovi a ogni render, e un ascoltatore
  // aggiunto una volta sola resterebbe legato al primo.
  host.onclick = event => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (!(button instanceof HTMLButtonElement)) return;
    const year = button.dataset["year"];
    if (year !== undefined) {
      onSelect?.(Number(year));
      closePicker();
      // Una scelta deliberata va nell'URL subito, come Condividi: i movimenti del puntatore no.
      document.dispatchEvent(new Event("capturepagestate"));
    } else if (button.hasAttribute("data-all-years")) open();
    else if (button.hasAttribute("data-years-close")) closePicker();
    else if (button.hasAttribute("data-compare-start")) {
      const end = Math.max(1, selected === null ? years.length - 1 : years.indexOf(selected));
      onCompare?.({ from: Math.max(0, end - 1), to: end });
      if (dialog.open || popoverOpen(popover)) {
        host.dataset["focusAfterClose"] = "compare";
        closePicker();
      } else from.focus();
    } else if (button.hasAttribute("data-compare-exit")) {
      onCompare?.(null);
      // Sul telefono «Confronta due anni» in fila non si vede: il fuoco torna su «Tutti gli anni»,
      // da dove il confronto si riapre.
      (start.checkVisibility() ? start : opener).focus();
    }
  };
  const change = (): void => {
    const first = years.indexOf(Number(from.value));
    const last = years.indexOf(Number(to.value));
    if (first >= 0 && last >= 0) onCompare?.({ from: first, to: last });
  };
  from.onchange = change;
  to.onchange = change;
  // L'anno scelto può stare fuori dagli ultimi tre (un link con ?anno=2020): allora è il pulsante
  // che apre l'elenco a mostrarlo, pieno come un anno scelto, invece di nessuna pillola premuta e
  // «Tutti gli anni» come se non ci fosse una scelta.
  // Senza pillole (scheda leggera) l'anno scelto lo dice già la risposta sopra il grafico: il pulsante
  // resta «Tutti gli anni», e il nome per lo screen reader dice quale è scelto.
  const chosenElsewhere = chips && selected !== null && years.includes(selected) && !years.slice(-3).includes(selected);
  mustBe(opener.querySelector("[data-all-years-label]"), HTMLElement, "etichetta di Tutti gli anni").textContent = chosenElsewhere
    ? String(selected)
    : t`Tutti gli anni`;
  opener.toggleAttribute("data-chosen", chosenElsewhere);
  opener.setAttribute("aria-label", selected === null ? t`Tutti gli anni` : t`Tutti gli anni, scelto il ${selected}`);
}
