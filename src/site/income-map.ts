// La mappa dei redditi dichiarati di /redditi (terza domanda). La risposta in cima alla scheda è già
// nell'HTML (scripts/build-leads.ts); qui resta quello che ha bisogno del browser: la mappa in SVG, i due
// menu (regione, poi comune), il testo di quello che si è scelto e la tabella del livello sotto: le regioni
// per l'Italia, i comuni per una regione, i CAP per un comune che il MEF pubblica anche così.
//
// I colori sono classi (.is-bin-1 … .is-bin-5) sulle variabili dei due temi: cambiando tema la mappa non
// si ridisegna. Il file di una regione (i suoi comuni con i contorni) si chiede solo quando la si sceglie.
// La scelta sta nell'indirizzo (?regione=, ?comune=), così un link e l'altra lingua riaprono lo stesso punto.
// I menu sono il comando affidabile, anche da tastiera; toccare la mappa fa la stessa scelta.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import {
  binOf,
  legendLabels,
  mapTitle,
  meanOf,
  municipalitiesTable,
  municipalityText,
  placeTip,
  postcodesTable,
  regionText,
  regionsTable,
  type IncomeMapTable,
  type MapBin,
  type MapSelectionText
} from "./income-map-model.ts";
import { escapeHtml } from "./text.ts";
import type { IncomeMapMunicipality, IncomeMapRegionSnapshot, IncomeMapSnapshot } from "./types.ts";

const REGION_PARAM = "regione";
const PLACE_PARAM = "comune";

// La classe di ogni gruppo di colore: scritte per esteso, così chi cerca la classe nel CSS la trova qui.
const BIN_CLASSES: Readonly<Record<MapBin, string>> = {
  0: "is-bin-none",
  1: "is-bin-1",
  2: "is-bin-2",
  3: "is-bin-3",
  4: "is-bin-4",
  5: "is-bin-5"
};

const LEGEND_BINS: readonly MapBin[] = [1, 2, 3, 4, 5];

export type RegionLoader = (code: string) => Promise<IncomeMapRegionSnapshot>;

interface MapNodes {
  readonly form: HTMLFormElement;
  readonly region: HTMLSelectElement;
  readonly placeBox: HTMLElement;
  readonly place: HTMLSelectElement;
  readonly title: HTMLElement;
  readonly swatches: HTMLElement;
  readonly map: HTMLElement;
  readonly result: HTMLElement;
  readonly table: HTMLElement;
}

function mapNodes(): MapNodes | null {
  const form = document.getElementById("income-map-form");
  const region = document.getElementById("income-map-region");
  const place = document.getElementById("income-map-place");
  const placeBox = place?.closest(".field-box");
  const title = document.getElementById("income-map-title");
  const swatches = document.getElementById("income-map-legend");
  const map = document.getElementById("income-map");
  const result = document.getElementById("income-map-result");
  const table = document.getElementById("income-map-table");
  if (!(form instanceof HTMLFormElement) || !(region instanceof HTMLSelectElement) || !(place instanceof HTMLSelectElement)) return null;
  if (!(placeBox instanceof HTMLElement) || !title || !swatches || !map || !result || !table) return null;
  return { form, region, placeBox, place, title, swatches, map, result, table };
}

interface MapShape {
  readonly code: string;
  readonly shape: string;
  readonly bin: MapBin;
  readonly tip: string;
}

// La mappa: un <path> per luogo, colorato dal suo gruppo, e sopra il contorno del luogo scelto. L'SVG è
// decorativo per chi usa un lettore di schermo: gli stessi numeri sono nel testo e nella tabella.
function mapMarkup(view: readonly [number, number, number, number], shapes: readonly MapShape[], picked: string | null): string {
  const pad = Math.max(view[2], view[3]) * 0.02;
  const box = [view[0] - pad, view[1] - pad, view[2] + pad * 2, view[3] + pad * 2].map(value => Math.round(value)).join(" ");
  const paths = shapes
    .map(item => `<path class="${BIN_CLASSES[item.bin]}" data-code="${escapeHtml(item.code)}" d="${item.shape}"><title>${escapeHtml(item.tip)}</title></path>`)
    .join("");
  const outline = shapes.find(item => item.code === picked);
  const mark = outline === undefined ? "" : `<path class="is-picked" d="${outline.shape}"/>`;
  return `<svg viewBox="${box}" aria-hidden="true" focusable="false">${paths}${mark}</svg>`;
}

function tableMarkup(table: IncomeMapTable): string {
  const head = table.head.map(cell => `<th scope="col">${escapeHtml(cell)}</th>`).join("");
  const rows = table.rows
    .map(row => `<tr>${row.map((cell, index) => (index === 0 ? `<th scope="row">${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join("")}</tr>`)
    .join("");
  const caption = escapeHtml(table.caption);
  return `<p class="scroll-table-caption" aria-hidden="true">${caption}</p><div class="card-table" tabindex="0" role="region" aria-label="${caption}"><table aria-label="${caption}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function selectionMarkup(text: MapSelectionText): string {
  return `<p class="income-search-title">${escapeHtml(text.title)}</p><ul class="income-search-lines">${text.lines
    .map(line => `<li>${escapeHtml(line)}</li>`)
    .join("")}</ul>`;
}

function hintMarkup(text: string, invalid = false): string {
  return `<p class="income-search-hint${invalid ? " is-invalid" : ""}">${escapeHtml(text)}</p>`;
}

function optionsMarkup(first: string, options: readonly (readonly [string, string])[], selected: string): string {
  return [["", first] as const, ...options]
    .map(([value, label]) => `<option value="${escapeHtml(value)}"${value === selected ? " selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");
}

function writeAddress(region: string | null, place: string | null): void {
  const url = new URL(window.location.href);
  if (region === null) url.searchParams.delete(REGION_PARAM);
  else url.searchParams.set(REGION_PARAM, region);
  if (place === null) url.searchParams.delete(PLACE_PARAM);
  else url.searchParams.set(PLACE_PARAM, place);
  window.history.replaceState(window.history.state, "", url);
}

export function mountIncomeMap(data: IncomeMapSnapshot, loadRegion: RegionLoader): void {
  const nodes = mapNodes();
  if (nodes === null) return;
  const files = new Map<string, IncomeMapRegionSnapshot>();
  // Quello che il lettore ha scelto; `asked` scarta la risposta di una regione chiesta e poi cambiata.
  const state: { region: string | null; place: string | null; asked: number } = { region: null, place: null, asked: 0 };

  nodes.swatches.innerHTML = legendLabels(t, LOCALE_TAG, data)
    .map((label, index) => `<li><i class="${BIN_CLASSES[LEGEND_BINS[index] ?? 0]}"></i>${escapeHtml(label)}</li>`)
    .concat(`<li><i class="${BIN_CLASSES[0]}"></i>${escapeHtml(t`dato non pubblicato`)}</li>`)
    .join("");
  nodes.region.innerHTML = optionsMarkup(
    t`Tutta l’Italia`,
    [...data.regions].sort((a, b) => a.name.localeCompare(b.name, "it")).map(region => [region.code, region.name] as const),
    ""
  );

  const showTable = (table: IncomeMapTable | null): void => {
    nodes.table.innerHTML = table === null ? "" : tableMarkup(table);
    const box = nodes.table.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
  };

  const showItaly = (): void => {
    nodes.placeBox.hidden = true;
    nodes.place.disabled = true;
    nodes.region.value = "";
    nodes.title.textContent = mapTitle(t, data, null);
    nodes.map.innerHTML = mapMarkup(
      [0, 0, data.view[0], data.view[1]],
      data.regions.map(region => ({
        code: region.code,
        shape: region.shape,
        bin: binOf(data.breaks, region.amount / region.taxpayers),
        tip: placeTip(t, LOCALE_TAG, region.name, region)
      })),
      null
    );
    nodes.result.innerHTML = hintMarkup(t`Scegli una regione dal menu, o toccala sulla mappa, per vedere i suoi comuni.`);
    showTable(regionsTable(t, LOCALE_TAG, data));
  };

  const showRegion = (file: IncomeMapRegionSnapshot): void => {
    const region = data.regions.find(item => item.code === file.code);
    if (region === undefined) return;
    const place: IncomeMapMunicipality | undefined = file.municipalities.find(item => item.code === state.place);
    nodes.region.value = file.code;
    nodes.placeBox.hidden = false;
    nodes.place.disabled = false;
    nodes.place.innerHTML = optionsMarkup(
      t`Tutti i comuni`,
      file.municipalities.map(item => [item.code, `${item.name} (${item.province})`] as const),
      place?.code ?? ""
    );
    nodes.title.textContent = mapTitle(t, data, file);
    nodes.map.innerHTML = mapMarkup(
      file.view,
      file.municipalities.flatMap(item =>
        item.shape === null
          ? []
          : [{ code: item.code, shape: item.shape, bin: binOf(data.breaks, meanOf(item)), tip: placeTip(t, LOCALE_TAG, item.name, item) }]
      ),
      place?.code ?? null
    );
    if (place === undefined) {
      nodes.result.innerHTML = selectionMarkup(regionText(t, LOCALE_TAG, region, file));
      showTable(municipalitiesTable(t, LOCALE_TAG, data, file));
    } else {
      nodes.result.innerHTML = selectionMarkup(municipalityText(t, LOCALE_TAG, data, region, place));
      showTable(postcodesTable(t, LOCALE_TAG, data, place));
    }
  };

  const render = async (): Promise<void> => {
    const code = state.region;
    if (code === null) {
      showItaly();
      return;
    }
    const ready = files.get(code);
    if (ready !== undefined) {
      showRegion(ready);
      return;
    }
    state.asked += 1;
    const asked = state.asked;
    nodes.map.setAttribute("aria-busy", "true");
    try {
      const file = await loadRegion(code);
      files.set(code, file);
      // Nel frattempo il lettore può aver scelto altro: quella scelta ha già il suo disegno.
      if (asked === state.asked && state.region === code) showRegion(file);
    } catch (error) {
      if (asked === state.asked) {
        state.region = null;
        state.place = null;
        writeAddress(null, null);
        showItaly();
        nodes.result.innerHTML = hintMarkup(t`Non è stato possibile caricare i comuni di questa regione. Riprova fra poco.`, true);
      }
      console.error(error);
    } finally {
      if (asked === state.asked) nodes.map.removeAttribute("aria-busy");
    }
  };

  const choose = (region: string | null, place: string | null): void => {
    state.region = region;
    state.place = region === null ? null : place;
    writeAddress(state.region, state.place);
    void render();
  };

  nodes.form.addEventListener("submit", event => {
    event.preventDefault();
  });
  nodes.region.addEventListener("change", () => {
    choose(nodes.region.value === "" ? null : nodes.region.value, null);
  });
  nodes.place.addEventListener("change", () => {
    choose(state.region, nodes.place.value === "" ? null : nodes.place.value);
  });
  nodes.map.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest("path[data-code]") : null;
    const code = target?.getAttribute("data-code") ?? null;
    if (code === null) return;
    if (state.region === null) choose(code, null);
    else choose(state.region, code === state.place ? null : code);
  });

  // La scelta dall'indirizzo: una regione che non esiste si ignora e sparisce dall'indirizzo.
  const params = new URL(window.location.href).searchParams;
  const askedRegion = params.get(REGION_PARAM);
  const known = data.regions.some(region => region.code === askedRegion);
  state.region = known ? askedRegion : null;
  state.place = known ? params.get(PLACE_PARAM) : null;
  if (!known && (askedRegion !== null || params.has(PLACE_PARAM))) writeAddress(null, null);
  nodes.region.disabled = false;
  nodes.form.removeAttribute("aria-busy");
  nodes.map.removeAttribute("aria-busy");
  void render();
}

// Senza lo snapshot la mappa lo dice nel suo riquadro, invece di restare vuota senza spiegazione.
export function showIncomeMapUnavailable(): void {
  const nodes = mapNodes();
  if (nodes === null) return;
  nodes.form.removeAttribute("aria-busy");
  nodes.map.removeAttribute("aria-busy");
  nodes.result.innerHTML = hintMarkup(t`Non è stato possibile caricare la mappa dei redditi. Ricarica la pagina per riprovare.`, true);
}
