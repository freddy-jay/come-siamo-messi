// /mappa-italia: la mappa, le colonne, la frase e la tabella della prima vista sono già nell'HTML
// (scripts/build-map.ts e scripts/build-leads.ts, da src/site/map-model.ts). Qui resta quello che ha
// bisogno del browser: cambiare argomento con i pulsanti sopra la mappa, e toccare un territorio per
// leggerne il valore. Le colonne cambiano altezza con una transizione breve, che sotto
// prefers-reduced-motion il foglio di stile toglie. L'argomento scelto sta nell'indirizzo (?vista=).

import { LOCALE_TAG, t } from "./app/i18n.ts";
import type { AppContext } from "./context.ts";
import { mustBe } from "./errors.ts";
import { writeLeads } from "./lead-writer.ts";
import { isMapView, mapTableRows, mapTexts, mapView, type MapView, type MapViewModel, spikeStyles } from "./map-model.ts";
import { shortName } from "./regioni-model.ts";
import type { TerritorialAccountsSnapshot } from "./types.ts";

const VIEW_PARAM = "vista";

function viewFromUrl(): MapView {
  const asked = new URLSearchParams(window.location.search).get(VIEW_PARAM);
  return isMapView(asked) ? asked : "people";
}

function storeView(view: MapView): void {
  const url = new URL(window.location.href);
  if (view === "people") url.searchParams.delete(VIEW_PARAM);
  else url.searchParams.set(VIEW_PARAM, view);
  window.history.replaceState(window.history.state, "", url);
}

interface MapNodes {
  readonly root: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly buttons: readonly HTMLButtonElement[];
  readonly table: HTMLTableSectionElement;
  readonly readout: HTMLElement;
}

function nodes(): MapNodes {
  const root = mustBe(document.querySelector("[data-map]"), HTMLElement, "la mappa");
  return {
    root,
    svg: mustBe(root.querySelector("[data-map-svg]"), SVGSVGElement, "il disegno della mappa"),
    buttons: [...document.querySelectorAll("[data-map-view]")].map(button => mustBe(button, HTMLButtonElement, "un argomento della mappa")),
    table: mustBe(document.querySelector("[data-map-table]"), HTMLTableSectionElement, "la tabella della mappa"),
    readout: mustBe(document.querySelector("[data-map-readout]"), HTMLElement, "la lettura del territorio")
  };
}

// Il valore del territorio scelto, o l'invito a toccarne uno.
function readoutText(model: MapViewModel, code: string | null): string {
  const item = code === null ? undefined : model.data.find(datum => datum.code === code);
  return item === undefined ? t`Tocca un territorio per leggerne il valore.` : t`${shortName(t, item.name)}: ${item.label}`;
}

function draw(map: MapNodes, accounts: TerritorialAccountsSnapshot, view: MapView, selected: string | null): MapViewModel | null {
  const model = mapView(t, LOCALE_TAG, accounts, view);
  if (model === null) return null;
  writeLeads({ texts: mapTexts(t, LOCALE_TAG, accounts, view) });
  const shares = new Map(model.data.map(item => [item.code, item.share]));
  for (const spike of map.svg.querySelectorAll<SVGGElement>(".map-spike")) {
    const code = spike.dataset["code"] ?? "";
    const style = spikeStyles(shares.get(code) ?? 0);
    spike.querySelector<SVGRectElement>(".map-spike-up")?.setAttribute("style", style.up);
    spike.querySelector<SVGRectElement>(".map-spike-down")?.setAttribute("style", style.down);
    spike.classList.toggle("is-selected", code === selected);
  }
  for (const land of map.svg.querySelectorAll<SVGPathElement>(".map-land")) {
    const picked = land.dataset["code"] === selected;
    land.classList.toggle("is-selected", picked);
    // Il bordo del territorio scelto va disegnato sopra quelli dei vicini: ultimo nel suo gruppo.
    if (picked) land.parentNode?.appendChild(land);
  }
  map.svg.setAttribute("aria-label", model.aria);
  map.root.dataset["view"] = view;
  map.table.innerHTML = mapTableRows(t, model);
  map.readout.textContent = readoutText(model, selected);
  for (const button of map.buttons) {
    const active = button.dataset["mapView"] === view;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  return model;
}

export function startPage(_context: AppContext, accounts: TerritorialAccountsSnapshot): void {
  const map = nodes();
  let view = viewFromUrl();
  let selected: string | null = null;
  const redraw = (): void => {
    draw(map, accounts, view, selected);
  };
  redraw();
  for (const button of map.buttons) {
    button.addEventListener("click", () => {
      const asked = button.dataset["mapView"];
      if (!isMapView(asked) || asked === view) return;
      view = asked;
      storeView(view);
      redraw();
    });
  }
  // Toccare un territorio o la sua colonna: il valore si legge sotto la mappa. Con la tastiera si
  // sceglie dalla tabella dei dettagli, che ha tutti i valori.
  map.svg.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest("[data-code]") : null;
    const code = target instanceof SVGElement ? (target.dataset["code"] ?? null) : null;
    selected = code === selected ? null : code;
    redraw();
  });
}
