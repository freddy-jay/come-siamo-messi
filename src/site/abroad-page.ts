// /italiani-nel-mondo: cerchi, cifre e barre sono già nell'HTML (scripts/build-abroad.ts, build-leads.ts).
// Qui il menu della regione, che muove i cerchi alla loro nuova grandezza, il passaggio fra il mondo e
// l'Europa da vicino (tutti e due nell'indirizzo, ?regione= e ?vista=), il tocco che legge un paese, la
// tabella e il file dei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import {
  ABROAD_VIEWS,
  abroadTexts,
  type AbroadView,
  abroadView,
  abroadWidths,
  bubbleClass,
  bubbleLabel,
  bubbleMarks,
  countriesCsv,
  countriesTable,
  EUROPE_BUBBLE,
  pickTexts,
  regionNames,
  regionPick,
  touchedCountryText
} from "./abroad-model.ts";
import { cardTableMarkup } from "./card-table.ts";
import { bindScrollEdge } from "./chart-frame.ts";
import type { AppContext } from "./context.ts";
import { csvDownloadMarkup } from "./csv.ts";
import { mustBe } from "./errors.ts";
import { writeLeads } from "./lead-writer.ts";
import { bindReveals } from "./reveal.ts";
import type { ItaliansAbroadSnapshot } from "./types.ts";

const PARAM = "regione";
const VIEW_PARAM = "vista";
// Quanto vicino a un cerchio piccolo basta toccare, in pixel.
const REACH = 14;

function storeParam(param: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(param);
  else url.searchParams.set(param, value);
  window.history.replaceState(window.history.state, "", url);
}

export function startPage(context: AppContext, data: ItaliansAbroadSnapshot): void {
  const world = mustBe(document.querySelector("[data-world-map]"), HTMLElement, "la carta del mondo");
  const readout = mustBe(document.querySelector("[data-bubble-readout]"), HTMLElement, "la lettura del paese");
  const select = mustBe(document.getElementById("abroad-region"), HTMLSelectElement, "il menu della regione");
  const table = mustBe(document.querySelector("[data-abroad-table]"), HTMLElement, "la tabella dei paesi");
  const file = mustBe(document.querySelector("[data-abroad-csv]"), HTMLElement, "il file dei paesi");
  const bubbles = [...world.querySelectorAll("[data-country]")].filter(node => node instanceof HTMLElement);
  let region = regionPick(data, new URLSearchParams(window.location.search).get(PARAM));
  const buttons = [...document.querySelectorAll("[data-world-view]")].map(node => mustBe(node, HTMLButtonElement, "una vista della carta"));
  let view: AbroadView = abroadView(new URLSearchParams(window.location.search).get(VIEW_PARAM));
  let touched: string | null = null;

  const renderReadout = (): void => {
    for (const bubble of bubbles) bubble.classList.toggle("is-touched", bubble.dataset["country"] === touched);
    readout.textContent = touched === null ? t`Tocca un cerchio per leggere un paese.` : touchedCountryText(t, LOCALE_TAG, data, region, touched);
  };
  const renderLayer = (layer: AbroadView): void => {
    const marks = new Map(bubbleMarks(t, LOCALE_TAG, data, region, layer).map(mark => [mark.iso, mark]));
    for (const bubble of bubbles) {
      if (bubble.parentElement?.dataset["layer"] !== layer) continue;
      const mark = marks.get(bubble.dataset["country"] ?? "");
      // Un paese senza nessuno di questa regione si chiude dov'era.
      bubble.style.width = mark?.size ?? "0%";
      bubble.innerHTML = mark === undefined ? "" : bubbleLabel(mark);
      if (mark === undefined) continue;
      bubble.style.left = mark.left;
      bubble.style.top = mark.top;
      bubble.className = bubbleClass(mark, layer);
    }
  };
  const render = (): void => {
    world.dataset["view"] = view;
    for (const button of buttons) {
      const active = button.dataset["worldView"] === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    const texts = { ...abroadTexts(t, LOCALE_TAG, data), ...pickTexts(t, LOCALE_TAG, data, region, view) };
    writeLeads({ texts, widths: abroadWidths(data) });
    for (const layer of ABROAD_VIEWS) renderLayer(layer);
    table.innerHTML = cardTableMarkup(countriesTable(t, LOCALE_TAG, data, region));
    const box = table.querySelector(".card-table");
    if (box instanceof HTMLElement) bindScrollEdge(box);
    renderReadout();
  };

  file.innerHTML = csvDownloadMarkup(countriesCsv(t, LOCALE_TAG, data), t`Scarica tutti i paesi e le regioni (CSV)`);
  render();
  select.value = region === null ? "" : (regionNames(data)[region] ?? "");
  select.disabled = false;
  select.addEventListener("change", () => {
    region = regionPick(data, select.value);
    storeParam(PARAM, region === null ? null : select.value);
    render();
  });
  const show = (next: AbroadView): void => {
    if (next === view) return;
    view = next;
    touched = null;
    storeParam(VIEW_PARAM, view === "europe" ? EUROPE_BUBBLE : null);
    render();
  };
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener("click", () => {
      show(button.dataset["worldView"] === "europe" ? "europe" : "world");
    });
  }
  world.addEventListener("click", event => {
    // Il cerchio sotto il dito o, fra i piccoli, il più vicino.
    let nearest = REACH;
    let found: string | null = null;
    for (const bubble of bubbles) {
      if (bubble.parentElement?.dataset["layer"] !== view) continue;
      const box = bubble.getBoundingClientRect();
      if (box.width === 0) continue;
      const distance = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) - box.width / 2;
      if (distance >= nearest) continue;
      nearest = distance;
      found = bubble.dataset["country"] ?? null;
    }
    // L'Europa è un cerchio solo: toccarla la apre nei suoi paesi.
    if (found === EUROPE_BUBBLE) {
      show("europe");
      return;
    }
    touched = found === touched ? null : found;
    renderReadout();
  });
  bindReveals(document);
  context.playgrounds.set("abroad", { render, bind: () => undefined });
}

export function showUnavailable(): void {
  mustBe(document.querySelector("[data-bubble-readout]"), HTMLElement, "la lettura del paese").textContent =
    t`I dati non sono arrivati: la mappa resta quella di tutta Italia. Riprova ricaricando la pagina.`;
}
