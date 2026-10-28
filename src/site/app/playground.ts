// La fabbrica delle scene interattive, condivisa da analisi, pensioni, debito e ricchezza:
// mazzo di schede, controlli, palco e riga di lettura sotto.
// Qui stanno anche l'interruttore euro/quota e i pezzi di markup comuni a ogni scena.

import type { AppContext } from "../context.ts";
import type { CardFigure } from "../leads.ts";
import { MissingElementError, must, mustBe } from "../errors.ts";
import type {
  AnalysesDataset,
  AppState,
  ExecutionSnapshot,
  ExplorerSelectionId,
  PlaygroundController,
  SceneSelection,
  SceneView,
  ShareBaseId,
  UnitKey,
  UnitMode
} from "../types.ts";
import { echartsLibrary, mountEuroSwitch, scrollChartToLatest } from "./charts.ts";
import { detailsTools, mountYearControls } from "./chart-controls.ts";
import { acceptSceneUrl, readSceneUrl, writeCardUrl, type SceneUrlKeys, type SceneUrlValues } from "./chart-state.ts";
import { escapeHtml, escapeLabel, formatCompactMoney } from "./format.ts";
import { t } from "./i18n.ts";
import { amountDisclosure } from "./inflation.ts";
import { sharePage } from "./nav.ts";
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
// riscrive (una scena può avere solo l'id, se li scrive sempre la view).
export interface PlaygroundScene<SceneId extends string> {
  readonly id: SceneId;
  readonly short?: string;
  readonly title?: string;
  readonly lead?: string;
  // L'introduzione con dei collegamenti dentro, per le glosse che portano al vocabolario: è
  // markup già messo in sicurezza da chi lo scrive (glossaryLink passa il testo da escapeHtml).
  // Vale quando la view non riscrive l'introduzione; tutte le altre scene restano testo.
  readonly leadMarkup?: string;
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
  // Il posto del commutatore «Come pubblicato / Rivalutato a oggi», sotto la riga di lettura: ce l'hanno solo le
  // schede con l'anatomia nuova (oggi /pensioni).
  readonly euro?: HTMLElement | null;
  // La scheda leggera (D38): il suo unico «Dettagli, metodo e fonte» e il paragrafo del metodo che
  // ci sta dentro. Le schede di prima non li hanno.
  readonly details?: HTMLDetailsElement | null;
  readonly method?: HTMLElement | null;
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
  // L'anatomia condivisa delle schede: «Metodo e limiti» che si apre sotto la scheda,
  // «Condividi» nel piede, e le scelte della scena nell'URL (?anno=, ?voce=…) così un link
  // riapre la stessa lettura. Oggi la chiede /pensioni; le altre pagine la prendono quando
  // passano all'anatomia nuova, e fino ad allora restano come sono.
  readonly anatomy?: boolean;
  // La scheda leggera di D38 («un grafico, un messaggio»), sopra l'anatomia: domanda, risposta,
  // grafico, una riga di didascalia, e tutto il resto (cifre di contorno, «Tutti gli anni», confronto,
  // tabella, metodo, fonte, Condividi) dentro un solo «Dettagli, metodo e fonte». Niente commutatore
  // degli euro nella scheda: sta una volta sola, in testa alla pagina. La chiede la pagina per ogni
  // scheda, insieme al markup della scheda leggera (vedi public/pensioni.html).
  readonly light?: boolean;
  // Nella prima scheda della pagina con un grafico da toccare la didascalia dice anche come si
  // sceglie un anno; nelle altre no (il suggerimento non si ripete sopra ogni grafico).
  readonly touchHint?: boolean;
  // Una scheda che mostra sempre la stessa scena: le pagine a schede fisse (una scena per
  // scheda) invece del mazzo che cambia la scena di un pannello solo. Il mazzo resta dichiarato
  // perché ?scene= nei link vecchi deve ancora portare alla scheda giusta.
  readonly fixedScene?: SceneId;
  // La chiave del confronto di questa scheda nell'URL, quando le schede di una pagina sono più
  // d'una e i loro palchi non hanno un id che le distingua.
  readonly chartStateKey?: string;
  // I nomi dei parametri dell'URL, scena per scena: campo della scelta → parametro.
  readonly sceneUrlKeys?: Readonly<Partial<Record<SceneId, SceneUrlKeys>>>;
  // I valori che ogni scena accetta dall'URL, campo per campo (acceptSceneUrl in chart-state.ts):
  // gli anni della serie, le voci, le età del menu. Si chiedono al primo disegno con i dati, perché
  // gli anni li conosce solo lo snapshot; restored sono le scelte lette, per le scene in cui un
  // campo dipende da un altro (gli anni dell'onda dipendono dall'età). Chi dichiara sceneUrlKeys
  // dichiara anche questi: senza, un valore scritto a mano arriva alla scena così com'è.
  readonly sceneUrlValues?: (sceneId: SceneId, restored: SceneSelection) => SceneUrlValues;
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

// Il corpo del «Dettagli, metodo e fonte» di una scheda leggera: il blocco subito dopo il sommario.
// Una scheda dichiarata leggera senza quel blocco è markup cambiato sotto al codice.
function detailsBodyOf(details: HTMLDetailsElement | null): HTMLElement {
  return mustBe(
    must(details, "«Dettagli, metodo e fonte» della scheda leggera").querySelector(":scope > .card-details-body"),
    HTMLElement,
    ".card-details-body"
  );
}

// Fabbrica condivisa da analisi/pensioni/debito/ricchezza: stessa struttura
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
    anatomy = false,
    light = false,
    touchHint = false,
    fixedScene,
    chartStateKey,
    sceneUrlKeys,
    sceneUrlValues
  } = options;
  const allScenes: readonly PlaygroundScene<SceneId>[] = [...deckScenes, ...deepScenes];
  // Tutti i parametri che le scene di questo pannello scrivono nell'URL: passando da una scena
  // all'altra si tolgono tutti, poi si scrivono quelli della scena attiva.
  const ownedParameters = [...new Set(allScenes.flatMap(scene => Object.values(sceneUrlKeys?.[scene.id] ?? {})))];
  // Il markup già disegnato sul palco, tenuto per nodo: era una proprietà appesa al nodo
  // stesso (_markup) e la mappa debole si comporta allo stesso modo, senza inventare un
  // campo che il DOM non ha. Se il palco viene sostituito, il nodo nuovo non ha voce.
  const stageMarkup = new WeakMap<HTMLElement, string>();
  // Il riquadro della risposta, risolto una volta per riga di lettura: render() rigira a
  // ogni movimento del puntatore sul grafico (updateAxisPointer → onSelectYear), e una
  // risalita closest() + querySelector() per movimento è lavoro che nessun'altra riga di
  // questa funzione fa: tutti gli altri nodi arrivano già risolti da collectElements().
  const answerNode = new WeakMap<HTMLElement, HTMLElement>();
  // La risposta detta a chi usa un lettore di schermo. Non è una regione viva: render() gira a ogni
  // movimento del puntatore, e la scheda intera con aria-live parlava a ogni passaggio. Una riga
  // nascosta accanto alla risposta la ripete quando il lettore si è fermato da 800 ms, e solo se è
  // cambiata (HIG Charts, «Help people notice important changes in a chart»).
  const answerStatus = new WeakMap<HTMLElement, { readonly node: HTMLElement; timer: number }>();
  function announceAnswer(answer: HTMLElement): void {
    const known = answerStatus.get(answer);
    if (!known) {
      const node = document.createElement("span");
      node.className = "visually-hidden";
      node.setAttribute("role", "status");
      // Il primo testo entra con il nodo: una regione che nasce già piena non viene letta.
      node.textContent = answer.textContent.trim();
      answer.insertAdjacentElement("afterend", node);
      answerStatus.set(answer, { node, timer: 0 });
      return;
    }
    window.clearTimeout(known.timer);
    known.timer = window.setTimeout(() => {
      const text = answer.textContent.trim();
      if (text !== known.node.textContent) known.node.textContent = text;
    }, 800);
  }
  // Se la scheda ha già letto le sue scelte dall'URL (restoreFromUrl, al primo disegno con i dati).
  let urlRestored = !anatomy;

  function firstSceneId(): SceneId {
    return must(allScenes[0], "prima scena del pannello").id;
  }

  function activeSceneId(): SceneId {
    if (fixedScene !== undefined) return fixedScene;
    if (!deck) return firstSceneId();
    const current = deck.readSceneId(ctx.state);
    return allScenes.some(item => item.id === current) ? current : firstSceneId();
  }

  // Le scelte della scena nell'URL, così un link riapre la stessa lettura. Si scrivono a ogni
  // scelta deliberata (menu, tocco sul palco, fila degli anni) e quando si condivide, non a ogni
  // passaggio del puntatore sul grafico: replaceState a ogni movimento del mouse è rumore, e
  // Safari lo limita. Con le schede fisse l'URL racconta una scheda sola, quella toccata per
  // ultima: le altre non lo riscrivono finché il lettore non le tocca. Nell'URL vanno solo le
  // scelte del lettore: le pagine non mettono nella scelta i valori di partenza, e una scheda senza
  // scelte non scrive niente (tranne con Condividi, force).
  function syncUrl(force = false): void {
    // Prima del primo disegno con i dati la scheda non ha ancora letto l'URL (restoreFromUrl): lo
    // lascia com'è, o un Condividi premuto mentre i dati arrivano cancellerebbe le scelte del link.
    if (!anatomy || !urlRestored) return;
    if (fixedScene !== undefined && deck) {
      if (force) deck.writeSceneId(ctx.state, fixedScene);
      else if (deck.readSceneId(ctx.state) !== fixedScene) return;
    }
    const url = new URL(window.location.href);
    const sceneId = activeSceneId();
    // Senza scelte del lettore la scheda non scrive niente: vedi writeCardUrl.
    const written = writeCardUrl(url.searchParams, {
      sceneParam: deck?.urlParam ?? null,
      sceneId,
      selection: readSelections(ctx.state)[sceneId] ?? {},
      keys: sceneUrlKeys?.[sceneId] ?? {},
      owned: ownedParameters,
      force
    });
    if (written) window.history.replaceState(null, "", url);
  }

  // Al primo disegno con i dati le scelte arrivano dall'URL: si scrivono nello stato della scena
  // prima che la scena le legga, e restano solo i valori che la scena accetta (sceneUrlValues):
  // ?eta=68 fermava la scheda dell'onda, e il dettaglio che la contiene non disegnava più niente.
  // Non al montaggio: lì i dati non ci sono ancora, e un anno non si può controllare. La scena la
  // dice l'URL stesso.
  function restoreFromUrl(): void {
    urlRestored = true;
    const params = new URLSearchParams(window.location.search);
    const requested = deck ? params.get(deck.urlParam) : null;
    const sceneId = allScenes.find(item => item.id === requested)?.id ?? (fixedScene === undefined ? activeSceneId() : firstSceneId());
    if (fixedScene !== undefined && fixedScene !== sceneId) return;
    const read = readSceneUrl(params, sceneUrlKeys?.[sceneId] ?? {});
    const restored = sceneUrlValues ? acceptSceneUrl(read, sceneUrlValues(sceneId, read)) : read;
    if (!Object.keys(restored).length) return;
    const selections = readSelections(ctx.state);
    selections[sceneId] = { ...selections[sceneId], ...restored };
  }

  // Una scelta della scena, dal menu, dalla fila degli anni o da un comando sul palco: la si
  // scrive, la si lascia correggere alla pagina (onControlChange) e si ridisegna.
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
    if (!urlRestored) restoreFromUrl();
    const sceneId = activeSceneId();
    const scene = allScenes.find(item => item.id === sceneId) ?? must(allScenes[0], "prima scena del pannello");
    // La scena e la chiave del confronto stanno sul palco: renderEchartsTimeLine le legge per
    // dare al confronto di ogni grafico la sua coppia di parametri nell'URL.
    if (anatomy) {
      stage.dataset["scene"] = sceneId;
      if (chartStateKey) stage.dataset["chartStateKey"] = chartStateKey;
    }
    // Nella scheda leggera tutto quello che sta intorno al grafico va nei dettagli: il corpo dei
    // dettagli si registra sul palco prima che la scena monti il grafico, che lo cerca lì.
    const detailsBody = light ? detailsBodyOf(els.details ?? null) : null;
    if (detailsBody) ctx.cardDetails.set(stage, detailsBody);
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
    // scrive e una scena può non dichiararli, se li scrive sempre la
    // view. Quando non ci sono, il nodo si svuota: fermare la pagina con un errore, o
    // stamparci dentro "undefined", vorrebbe dire dare per scritta una frase che non c'è.
    if (els.title) els.title.textContent = view.title ?? scene.title ?? "";
    if (els.lead) {
      if (view.lead === undefined && scene.leadMarkup !== undefined) els.lead.innerHTML = scene.leadMarkup;
      else els.lead.textContent = view.lead ?? scene.lead ?? "";
    }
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
      // La dissolvenza d'ingresso è per il cambio di scena. Un anno o una voce diversi nella stessa
      // scena riscrivono il palco senza animazione: i grafici non animano i dati.
      stage.toggleAttribute("data-stage-still", stage.dataset["renderedScene"] === scene.id);
      stage.dataset["renderedScene"] = scene.id;
      stage.innerHTML = view.stage;
      stageMarkup.set(stage, view.stage);
      scrollChartToLatest(stage);
    }
    // Un grafico dentro un <details> chiuso non ha misure: ECharts disegnerebbe una tela larga
    // zero. Si monta quando il dettaglio si apre (la pagina ridisegna al toggle).
    if (!stage.closest("[hidden], details:not([open])")) view.mount?.(stage);
    // La fila degli anni delle scene che non sono una serie storica (una barra di un anno solo):
    // sta prima del palco, subito sotto la risposta che cambia, perché qui l'anno si sceglie prima
    // di guardare la barra. Nasce la prima volta che una scena la chiede e si nasconde quando la
    // scena no. Da 992px la scheda a due colonne la mette nella colonna della risposta.
    // Nella scheda leggera la fila degli anni sta nei dettagli, ridotta a «Tutti gli anni ▾».
    let yearHost = (detailsBody ? detailsTools(detailsBody) : stage.parentElement)?.querySelector(":scope > .playground-years") ?? null;
    if (!yearHost && view.year) {
      yearHost = document.createElement("div");
      yearHost.className = "timeline-controls playground-years";
      if (detailsBody) detailsTools(detailsBody).append(yearHost);
      else stage.before(yearHost);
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
          chips: !light,
          onSelect: selected => {
            updateControl(year.key, String(selected));
          }
        });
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
    // Con l'interruttore acceso, sotto la cifra rivalutata c'è quella come la fonte l'ha
    // pubblicata: la risposta dice in quali euro è, accanto al numero e non solo nel metodo.
    // Nella scheda leggera la risposta tiene una nota sola (quella che dice in quali euro è): la cifra
    // come pubblicata apre i dettagli, prima delle cifre di contorno.
    if (view.money && ctx.state.valueMode === "real") {
      const note = document.createElement("p");
      note.className = "amount-disclosure";
      note.textContent = amountDisclosure(ctx, view.money.year, view.money.nominalValue, formatCompactMoney, view.money.derived);
      if (light) readout.prepend(note);
      else answer.append(note);
    }
    announceAnswer(answer);
    // L'interruttore legge lo stato della pagina e lo cambia per tutte le schede in euro. Chi lo
    // accende non tocca qui lo stato: manda l'evento, e app.ts ridisegna da un punto solo, lo
    // stesso che serve il comando in cima alla home.
    mountEuroSwitch(els.euro ?? null, {
      kind: view.money ? "euro" : (view.amounts ?? null),
      checked: ctx.state.valueMode === "real",
      onChange: checked => {
        document.dispatchEvent(new CustomEvent("valuemodechange", { detail: checked ? "real" : "nominal" }));
      }
    });
    const boundary = must(els.boundary, "confini del pannello");
    // La scheda leggera: sotto il grafico una riga sola (la didascalia, e nella prima scheda della
    // pagina come si sceglie un anno); il limite per esteso e il metodo stanno nei dettagli, in un
    // paragrafo e non in un altro dettaglio da aprire (D38: un solo «Dettagli» per scheda).
    if (light) {
      boundary.textContent = [view.caption ?? view.boundary, touchHint ? t`Scegli un anno sul grafico.` : ""].filter(Boolean).join(" ");
      const method = must(els.method, "metodo della scheda leggera");
      // Un a capo nel metodo separa due paragrafi: un metodo lungo non è un muro di testo.
      const paragraphs = [view.caption === undefined ? "" : view.boundary, ...(view.method ?? "").split("\n")].filter(Boolean);
      method.innerHTML = paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join("");
      method.hidden = !paragraphs.length;
      must(els.source, "fonte del pannello").innerHTML = view.source;
      els.playground?.removeAttribute("aria-busy");
      return;
    }
    boundary.textContent = view.boundary;
    // Il limite della cifra resta una frase visibile in testa al piede, mai piegata (D36): è
    // l'onestà della scheda. I dettagli del metodo (view.method) si aprono a richiesta in «Metodo e
    // limiti», accanto alla fonte e a Condividi.
    const foot = boundary.parentElement;
    if (anatomy && foot?.classList.contains("playground-foot")) {
      boundary.classList.add("card-boundary");
      let details = foot.querySelector(":scope > .card-method");
      if (!(details instanceof HTMLDetailsElement)) {
        details = document.createElement("details");
        details.className = "supporting-details card-method";
        const summary = document.createElement("summary");
        summary.textContent = t`Metodo e limiti`;
        details.append(summary, document.createElement("p"));
        boundary.after(details);
      }
      const method = mustBe(details, HTMLDetailsElement, "Metodo e limiti");
      method.hidden = !view.method;
      mustBe(method.querySelector(":scope > p"), HTMLElement, "testo di Metodo e limiti").textContent = view.method ?? "";
    }
    must(els.source, "fonte del pannello").innerHTML = view.source;
    if (anatomy) els.playground?.removeAttribute("aria-busy");
  }

  function bind(): void {
    const els = elementsFor();
    const stage = els.stage;
    if (!stage) return;
    // Prima di un gesto che porta l'URL fuori dalla pagina (il link dell'altra lingua), chi lo
    // manda chiede a ogni scheda di scrivere lo stato che il puntatore non scrive a ogni movimento.
    if (anatomy)
      document.addEventListener("capturepagestate", () => {
        syncUrl();
      });
    // Con le schede fisse l'URL racconta la scheda toccata per ultima: toccarla la rende attiva.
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
        if (anatomy) {
          render();
          syncUrl();
        } else {
          const url = new URL(window.location.href);
          url.searchParams.set(deckOptions.urlParam, scene.id);
          window.history.replaceState(null, "", url);
          render();
        }
        // Senza behavior: segue scroll-behavior di styles.css, che con «Riduci movimento» non anima.
        must(els.playground, "pannello della scena").scrollIntoView({ block: "nearest" });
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
      // Un comando sul palco (l'interruttore della misura sotto il grafico, un pulsante della
      // legenda) è una scelta come un menu: passa da updateControl, e la pagina la corregge con le
      // stesse regole (onControlChange). Prima non ci passava, e sulla ricchezza cambiare misura
      // azzerava l'anno scelto dal menu di «Conti e depositi» ma non dall'interruttore di «Com'è
      // cambiata nel tempo?».
      updateControl(must(target.dataset["stageKey"], "data-stage-key"), must(target.dataset["stageValue"], "data-stage-value"));
      // Una riga dell'elenco per voci (categoryListStage) dice il suo dettaglio dentro «Dettagli»:
      // toccarla apre i dettagli, dove il dettaglio della voce scelta sta in cima.
      if (light && target.hasAttribute("data-stage-detail")) {
        const details = elementsFor().details;
        if (details) details.open = true;
      }
    };
    stage.addEventListener("click", selectStageTarget);
    stage.addEventListener("keydown", selectStageTarget);
    // Condividi, in fondo al piede: porta nel link tutto lo stato della scheda, compreso l'anno
    // appena scelto col puntatore, che nell'URL non finisce a ogni movimento.
    const foot = els.source?.closest(".playground-foot");
    if (anatomy && foot instanceof HTMLElement && !foot.querySelector(".playground-share")) {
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

// L'interruttore si disegna una volta sola. Le schede si ridisegnano a ogni cambio d'anno,
// che parte da updateAxisPointer, cioè a ogni passaggio del puntatore sul grafico:
// riscrivere l'innerHTML porterebbe via il focus dal pulsante appena premuto e farebbe
// cadere nel vuoto un tocco arrivato fra due ridisegni.
export function mountUnitSwitch(ctx: AppContext, container: HTMLElement | null, options: UnitSwitchOptions): void {
  if (!container) return;
  const { key, baseId, absoluteLabel = t`In euro`, onChange } = options;
  const base = SHARE_BASES[baseId];
  ctx.units.renderers.set(key, onChange);
  if (container.dataset["unitHost"] !== key) {
    container.dataset["unitHost"] = key;
    const button = (mode: UnitMode, text: string): string =>
      `<button type="button" data-unit-key="${escapeHtml(key)}" data-unit="${mode}">${escapeHtml(text)}</button>`;
    container.innerHTML = `<div class="view-switch unit-switch" role="group" aria-label="${t`Unità di misura del grafico: in euro o in quota ${escapeHtml(base.long)}`}">${button("absolute", absoluteLabel)}${button("share", base.button)}</div><p class="unit-note" hidden></p>`;
  }
  const isShare = unitMode(ctx, key) === "share";
  container.querySelectorAll("button[data-unit]").forEach(item => {
    const node = mustBe(item, HTMLButtonElement, "button[data-unit]");
    const active = (node.dataset["unit"] === "share") === isShare;
    node.classList.toggle("active", active);
    node.setAttribute("aria-pressed", String(active));
  });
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

// La risposta di una scheda scritta da leads.ts: la stessa che scripts/build-leads.ts mette
// nell'HTML per la prima resa.
export function metricFigure(figure: CardFigure): string {
  return metric(figure.label, figure.value, figure.note);
}

// Una voce del menu di una scena: o direttamente il valore (gli anni sono numeri) oppure
// valore ed etichetta separati, quando quello che si legge non è quello che si sceglie.
export interface ControlOption {
  readonly value: string | number;
  readonly label: string;
}

export type ControlChoice = string | number | ControlOption;

export function controlSelect(key: string, label: string, options: readonly ControlChoice[], selected: string | number | null): string {
  // Una FieldBox (D15): l'etichetta dentro il riquadro, sopra il valore.
  return `<label class="field-box"><span>${escapeHtml(label)}</span><select data-control="${escapeHtml(key)}">${options
    .map(option => {
      const value = typeof option === "object" ? option.value : option;
      const text = typeof option === "object" ? option.label : option;
      return `<option value="${escapeHtml(value)}"${String(value) === String(selected) ? " selected" : ""}>${escapeLabel(String(text))}</option>`;
    })
    .join("")}</select></label>`;
}

// La scelta della misura di un grafico, dentro il palco e sotto la tela: i due o tre modi di
// leggere la stessa serie (% del PIL o euro, mediana o media). È l'interruttore del sito
// (.view-switch), non un menu: le voci sono poche e si vedono tutte, e sul telefono arrivano dopo
// il grafico invece di stare fra la risposta e il disegno. I pulsanti portano data-stage-key, così
// il tocco passa dallo stesso gestore delle voci sotto le barre e la scelta va nell'URL con le
// altre della scheda.
export function stageSwitch(key: string, label: string, options: readonly ControlOption[], selected: string | number | null): string {
  const buttons = options
    .map(option => {
      const active = String(option.value) === String(selected);
      return `<button type="button"${active ? ' class="active"' : ""} data-stage-key="${escapeHtml(key)}" data-stage-value="${escapeHtml(option.value)}" aria-pressed="${active}">${escapeHtml(option.label)}</button>`;
    })
    .join("");
  return `<div class="chart-units stage-units"><div class="view-switch unit-switch" role="group" aria-label="${escapeHtml(label)}">${buttons}</div></div>`;
}

export function explorerSelection(ctx: AppContext, id: ExplorerSelectionId, defaults: SceneSelection): SceneSelection {
  const selection: SceneSelection = { ...defaults, ...(ctx.state.explorerSelections[id] ?? {}) };
  ctx.state.explorerSelections[id] = selection;
  return selection;
}

// Il rendiconto voce per voce: execution.json su /previsto-e-speso, che scarica solo quello;
// analyses.json sulle pagine che leggono anche le altre analisi. Stessa forma per questi campi.
export function executionData(ctx: AppContext): ExecutionSnapshot | null {
  return ctx.state.execution ?? ctx.state.analyses;
}

// Senza snapshot non c'è nessuna pubblicazione da citare: si restituisce undefined e
// sourceMarkup scrive la fonte senza il link, invece di far saltare la scheda. Le pubblicazioni
// delle altre analisi stanno solo in analyses.json; quelle del rendiconto anche in execution.json.
export function analysisSource(ctx: AppContext, role: string): AnalysesDataset | undefined {
  return (ctx.state.analyses ?? ctx.state.execution)?.source.datasets.filter(item => item.role === role).at(-1);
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

// sum: le tappe si sommano (iniziale + variazioni) invece di seguirsi: fra una e l'altra c'è un «+».
export interface FlowOptions {
  readonly sum?: boolean;
}

export function flowMarkup(steps: readonly FlowStep[], { sum = false }: FlowOptions = {}): string {
  return `<div class="flow-steps${sum ? " is-sum" : ""}" style="--steps:${steps.length}">${steps.map((step, index) => `<div class="flow-step${step.accent ? " accent" : ""}"><span>${escapeHtml(step.label)}</span><b>${escapeHtml(step.value)}</b><small>${escapeHtml(step.note ?? (index < steps.length - 1 ? t`passaggio successivo` : t`dato osservato`))}</small></div>`).join("")}</div>`;
}

// Quanto a lungo la scheda di un link resta agganciata in cima mentre la pagina finisce di
// disegnarsi: le schede sopra quella chiesta crescono quando arrivano i grafici o quando le
// sagome lasciano il posto al contenuto, e un solo scrollIntoView la lasciava 120-400px più giù.
const HOLD_CARD_MS = 4000;

// Porta la scheda chiesta da un link (?scene=, un'ancora) in cima alla finestra e ce la tiene
// finché la pagina cresce sopra di lei: a ogni cambio di misura della pagina si riscorre. Smette
// dopo HOLD_CARD_MS, al primo gesto del lettore (rotella, tocco, tasto, clic), o al primo
// scorrimento che non è suo: la barra di scorrimento trascinata, l'autoscroll del tasto centrale,
// la ricerca nella pagina non passano da quei gesti, e la scheda li riportava indietro per 4 s.
export function holdCardInView(target: HTMLElement): void {
  // Dove l'ultimo scrollIntoView ha lasciato la pagina e la scheda. «instant»: con lo scorrimento
  // morbido di styles.css (html { scroll-behavior: smooth }) gli eventi scroll dell'animazione
  // passerebbero per posizioni intermedie e sembrerebbero del lettore.
  let leftAt = { y: 0, top: 0 };
  const scroll = (): void => {
    target.scrollIntoView({ block: "start", behavior: "instant" });
    leftAt = { y: window.scrollY, top: target.getBoundingClientRect().top };
  };
  // Uno scorrimento che non è partito da qui. Lo scroll anchoring del browser sposta scrollY quando
  // cresce il contenuto sopra, ma lascia la scheda dov'era: quello non è il lettore, e si tiene buona
  // la posizione nuova.
  const onScroll = (): void => {
    if (Math.abs(window.scrollY - leftAt.y) <= 1) return;
    if (Math.abs(target.getBoundingClientRect().top - leftAt.top) <= 1) {
      leftAt = { y: window.scrollY, top: leftAt.top };
      return;
    }
    release();
  };
  const gestures = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  const observer = new ResizeObserver(scroll);
  const release = (): void => {
    observer.disconnect();
    gestures.forEach(name => {
      window.removeEventListener(name, release);
    });
    window.removeEventListener("scroll", onScroll);
  };
  gestures.forEach(name => {
    window.addEventListener(name, release, { passive: true });
  });
  requestAnimationFrame(() => {
    scroll();
    observer.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
  });
  window.setTimeout(release, HOLD_CARD_MS);
}
