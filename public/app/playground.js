// La fabbrica delle scene interattive, condivisa da analisi, pensioni, debito, ricchezza e
// dalle anomalie in home: mazzo di schede, controlli, palco e riga di lettura sotto.
// Qui stanno anche l'interruttore euro/quota e i pezzi di markup comuni a ogni scena.
import { scrollChartToLatest } from "./charts.js";
import { escapeHtml, escapeLabel } from "./format.js";
import { t } from "./i18n.js";
import { SHARE_BASES, state, unitMode, unitRenderers } from "./state.js";
// Ogni renderer di scena deve restituire una view completa: render() legge view.title,
// view.stage e compagnia senza guardie, quindi un null farebbe saltare l'intero pannello.
export function unavailableScene(message, source) {
    return {
        controls: "",
        stage: `<p class="playground-empty">${escapeHtml(message)}</p>`,
        readout: metric(t `Dati`, t `n.d.`, t `serie non disponibile`),
        boundary: "",
        source
    };
}
// Fabbrica condivisa da analisi/pensioni/debito/anomalie in home: stessa struttura
// (mazzo di schede opzionale, controlli, stage, readout) dietro nomi di elementi diversi.
// deckScenes finiscono nel mazzo cliccabile; deepScenes restano raggiungibili solo da URL.
// elementsFor() è una funzione, non un oggetto già pronto: i nodi della pagina esistono
// solo dopo che app.js ha disegnato l'intestazione e chiamato collectElements(), mentre
// questa chiamata avviene quando il modulo della pagina viene valutato, cioè prima.
// Cercarli qui darebbe undefined su ogni scena.
export function mountPlayground({ deckAttr, urlParam, deckScenes, deepScenes = [], sceneField, selectionsField, renderers, elementsFor, guard, onControlChange }) {
    const allScenes = [...deckScenes, ...deepScenes];
    function activeSceneId() {
        if (!sceneField)
            return allScenes[0].id;
        return allScenes.some(item => item.id === state[sceneField]) ? state[sceneField] : allScenes[0].id;
    }
    function render() {
        const els = elementsFor();
        if (!els.stage || !guard())
            return;
        const sceneId = activeSceneId();
        const scene = allScenes.find(item => item.id === sceneId) ?? allScenes[0];
        if (els.deck) {
            if (!els.deck.children.length) {
                els.deck.innerHTML = deckScenes.map(item => `<button class="question-card" type="button" role="tab" aria-controls="${els.playground.id}" aria-selected="${item.id === scene.id}" data-${deckAttr}="${item.id}"><b>${escapeHtml(item.short)}</b></button>`).join("");
            }
            else {
                els.deck.querySelectorAll(`[data-${deckAttr}]`).forEach(button => button.setAttribute("aria-selected", String(button.getAttribute(`data-${deckAttr}`) === scene.id)));
            }
        }
        const view = renderers[scene.id]();
        if (els.number)
            els.number.textContent = t `Analisi interattiva`;
        if (els.title)
            els.title.textContent = view.title ?? scene.title;
        if (els.lead)
            els.lead.textContent = view.lead ?? scene.lead;
        els.controls.innerHTML = view.controls;
        // Premendo Invio su un pulsante dello stage il markup viene riscritto e quel pulsante
        // sparisce: il fuoco tornerebbe al body a ogni scelta. Ce lo ricordiamo per rimetterlo
        // sull'equivalente nel markup nuovo.
        const focused = document.activeElement;
        const focusedValue = focused && els.stage.contains(focused) ? focused.dataset?.stageValue ?? null : null;
        // Se il markup dello stage non cambia (scene ECharts: contenitore stabile, dati via
        // setOption) il DOM resta al suo posto e l'istanza del grafico sopravvive al render.
        if (els.stage._markup !== view.stage) {
            els.stage.querySelectorAll(".stage-echart").forEach(node => window.echarts?.getInstanceByDom(node)?.dispose());
            els.stage.innerHTML = view.stage;
            els.stage._markup = view.stage;
            scrollChartToLatest(els.stage);
        }
        view.mount?.(els.stage);
        if (focusedValue !== null) {
            const selector = window.CSS?.escape ? window.CSS.escape(focusedValue) : focusedValue;
            els.stage.querySelector(`[data-stage-value="${selector}"]`)?.focus({ preventScroll: true });
        }
        els.readout.innerHTML = view.readout;
        els.boundary.textContent = view.boundary;
        els.source.innerHTML = view.source;
    }
    function bind() {
        const els = elementsFor();
        if (!els.stage)
            return;
        if (els.deck) {
            els.deck.addEventListener("click", event => {
                const button = event.target.closest(`[data-${deckAttr}]`);
                if (!button)
                    return;
                state[sceneField] = button.getAttribute(`data-${deckAttr}`);
                const url = new URL(window.location.href);
                url.searchParams.set(urlParam, state[sceneField]);
                window.history.replaceState(null, "", url);
                render();
                els.playground.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });
        }
        const changeControl = event => {
            const control = event.target.closest("[data-control]");
            if (!control)
                return;
            const sceneId = activeSceneId();
            const selection = state[selectionsField][sceneId] ?? {};
            selection[control.dataset.control] = control.value;
            onControlChange?.(sceneId, control.dataset.control, selection);
            state[selectionsField][sceneId] = selection;
            render();
        };
        els.controls.addEventListener("input", changeControl);
        els.controls.addEventListener("change", changeControl);
        const selectStageTarget = event => {
            const target = event.target.closest("[data-stage-key]");
            if (!target || (event.type === "keydown" && !["Enter", " "].includes(event.key)))
                return;
            if (event.type === "keydown")
                event.preventDefault();
            const sceneId = activeSceneId();
            const selection = state[selectionsField][sceneId] ?? {};
            selection[target.dataset.stageKey] = target.dataset.stageValue;
            state[selectionsField][sceneId] = selection;
            render();
        };
        els.stage.addEventListener("click", selectStageTarget);
        els.stage.addEventListener("keydown", selectStageTarget);
    }
    return { render, bind };
}
// L'interruttore si disegna una volta sola. Le schede si ridisegnano a ogni cambio d'anno,
// che parte da updateAxisPointer, cioè a ogni passaggio del puntatore sul grafico:
// riscrivere l'innerHTML porterebbe via il focus dal pulsante appena premuto e farebbe
// cadere nel vuoto un tocco arrivato fra due ridisegni.
export function mountUnitSwitch(container, { key, baseId, absoluteLabel = t `In euro`, onChange }) {
    if (!container)
        return;
    const base = SHARE_BASES[baseId];
    unitRenderers[key] = onChange;
    if (container.dataset.unitHost !== key) {
        container.dataset.unitHost = key;
        const button = (mode, text) => `<button type="button" data-unit-key="${escapeHtml(key)}" data-unit="${mode}">${escapeHtml(text)}</button>`;
        container.innerHTML = `<div class="view-switch unit-switch" role="group" aria-label="${t `Unità di misura del grafico: in euro o in quota ${escapeHtml(base.long)}`}">${button("absolute", absoluteLabel)}${button("share", base.button)}</div><p class="unit-note" hidden></p>`;
    }
    const isShare = unitMode(key) === "share";
    container.querySelectorAll("button[data-unit]").forEach(item => {
        const active = (item.dataset.unit === "share") === isShare;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
    });
    const note = container.querySelector(".unit-note");
    note.textContent = isShare ? base.note : "";
    note.hidden = !isShare;
}
export function metric(label, value, note = "") {
    // Alcune metriche riportano una frase e non una cifra (il nome di un'opera, una
    // definizione): col corpo da numerone finirebbero su tre righe, più grandi del titolo.
    const wordy = String(value).length > 18 ? " class=\"wordy\"" : "";
    return `<div><span>${escapeLabel(label)}</span><b${wordy}>${escapeLabel(value)}</b>${note ? `<small>${escapeLabel(note)}</small>` : ""}</div>`;
}
export function controlSelect(key, label, options, selected) {
    return `<label><span>${escapeHtml(label)}</span><select data-control="${escapeHtml(key)}">${options.map(option => {
        const value = typeof option === "object" ? option.value : option;
        const text = typeof option === "object" ? option.label : option;
        return `<option value="${escapeHtml(value)}"${String(value) === String(selected) ? " selected" : ""}>${escapeLabel(text)}</option>`;
    }).join("")}</select></label>`;
}
export function explorerSelection(id, defaults) {
    state.explorerSelections[id] = { ...defaults, ...(state.explorerSelections[id] ?? {}) };
    return state.explorerSelections[id];
}
export function analysisSource(role) {
    return state.analyses.source.datasets.filter(item => item.role === role).at(-1);
}
export function sourceMarkup(role, customText = t `Fonte: BDAP · Ragioneria Generale dello Stato`, { respectsMode = false } = {}) {
    const source = analysisSource(role);
    const base = source ? `${escapeHtml(customText)} · <a href="${escapeHtml(source.apiUrl)}" target="_blank" rel="noreferrer">${t `apri la pubblicazione ↗`}</a>` : escapeHtml(customText);
    const note = !respectsMode && state.valueMode === "real" ? t ` Questa scheda resta come pubblicata, senza rivalutazione.` : "";
    return base + note;
}
export function flowMarkup(steps) {
    return `<div class="flow-steps" style="--steps:${steps.length}">${steps.map((step, index) => `<div class="flow-step${step.accent ? " accent" : ""}"><span>${escapeHtml(step.label)}</span><b>${escapeHtml(step.value)}</b><small>${escapeHtml(step.note ?? (index < steps.length - 1 ? t `passaggio successivo` : t `dato osservato`))}</small></div>`).join("")}</div>`;
}
