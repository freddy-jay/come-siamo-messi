// /italiani-nel-mondo: cerchi, cifre e barre sono già nell'HTML (scripts/build-abroad.ts, build-leads.ts).
// Qui il menu della regione, che muove i cerchi alla loro nuova grandezza e sta nell'indirizzo
// (?regione=), il tocco che legge un paese, la tabella e il file dei dettagli.

import { LOCALE_TAG, t } from "./app/i18n.ts";
import {
  abroadTexts,
  abroadWidths,
  bubbleLabel,
  bubbleMarks,
  countriesCsv,
  countriesTable,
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
// Quanto vicino a un cerchio piccolo basta toccare, in pixel.
const REACH = 14;

function storeRegion(name: string | null): void {
  const url = new URL(window.location.href);
  if (name === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, name);
  window.history.replaceState(window.history.state, "", url);
}

export function startPage(context: AppContext, data: ItaliansAbroadSnapshot): void {
  const world = mustBe(document.querySelector("[data-bubble-world]"), HTMLElement, "il mondo di cerchi");
  const readout = mustBe(document.querySelector("[data-bubble-readout]"), HTMLElement, "la lettura del paese");
  const select = mustBe(document.getElementById("abroad-region"), HTMLSelectElement, "il menu della regione");
  const table = mustBe(document.querySelector("[data-abroad-table]"), HTMLElement, "la tabella dei paesi");
  const file = mustBe(document.querySelector("[data-abroad-csv]"), HTMLElement, "il file dei paesi");
  const bubbles = [...world.querySelectorAll("[data-country]")].filter(node => node instanceof HTMLElement);
  let region = regionPick(data, new URLSearchParams(window.location.search).get(PARAM));
  let touched: string | null = null;

  const renderReadout = (): void => {
    for (const bubble of bubbles) bubble.classList.toggle("is-touched", bubble.dataset["country"] === touched);
    readout.textContent = touched === null ? t`Tocca un cerchio per leggere un paese.` : touchedCountryText(t, LOCALE_TAG, data, region, touched);
  };
  const render = (): void => {
    writeLeads({ texts: { ...abroadTexts(t, LOCALE_TAG, data), ...pickTexts(t, LOCALE_TAG, data, region) }, widths: abroadWidths(data) });
    const marks = new Map(bubbleMarks(LOCALE_TAG, data, region).map(mark => [mark.iso, mark]));
    for (const bubble of bubbles) {
      const mark = marks.get(bubble.dataset["country"] ?? "");
      // Un paese senza nessuno di questa regione si chiude dov'era.
      bubble.style.width = mark?.size ?? "0%";
      bubble.innerHTML = mark === undefined ? "" : bubbleLabel(mark);
      if (mark === undefined) continue;
      bubble.style.left = mark.left;
      bubble.style.top = mark.top;
      bubble.classList.toggle("is-wide", mark.wide);
    }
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
    storeRegion(region === null ? null : select.value);
    render();
  });
  world.addEventListener("click", event => {
    // Il cerchio sotto il dito o, fra i piccoli, il più vicino.
    let nearest = REACH;
    let found: string | null = null;
    for (const bubble of bubbles) {
      const box = bubble.getBoundingClientRect();
      if (box.width === 0) continue;
      const distance = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) - box.width / 2;
      if (distance >= nearest) continue;
      nearest = distance;
      found = bubble.dataset["country"] ?? null;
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
