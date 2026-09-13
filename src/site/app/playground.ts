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
import { createModeTabs, echartsLibrary, mountEuroSwitch, scrollChartToLatest } from "./charts.ts";
import { escapeHtml, escapeLabel, formatCompactMoney } from "./format.ts";
import { sharePage } from "./nav.ts";
import { t } from "./i18n.ts";
import { SHARE_BASES, unitMode } from "./state.ts";
import { readSceneUrl, writeSceneUrl, type SceneUrlKeys } from "./chart-state.ts";
import { amountDisclosure } from "./inflation.ts";
import { createYearControls, mountYearControls } from "./chart-controls.ts";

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
  // Il posto dell'interruttore «In euro di oggi», sotto la riga di lettura. null dove la
  // pagina non ce l'ha (la home, che tiene ancora il comando in cima).
  readonly euro: HTMLElement | null;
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
  // A persistent page section renders one scene while retaining legacy scene URLs.
  readonly fixedScene?: SceneId;
  readonly chartStateKey?: string;
  readonly deck?: PlaygroundDeck<SceneId>;
  readonly deckScenes: readonly PlaygroundScene<SceneId>[];
  readonly deepScenes?: readonly PlaygroundScene<SceneId>[];
  readonly renderers: Readonly<Record<SceneId, () => SceneView>>;
  readonly readSelections: (state: AppState) => Partial<Record<SceneId, SceneSelection>>;
  readonly sceneUrlKeys?: Readonly<Record<SceneId, SceneUrlKeys>>;
  readonly elementsFor: () => PlaygroundElements;
  readonly guard: () => boolean;
  readonly onControlChange?: (sceneId: SceneId, key: string, selection: SceneSelection) => void;
}

// I nomi dei parametri nell'URL sono italiani, come vuole la specifica, e restano uguali
// sotto /en: sono chiavi di stato, non testo del lettore, e cambiarli per lingua romperebbe i
// link condivisi fra le due versioni. Le scene con altri nomi dichiarano sceneUrlKeys.
const URL_KEYS = { year: "anno", measure: "modo", slice: "voce" } as const;

// Nome e valore di un controllo della scena, letti dal nodo che ha data-control.
interface ControlField {
  readonly name: string;
  readonly value: string;
}

// I controlli disegnati dalle scene sono i <select> di controlSelect e l'<input type=range>
// dello scenario sulle spese rigide: un altro tag qui vorrebbe dire markup cambiato sotto
// al codice, e ci si ferma invece di leggere un valore che non c'è.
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

// Fabbrica condivisa da analisi/pensioni/debito/anomalie in home: stessa struttura
// (mazzo di schede opzionale, controlli, stage, readout) dietro nomi di elementi diversi.
// deckScenes finiscono nel mazzo cliccabile; deepScenes restano raggiungibili solo da URL.
// elementsFor() è una funzione, non un oggetto già pronto: i nodi della pagina esistono
// solo dopo che app.ts ha disegnato l'intestazione e creato il contesto, mentre
// questa chiamata avviene quando il modulo della pagina viene valutato, cioè prima.
// Cercarli qui darebbe undefined su ogni scena.
export function mountPlayground<SceneId extends string>(ctx: AppContext, options: PlaygroundOptions<SceneId>): PlaygroundController {
  const {
    deck,
    deckScenes,
    deepScenes = [],
    renderers,
    readSelections,
    elementsFor,
    guard,
    onControlChange,
    sceneUrlKeys,
    fixedScene,
    chartStateKey
  } = options;
  const allScenes: readonly PlaygroundScene<SceneId>[] = [...deckScenes, ...deepScenes];
  const ownedParameters = [...new Set([...Object.values(URL_KEYS), ...allScenes.flatMap(scene => Object.values(sceneUrlKeys?.[scene.id] ?? {}))])];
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
    if (fixedScene !== undefined) return fixedScene;
    if (!deck) return firstSceneId();
    const current = deck.readSceneId(ctx.state);
    return allScenes.some(item => item.id === current) ? current : firstSceneId();
  }

  // Le scelte della scena nell'URL (?scene=, ?anno=, ?modo=, ?voce=), così un link riapre la
  // stessa lettura. Si scrive a ogni scelta deliberata (mazzo, menu, tocco sul palco) e quando
  // si condivide, non a ogni passaggio del puntatore: replaceState a ogni movimento del mouse è
  // rumore, e Safari lo limita.
  function syncUrl(force = false): void {
    if (fixedScene !== undefined && deck) {
      if (force) deck.writeSceneId(ctx.state, fixedScene);
      else if (deck.readSceneId(ctx.state) !== fixedScene) return;
    }
    const url = new URL(window.location.href);
    const sceneId = activeSceneId();
    if (deck) url.searchParams.set(deck.urlParam, sceneId);
    const selection = readSelections(ctx.state)[sceneId] ?? {};
    writeSceneUrl(url.searchParams, selection, sceneUrlKeys?.[sceneId] ?? URL_KEYS, ownedParameters);
    if (fixedScene !== undefined) {
      const anchor = document.getElementById(url.hash.slice(1));
      const card = elementsFor().playground;
      if (card && (force || anchor?.closest(".analysis-playground") || anchor?.querySelector(".analysis-playground"))) url.hash = card.id;
    }
    window.history.replaceState(null, "", url);
  }

  // Al primo disegno le scelte arrivano dall'URL: si scrivono nello stato della scena attiva
  // prima che la scena le legga, e la scena le valida come fa con qualunque valore (un anno
  // che non c'è ricade sull'ultimo). Le chiavi ammesse dipendono dalla scena.
  function restoreFromUrl(): void {
    const params = new URLSearchParams(window.location.search);
    const selections = readSelections(ctx.state);
    // La scena la dice l'URL stesso, non lo stato: al momento del montaggio la pagina non ha
    // ancora scritto ?scene= nello stato (lo fa app.ts dopo aver caricato i dati), e le scelte
    // finirebbero nella scena di partenza invece che in quella del link.
    const requested = deck ? params.get(deck.urlParam) : null;
    if (fixedScene !== undefined && fixedScene !== (allScenes.find(item => item.id === requested)?.id ?? firstSceneId())) return;
    const sceneId = allScenes.find(item => item.id === requested)?.id ?? activeSceneId();
    const restored = readSceneUrl(params, sceneUrlKeys?.[sceneId] ?? URL_KEYS);
    if (Object.keys(restored).length) selections[sceneId] = { ...selections[sceneId], ...restored };
  }
  restoreFromUrl();

  function updateControl(name: string, value: string): void {
    const sceneId = activeSceneId();
    if (fixedScene !== undefined) deck?.writeSceneId(ctx.state, sceneId);
    const selections = readSelections(ctx.state);
    const selection = selections[sceneId] ?? {};
    selection[name] = value;
    onControlChange?.(sceneId, name, selection);
    selections[sceneId] = selection;
    render();
    syncUrl();
  }

  function render(): void {
    const els = elementsFor();
    const stage = els.stage;
    if (!stage || !guard()) return;
    const sceneId = activeSceneId();
    const scene = allScenes.find(item => item.id === sceneId) ?? must(allScenes[0], "prima scena del pannello");
    stage.dataset["scene"] = sceneId;
    if (chartStateKey) stage.dataset["chartStateKey"] = chartStateKey;
    const deckNode = els.deck;
    if (deckNode) {
      const attr = must(deck, "opzioni del mazzo di schede").attr;
      if (!deckNode.children.length) {
        deckNode.innerHTML = deckScenes
          .map(
            item =>
              `<button class="question-card" type="button" role="tab" aria-controls="${must(els.playground, "pannello della scena").id}" aria-selected="${item.id === scene.id}" data-${attr}="${item.id}"><b>${escapeHtml(item.short)}</b></button>`
          )
          .join("");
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
    if (els.title) {
      els.title.textContent = view.title ?? scene.title ?? "";
      els.title.classList.add("card-question");
    }
    if (els.lead) els.lead.textContent = view.lead ?? scene.lead ?? "";
    must(els.controls, "controlli del pannello").innerHTML = view.controls;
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
    if (!stage.closest("[hidden], details:not([open])")) view.mount?.(stage);
    let yearHost = stage.parentElement?.querySelector(".playground-years");
    if (!yearHost && view.year) {
      yearHost = createYearControls(stage);
      yearHost.classList.add("playground-years");
    }
    if (yearHost instanceof HTMLElement) {
      const year = view.year;
      yearHost.hidden = !year;
      if (year)
        mountYearControls(yearHost, {
          years: year.years,
          selected: year.selected,
          compare: null,
          onCompare: null,
          onSelect: selected => {
            updateControl(year.key, String(selected));
          }
        });
    }
    let measureHost = stage.parentElement?.querySelector("[data-playground-measure]");
    if (!measureHost && view.measure) {
      measureHost = document.createElement("div");
      measureHost.className = "playground-measure";
      measureHost.setAttribute("data-playground-measure", "");
      measureHost.append(document.createElement("div"));
      stage.insertAdjacentElement("afterend", measureHost);
    }
    if (measureHost instanceof HTMLElement) {
      const measure = view.measure;
      measureHost.hidden = !measure;
      if (measure) {
        createModeTabs(mustBe(measureHost.firstElementChild, HTMLElement, "misure della scena"), measure.options, measure.selected, chosen => {
          updateControl(measure.key, chosen);
        });
      }
    }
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
    if (view.money && ctx.state.valueMode === "real") {
      const note = document.createElement("p");
      note.className = "amount-disclosure";
      note.textContent = amountDisclosure(ctx, view.money.year, view.money.nominalValue, formatCompactMoney, view.money.derived);
      answer.append(note);
    }
    // L'interruttore legge lo stato della pagina e lo cambia per tutte le schede in euro:
    // lo dice la frase sotto l'etichetta. Chi lo accende non tocca qui lo stato: manda
    // l'evento e app.ts fa quello che fa già per il comando in cima alla home, così il
    // ridisegno passa da un punto solo.
    mountEuroSwitch(els.euro, {
      kind: view.money ? "euro" : (view.amounts ?? null),
      checked: ctx.state.valueMode === "real",
      onChange: checked => {
        document.dispatchEvent(new CustomEvent("valuemodechange", { detail: checked ? "real" : "nominal" }));
      }
    });
    must(els.boundary, "confini del pannello").textContent = view.boundary;
    const boundary = els.boundary;
    if (boundary && !boundary.closest(".card-method") && boundary.parentElement?.classList.contains("playground-foot")) {
      const details = document.createElement("details");
      details.className = "supporting-details card-method";
      const summary = document.createElement("summary");
      summary.textContent = t`Metodo e limiti`;
      details.append(summary);
      boundary.before(details);
      details.append(boundary);
    }
    must(els.source, "fonte del pannello").innerHTML = view.source;
    els.playground?.removeAttribute("aria-busy");
  }

  function bind(): void {
    const els = elementsFor();
    const stage = els.stage;
    if (!stage) return;
    document.addEventListener("capturepagestate", () => {
      syncUrl();
    });
    if (fixedScene !== undefined && els.playground && deck) {
      const activate = (): void => {
        deck.writeSceneId(ctx.state, fixedScene);
      };
      els.playground.addEventListener("pointerdown", activate);
      els.playground.addEventListener("focusin", activate);
    }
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
        render();
        syncUrl();
        must(els.playground, "pannello della scena").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
    const changeControl = (event: Event): void => {
      const control = mustBe(event.target, Element, "bersaglio del controllo della scena").closest("[data-control]");
      if (!control) return;
      const field = controlField(control);
      updateControl(field.name, field.value);
    };
    const controls = must(els.controls, "controlli del pannello");
    controls.addEventListener("input", changeControl);
    controls.addEventListener("change", changeControl);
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
      syncUrl();
    };
    stage.addEventListener("click", selectStageTarget);
    stage.addEventListener("keydown", selectStageTarget);
    // Condividi, in fondo al piede: porta nel link tutto lo stato della scheda, compreso
    // l'anno appena scelto col puntatore, che nell'URL non finisce a ogni movimento.
    const foot = els.source?.closest(".playground-foot");
    if (foot instanceof HTMLElement && !foot.querySelector(".playground-share")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "playground-share";
      button.textContent = t`Condividi`;
      button.addEventListener("click", () => {
        syncUrl(true);
        sharePage(window.location.href, button);
      });
      foot.append(button);
    }
  }

  return { render, bind };
}

export interface UnitSwitchOptions {
  readonly key: UnitKey;
  readonly baseId: ShareBaseId;
  readonly absoluteLabel?: string;
  readonly onChange: () => void;
}

// Il guscio si disegna una volta sola. Le schede si ridisegnano a ogni cambio d'anno, che
// parte da updateAxisPointer, cioè a ogni passaggio del puntatore sul grafico: riscrivere
// l'innerHTML porterebbe via il focus dal pulsante appena premuto e farebbe cadere nel
// vuoto un tocco arrivato fra due ridisegni.
// Euro o quota è una scelta su come rileggere lo stesso dato, cioè esattamente quello che
// fa il selettore della misura: qui dentro non c'è più un interruttore suo, ci sono le tab
// condivise. Prima la stessa scelta era scritta in tre modi in tre punti del sito.
export function mountUnitSwitch(ctx: AppContext, container: HTMLElement | null, options: UnitSwitchOptions): void {
  if (!container) return;
  const { key, baseId, absoluteLabel = t`In euro`, onChange } = options;
  const base = SHARE_BASES[baseId];
  ctx.units.renderers.set(key, onChange);
  if (container.dataset["unitHost"] !== key) {
    container.dataset["unitHost"] = key;
    container.innerHTML = `<div data-mode-tabs></div><p class="unit-note" hidden></p>`;
  }
  const isShare = unitMode(ctx, key) === "share";
  createModeTabs(
    mustBe(container.querySelector("[data-mode-tabs]"), HTMLElement, "[data-mode-tabs]"),
    [
      { id: "absolute", label: absoluteLabel },
      { id: "share", label: base.button }
    ],
    isShare ? "share" : "absolute",
    chosen => {
      const mode: UnitMode = chosen === "share" ? "share" : "absolute";
      if (unitMode(ctx, key) === mode) return;
      ctx.units.modes.set(key, mode);
      ctx.units.renderers.get(key)?.();
    }
  );
  const note = mustBe(container.querySelector(".unit-note"), HTMLElement, ".unit-note");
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

export function controlSelect(key: string, label: string, options: readonly ControlChoice[], selected: string | number | null): string {
  return `<label><span>${escapeHtml(label)}</span><select data-control="${escapeHtml(key)}">${options
    .map(option => {
      const value = typeof option === "object" ? option.value : option;
      const text = typeof option === "object" ? option.label : option;
      return `<option value="${escapeHtml(value)}"${String(value) === String(selected) ? " selected" : ""}>${escapeLabel(String(text))}</option>`;
    })
    .join("")}</select></label>`;
}

export function explorerSelection(ctx: AppContext, id: ExplorerSelectionId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...defaults, ...(ctx.state.explorerSelections[id] ?? {}) };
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
