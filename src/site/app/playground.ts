// La fabbrica delle scene interattive, condivisa da analisi, pensioni, debito, ricchezza e
// dalle anomalie in home: mazzo di schede, controlli, palco e riga di lettura sotto.
// Qui stanno anche l'interruttore euro/quota e i pezzi di markup comuni a ogni scena.

import type { AppContext } from "../context.ts";
import { MissingElementError, must, mustBe } from "../errors.ts";
import type {
  AnalysesDataset,
  AppState,
  ExplorerSelectionId,
  PlaygroundController,
  SceneSelection,
  SceneView,
  ShareBaseId,
  UnitKey,
  UnitMode
} from "../types.ts";
import { echartsLibrary, scrollChartToLatest } from "./charts.ts";
import { countLabel, escapeHtml, escapeLabel } from "./format.ts";
import { t } from "./i18n.ts";
import { mountModeTabs, mountYearScrubber, shareButtonMarkup, trackEvent } from "./controls.ts";
import { SHARE_BASES, unitMode } from "./state.ts";

// Ogni renderer di scena deve restituire una view completa: render() legge view.title,
// view.stage e compagnia senza guardie, quindi un null farebbe saltare l'intero pannello.
export function unavailableScene(message: string, source: string): SceneView {
  return {
    controls: "",
    stage: `<p class="playground-empty">${escapeHtml(message)}</p>`,
    readout: metric(t`Dati`, t`n.d.`, t`serie non disponibile`),
    boundary: "",
    source
  };
}

// Una scena del pannello. id è quello che finisce nell'URL e nello stato; short è il
// testo della scheda nel mazzo; title e lead sono i ripieghi per quando la view non li
// riscrive (le anomalie in home hanno solo l'id, perché li scrive sempre la view).
export interface PlaygroundScene<SceneId extends string> {
  readonly id: SceneId;
  readonly short?: string;
  readonly title?: string;
  readonly lead?: string;
}

// I nodi del pannello, cercati a ogni render. null vuol dire "questa pagina non ha quella
// parte": la home non ha né mazzo né titolo, e le sue schede infatti non li usano.
export interface PlaygroundElements {
  readonly deck: HTMLElement | null;
  readonly number: HTMLElement | null;
  readonly title: HTMLElement | null;
  readonly lead: HTMLElement | null;
  readonly controls: HTMLElement | null;
  readonly stage: HTMLElement | null;
  readonly readout: HTMLElement | null;
  readonly boundary: HTMLElement | null;
  readonly source: HTMLElement | null;
  readonly playground: HTMLElement | null;
}

// Il mazzo di schede c'è solo dove le scene sono più d'una: attributo dei pulsanti,
// nome del parametro nell'URL e i due accessi allo stato che tengono la scena scelta.
// Stanno insieme perché o ci sono tutti o non serve nessuno.
export interface PlaygroundDeck<SceneId extends string> {
  readonly attr: string;
  readonly urlParam: string;
  readonly readSceneId: (state: AppState) => SceneId;
  readonly writeSceneId: (state: AppState, sceneId: SceneId) => void;
}

export interface PlaygroundOptions<SceneId extends string> {
  readonly deck?: PlaygroundDeck<SceneId>;
  readonly deckScenes: readonly PlaygroundScene<SceneId>[];
  readonly deepScenes?: readonly PlaygroundScene<SceneId>[];
  readonly renderers: Readonly<Record<SceneId, () => SceneView>>;
  readonly readSelections: (state: AppState) => Partial<Record<SceneId, SceneSelection>>;
  readonly elementsFor: () => PlaygroundElements;
  readonly guard: () => boolean;
  readonly onControlChange?: (sceneId: SceneId, key: string, selection: SceneSelection) => void;
}

// Nome e valore di un controllo della scena, letti dal nodo che ha data-control.
interface ControlField {
  readonly name: string;
  readonly value: string;
}

// I controlli disegnati dalle scene sono i <select> di controlSelect e l'<input type=range>
// dello scenario sulle spese rigide: un altro tag qui vorrebbe dire markup cambiato sotto
// al codice, e ci si ferma invece di leggere un valore che non c'è.
// Un chip porta il nome del comando e il valore negli attributi: la stessa coppia che un
// <select> dà con name e value, letta dallo stesso gestore.
function chipField(node: Element): ControlField {
  const chip = mustBe(node, HTMLElement, "[data-control-value]");
  return { name: must(chip.dataset["controlName"], "data-control-name"), value: must(chip.dataset["controlValue"], "data-control-value") };
}

function controlField(node: Element): ControlField {
  if (!(node instanceof HTMLSelectElement) && !(node instanceof HTMLInputElement)) throw new MissingElementError("[data-control]");
  return { name: must(node.dataset["control"], "data-control"), value: node.value };
}

// window.CSS.escape: le definizioni del DOM lo danno per sempre presente, i browser vecchi
// no. Il tipo dichiarato qui dice come stanno le cose, e il ripiego usa il valore grezzo
// esattamente come faceva il controllo con l'optional chaining.
function optionalCssApi(): { readonly escape?: (value: string) => string } | undefined {
  return window.CSS;
}

function cssEscape(value: string): string {
  const api = optionalCssApi();
  return api?.escape ? api.escape(value) : value;
}

// Il nodo dei chip degli anni di una scena: nasce accanto ai controlli la prima volta che una
// scena ne chiede, e resta lì anche quando la scena successiva non ne ha (svuotato), così il
// suo ascoltatore, legato una volta sola da mountYearScrubber, non va rilegato.
// Il nodo delle tab di scena, gemello di quello degli anni e per la stessa ragione: il markup
// di view.controls viene riscritto a ogni render e una tab perderebbe il fuoco appena premuta.
function sceneTabHost(controls: HTMLElement): HTMLElement {
  const existing = controls.previousElementSibling?.previousElementSibling;
  if (existing?.classList.contains("playground-tabs")) return mustBe(existing, HTMLElement, ".playground-tabs");
  const host = document.createElement("div");
  host.className = "playground-tabs";
  sceneYearHost(controls).insertAdjacentElement("beforebegin", host);
  return host;
}

function sceneYearHost(controls: HTMLElement): HTMLElement {
  const existing = controls.previousElementSibling;
  if (existing?.classList.contains("playground-years")) return mustBe(existing, HTMLElement, ".playground-years");
  const host = document.createElement("div");
  host.className = "playground-years";
  controls.insertAdjacentElement("beforebegin", host);
  return host;
}

// Quante schede del mazzo restano a vista sul telefono: oltre la quarta il mazzo va a capo
// due volte e la pagina si allunga prima ancora di rispondere.
const DECK_VISIBLE_CARDS = 4;

// Fabbrica condivisa da analisi/pensioni/debito/anomalie in home: stessa struttura
// (mazzo di schede opzionale, controlli, stage, readout) dietro nomi di elementi diversi.
// deckScenes finiscono nel mazzo cliccabile; deepScenes restano raggiungibili solo da URL.
// elementsFor() è una funzione, non un oggetto già pronto: i nodi della pagina esistono
// solo dopo che app.ts ha disegnato l'intestazione e creato il contesto, mentre
// questa chiamata avviene quando il modulo della pagina viene valutato, cioè prima.
// Cercarli qui darebbe undefined su ogni scena.
export function mountPlayground<SceneId extends string>(ctx: AppContext, options: PlaygroundOptions<SceneId>): PlaygroundController {
  const { deck, deckScenes, deepScenes = [], renderers, readSelections, elementsFor, guard, onControlChange } = options;
  const allScenes: readonly PlaygroundScene<SceneId>[] = [...deckScenes, ...deepScenes];
  // Il markup già disegnato sul palco, tenuto per nodo: era una proprietà appesa al nodo
  // stesso (_markup) e la mappa debole si comporta allo stesso modo, senza inventare un
  // campo che il DOM non ha. Se il palco viene sostituito, il nodo nuovo non ha voce.
  const stageMarkup = new WeakMap<HTMLElement, string>();
  // Il riquadro della risposta, risolto una volta per riga di lettura: render() rigira a
  // ogni movimento del puntatore sul grafico (updateAxisPointer → onSelectYear), e una
  // risalita closest() + querySelector() per movimento è lavoro che nessun'altra riga di
  // questa funzione fa: tutti gli altri nodi arrivano già risolti da collectElements().
  const answerNode = new WeakMap<HTMLElement, HTMLElement>();

  function firstSceneId(): SceneId {
    return must(allScenes[0], "prima scena del pannello").id;
  }

  function activeSceneId(): SceneId {
    if (!deck) return firstSceneId();
    const current = deck.readSceneId(ctx.state);
    return allScenes.some(item => item.id === current) ? current : firstSceneId();
  }

  function render(): void {
    const els = elementsFor();
    const stage = els.stage;
    if (!stage || !guard()) return;
    const sceneId = activeSceneId();
    const scene = allScenes.find(item => item.id === sceneId) ?? must(allScenes[0], "prima scena del pannello");
    const deckNode = els.deck;
    if (deckNode) {
      const attr = must(deck, "opzioni del mazzo di schede").attr;
      if (!deckNode.children.length) {
        // Oltre la quarta scheda il mazzo va a capo due volte sul telefono: le altre restano,
        // ma dietro un pulsante che dice quante sono. Oggi succede solo su /ricchezza.
        const extra = deckScenes.length > DECK_VISIBLE_CARDS ? deckScenes.length - DECK_VISIBLE_CARDS : 0;
        deckNode.innerHTML =
          deckScenes
            .map(
              (item, index) =>
                `<button class="question-card${index >= DECK_VISIBLE_CARDS ? " deck-extra" : ""}" type="button" role="tab" aria-controls="${must(els.playground, "pannello della scena").id}" aria-selected="${item.id === scene.id}" data-${attr}="${item.id}"${index >= DECK_VISIBLE_CARDS ? " hidden" : ""}><b>${escapeHtml(item.short)}</b></button>`
            )
            .join("") +
          (extra
            ? `<button type="button" class="deck-more" data-deck-more aria-expanded="false">${t`Altre ${countLabel(extra, t`domanda`, t`domande`)}`}</button>`
            : "");
        const more = deckNode.querySelector("[data-deck-more]");
        if (more) {
          const button = mustBe(more, HTMLButtonElement, "[data-deck-more]");
          button.addEventListener("click", () => {
            button.setAttribute("aria-expanded", "true");
            button.hidden = true;
            deckNode.querySelectorAll(".deck-extra").forEach(card => {
              mustBe(card, HTMLElement, ".deck-extra").hidden = false;
            });
          });
        }
      } else {
        deckNode.querySelectorAll(`[data-${attr}]`).forEach(button => {
          button.setAttribute("aria-selected", String(button.getAttribute(`data-${attr}`) === scene.id));
        });
      }
    }
    const view = renderers[scene.id]();
    if (els.number) els.number.textContent = t`Analisi interattiva`;
    // Titolo e occhiello sono facoltativi da tutte e due le parti: unavailableScene() non li
    // scrive e la scena delle anomalie in home non li dichiara, perché li scrive sempre la
    // view. Quando non ci sono, il nodo si svuota: fermare la pagina con un errore, o
    // stamparci dentro "undefined", vorrebbe dire dare per scritta una frase che non c'è.
    if (els.title) els.title.textContent = view.title ?? scene.title ?? "";
    if (els.lead) els.lead.textContent = view.lead ?? scene.lead ?? "";
    // I chip degli anni vivono in un nodo proprio, inserito una volta sola prima dei
    // controlli: quello di view.controls viene riscritto a ogni render e i chip
    // perderebbero il fuoco appena premuti. La scelta passa dalla stessa strada dei <select>
    // (selection["year"] + onControlChange), così le scene non hanno un secondo canale.
    const controlsNode = must(els.controls, "controlli del pannello");
    // Le tab di scena cambiano la scena del mazzo, non un valore della scena: passano dalla
    // stessa strada del mazzo (writeSceneId + ?scene=), così l'indirizzo resta condivisibile.
    mountModeTabs(ctx.chartControls, sceneTabHost(controlsNode), {
      tabs: view.tabs ?? [],
      active: sceneId,
      label: t`Che cosa guardare`,
      onSelect: id => {
        const chosen = allScenes.find(item => item.id === id);
        if (!chosen || !deck) return;
        deck.writeSceneId(ctx.state, chosen.id);
        const url = new URL(window.location.href);
        url.searchParams.set(deck.urlParam, chosen.id);
        window.history.replaceState(null, "", url);
        render();
      }
    });
    const years = view.years;
    mountYearScrubber(ctx.chartControls, sceneYearHost(controlsNode), {
      years: years?.years ?? [],
      selected: years?.selected ?? null,
      label: years?.label ?? t`Anno`,
      onSelect: year => {
        const selections = readSelections(ctx.state);
        const selection = selections[sceneId] ?? {};
        selection["year"] = String(year);
        onControlChange?.(sceneId, "year", selection);
        selections[sceneId] = selection;
        const url = new URL(window.location.href);
        url.searchParams.set("anno", String(year));
        window.history.replaceState(null, "", url);
        trackEvent("anno_cambiato");
        render();
      }
    });
    controlsNode.innerHTML = view.controls;
    // Premendo Invio su un pulsante dello stage il markup viene riscritto e quel pulsante
    // sparisce: il fuoco tornerebbe al body a ogni scelta. Ce lo ricordiamo per rimetterlo
    // sull'equivalente nel markup nuovo.
    const focused = document.activeElement;
    const focusedValue = focused instanceof HTMLElement && stage.contains(focused) ? (focused.dataset["stageValue"] ?? null) : null;
    // Se il markup dello stage non cambia (scene ECharts: contenitore stabile, dati via
    // setOption) il DOM resta al suo posto e l'istanza del grafico sopravvive al render.
    if (stageMarkup.get(stage) !== view.stage) {
      stage.querySelectorAll(".stage-echart").forEach(node => {
        if (node instanceof HTMLElement) echartsLibrary()?.getInstanceByDom(node)?.dispose();
      });
      stage.innerHTML = view.stage;
      stageMarkup.set(stage, view.stage);
      scrollChartToLatest(stage);
    }
    view.mount?.(stage);
    if (focusedValue !== null) {
      const target = stage.querySelector(`[data-stage-value="${cssEscape(focusedValue)}"]`);
      // Rimettere il fuoco è una comodità: se nel markup nuovo il nodo equivalente non c'è
      // più, si va avanti come prima della conversione invece di far saltare il render.
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    }
    const readout = must(els.readout, "riga di lettura del pannello");
    readout.innerHTML = view.readout;
    // The first metric is the scene's primary answer. Keep the complete metric, including
    // its unit and caveat, before the controls; supporting metrics remain after the chart.
    // The optional playground element is a tab-navigation target; home has no tabs.
    const cached = answerNode.get(readout);
    const answer =
      cached ?? mustBe(readout.closest(".analysis-playground")?.querySelector("[data-playground-answer]"), HTMLElement, "risposta principale del pannello");
    if (!cached) answerNode.set(readout, answer);
    answer.replaceChildren();
    if (readout.firstElementChild) answer.append(readout.firstElementChild);
    must(els.boundary, "confini del pannello").textContent = view.boundary;
    // La fonte a sinistra, "Condividi" a destra: l'indirizzo che manda porta l'anno, il modo e
    // la voce scelti, perché ognuno di loro finisce in history.replaceState.
    must(els.source, "fonte del pannello").innerHTML = `${view.source} ${shareButtonMarkup()}`;
  }

  function bind(): void {
    const els = elementsFor();
    const stage = els.stage;
    if (!stage) return;
    const deckNode = els.deck;
    if (deckNode) {
      const deckOptions = must(deck, "opzioni del mazzo di schede");
      deckNode.addEventListener("click", event => {
        const button = mustBe(event.target, Element, "bersaglio del click sul mazzo").closest(`[data-${deckOptions.attr}]`);
        if (!button) return;
        const chosen = button.getAttribute(`data-${deckOptions.attr}`);
        // Le schede del mazzo le disegna render() a partire da deckScenes, quindi l'id
        // corrisponde sempre a una scena. Se un giorno non corrispondesse, il click si
        // ignora: meglio una scheda che non risponde che una pagina ferma o un id
        // inesistente scritto nell'URL.
        const scene = allScenes.find(item => item.id === chosen);
        if (!scene) return;
        deckOptions.writeSceneId(ctx.state, scene.id);
        const url = new URL(window.location.href);
        url.searchParams.set(deckOptions.urlParam, scene.id);
        window.history.replaceState(null, "", url);
        render();
        must(els.playground, "pannello della scena").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
    const changeControl = (event: Event): void => {
      const target = mustBe(event.target, Element, "bersaglio del controllo della scena");
      const chip = target.closest("[data-control-value]");
      const control = chip ?? target.closest("[data-control]");
      if (!control) return;
      const field = chip ? chipField(chip) : controlField(control);
      const sceneId = activeSceneId();
      const selections = readSelections(ctx.state);
      const selection = selections[sceneId] ?? {};
      selection[field.name] = field.value;
      onControlChange?.(sceneId, field.name, selection);
      selections[sceneId] = selection;
      render();
    };
    const controls = must(els.controls, "controlli del pannello");
    controls.addEventListener("input", changeControl);
    controls.addEventListener("change", changeControl);
    controls.addEventListener("click", changeControl);
    const selectStageTarget = (event: Event): void => {
      const node = mustBe(event.target, Element, "bersaglio dello stage").closest("[data-stage-key]");
      if (!node) return;
      if (event.type === "keydown") {
        const key = event instanceof KeyboardEvent ? event.key : null;
        if (key === null || !["Enter", " "].includes(key)) return;
        event.preventDefault();
      }
      const target = mustBe(node, HTMLElement, "[data-stage-key]");
      const sceneId = activeSceneId();
      const selections = readSelections(ctx.state);
      const selection = selections[sceneId] ?? {};
      selection[must(target.dataset["stageKey"], "data-stage-key")] = must(target.dataset["stageValue"], "data-stage-value");
      selections[sceneId] = selection;
      render();
    };
    stage.addEventListener("click", selectStageTarget);
    stage.addEventListener("keydown", selectStageTarget);
  }

  return { render, bind };
}

export interface UnitSwitchOptions {
  readonly key: UnitKey;
  readonly baseId: ShareBaseId;
  readonly absoluteLabel?: string;
  // Terza tab "Rivalutato a oggi" per le schede che mostrano euro. Non tocca l'unità della
  // scheda ma lo stato globale AppState.valueMode: la scelta vale su tutto il sito, così non
  // va rifatta pagina per pagina, ma resta a portata di dito sopra a ogni grafico.
  readonly inflation?: boolean;
  readonly onChange: () => void;
}

// L'interruttore si disegna una volta sola. Le schede si ridisegnano a ogni cambio d'anno,
// che parte da updateAxisPointer, cioè a ogni passaggio del puntatore sul grafico:
// riscrivere l'innerHTML porterebbe via il focus dal pulsante appena premuto e farebbe
// cadere nel vuoto un tocco arrivato fra due ridisegni.
export function mountUnitSwitch(ctx: AppContext, container: HTMLElement | null, options: UnitSwitchOptions): void {
  if (!container) return;
  const { key, baseId, absoluteLabel = t`In euro`, inflation = false, onChange } = options;
  const base = SHARE_BASES[baseId];
  ctx.units.renderers.set(key, onChange);
  const signature = `${key}:${inflation ? "real" : "nominal"}`;
  if (container.dataset["unitHost"] !== signature) {
    container.dataset["unitHost"] = signature;
    // "In euro" e "Rivalutato a oggi" portano tutt'e due data-unit="absolute": la quota è
    // l'unica cosa che cambia l'unità della scheda, la rivalutazione cambia solo il modo
    // globale, e i due ascoltatori di app.ts leggono ciascuno il proprio attributo.
    const tab = (mode: UnitMode, text: string, valueMode: string | null): string =>
      `<button type="button" role="tab" class="mode-tab" data-unit-key="${escapeHtml(key)}" data-unit="${mode}"${valueMode === null ? "" : ` data-value-mode="${valueMode}"`} aria-selected="false">${escapeHtml(text)}</button>`;
    const tabs = inflation
      ? tab("absolute", absoluteLabel, "nominal") + tab("share", base.button, null) + tab("absolute", t`Rivalutato a oggi`, "real")
      : tab("absolute", absoluteLabel, null) + tab("share", base.button, null);
    container.innerHTML = `<div class="mode-tabs" role="tablist" aria-label="${t`Come leggere il grafico: in euro o in quota ${escapeHtml(base.long)}`}">${tabs}</div><p class="mode-note" hidden></p>`;
  }
  const isShare = unitMode(ctx, key) === "share";
  const isReal = inflation && ctx.state.valueMode === "real";
  container.querySelectorAll("button[data-unit]").forEach(item => {
    const node = mustBe(item, HTMLButtonElement, "button[data-unit]");
    const valueMode = node.dataset["valueMode"] ?? null;
    const active = isShare
      ? node.dataset["unit"] === "share"
      : node.dataset["unit"] === "absolute" && (valueMode === null || (valueMode === "real") === isReal);
    node.classList.toggle("active", active);
    node.setAttribute("aria-selected", String(active));
  });
  const note = mustBe(container.querySelector(".mode-note"), HTMLElement, ".mode-note");
  note.textContent = isShare ? base.note : "";
  note.hidden = !isShare;
}

export function metric(label: string, value: string | null, note = ""): string {
  // value è nullo quando la fonte quella cifra non la pubblica: si scrive "n.d.", come fa
  // unavailableScene. Passare il nullo a escapeLabel stamperebbe la parola "null" al posto
  // del numero, cioè un'assenza travestita da dato.
  const text = value ?? t`n.d.`;
  // Alcune metriche riportano una frase e non una cifra (il nome di un'opera, una
  // definizione): col corpo da numerone finirebbero su tre righe, più grandi del titolo.
  const wordy = text.length > 18 ? ' class="wordy"' : "";
  return `<div><span>${escapeLabel(label)}</span><b${wordy}>${escapeLabel(text)}</b>${note ? `<small>${escapeLabel(note)}</small>` : ""}</div>`;
}

// Una voce del menu di una scena: o direttamente il valore (gli anni sono numeri) oppure
// valore ed etichetta separati, quando quello che si legge non è quello che si sceglie.
export interface ControlOption {
  readonly value: string | number;
  readonly label: string;
}

export type ControlChoice = string | number | ControlOption;

// Fino a quante voci un comando resta a vista come chip invece di chiudersi in un menu: con
// cinque scelte i chip stanno su una riga e si leggono tutte, con sei cominciano ad andare a
// capo e il menu torna a essere la forma giusta.
const CONTROL_CHIP_LIMIT = 5;

export function controlSelect(key: string, label: string, options: readonly ControlChoice[], selected: string | number | null): string {
  const entries = options.map(option => ({
    value: String(typeof option === "object" ? option.value : option),
    text: String(typeof option === "object" ? option.label : option)
  }));
  // Poche voci: chip. Un tocco invece di tre, e il lettore vede quali sono le alternative
  // senza aprire niente. Il valore scelto viaggia in data-control-value e lo legge lo stesso
  // gestore dei menu, che qui ascolta anche il click.
  if (entries.length <= CONTROL_CHIP_LIMIT) {
    return (
      `<div class="control-chips" data-control-group="${escapeHtml(key)}" role="group" aria-label="${escapeHtml(label)}">` +
      `<span class="control-chips-label">${escapeHtml(label)}</span>` +
      entries
        .map(
          entry =>
            `<button type="button" class="control-chip${entry.value === String(selected) ? " active" : ""}" data-control-name="${escapeHtml(key)}" data-control-value="${escapeHtml(entry.value)}" aria-pressed="${entry.value === String(selected)}">${escapeLabel(entry.text)}</button>`
        )
        .join("") +
      `</div>`
    );
  }
  return `<label><span>${escapeHtml(label)}</span><select data-control="${escapeHtml(key)}">${entries
    .map(entry => `<option value="${escapeHtml(entry.value)}"${entry.value === String(selected) ? " selected" : ""}>${escapeLabel(entry.text)}</option>`)
    .join("")}</select></label>`;
}

// L'anno chiesto dall'indirizzo (?anno=), quando c'è: vale una volta sola, al primo render di
// ogni scena, perché dopo comanda la scelta del lettore.
const urlYear = (): string | null => {
  const value = new URLSearchParams(window.location.search).get("anno");
  return value !== null && /^\d{4}$/.test(value) ? value : null;
};

export function sceneDefaults(defaults: SceneSelection): SceneSelection {
  const year = urlYear();
  return year === null ? defaults : { ...defaults, year };
}

export function explorerSelection(ctx: AppContext, id: ExplorerSelectionId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...sceneDefaults(defaults), ...(ctx.state.explorerSelections[id] ?? {}) };
  ctx.state.explorerSelections[id] = selection;
  return selection;
}

// Senza analyses.json non c'è nessuna pubblicazione da citare: si restituisce undefined e
// sourceMarkup scrive la fonte senza il link, invece di far saltare la scheda.
export function analysisSource(ctx: AppContext, role: string): AnalysesDataset | undefined {
  return ctx.state.analyses?.source.datasets.filter(item => item.role === role).at(-1);
}

export interface SourceMarkupOptions {
  readonly respectsMode?: boolean;
}

export function sourceMarkup(
  ctx: AppContext,
  role: string,
  customText: string = t`Fonte: BDAP · Ragioneria Generale dello Stato`,
  { respectsMode = false }: SourceMarkupOptions = {}
): string {
  const source = analysisSource(ctx, role);
  const base = source
    ? `${escapeHtml(customText)} · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t`apri la pubblicazione ↗`}</a>`
    : escapeHtml(customText);
  const note = !respectsMode && ctx.state.valueMode === "real" ? t` Questa scheda resta come pubblicata, senza rivalutazione.` : "";
  return base + note;
}

// Una tappa del percorso "previsto → pagato": etichetta, cifra e una nota che dice che
// cos'è quella cifra. accent segna l'ultima casella, quella che porta il dato osservato.
export interface FlowStep {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
  readonly accent?: boolean;
}

export function flowMarkup(steps: readonly FlowStep[]): string {
  return `<div class="flow-steps" style="--steps:${steps.length}">${steps.map((step, index) => `<div class="flow-step${step.accent ? " accent" : ""}"><span>${escapeHtml(step.label)}</span><b>${escapeHtml(step.value)}</b><small>${escapeHtml(step.note ?? (index < steps.length - 1 ? t`passaggio successivo` : t`dato osservato`))}</small></div>`).join("")}</div>`;
}
