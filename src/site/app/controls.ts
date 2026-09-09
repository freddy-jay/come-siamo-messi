// I comandi che stanno sopra a ogni grafico del sito: i chip degli anni al posto dei menu a
// tendina, le tab di modo al posto dei tre interruttori diversi (.value-switch della barra,
// .unit-switch sotto ai grafici, .view-switch di /lavoro) e il chip "Confronta due anni".
//
// Tutti seguono la regola di mountUnitSwitch: il markup si scrive una volta sola e i render
// successivi cambiano solo classe, aria-pressed e testo. Le schede si ridisegnano a ogni
// movimento del puntatore sul grafico (updateAxisPointer → onSelectYear): riscrivere
// l'innerHTML porterebbe via il fuoco al comando appena premuto e farebbe cadere nel vuoto
// un tocco arrivato fra due ridisegni.

import { must, mustBe } from "../errors.ts";
// Da text.ts e non da format.ts: così questo modulo resta leggero e lo può importare
// anche il confronto europeo, che sta fuori da app/ e non usa AppContext.
import { escapeHtml, escapeLabel } from "../text.ts";
import { t } from "./i18n.ts";

// Sotto questa larghezza il chip "Confronta due anni" non si disegna: sul telefono la barra
// sopra al grafico resta ai soli anni e il confronto si fa trascinando, come già oggi.
const COMPARE_MIN_WIDTH = 992;

export function compareChipAllowed(): boolean {
  return window.innerWidth >= COMPARE_MIN_WIDTH;
}

// Porta l'elemento scelto dentro la finestra visibile del suo contenitore scorrevole, senza
// toccare lo scorrimento verticale della pagina: scrollIntoView() farebbe saltare la vista
// fino al grafico ogni volta che l'anno cambia passando col dito sopra la tela.
// Il rinvio a requestAnimationFrame è la stessa precauzione di scrollChartToLatest: al primo
// disegno la fila non ha ancora la larghezza definitiva, e una misura presa prima del layout
// lascerebbe l'anno scelto fuori dalla finestra visibile.
function revealWithin(track: HTMLElement, target: HTMLElement): void {
  requestAnimationFrame(() => {
    const trackBox = track.getBoundingClientRect();
    const targetBox = target.getBoundingClientRect();
    if (targetBox.left >= trackBox.left - 1 && targetBox.right <= trackBox.right + 1) return;
    track.scrollLeft += targetBox.left + targetBox.width / 2 - (trackBox.left + trackBox.width / 2);
  });
}

// ---------------------------------------------------------------------------
// Chip degli anni
// ---------------------------------------------------------------------------

export interface YearScrubberOptions {
  readonly years: readonly number[];
  readonly selected: number | null;
  readonly onSelect: (year: number) => void;
  // Che cosa si sta scegliendo, per chi naviga con lo screen reader: "Anno del rendiconto",
  // "Anno della classifica". Senza, il gruppo si annuncia come una fila di numeri.
  readonly label?: string | undefined;
}

export interface ScrubberState {
  years: readonly number[];
  onSelect: (year: number) => void;
}

export interface ModeTabsState {
  onSelect: (id: string) => void;
}

// Lo stato dei comandi vive per nodo del DOM, dentro il contesto: la fila dei chip e le tab
// si disegnano una volta sola e gli ascoltatori, legati anch'essi una volta sola, rileggono
// da qui la lista di anni e la funzione di scelta del render corrente.
export interface ControlHostState {
  scrubber?: ScrubberState;
  modeTabs?: ModeTabsState;
}

// Il registro dei comandi: una mappa per nodo del DOM. Le pagine del portale passano
// ctx.chartControls; il confronto europeo, che non usa AppContext, tiene la sua dentro la
// chiusura di mountEuropeComparison. In nessuno dei due casi è stato di modulo.
export type ControlRegistry = WeakMap<HTMLElement, ControlHostState>;

function scrubberState(registry: ControlRegistry, container: HTMLElement): ScrubberState | null {
  return registry.get(container)?.scrubber ?? null;
}

export function mountYearScrubber(registry: ControlRegistry, container: HTMLElement | null, options: YearScrubberOptions): void {
  if (!container) return;
  const { years, selected, onSelect, label = t`Anno` } = options;
  if (!years.length) {
    // Anche la firma va via, non solo i figli: una scena senza anni svuota il nodo, e se
    // tornando alla scena di prima la firma fosse rimasta, i chip non verrebbero ridisegnati
    // e la fila resterebbe vuota per sempre.
    container.replaceChildren();
    delete container.dataset["yearSignature"];
    return;
  }
  const host = registry.get(container) ?? {};
  const previous = host.scrubber;
  // Gli ascoltatori leggono lo stato dalla mappa e non dalla chiusura del primo render:
  // senza, un tocco userebbe la lista di anni del primo disegno invece di quella a schermo.
  host.scrubber = { years, onSelect };
  registry.set(container, host);
  const signature = years.join(",");
  if (container.dataset["yearSignature"] !== signature) {
    container.dataset["yearSignature"] = signature;
    const chips = years
      .map(year => `<button type="button" class="year-chip" data-year="${year}" aria-pressed="false">${escapeHtml(String(year))}</button>`)
      .join("");
    container.innerHTML =
      `<div class="year-scrubber" role="group" aria-label="${escapeLabel(label)}">` +
      `<button type="button" class="year-step" data-year-step="-1" aria-label="${t`Anno precedente`}">‹</button>` +
      `<div class="year-scrubber-track" data-year-track>${chips}</div>` +
      `<button type="button" class="year-step" data-year-step="1" aria-label="${t`Anno successivo`}">›</button>` +
      `</div>`;
  }
  if (!previous) {
    container.addEventListener("click", event => {
      const target = mustBe(event.target, Element, "bersaglio del click sui chip degli anni");
      const state = scrubberState(registry, container);
      if (!state) return;
      const step = target.closest("[data-year-step]");
      if (step) {
        const direction = Number(must(mustBe(step, HTMLElement, "[data-year-step]").dataset["yearStep"], "data-year-step"));
        const active = container.querySelector(".year-chip[aria-pressed='true']");
        const currentYear = active instanceof HTMLElement ? Number(must(active.dataset["year"], "data-year")) : null;
        const index = currentYear === null ? state.years.length - 1 : state.years.indexOf(currentYear);
        const next = state.years[Math.max(0, Math.min(state.years.length - 1, index + direction))];
        if (next !== undefined && next !== currentYear) state.onSelect(next);
        return;
      }
      const chip = target.closest(".year-chip");
      if (!chip) return;
      state.onSelect(Number(must(mustBe(chip, HTMLElement, ".year-chip").dataset["year"], "data-year")));
    });
  }
  const track = mustBe(container.querySelector("[data-year-track]"), HTMLElement, "[data-year-track]");
  container.querySelectorAll(".year-chip").forEach(item => {
    const chip = mustBe(item, HTMLButtonElement, ".year-chip");
    const active = Number(must(chip.dataset["year"], "data-year")) === selected;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
    if (active) revealWithin(track, chip);
  });
  const first = years[0];
  const last = years.at(-1);
  container.querySelectorAll("[data-year-step]").forEach(item => {
    const step = mustBe(item, HTMLButtonElement, "[data-year-step]");
    const direction = Number(must(step.dataset["yearStep"], "data-year-step"));
    step.disabled = selected !== null && ((direction < 0 && selected === first) || (direction > 0 && selected === last));
  });
}

// ---------------------------------------------------------------------------
// Tab di modo
// ---------------------------------------------------------------------------

export interface ModeTab {
  readonly id: string;
  readonly label: string;
  // La frase che compare sotto le tab quando quel modo è scelto: la nota della quota, il
  // richiamo che la rivalutazione non tocca un rapporto. Vuota per i modi che non ne hanno.
  readonly note?: string | undefined;
}

export interface ModeTabsOptions {
  readonly tabs: readonly ModeTab[];
  readonly active: string;
  readonly onSelect: (id: string) => void;
  readonly label?: string | undefined;
}

export function mountModeTabs(registry: ControlRegistry, container: HTMLElement | null, options: ModeTabsOptions): void {
  if (!container) return;
  const { tabs, active, onSelect, label = t`Come leggere il grafico` } = options;
  if (tabs.length < 2) {
    container.replaceChildren();
    return;
  }
  const host = registry.get(container) ?? {};
  const previous = host.modeTabs;
  host.modeTabs = { onSelect };
  registry.set(container, host);
  const signature = tabs.map(tab => tab.id).join(",");
  if (container.dataset["modeSignature"] !== signature) {
    container.dataset["modeSignature"] = signature;
    container.innerHTML =
      `<div class="mode-tabs" role="tablist" aria-label="${escapeLabel(label)}">` +
      tabs
        .map(
          tab => `<button type="button" role="tab" class="mode-tab" data-mode="${escapeHtml(tab.id)}" aria-selected="false">${escapeLabel(tab.label)}</button>`
        )
        .join("") +
      `</div><p class="mode-note" hidden></p>`;
  }
  if (!previous) {
    container.addEventListener("click", event => {
      const tab = mustBe(event.target, Element, "bersaglio del click sulle tab di modo").closest("[data-mode]");
      if (!tab) return;
      const state = registry.get(container)?.modeTabs;
      if (!state) return;
      state.onSelect(must(mustBe(tab, HTMLElement, "[data-mode]").dataset["mode"], "data-mode"));
    });
  }
  container.querySelectorAll(".mode-tab").forEach(item => {
    const tab = mustBe(item, HTMLButtonElement, ".mode-tab");
    const selected = tab.dataset["mode"] === active;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  const note = mustBe(container.querySelector(".mode-note"), HTMLElement, ".mode-note");
  const text = tabs.find(tab => tab.id === active)?.note ?? "";
  note.textContent = text;
  note.hidden = !text;
}

// ---------------------------------------------------------------------------
// La selezione scritta sopra la tela
// ---------------------------------------------------------------------------

// L'anno e il valore scelti non devono vivere solo nel tooltip: sul telefono il tooltip
// sparisce appena si alza il dito, e chi legge con lo screen reader non lo vede mai.
// Si aggiorna il testo, non il nodo: questa riga cambia a ogni movimento del puntatore.
export function updateChartSelection(container: HTMLElement | null, year: number | null, value: string | null): void {
  if (!container) return;
  container.textContent = year === null ? t`Nessun anno selezionato` : `${year} · ${value ?? t`dato non disponibile`}`;
}

// ---------------------------------------------------------------------------
// Il blocco risposta di una pagina
// ---------------------------------------------------------------------------

// La risposta alla domanda del titolo, scritta appena i dati arrivano e prima di qualunque
// comando. Su /pensioni la cifra era la quarta cosa che si leggeva, dopo titolo, testo e
// interruttore; su /debito-pubblico stava dentro un paragrafo. È lo stesso blocco che
// /europa e /regioni avevano già (.europe-answer), qui reso condiviso.
export interface PageAnswer {
  readonly label: string;
  readonly value: string;
  readonly sentence: string;
  // L'avvertenza che cambia il senso della cifra: "sono tutte le prestazioni di protezione
  // sociale, non solo le pensioni". Vuota dove non serve.
  readonly note?: string | undefined;
}

export function renderPageAnswer(container: HTMLElement | null, answer: PageAnswer): void {
  if (!container) return;
  const { label, value, sentence, note = "" } = answer;
  container.innerHTML =
    `<p class="page-answer-label">${escapeLabel(label)}</p>` +
    `<p class="page-answer-value">${escapeLabel(value)}</p>` +
    `<p class="page-answer-sentence">${escapeLabel(sentence)}</p>` +
    (note ? `<p class="page-answer-note">${escapeLabel(note)}</p>` : "");
  container.hidden = false;
}

// ---------------------------------------------------------------------------
// Condividi, e gli eventi che dicono se serve
// ---------------------------------------------------------------------------

// La coda di Vercel Web Analytics, dichiarata in ogni pagina prima di questo script. È
// facoltativa: con l'analytics bloccato dal browser la funzione non c'è e non si traccia
// niente, che è esattamente quello che deve succedere.
declare global {
  interface Window {
    readonly va?: ((event: "event", payload: { readonly name: string }) => void) | undefined;
  }
}

// I quattro gesti che dicono se il ridisegno ha funzionato: cambiare anno, aprire una voce,
// scrivere il proprio reddito, condividere. Nessun dato personale: solo il nome del gesto.
export type TrackedEvent = "anno_cambiato" | "voce_aperta" | "reddito_inserito" | "condiviso";

export function trackEvent(name: TrackedEvent): void {
  window.va?.("event", { name });
}

// Il pulsante "Condividi" in fondo a una scheda: manda l'indirizzo com'è, cioè con l'anno, il
// modo e la voce che il lettore ha scelto. navigator.share dove c'è (telefono), copia negli
// appunti altrove: in nessuno dei due casi si apre una finestra che nessuno ha chiesto.
export function shareCurrentView(button: HTMLElement): void {
  const url = window.location.href;
  trackEvent("condiviso");
  if (typeof navigator.share === "function") {
    void navigator.share({ url });
    return;
  }
  void navigator.clipboard.writeText(url).then(() => {
    const previous = button.textContent;
    button.textContent = t`Indirizzo copiato`;
    window.setTimeout(() => {
      button.textContent = previous;
    }, 2000);
  });
}

export function shareButtonMarkup(): string {
  return `<button type="button" class="share-view" data-share-view>${t`Condividi`}</button>`;
}

// Un ascoltatore solo per tutta la pagina: le schede si ridisegnano di continuo e riscrivono
// il proprio markup, quindi legare il pulsante a ogni render lo legherebbe più volte.
export function bindShareButtons(): void {
  document.addEventListener("click", event => {
    const button = mustBe(event.target, Element, "bersaglio del click su Condividi").closest("[data-share-view]");
    if (button) shareCurrentView(mustBe(button, HTMLElement, "[data-share-view]"));
  });
}
